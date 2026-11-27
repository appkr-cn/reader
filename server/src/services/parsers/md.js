function stripMarkdown(line) {
  return line
    .replace(/^\s{0,3}#{1,6}\s*/, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`)/g, '')
    .replace(/^\s*>\s?/, '')
    .replace(/^\s*[-*+]\s+/, '')
    .trim();
}

// 编码归一由 services/text-decoder 负责，这里只处理已解码的文本
function parseMd(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const chapters = [];
  let current = null;
  let inCode = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) { inCode = !inCode; continue; }
    const heading = !inCode && /^\s{0,3}#{1,6}\s+/.test(line);
    if (heading) {
      if (current) chapters.push(current);
      current = { title: stripMarkdown(line) || '未命名章节', lines: [] };
    } else if (current) {
      const text = inCode ? line : stripMarkdown(line);
      if (text) current.lines.push(text);
    }
  }
  if (current) chapters.push(current);

  if (!chapters.length) {
    const text = lines.map(stripMarkdown).filter(Boolean).join('\n');
    return [{ title: '正文', text }];
  }
  return chapters.map((c, i) => ({
    title: c.title || `第 ${i + 1} 节`,
    text: c.lines.join('\n\n'),
  }));
}

module.exports = { parseMd };
