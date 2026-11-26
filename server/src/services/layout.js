// 正文三段式重排：把解析出的章节文本整理为 { title, body, notes }。
// title 章节标题 / body 原文段落数组 / notes 释文数组（label + text）。
// 同时剥掉 PDF 常见的页眉页脚、页码、目录点线等噪音。

const NOTE_LABELS = new Set([
  '译文', '赏析', '注释', '注解', '释文', '今译', '讲评', '评点', '解读', '说明', '导读', '简析',
]);

function isNoise(line) {
  const s = line.trim();
  if (!s) return true;
  if (/^--\s*\d+\s+of\s*\d+\s*--$/i.test(s)) return true;
  if (/^经典文库开卷有益$/.test(s)) return true;
  if (/^围\s*炉\s*夜\s*话$/.test(s)) return true;
  if (/^[◆◇○●▪■]+(?:\s+[◆◇○●▪■\d]*)*$/.test(s)) return true;
  if (/^\d{1,4}$/.test(s)) return true;
  if (/^[目目]\s*$/.test(s)) return true;
  if (/[.·…]{4,}/.test(s)) return true;
  if (/（\s*\d+\s*\）\s*$/.test(s)) return true;
  if (/V\d+-\d+/.test(s)) return true;
  if (/^第\s*\d+\s*[章节]\s*$/.test(s) && s.length <= 8) return true;
  return false;
}

function cleanLines(text) {
  return (text || '').replace(/\r\n?/g, '\n').split('\n')
    .map(s => s.trim()).filter(Boolean).filter(s => !isNoise(s));
}

function looksLikeHeading(line) {
  // 小节标题：短、居中感强、不含任何句读标点（正文行通常带逗号）
  return line.length <= 30 && !/[。！？!?；;，,、：:]/.test(line) && !/[【】]/.test(line) && /\s/.test(line);
}

function mergeLines(lines) {
  const out = [];
  let buf = '';
  for (const line of lines) {
    if (!buf) {
      if (looksLikeHeading(line)) { out.push(line); continue; }
      buf = line;
    } else {
      buf += line;
    }
    if (/[。！？!?；;]$/.test(line) || buf.length >= 160) {
      out.push(buf);
      buf = '';
    }
  }
  if (buf) out.push(buf);
  return out;
}

function layoutChapter(chapter) {
  const lines = cleanLines(chapter.text);
  const bodyLines = [];
  const notes = [];
  let current = null;

  for (const line of lines) {
    const m = line.match(/^【([^】]{1,6})】\s*(.*)$/);
    if (m && NOTE_LABELS.has(m[1])) {
      current = { label: m[1], lines: [] };
      if (m[2]) current.lines.push(m[2]);
      notes.push(current);
    } else if (current) {
      if (looksLikeHeading(line)) { current = null; bodyLines.push(line); }
      else current.lines.push(line);
    } else {
      bodyLines.push(line);
    }
  }

  let body = mergeLines(bodyLines);
  const noteOut = notes.map(n => ({ label: n.label, text: mergeLines(n.lines).join('\n') })).filter(n => n.text);

  // 泛化标题（第 N 节 / 第 N 章）且正文含小节标题时，用首个小节标题作为本章标题
  let title = chapter.title || '正文';
  const generic = /^第\s*[零一二三四五六七八九十百千万\d]+\s*[章节]\s*$/.test(title);
  if (generic) {
    const firstHeading = body.findIndex(p => looksLikeHeading(p));
    if (firstHeading >= 0) {
      title = body[firstHeading];
      body = body.filter((_, i) => i !== firstHeading);
    }
  }

  return {
    title,
    body: body.length ? body : ['（本节无正文内容）'],
    notes: noteOut,
  };
}

module.exports = { layoutChapter };
