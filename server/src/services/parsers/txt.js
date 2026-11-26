const CHAPTER_RE = /^\s*(第\s*[零一二三四五六七八九十百千万\d]+\s*[章节回部篇卷集][^。！？]{0,24}|Chapter\s+\d+[^。！？]{0,40}|CHAPTER\s+\d+[^。！？]{0,40}|[一二三四五六七八九十]+[、.][^。！？]{0,24})\s*$/;

function cleanLine(line) {
  return line.replace(/\u3000/g, '  ').trim();
}

function splitByChapters(raw) {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const chapters = [];
  let current = null;

  for (const line of lines) {
    const trimmed = cleanLine(line);
    if (CHAPTER_RE.test(trimmed) && trimmed.length <= 30) {
      if (current) chapters.push(current);
      current = { title: trimmed, lines: [] };
    } else if (current) {
      if (trimmed) current.lines.push(trimmed);
    }
  }
  if (current) chapters.push(current);

  if (!chapters.length) {
    const text = lines.map(cleanLine).filter(Boolean).join('\n');
    return chunkFallback(text);
  }
  return chapters.map((c, i) => ({
    title: c.title || `第 ${i + 1} 节`,
    text: c.lines.join('\n\n'),
  }));
}

function chunkFallback(text) {
  const size = 2500;
  const result = [];
  for (let i = 0, n = 1; i < text.length; i += size, n++) {
    result.push({ title: `第 ${n} 节`, text: text.slice(i, i + size) });
  }
  return result.length ? result : [{ title: '正文', text: '' }];
}

function parseTxt(buffer) {
  let raw = buffer.toString('utf8');
  if (raw.includes('\uFFFD')) {
    try {
      // eslint-disable-next-line global-require
      raw = require('iconv-lite').decode(buffer, 'gbk');
    } catch (_) {
      // iconv-lite optional; keep utf8 result
    }
  }
  return splitByChapters(raw);
}

module.exports = { parseTxt };
