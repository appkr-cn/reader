const MarkdownIt = require('markdown-it');
const { convertHtml } = require('../html-blocks');
const { splitIntoSections, sectionsToToc } = require('../sections');

/**
 * Markdown → 块模型
 * ---------------------------------------------------------------------------
 * 以前是把标记全剥掉再按空行分段（代码块、列表、图片、表格全丢）。
 * 现在交给 markdown-it 出标准 HTML，再走统一的 HTML→块 转换器：
 * 标题保留层级、列表保留结构、代码块保留原文、表格保留。
 *
 * 图片：`![](http…)` 与 `data:` 保留；相对路径指向的本地图片在单文件上传里
 * 无法读取（没有同目录文件），直接丢弃，避免前端出现坏图。
 */

const md = new MarkdownIt({ html: false, linkify: true, breaks: false, typographer: false });

const EXTERNAL_SRC = /^(https?:|data:)/i;

function parseMarkdown(text, ctx = {}) {
  const source = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const html = md.render(source);
  const blocks = convertHtml(html, {
    resolveSrc: (src) => (EXTERNAL_SRC.test(src) ? src : null),
  });

  if (!blocks.length) {
    const err = new Error('Markdown 文件里没有可阅读的正文。');
    err.code = 'empty';
    throw err;
  }

  const sections = splitIntoSections(blocks, { fallbackTitle: ctx.title });
  return {
    sections,
    toc: sectionsToToc(sections),
    meta: { format: 'md' },
  };
}

module.exports = { parseMarkdown };
