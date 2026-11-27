const path = require('path');
const { parsePdf } = require('./parsers/pdf');
const { parseMd } = require('./parsers/md');
const { parseTxt } = require('./parsers/txt');
const { layoutChapter } = require('./layout');
const { buildToc } = require('./toc');

const SUPPORTED = new Set(['.pdf', '.md', '.markdown', '.txt']);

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

async function parseBook(buffer, fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (!SUPPORTED.has(ext)) throw new Error(`不支持的格式: ${ext}`);

  // PDF 先分类：纯图片/扫描件走原样分页路径，有文字层走三段式重排路径
  if (ext === '.pdf') {
    const pdf = await parsePdf(buffer);
    if (pdf.sourceType === 'pdf-image') {
      return {
        chapters: pdf.chapters,
        toc: pdf.toc,
        sourceType: 'pdf-image',
        pageCount: pdf.pageCount,
        pdfInfo: pdf.info || null,
        firstPageText: pdf.firstPageText || '',
      };
    }
    return {
      ...finishTextParse(pdf.chapters, 'pdf-text', pdf.pageCount),
      pdfInfo: pdf.info || null,
      firstPageText: pdf.firstPageText || '',
    };
  }

  const raw = ext === '.md' || ext === '.markdown' ? parseMd(buffer) : parseTxt(buffer);
  // 从原始文本取首部：章节切分可能丢掉第一章之前「书名 / 作者：X」这类题头
  const head = buffer.toString('utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, 14)
    .join('\n');
  return { ...finishTextParse(raw, ext.slice(1), 0), pdfInfo: null, firstPageText: head };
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

  const layout = chapters.map(layoutChapter);
  return {
    chapters: layout,
    toc: buildToc(chapters),
    sourceType,
    pageCount,
  };
}

module.exports = { parseBook, SUPPORTED };
