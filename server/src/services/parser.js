const { parsePdf } = require('./parsers/pdf');
const { parseTxt } = require('./parsers/txt');
const { parseMarkdown } = require('./parsers/md');
const { parseDocx } = require('./parsers/docx');
const { parseEpub } = require('./parsers/epub');
const { parsePptx } = require('./parsers/pptx');
const { layoutChapter } = require('./layout');
const { buildToc } = require('./toc');
const { blocksFromBody } = require('./blocks');
const { decodeText } = require('./text-decoder');
const { detectFormat, unsupportedMessage } = require('./detect');

// 当前能解析的格式。pptx 在 P3 接入；doc/ppt 等旧格式给外部转换器提示。
const SUPPORTED = new Set(['pdf', 'txt', 'md', 'docx', 'epub', 'pptx']);

// 判断提取文本是否是可读正文，而非页码/点线等垃圾字符
function assessQuality(text) {
  const plain = text.replace(/\s/g, '');
  if (!plain.length) return { ok: false, reason: 'empty' };
  const chinese = (plain.match(/[\u4e00-\u9fa5]/g) || []).length;
  const letters = (plain.match(/[A-Za-z]/g) || []).length;
  const readable = chinese + letters;
  const digits = (plain.match(/\d/g) || []).length;
  const dots = (plain.match(/[.·…\-—]/g) || []).length;
  const junk = digits + dots;
  // 只有内容量较大、但几乎全是数字/点线时，才判定为无文本层；
  // 短文件（如空白页 PDF）可能是正常导入，不做拦截。
  if (plain.length > 300 && readable / (readable + junk) < 0.15) {
    return { ok: false, reason: 'no-text-layer', chinese, readable, junk };
  }
  return { ok: true, chinese, readable, junk };
}

// 从原始文本取首部：章节切分可能丢掉第一章之前「书名 / 作者：X」这类题头
function headOf(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, 14)
    .join('\n');
}

/**
 * @param {Buffer} buffer 原文件
 * @param {string} fileName 原始文件名（扩展名只作提示，真实格式看魔数）
 * @param {{bookId?: string, writeAsset?: (rel: string, data: Buffer, type: string) => string}} ctx
 *        writeAsset 由调用方提供：把包内资源写进 data/cache/<bookId>/ 并返回可访问 URL
 */
async function parseBook(buffer, fileName, ctx = {}) {
  const det = await detectFormat(buffer, fileName);

  // PDF 先分类：纯图片/扫描件走原样分页路径，有文字层走三段式重排路径
  if (det.format === 'pdf') {
    const pdf = await parsePdf(buffer);
    if (pdf.sourceType === 'pdf-image') {
      return {
        format: 'pdf',
        rendition: 'fixed',
        chapters: pdf.chapters,
        toc: pdf.toc,
        sourceType: 'pdf-image',
        pageCount: pdf.pageCount,
        pdfInfo: pdf.info || null,
        firstPageText: pdf.firstPageText || '',
        meta: { format: 'pdf', rendition: 'fixed', pageCount: pdf.pageCount },
      };
    }
    return {
      ...finishTextParse(pdf.chapters, 'pdf-text', pdf.pageCount),
      format: 'pdf',
      pdfInfo: pdf.info || null,
      firstPageText: pdf.firstPageText || '',
    };
  }

  if (det.format === 'txt' || det.format === 'md') {
    const { text, encoding } = decodeText(buffer);
    if (det.format === 'txt') {
      return {
        ...finishTextParse(parseTxt(text), 'txt', 0),
        format: 'txt',
        pdfInfo: null,
        firstPageText: headOf(text),
        meta: { format: 'txt', encoding, rendition: 'reflowable' },
      };
    }
    const parsed = parseMarkdown(text, { title: '' });
    return finishStructured(parsed, 'md', { encoding });
  }

  if (det.format === 'docx') {
    const parsed = await parseDocx(buffer, ctx);
    return finishStructured(parsed, 'docx', {});
  }

  if (det.format === 'epub') {
    const parsed = await parseEpub(buffer, ctx);
    return finishStructured(parsed, 'epub', {});
  }

  if (det.format === 'pptx') {
    const parsed = await parsePptx(buffer, ctx);
    return finishStructured(parsed, 'pptx', {}, {
      rendition: 'slides',
      pageCount: parsed.meta?.slideCount || 0,
    });
  }

  // 已识别但还不能解析：给出「这是什么、该怎么办」的明确说明
  const err = new Error(unsupportedMessage(det.format));
  err.code = 'unsupported-format';
  err.format = det.format;
  throw err;
}

// 结构化格式（DOCX / EPUB / MD）：章节已经带 blocks，直接透传
function finishStructured(parsed, format, extraMeta, opts = {}) {
  const sections = parsed.sections || [];
  if (!sections.length) {
    const err = new Error('文件里没有可阅读的正文。');
    err.code = 'empty';
    throw err;
  }
  const rendition = opts.rendition || 'reflowable';
  return {
    format,
    sourceType: format,
    rendition,
    chapters: sections,
    toc: parsed.toc || [],
    pageCount: opts.pageCount || 0,
    pdfInfo: null,
    firstPageText: '',
    embedded: parsed.metadata || null,
    assets: parsed.assets || [],
    meta: { ...(parsed.meta || {}), ...extraMeta, rendition },
  };
}

function finishTextParse(raw, sourceType, pageCount) {
  let chapters = raw
    .map((c, i) => ({ title: c.title || `第 ${i + 1} 节`, text: (c.text || '').trim() }))
    .filter(c => c.text.length > 0);

  const quality = assessQuality(chapters.map(c => c.text).join('\n'));
  if (!quality.ok) {
    const err = new Error(quality.reason === 'no-text-layer'
      ? '文件内容无可提取文字，无法生成正文。'
      : '文件内容为空，无法导入。');
    err.code = quality.reason;
    throw err;
  }

  const layout = chapters
    .map(layoutChapter)
    .map(c => ({ ...c, blocks: blocksFromBody(c.body) }));

  return {
    chapters: layout,
    toc: buildToc(chapters),
    sourceType,
    rendition: 'reflowable',
    pageCount,
    meta: { format: sourceType, rendition: 'reflowable' },
  };
}

module.exports = { parseBook, SUPPORTED, assessQuality };
