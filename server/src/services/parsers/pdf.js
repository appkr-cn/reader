const CHAPTER_RE = /^\s*(第\s*[零一二三四五六七八九十百千万\d]+\s*[章节回部篇卷集][^。！？]{0,24}|Chapter\s+\d+[^。！？]{0,40}|CHAPTER\s+\d+[^。！？]{0,40})\s*$/;

// 可读字符密度阈值：低于此值视为无文字层（纯图片/扫描件）
const MIN_CHARS_PER_PAGE = 30;

function getPdfApi() {
  const mod = require('pdf-parse');
  return mod.PDFParse || mod.pdf || mod.default || mod;
}

// 提取整本 PDF 的文本与页数；兼容 pdf-parse v2 (class) / v1 (function)
async function extract(buffer, { headOnly = false } = {}) {
  const PDFParse = getPdfApi();
  if (typeof PDFParse === 'function' && PDFParse.prototype && PDFParse.prototype.getText) {
    const parser = new PDFParse({ data: buffer });
    await parser.load();
    // 只识别元数据时取首页即可，避免整本抽取
    const result = headOnly ? await parser.getText({ first: 1 }) : await parser.getText();
    // 内嵌元数据：Info 字典 + XMP（多数中文 PDF 不可信，交由 metadata.js 过滤）
    let info = null;
    try {
      const infoResult = await parser.getInfo({ parsePageInfo: false });
      info = infoResult?.info || null;
    } catch { info = null; }
    await parser.destroy();
    const text = result.text || '';
    const pages = Array.isArray(result.pages) ? result.pages.length : 0;
    const total = result.total || pages || 0;
    return { text, pageCount: total, info, firstPageText: headText(text, 14) };
  }
  const result = await PDFParse(buffer);
  return { text: result.text || '', pageCount: result.numpages || 0, info: result.info || null, firstPageText: headText(result.text || '', 14) };
}

// 首页前若干非空行：只用于识别「作者：X」这类明确标注
function headText(text, n) {
  return String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, n)
    .join('\n');
}

function readableCount(text) {
  const plain = String(text || '').replace(/\s/g, '');
  return (plain.match(/[\u4e00-\u9fa5A-Za-z]/g) || []).length;
}

// 分类：text = 有文字层；image = 纯图片/扫描件（仅页码或无文字）
function classify(text, pageCount) {
  const readable = readableCount(text);
  const perPage = pageCount ? readable / pageCount : readable;
  return {
    kind: perPage < MIN_CHARS_PER_PAGE ? 'image' : 'text',
    readable,
    pageCount,
    charsPerPage: Math.round(perPage),
  };
}

function splitChapters(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const chapters = [];
  let current = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && CHAPTER_RE.test(trimmed) && trimmed.length <= 40) {
      if (current) chapters.push(current);
      current = { title: trimmed, lines: [] };
    } else if (current) {
      if (trimmed) current.lines.push(trimmed);
    }
  }
  if (current) chapters.push(current);
  if (!chapters.length) {
    const clean = lines.map(l => l.trim()).filter(Boolean).join('\n');
    const size = 2500;
    const out = [];
    for (let i = 0, n = 1; i < clean.length; i += size, n++) {
      out.push({ title: `第 ${n} 节`, text: clean.slice(i, i + size) });
    }
    return out.length ? out : [{ title: '正文', text: '' }];
  }
  return chapters.map((c, i) => ({ title: c.title, text: c.lines.join('\n\n') }));
}

// 图片型 PDF：每源页一章，目录按 PAGE_GROUP 页一段填充文字
const PAGE_GROUP = 10;
function buildImageBook(pageCount) {
  const chapters = Array.from({ length: pageCount }, (_, i) => ({
    title: `第 ${i + 1} 页`,
    text: '',
    body: [`第 ${i + 1} 页（图片页）`],
    notes: [],
  }));
  const toc = [];
  for (let start = 0; start < pageCount; start += PAGE_GROUP) {
    const end = Math.min(start + PAGE_GROUP, pageCount);
    toc.push({ label: `第 ${start + 1}–${end} 页`, chapterIndex: start });
  }
  return { chapters, toc, sourceType: 'pdf-image', pageCount };
}

async function parsePdf(buffer) {
  const { text, pageCount, info, firstPageText } = await extract(buffer);
  const kind = classify(text, pageCount);
  if (kind.kind === 'image') {
    if (!pageCount) throw Object.assign(new Error('无法读取 PDF 页数'), { code: 'empty' });
    return { ...buildImageBook(pageCount), meta: kind, info, firstPageText };
  }
  return { chapters: splitChapters(text), meta: kind, sourceType: 'pdf-text', pageCount, info, firstPageText };
}

module.exports = { parsePdf, classify, buildImageBook, extract, headText, readableCount, MIN_CHARS_PER_PAGE };
