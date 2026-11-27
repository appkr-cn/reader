const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');
const cheerio = require('cheerio');
const { convertHtml } = require('../html-blocks');
const { sectionsToToc } = require('../sections');

/**
 * EPUB → 块模型（拍平）
 * ---------------------------------------------------------------------------
 * 只借用 zip 容器与 OPF/NAV 结构，不用任何 iframe 渲染器：
 *   1. container.xml 找 OPF；
 *   2. OPF 读 metadata / manifest / spine；
 *   3. 目录优先 EPUB3 nav.xhtml，退回 EPUB2 toc.ncx，统一成 [{label, href}]；
 *   4. 每个 spine 项：XHTML → 消毒 → 图片落 cache → 块模型；
 *   5. 一章 = 一个 spine 项。
 *
 * 已知取舍：
 *  - 原书 CSS / 字体 / 分栏全部丢弃，改由阅读器主题接管（这正是「拍平」的目的）；
 *  - 固定版式 EPUB（rendition:layout=pre-paginated）也按重排处理，整页图会以图片块出现；
 *  - 带 DRM 的正文条目直接拒绝，只允许字体混淆（IDPF / Adobe 两种）。
 */

const FONT_OBFUSCATION = [
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
];

const MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
};

function posixJoin(dir, href) {
  const clean = String(href || '').split('#')[0];
  if (!clean) return '';
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch { /* 保留原样 */ }
  const joined = decoded.startsWith('/') ? decoded.slice(1) : path.posix.join(dir || '', decoded);
  return path.posix.normalize(joined).replace(/^\.\//, '');
}

function dirOf(p) {
  const d = path.posix.dirname(p || '');
  return d === '.' ? '' : d;
}

function textOf($, el) {
  return String($(el).text() || '').replace(/\s+/g, ' ').trim();
}

function parseXml(str) {
  return cheerio.load(str, { xmlMode: true, decodeEntities: true });
}

// OPF 元数据：同一标签可能重复（多作者）
function readMetadata($) {
  const pick = (names) => {
    for (const n of names) {
      const el = $(n).first();
      if (el.length) {
        const t = textOf($, el);
        if (t) return t;
      }
    }
    return '';
  };
  return {
    title: pick(['dc\\:title', 'title']),
    author: pick(['dc\\:creator', 'creator']),
    language: pick(['dc\\:language', 'language']),
  };
}

// EPUB3：nav[epub:type=toc] 里的 a；退回第一个 nav
function readNavToc($, navDir) {
  const navs = $('nav').toArray();
  if (!navs.length) return [];
  const tocNav = navs.find(n => String(n.attribs?.['epub:type'] || '').split(/\s+/).includes('toc')) || navs[0];
  const items = [];
  $(tocNav).find('a[href]').each((_, a) => {
    const label = textOf($, a);
    const href = posixJoin(navDir, a.attribs.href);
    if (label && href) items.push({ label, href });
  });
  return items;
}

// EPUB2：toc.ncx 的 navPoint（可嵌套，按文档顺序拍平）
function readNcxToc($, ncxDir) {
  const items = [];
  $('navPoint').each((_, np) => {
    const label = textOf($, $(np).children('navLabel').first());
    const src = $(np).children('content').first().attr('src');
    if (label && src) items.push({ label, href: posixJoin(ncxDir, src) });
  });
  return items;
}

// 加密条目：字体混淆放行，其余视为 DRM
function hasDrm(zip) {
  const enc = zip.file('META-INF/encryption.xml');
  if (!enc) return false;
  return enc.async('string').then((xml) => {
    if (!xml) return false;
    const $ = parseXml(xml);
    let drm = false;
    $('EncryptedData').each((_, ed) => {
      const method = $(ed).find('EncryptionMethod').first().attr('Algorithm') || '';
      if (!FONT_OBFUSCATION.some(f => method.startsWith(f))) drm = true;
    });
    return drm;
  });
}

async function parseEpub(buffer, ctx = {}) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    const err = new Error('EPUB 文件损坏，无法解包。');
    err.code = 'broken';
    throw err;
  }

  if (await hasDrm(zip)) {
    const err = new Error('这本 EPUB 受 DRM 保护，无法解析。');
    err.code = 'drm';
    throw err;
  }

  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    const err = new Error('不是有效的 EPUB（缺少 META-INF/container.xml）。');
    err.code = 'broken';
    throw err;
  }
  const container = parseXml(await containerFile.async('string'));
  const opfPath = container('rootfile').first().attr('full-path');
  const opfFile = opfPath ? zip.file(opfPath) : null;
  if (!opfFile) {
    const err = new Error('EPUB 的 OPF 文件缺失，无法解析目录结构。');
    err.code = 'broken';
    throw err;
  }

  const opfDir = dirOf(opfPath);
  const $opf = parseXml(await opfFile.async('string'));
  const metadata = readMetadata($opf);

  // manifest: id → { href(包内绝对路径), mediaType, properties }
  const manifest = new Map();
  $opf('manifest > item, manifest item').each((_, item) => {
    const id = item.attribs?.id;
    const href = item.attribs?.href;
    if (!id || !href) return;
    manifest.set(id, {
      href: posixJoin(opfDir, href),
      mediaType: item.attribs['media-type'] || '',
      properties: item.attribs.properties || '',
    });
  });

  // spine 顺序（linear="no" 的辅助内容跳过）
  const spine = [];
  $opf('spine > itemref, spine itemref').each((_, ref) => {
    if (String(ref.attribs?.linear || '').toLowerCase() === 'no') return;
    const item = manifest.get(ref.attribs?.idref);
    if (item) spine.push(item);
  });
  if (!spine.length) {
    const err = new Error('EPUB 里没有可阅读的章节（spine 为空）。');
    err.code = 'empty';
    throw err;
  }

  // 目录：nav 优先，退回 NCX
  const navItem = [...manifest.values()].find(i => /(^|\s)nav(\s|$)/.test(i.properties));
  let tocEntries = [];
  if (navItem) {
    const f = zip.file(navItem.href);
    if (f) tocEntries = readNavToc(parseXml(await f.async('string')), dirOf(navItem.href));
  }
  if (!tocEntries.length) {
    const ncxItem = [...manifest.values()].find(i => /dtbncx/.test(i.mediaType))
      || [...manifest.values()].find(i => /\.ncx$/i.test(i.href));
    if (ncxItem) {
      const f = zip.file(ncxItem.href);
      if (f) tocEntries = readNcxToc(parseXml(await f.async('string')), dirOf(ncxItem.href));
    }
  }

  // 同一文件多个锚点 → 只取第一条（V1 目录粒度是「节」）
  const labelByHref = new Map();
  for (const e of tocEntries) {
    if (!labelByHref.has(e.href)) labelByHref.set(e.href, e.label);
  }

  const assets = [];
  const written = new Map(); // 包内路径 → asset URL，避免同一张图重复落盘

  function assetFor(zipPath, mediaHint) {
    if (written.has(zipPath)) return written.get(zipPath);
    const f = zip.file(zipPath);
    if (!f) return null;
    return f.async('nodebuffer').then((data) => {
      const ext = (path.posix.extname(zipPath).slice(1) || MIME_EXT[mediaHint] || 'bin').toLowerCase();
      const hash = crypto.createHash('sha1').update(data).digest('hex').slice(0, 12);
      const rel = `img/epub-${hash}.${ext}`;
      const url = ctx.writeAsset
        ? ctx.writeAsset(rel, data, mediaHint || '')
        : `data:${mediaHint || 'application/octet-stream'};base64,${data.toString('base64')}`;
      written.set(zipPath, url);
      return url;
    });
  }

  const sections = [];
  for (let i = 0; i < spine.length; i++) {
    const item = spine[i];
    const f = zip.file(item.href);
    if (!f) continue;

    const raw = await f.async('string');
    const dir = dirOf(item.href);

    // 只要 <body> 里的内容：<head><title> 会变成一段莫名其妙的正文
    let bodyHtml = raw;
    try {
      const $page = cheerio.load(raw);
      const body = $page('body');
      if (body.length) bodyHtml = body.html() || '';
    } catch { /* 结构坏了就按原样转换 */ }

    // convertHtml 的 resolveSrc 是同步的，图片先收集再统一落盘
    const pending = [];
    const blocks = convertHtml(bodyHtml, {
      resolveSrc: (src) => {
        if (/^(data:|https?:)/i.test(src)) return src;
        const target = posixJoin(dir, src);
        const found = zip.file(target);
        if (!found) return null;
        pending.push(target);
        return `__EPUB_ASSET__${target}`;
      },
    });

    for (const target of new Set(pending)) {
      const url = await assetFor(target, '');
      if (!url) continue;
      for (const b of blocks) {
        if (b.t === 'img' && b.src === `__EPUB_ASSET__${target}`) b.src = url;
      }
    }
    const kept = blocks.filter(b => !(b.t === 'img' && String(b.src).startsWith('__EPUB_ASSET__')));

    // 空 spine 项（纯 SVG 封面页、图片全部落盘失败）没有任何可读内容，整节跳过：
    // 既不会在目录里留下空章，也不会让下面的 firstHeading 读成 undefined
    if (!kept.length) continue;

    // 章名优先用原书目录标签；spine 项开头的同名 h1 要摘掉，否则正文里会再出现一次
    const firstHeading = kept.find(b => b.t === 'h');
    const title = labelByHref.get(item.href) || firstHeading?.text || `第 ${i + 1} 节`;
    const body = (kept[0] === firstHeading && firstHeading.text === title) ? kept.slice(1) : kept;

    sections.push({
      title,
      blocks: body,
      text: body.filter(b => b.t === 'h' || b.t === 'p').map(b => b.text).join('\n'),
      body: body.filter(b => b.t === 'p').map(b => b.text).filter(Boolean),
    });
  }

  const usable = sections.filter(s => s.blocks.length || s.text.trim());
  if (!usable.length) {
    const err = new Error('EPUB 里没有可阅读的文字内容。');
    err.code = 'empty';
    throw err;
  }

  // 目录重新对齐到实际保留下来的节，避免指向被跳过的 spine 项
  const keptToc = sections
    .map((s, idx) => ({ label: s.title, chapterIndex: idx }))
    .filter(t => t.label);
  const toc = tocEntries.length ? keptToc : sectionsToToc(sections);

  return {
    sections,
    toc,
    assets,
    metadata,
    meta: {
      format: 'epub',
      layout: 'reflowable',
      language: metadata.language || '',
      tocSource: navItem ? 'nav' : (tocEntries.length ? 'ncx' : 'spine'),
    },
  };
}

module.exports = { parseEpub };
