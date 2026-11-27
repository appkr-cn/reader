const cheerio = require('cheerio');
const { cleanInline, cleanBlockHtml } = require('./blocks');

/**
 * HTML / XHTML → 块模型
 * ---------------------------------------------------------------------------
 * DOCX（mammoth）、EPUB（每个 spine 项）、Markdown（markdown-it）最后都汇到这里，
 * 统一成 [{ t: 'h' | 'p' | 'img' | ... }]，阅读端只认这一种结构。
 *
 * 原则：
 *  - 只保留可重排的语义标签，版式（class/style/表格宽度）一律丢掉；
 *  - 所有 html 片段过 sanitize-html 白名单，前端才能安全 v-html；
 *  - 图片 src 交给调用方改写（包内资源 → /api/books/<id>/asset/…），
 *    改写失败（外链追踪像素 / 相对路径找不到）就整块丢弃，不留坏图。
 */

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'figure', 'figcaption',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'hr',
  'img', 'form', 'fieldset', 'dl', 'dt', 'dd', 'center',
]);

const SKIP_TAGS = new Set([
  'script', 'style', 'noscript', 'iframe', 'object', 'embed', 'svg', 'video', 'audio',
  'canvas', 'template', 'nav', 'button', 'input', 'select', 'textarea',
]);

function isBlockTag(name) {
  return BLOCK_TAGS.has(name);
}

function hasBlockChild($, el) {
  return $(el).children().toArray().some(c => c.type === 'tag' && isBlockTag(String(c.name).toLowerCase()));
}

function normalizeText(s) {
  return String(s || '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
}

function plainText($, el) {
  return normalizeText($(el).text());
}

function headingBlock($, el) {
  const level = Math.min(6, Math.max(1, Number(String(el.name).slice(1)) || 2));
  const text = plainText($, el);
  if (!text) return null;
  return { t: 'h', level, text };
}

function imageBlock($, el, resolveSrc) {
  const raw = el.attribs?.src || el.attribs?.['data-src'] || '';
  if (!raw) return null;
  const src = resolveSrc ? resolveSrc(raw) : raw;
  if (!src) return null;
  const alt = normalizeText(el.attribs?.alt || '');
  const width = Number(el.attribs?.width);
  const height = Number(el.attribs?.height);
  const block = { t: 'img', src, alt };
  if (width > 0) block.w = width;
  if (height > 0) block.h = height;
  return block;
}

function listBlock($, el) {
  const ordered = String(el.name).toLowerCase() === 'ol';
  const items = [];
  $(el).children('li').each((_, li) => {
    // 嵌套列表不并进本级条目，单独递归
    const clone = $(li).clone();
    clone.find('ul, ol').remove();
    const text = normalizeText(clone.text());
    if (text) items.push(text);
  });
  if (!items.length) return null;
  return { t: 'list', ordered, items };
}

function walk($, node, out, opts) {
  const children = $(node).children().toArray();
  for (const el of children) {
    if (el.type === 'text') {
      const text = normalizeText(el.data);
      if (text) out.push({ t: 'p', text });
      continue;
    }
    if (el.type !== 'tag') continue;

    const name = String(el.name).toLowerCase();
    if (SKIP_TAGS.has(name)) continue;

    if (/^h[1-6]$/.test(name)) {
      const b = headingBlock($, el);
      if (b) out.push(b);
      continue;
    }

    if (name === 'p') {
      const html = cleanInline($(el).html() || '');
      const text = plainText($, el);
      if (!text) {
        // 图片常被包成 <p><img/></p>，没有文字不代表没有内容
        if ($(el).find('img, figure').length) walk($, el, out, opts);
        continue;
      }
      // 纯文本段落不存 html，避免前端 v-html 处理转义
      if (normalizeText($(el).text()) === text && !$(el).children().length) {
        out.push({ t: 'p', text });
      } else {
        out.push({ t: 'p', html: html || text });
      }
      continue;
    }

    if (name === 'img') {
      const b = imageBlock($, el, opts.resolveSrc);
      if (b) out.push(b);
      continue;
    }

    if (name === 'figure') {
      const img = $(el).find('img').first();
      if (img.length) {
        const b = imageBlock($, img[0], opts.resolveSrc);
        if (b) {
          const cap = normalizeText($(el).find('figcaption').first().text());
          if (cap) b.caption = cap;
          out.push(b);
        }
      }
      const rest = $(el).find('figcaption').text();
      if (!img.length && normalizeText(rest)) out.push({ t: 'p', text: normalizeText(rest) });
      continue;
    }

    if (name === 'ul' || name === 'ol') {
      const b = listBlock($, el);
      if (b) out.push(b);
      // 列表项里的嵌套列表单独展开
      $(el).children('li').each((_, li) => {
        const nested = $(li).children('ul, ol');
        if (nested.length) nested.each((_i, n) => walk($, n, out, opts));
      });
      continue;
    }

    if (name === 'blockquote') {
      const html = cleanBlockHtml($(el).html() || '');
      if (html) out.push({ t: 'quote', html });
      continue;
    }

    if (name === 'pre') {
      const text = $(el).text().replace(/\u00a0/g, ' ').replace(/\s+$/, '');
      if (text.trim()) out.push({ t: 'code', text });
      continue;
    }

    if (name === 'table') {
      // 表格整块消毒后交给前端，不为合并单元格设计结构
      const html = cleanBlockHtml($.html(el));
      if (html) out.push({ t: 'table', html });
      continue;
    }

    if (name === 'hr') {
      out.push({ t: 'hr' });
      continue;
    }

    if (name === 'br') continue;

    if (name === 'dl') {
      $(el).children('dt, dd').each((_, item) => {
        const text = normalizeText($(item).text());
        if (text) out.push({ t: 'p', text });
      });
      continue;
    }

    // div / section / article 等容器：里面还有块级元素就递归，否则当一个段落
    if (hasBlockChild($, el)) {
      walk($, el, out, opts);
    } else {
      const html = cleanInline($(el).html() || '');
      const text = plainText($, el);
      if (text) out.push({ t: 'p', html: html || undefined, text });
    }
  }
}

/**
 * @param {string} html
 * @param {{resolveSrc?: (src: string) => string|null}} opts
 * @returns {Array} 块数组
 */
function convertHtml(html, opts = {}) {
  if (!html) return [];
  const $ = cheerio.load(`<div id="__root">${html}</div>`, null, false);
  const out = [];
  walk($, $('#__root'), out, opts);
  return out;
}

// 块 → 纯文本（搜索 / 骨架尺寸 / 旧渲染兜底）
function blocksToText(blocks) {
  const parts = [];
  for (const b of blocks || []) {
    if (b.t === 'h' || b.t === 'p' || b.t === 'code') parts.push(b.text || '');
    else if (b.t === 'quote') parts.push(String(b.html || '').replace(/<[^>]+>/g, ''));
    else if (b.t === 'list') parts.push((b.items || []).join('\n'));
    else if (b.t === 'table') parts.push(String(b.html || '').replace(/<[^>]+>/g, ' '));
  }
  return parts.join('\n').replace(/[ \t]+/g, ' ').trim();
}

// 块 → 旧 body 段落数组（无 blocks 的渲染兜底 / 章节目录预览）
function blocksToParagraphs(blocks) {
  return (blocks || [])
    .filter(b => b.t === 'p' && (b.text || b.html))
    .map(b => b.text || String(b.html).replace(/<[^>]+>/g, '').trim())
    .filter(Boolean);
}

module.exports = { convertHtml, blocksToText, blocksToParagraphs };
