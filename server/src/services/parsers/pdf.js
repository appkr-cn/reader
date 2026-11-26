const CHAPTER_RE = /^\s*(第\s*[零一二三四五六七八九十百千万\d]+\s*[章节回部篇卷集][^。！？]{0,24}|Chapter\s+\d+[^。！？]{0,40}|CHAPTER\s+\d+[^。！？]{0,40})\s*$/;

async function extractText(buffer) {
  // pdf-parse v2 (class API) / v1 (function API) 兼容处理
  const mod = require('pdf-parse');
  const PDFParse = mod.PDFParse || mod.pdf || mod.default || mod;
  if (typeof PDFParse === 'function' && PDFParse.prototype && PDFParse.prototype.getText) {
    const parser = new PDFParse({ data: buffer });
    await parser.load();
    const result = await parser.getText();
    await parser.destroy();
    return result.text || '';
  }
  const result = await PDFParse(buffer);
  return result.text || '';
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

async function parsePdf(buffer) {
  const text = await extractText(buffer);
  return splitChapters(text);
}

module.exports = { parsePdf };
