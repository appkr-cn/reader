const db = require('../db');

/**
 * 书本骨架（对齐 foliate-js 的 Book interface 思路）：
 * 导入时只保留原文件与结构描述，不把全文一次性塞给请求方。
 * 正文按 section 索引按需读取（已解析的章节表作为预构建缓存）。
 */
function buildSkeleton({ chapters, toc, sourceType, title, author, format, pageCount }) {
  const sections = chapters.map((c, i) => {
    const bodyLen = (c.body || []).join('').length;
    return {
      index: i,
      label: c.title || `第 ${i + 1} 节`,
      size: Math.max(1, (c.text || '').length || bodyLen),
    };
  });
  return {
    version: 1,
    rendition: sourceType === 'pdf-image' ? 'pre-paginated' : 'reflowable',
    metadata: {
      title: title || '',
      author: author || '',
      format: format || '',
      sourceType: sourceType || 'text',
      pageCount: pageCount || 0,
    },
    toc: toc || [],
    sections,
  };
}

function parseSkeleton(raw) {
  try {
    const s = JSON.parse(raw || '{}');
    return s && Array.isArray(s.sections) ? s : null;
  } catch {
    return null;
  }
}

// 按需读取单节正文：优先读章节缓存，缓存缺失时返回 null 由上层决定是否重解析
function loadSection(bookId, index) {
  const row = db.prepare(
    'SELECT chapter_index, title, text, body, notes FROM chapters WHERE book_id = ? AND chapter_index = ?'
  ).get(bookId, index);
  if (!row) return null;
  return {
    index: row.chapter_index,
    title: row.title,
    text: row.text,
    body: row.body ? row.body.split('\n\n') : [],
    notes: (() => { try { return JSON.parse(row.notes || '[]'); } catch { return []; } })(),
  };
}

module.exports = { buildSkeleton, parseSkeleton, loadSection };
