const mammoth = require('mammoth');
const { readCoreMeta } = require('../office-meta');
const { convertHtml } = require('../html-blocks');
const { splitIntoSections, sectionsToToc } = require('../sections');

/**
 * DOCX → 块模型
 * ---------------------------------------------------------------------------
 * mammoth 出语义 HTML（标题/段落/列表/表格/图片保留，版式丢弃），
 * 再走统一的 HTML→块 转换器。
 *
 * 图片：mammoth 的 convertImage 会把图片读成 Buffer，我们直接落到
 * `data/cache/<bookId>/img/`（由调用方写盘），src 改写为 asset 路由。
 * 没有 bookId（脚本批量导入）时退回 data URL，保证内容不丢。
 *
 * 已知丢失：页眉页脚、文本框、浮动图形、域代码（TOC 域）、复杂分栏。
 */

const IMAGE_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
  'image/svg+xml': 'svg',
};

const STYLE_MAP = [
  "p[style-name='标题 1'] => h1:fresh",
  "p[style-name='标题 2'] => h2:fresh",
  "p[style-name='标题 3'] => h3:fresh",
  "p[style-name='标题 4'] => h4:fresh",
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='章节标题'] => h1:fresh",
  "p[style-name='List Bullet'] => ul > li:fresh",
  "p[style-name='List Number'] => ol > li:fresh",
  "p[style-name='List Paragraph'] => ul > li:fresh",
];

async function parseDocx(buffer, ctx = {}) {
  const assets = [];
  let seq = 0;

  const convertImage = mammoth.images.imgElement(async (image) => {
    const contentType = image.contentType || 'image/png';
    const ext = IMAGE_EXT[contentType] || 'png';
    seq += 1;
    const rel = `img/docx-${String(seq).padStart(3, '0')}.${ext}`;

    if (ctx.writeAsset) {
      const data = await image.read();
      const src = ctx.writeAsset(rel, data, contentType);
      return { src };
    }

    // 没有落盘上下文：内联 data URL，至少保证图片可见
    const data = await image.read();
    return { src: `data:${contentType};base64,${data.toString('base64')}` };
  });

  const result = await mammoth.convertToHtml({ buffer }, {
    convertImage,
    styleMap: STYLE_MAP,
  });

  const blocks = convertHtml(result.value || '', { resolveSrc: ctx.resolveSrc });
  if (!blocks.length) {
    const err = new Error('Word 文档里没有可提取的正文内容。');
    err.code = 'empty';
    throw err;
  }

  const sections = splitIntoSections(blocks, { fallbackTitle: ctx.title });
  return {
    sections,
    toc: sectionsToToc(sections),
    assets,
    metadata: await readCoreMeta(buffer),
    meta: { format: 'docx', warnings: (result.messages || []).length },
  };
}

module.exports = { parseDocx };
