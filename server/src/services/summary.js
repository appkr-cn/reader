// 正文摘录：从各章正文中段取连续段落，拼成低对比度背景层的纯正文文字流。
// 不取章节标题、不取开头结尾（通常是目录/页眉页脚），只取真正的正文段落。

// 过滤明显不是正文的行：页码、"-- 1 of 75 --"、目录点线、纯数字/符号
function isBodyParagraph(line) {
  const s = line.trim();
  if (s.length < 12) return false;
  if (/^[零一二三四五六七八九十\d\s]+$/.test(s)) return false;
  if (/\.{4,}|·{4,}|…{3,}/.test(s)) return false;
  if (/\bof\s*\d+\b/i.test(s) || /^\s*[-–—]?\s*\d+\s*[-–—]?\s*$/.test(s)) return false;
  const chinese = (s.match(/[\u4e00-\u9fa5]/g) || []).length;
  if (chinese < 8) return false; // 正文以中文为主
  return true;
}

function paragraphsOf(chapter) {
  return (chapter.text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map(s => s.trim())
    .filter(isBodyParagraph);
}

function pickFromChapter(chapter) {
  const paras = paragraphsOf(chapter);
  if (!paras.length) return [];

  // 段落较多时跳过开头结尾（多为目录/序言/页脚），取中段连续 1-2 段
  let pool = paras;
  if (paras.length >= 5) {
    const start = Math.floor(paras.length * 0.25);
    const end = Math.max(start + 1, Math.ceil(paras.length * 0.85));
    pool = paras.slice(start, end);
  }
  const out = [];
  let acc = 0;
  for (const p of pool) {
    if (out.length >= 2) break;
    const piece = p.length > 260 ? p.slice(0, 260) : p;
    out.push(piece);
    acc += piece.length;
    if (acc >= 180) break;
  }
  return out;
}

function buildSummary(chapters) {
  if (!Array.isArray(chapters) || !chapters.length) return '';

  // 全书均匀采样，最多取 40 个章节，避免只来自开头几章
  const maxChapters = 40;
  const step = Math.max(1, Math.floor(chapters.length / maxChapters));
  const parts = [];
  let total = 0;
  const maxTotal = 4000; // 背景层不宜过长

  for (let i = 0; i < chapters.length && parts.length < 40; i += step) {
    for (const p of pickFromChapter(chapters[i])) {
      if (total + p.length > maxTotal) break;
      parts.push(p);
      total += p.length;
    }
    if (total >= maxTotal) break;
  }

  return parts.join('\n\n');
}

module.exports = { buildSummary };
