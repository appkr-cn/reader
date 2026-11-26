const { layoutChapter } = require('./layout');

const DOT_LINE = /^(.*?)[.．·…]{3,}\s*(.*)$/;

function cleanTocLine(line) {
  const m = line.match(DOT_LINE);
  if (!m) return null;
  const tail = (m[2] || '').trim();
  // 索引特征：点线后跟多个逗号分隔页码（如"二间 ··· 46, 49, 76"）→ 不是目录
  if ((tail.match(/\d+/g) || []).length > 1) return null;
  let t = m[1].trim();
  t = t.replace(/^[（(]?\d+[)）]?\s*[、.．]?\s*/, '');
  t = t.replace(/[.．·…\s]+$/, '');
  t = t.replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > 30) return null;
  // 完整句子不是目录项
  if (/[。，；：！？,;:!?]$/.test(t)) return null;
  if (/目\s*录|目次|CONTENTS|contents/i.test(t)) return null;
  if (/^[-—\d\s]+$/.test(t)) return null;
  return t;
}

// 从书的前部找最像目录的一页
function detectRealToc(chapters) {
  let best = null;
  const limit = Math.min(chapters.length, Math.ceil(chapters.length * 0.35) + 2);
  for (let i = 0; i < limit; i++) {
    const lines = (chapters[i].text || '').split('\n');
    const seen = new Set();
    const items = [];
    for (const line of lines) {
      const t = cleanTocLine(line);
      if (t && !seen.has(t)) { seen.add(t); items.push(t); }
    }
    if (items.length >= 5 && (!best || items.length > best.items.length)) {
      best = { index: i, items };
    }
  }
  if (!best) return null;
  // 排除索引：绝大多数项短于 4 字且项数很多
  const shortCount = best.items.filter(t => t.replace(/[^\u4e00-\u9fa5a-zA-Z]/g, '').length <= 3).length;
  if (best.items.length > 40 && shortCount / best.items.length > 0.55) return null;
  return best;
}

function norm(s) { return String(s).replace(/\s/g, ''); }

// 目录项映射到章节：文本匹配优先，否则按目录序号比例定位
function mapToChapters(items, chapters, tocChapterIndex = -1) {
  const heads = chapters.map(c => norm(layoutChapter(c).title));
  // 目录页与紧邻页的文本含全部目录项，必须排除，否则全部误命中目录页
  const skip = new Set([tocChapterIndex, tocChapterIndex + 1, tocChapterIndex - 1]);
  const bodies = chapters.map((c, i) => skip.has(i) ? '' : norm(c.text || ''));
  return items.map((label, i) => {
    // 目录项与章节同为有序列表，比例定位是主轴，保证均匀分布
    const ratio = Math.round(i / Math.max(1, items.length - 1) * (chapters.length - 1));
    const key = norm(label);
    let idx = ratio;
    if (key.length >= 4) {
      let hit = heads.findIndex((h, ci) => !skip.has(ci) && h.length >= 3 && (h.includes(key) || key.includes(h)));
      if (hit < 0) hit = bodies.findIndex(b => b.includes(key));
      // 文本匹配只在比例附近可信，避免误命中导致顺序错乱
      if (hit >= 0 && Math.abs(hit - ratio) <= 2) idx = hit;
    }
    return { label, chapterIndex: Math.max(0, Math.min(chapters.length - 1, idx)) };
  });
}

function isGenericTitle(t) {
  return !t || /^第\s*\d+\s*[章节]$/.test(t) || /^[\d\s/of\-—]+$/.test(t) || /^\d+\s*\/\s*\d+$/.test(t);
}

// 从正文首段取一个短句当目录标签（无真实目录且标题是页码时用）
function labelFromBody(chapter) {
  const body = chapter.body?.length ? chapter.body.join(' ') : (chapter.text || '');
  const first = String(body).split(/[。！？!?\n]/).find(s => s.trim().length >= 6) || '';
  let t = first.replace(/^[\s\d.,、\-—/of]+/, '').trim();
  if (t.length > 18) t = t.slice(0, 18) + '…';
  return t;
}

// 无真实目录：用各章标题（layout 后）作为目录；标题是页码时取正文短句
function fallbackToc(chapters) {
  const titles = chapters.map(c => (layoutChapter(c).title || '').trim());
  const genericCount = titles.filter(isGenericTitle).length;
  // 若所有标题都是页码/编号（无结构），才用正文短句兜底；否则跳过泛化标题
  const useBody = genericCount === chapters.length;
  const items = [];
  chapters.forEach((c, i) => {
    const title = titles[i];
    if (isGenericTitle(title) && !useBody) return;
    const label = isGenericTitle(title) ? labelFromBody(c) : title;
    if (!label) return;
    items.push({ label, chapterIndex: i });
  });
  return items;
}

// 生成目录：[{ label, chapterIndex }]
function buildToc(chapters) {
  if (!chapters || !chapters.length) return [];
  const real = detectRealToc(chapters);
  if (real) return mapToChapters(real.items, chapters, real.index);
  return fallbackToc(chapters);
}

module.exports = { buildToc, detectRealToc, cleanTocLine };
