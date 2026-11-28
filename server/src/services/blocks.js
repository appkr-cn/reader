const sanitizeHtml = require('sanitize-html');

/**
 * 块模型（chapters.blocks）
 * ---------------------------------------------------------------------------
 * 章节正文统一成 [{ t, ... }] 的块数组，前端按类型渲染：
 *
 *   { t: 'h', level, text }              标题
 *   { t: 'p', text | html }              段落（html 只存消毒过的内联片段）
 *   { t: 'img', src, alt, w, h }         图片（src 指向 /api/books/<id>/asset/…）
 *   { t: 'quote', html }                 引用
 *   { t: 'list', ordered, items[] }      列表
 *   { t: 'code', text }                  代码块
 *   { t: 'table', html }                 表格（消毒后的 table 片段）
 *   { t: 'hr' }                          分隔线
 *
 * TXT 只产出 h + p；EPUB / DOCX / MD / PPTX 由 html-blocks 产出 img / table / list / quote 等，
 * 前端按类型分别渲染。没有 blocks 的旧章节继续按 body / text 渲染，向后兼容。
 */

const PUNCT = /[。！？!?；;，,、：:]/;

// 与旧 ArticleBody 的「短行且无句读」判定保持一致，保证升级前后观感不变
function looksLikeSubhead(text) {
  return !!text && text.length <= 32 && !PUNCT.test(text);
}

const INLINE_TAGS = ['em', 'strong', 'b', 'i', 'u', 's', 'sub', 'sup', 'code', 'span', 'a', 'br'];
const TABLE_TAGS = ['table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col'];

const INLINE_OPTIONS = {
  allowedTags: INLINE_TAGS,
  allowedAttributes: { a: ['href', 'title'], span: ['class'], code: ['class'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  disallowedTagsMode: 'discard',
};

const BLOCK_OPTIONS = {
  allowedTags: [...INLINE_TAGS, ...TABLE_TAGS],
  allowedAttributes: {
    ...INLINE_OPTIONS.allowedAttributes,
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
    col: ['span'],
  },
  allowedSchemes: INLINE_OPTIONS.allowedSchemes,
  disallowedTagsMode: 'discard',
};

// 消毒在内联片段层做完，前端就能安全地用 v-html 渲染
function cleanInline(html) {
  const out = sanitizeHtml(String(html == null ? '' : html), INLINE_OPTIONS).trim();
  return out;
}

function cleanBlockHtml(html) {
  return sanitizeHtml(String(html == null ? '' : html), BLOCK_OPTIONS).trim();
}

function paragraphBlock(text) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return null;
  return looksLikeSubhead(t) ? { t: 'h', level: 2, text: t } : { t: 'p', text: t };
}

// 纯文本段落数组 → 块数组（TXT / 文字层 PDF）
function blocksFromBody(body) {
  return (body || []).map(paragraphBlock).filter(Boolean);
}

// 读库时兜底：坏 JSON 当没有，交给旧渲染路径
function parseBlocks(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

module.exports = {
  blocksFromBody,
  cleanInline,
  cleanBlockHtml,
  parseBlocks,
};
