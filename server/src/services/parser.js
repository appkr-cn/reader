const path = require('path');
const { parsePdf } = require('./parsers/pdf');
const { parseMd } = require('./parsers/md');
const { parseTxt } = require('./parsers/txt');
const { buildSummary } = require('./summary');

const SUPPORTED = new Set(['.pdf', '.md', '.markdown', '.txt']);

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
  if (!chapters.length) chapters = [{ title: '正文', text: '（未提取到文本内容）' }];

  return { chapters, summary: buildSummary(chapters) };
}

module.exports = { parseBook, SUPPORTED };
