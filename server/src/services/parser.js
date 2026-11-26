const path = require('path');
const { parsePdf } = require('./parsers/pdf');
const { parseMd } = require('./parsers/md');
const { parseTxt } = require('./parsers/txt');
const { buildSummary } = require('./summary');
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

  let chapters;
  if (ext === '.pdf') chapters = await parsePdf(buffer);
  else if (ext === '.md' || ext === '.markdown') chapters = parseMd(buffer);
  else chapters = parseTxt(buffer);

  chapters = chapters
    .map((c, i) => ({ title: c.title || `第 ${i + 1} 节`, text: (c.text || '').trim() }))
    .filter(c => c.text.length > 0);

  const quality = assessQuality(chapters.map(c => c.text).join('\n'));
  if (!quality.ok) {
    const err = new Error(
      quality.reason === 'no-text-layer'
        ? '这份 PDF 没有可提取的文字正文（可能是扫描图片，或字体未嵌入中文），无法生成可读文本与摘要；请换用带文字层的 PDF，或导入 TXT/MD。'
        : '文件内容为空，无法导入。'
    );
    err.code = quality.reason;
    throw err;
  }

  const layout = chapters.map(layoutChapter);
  return { chapters: layout, summary: buildSummary(chapters), toc: buildToc(chapters) };
}

module.exports = { parseBook, SUPPORTED };
