const { blocksToText, blocksToParagraphs } = require('./html-blocks');

/**
 * 块数组 → 章节（sections）
 * ---------------------------------------------------------------------------
 * 一章 = 一个进度单元 = 一个目录项。切分规则：
 *   1. 以文档里最浅的标题层级作为章节边界（只有 h1 就按 h1，只有 h2 就按 h2）；
 *   2. 第一个标题之前的零散块，内容够多就单独成「前言」，否则并进第一章；
 *   3. 完全没有标题：按 ~3000 字在块边界切，避免整本塞进一节。
 * 章节标题本身从正文块里移除（阅读端会单独渲染章名）。
 */

const PREFACE_MIN_CHARS = 200;
const CHUNK_CHARS = 3000;

function textLen(blocks) {
  return blocksToText(blocks).length;
}

function makeSection(title, blocks, index) {
  const clean = blocks.filter(Boolean);
  return {
    title: title || `第 ${index + 1} 节`,
    blocks: clean,
    text: blocksToText(clean),
    body: blocksToParagraphs(clean),
  };
}

function shallowestHeading(blocks) {
  let level = 0;
  for (const b of blocks) {
    if (b.t !== 'h') continue;
    const lv = Number(b.level) || 2;
    if (!level || lv < level) level = lv;
  }
  return level;
}

function chunkBlocks(blocks, size = CHUNK_CHARS) {
  const out = [];
  let cur = [];
  let len = 0;
  for (const b of blocks) {
    const add = textLen([b]);
    cur.push(b);
    len += add;
    if (len >= size) {
      out.push(cur);
      cur = [];
      len = 0;
    }
  }
  if (cur.length) out.push(cur);
  return out.filter(c => c.length);
}

/**
 * @param {Array} blocks 完整块数组
 * @param {{splitLevel?: number, fallbackTitle?: string}} opts
 */
function splitIntoSections(blocks, opts = {}) {
  const all = (blocks || []).filter(Boolean);
  if (!all.length) return [];

  const splitLevel = opts.splitLevel || shallowestHeading(all);

  // 没有任何标题：按字数切块
  if (!splitLevel) {
    return chunkBlocks(all).map((chunk, i) => makeSection(opts.fallbackTitle && i === 0
      ? opts.fallbackTitle
      : `第 ${i + 1} 节`, chunk, i));
  }

  const groups = [];
  let cur = null;
  const lead = [];

  for (const b of all) {
    if (b.t === 'h' && (Number(b.level) || 2) <= splitLevel) {
      if (cur) groups.push(cur);
      cur = { title: b.text || '', blocks: [] };
    } else if (cur) {
      cur.blocks.push(b);
    } else {
      lead.push(b);
    }
  }
  if (cur) groups.push(cur);

  // 标题前的零散内容：够多就单列「前言」，否则塞进第一章开头
  if (lead.length) {
    if (textLen(lead) >= PREFACE_MIN_CHARS) {
      groups.unshift({ title: '前言', blocks: lead });
    } else if (groups.length) {
      groups[0].blocks = [...lead, ...groups[0].blocks];
    } else {
      groups.push({ title: opts.fallbackTitle || '正文', blocks: lead });
    }
  }

  if (!groups.length) {
    return chunkBlocks(all).map((chunk, i) => makeSection(`第 ${i + 1} 节`, chunk, i));
  }

  return groups.map((g, i) => makeSection(g.title, g.blocks, i));
}

// 章节 → 目录（一章一项；后续要做二级目录时在这里挂 level）
function sectionsToToc(sections) {
  return (sections || []).map((s, i) => ({ label: s.title || `第 ${i + 1} 节`, chapterIndex: i }));
}

module.exports = { splitIntoSections, sectionsToToc, chunkBlocks };
