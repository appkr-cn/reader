/**
 * PDF → 固定版式骨架
 * ---------------------------------------------------------------------------
 * PDF 是固定版式文档，V1 按「每页可读字符数」把有文字层的 PDF 抽文本重排，
 * 结果带书签的精排书丢了原版式、长文里大量行被噪音过滤误删。
 * V2 统一：所有 PDF 都按源页渲染（fixed），服务端只负责建骨架：
 *   - 页数 / Info 字典 / 书签大纲来自 pdf-parse v2（底层同样用 pdf.js）
 *   - 首页文字仅用于书名、作者识别，不再抽整本文字
 *   - 一源页 = 一章节，章节索引即页码，前端 pdf.js 直接渲染原文件
 *
 * 已知限制：不叠加文本层（页内文字暂不可选中）、不渲染表单/注释/XFA。
 * 方案文档：docs/pdf-rendering.md
 */

// 无书签时目录按每 10 页一组
const PAGE_GROUP = 10;

function getPdfApi() {
  const mod = require('pdf-parse');
  return mod.PDFParse || mod.pdf || mod.default || mod;
}

// 首页前若干非空行：只用于识别「作者：X」这类明确标注
function headText(text, n) {
  return String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean)
    .slice(0, n)
    .join('\n');
}

function pageGroupToc(pageCount) {
  const toc = [];
  for (let start = 0; start < pageCount; start += PAGE_GROUP) {
    const end = Math.min(start + PAGE_GROUP, pageCount);
    toc.push({ label: `第 ${start + 1}–${end} 页`, chapterIndex: start });
  }
  return toc;
}

/**
 * 把 pdf-parse 的书签节点解析成 { label, chapterIndex, page }。
 * dest[0] 是 PDF 对象引用，用底层 pdf.js 文档的 getPageIndex 换成 0-based 页码。
 * 同一页的多条书签只保留第一条，避免目录里出现重复项；嵌套 items 递归展开。
 */
async function resolveOutline(doc, nodes, pageCount) {
  const out = [];
  const seen = new Set();
  async function walk(list) {
    for (const node of Array.isArray(list) ? list : []) {
      const title = String(node?.title || '').trim();
      if (title) {
        let page = -1;
        try {
          const dest = node.dest;
          const ref = Array.isArray(dest) ? dest[0] : null;
          if (ref && typeof ref === 'object' && typeof doc?.getPageIndex === 'function') {
            page = await doc.getPageIndex(ref);
          }
        } catch { /* 命名目标 / 远程动作无法定位，跳过 */ }
        if (Number.isInteger(page) && page >= 0 && page < pageCount && !seen.has(page)) {
          seen.add(page);
          out.push({ label: title, chapterIndex: page, page: page + 1 });
        }
      }
      if (Array.isArray(node?.items) && node.items.length) await walk(node.items);
    }
  }
  await walk(nodes);
  // 大纲按页码单调不减是常态；异常乱序时按页排序，保证点击跳转直觉一致
  out.sort((a, b) => a.chapterIndex - b.chapterIndex);
  return out;
}

/**
 * 读取 PDF 的页数、内嵌信息、书签与首页文字。
 * headOnly 保留给「重新识别书名」调用；两者都只读首页，不再抽整本。
 */
async function extract(buffer, { headOnly = false } = {}) {
  const PDFParse = getPdfApi();
  if (typeof PDFParse === 'function' && PDFParse.prototype && PDFParse.prototype.getText) {
    const parser = new PDFParse({ data: buffer });
    await parser.load();
    let infoResult = null;
    try {
      infoResult = await parser.getInfo({ parsePageInfo: false });
    } catch { infoResult = null; }

    // 只取首页文字做元数据识别；整本文字不再参与渲染，避免大 PDF 白抽一遍
    const textResult = await parser.getText({ first: 1 });
    const text = textResult?.text || '';
    let pageCount = Number(infoResult?.total) || 0;
    if (!pageCount) pageCount = Number(textResult?.total) || textResult?.pages?.length || 0;
    const outline = await resolveOutline(parser.doc, infoResult?.outline, pageCount);
    await parser.destroy();
    return {
      text,
      pageCount,
      info: infoResult?.info || null,
      firstPageText: headText(text, 14),
      outline,
    };
  }

  // pdf-parse v1 兼容路径：没有 getInfo，退回旧函数式 API
  const result = await PDFParse(buffer);
  const pageCount = result.numpages || 0;
  return {
    text: result.text || '',
    pageCount,
    info: result.info || null,
    firstPageText: headText(result.text || '', 14),
    outline: [],
  };
}

// 一源页一节：章节索引与 PdfPagePane 的 page 严格一一对应
function buildFixedBook(pageCount, outline) {
  const chapters = Array.from({ length: pageCount }, (_, i) => ({
    title: `第 ${i + 1} 页`,
    text: '',
    body: [`第 ${i + 1} 页（原页）`],
    notes: [],
    blocks: [],
  }));
  // 只有 1–2 条书签（常见于「书名页」这类单条封面书签）不足以当目录，
  // 仍按页段生成，避免目录里只剩一条无用项
  const hasOutline = outline.length >= 3;
  return {
    chapters,
    toc: hasOutline
      ? outline.map(o => ({ label: o.label, chapterIndex: o.chapterIndex, page: o.page }))
      : pageGroupToc(pageCount),
    sourceType: 'pdf',
    tocSource: hasOutline ? 'outline' : 'pages',
    pageCount,
  };
}

async function parsePdf(buffer) {
  const { pageCount, info, firstPageText, outline } = await extract(buffer);
  if (!pageCount) throw Object.assign(new Error('无法读取 PDF 页数'), { code: 'empty' });
  const fixed = buildFixedBook(pageCount, outline);
  return {
    ...fixed,
    meta: {
      format: 'pdf',
      rendition: 'fixed',
      pageCount,
      tocSource: fixed.tocSource,
      outlineCount: outline.length,
    },
    info,
    firstPageText,
  };
}

// 兼容旧导出：分类相关的工具已不再参与导入，保留给脚本/测试避免 require 报错
function readableCount(text) {
  return (String(text || '').replace(/\s/g, '').match(/[\u4e00-\u9fa5A-Za-z]/g) || []).length;
}
function classify(text, pageCount) {
  const readable = readableCount(text);
  const perPage = pageCount ? readable / pageCount : readable;
  return { kind: perPage < MIN_CHARS_PER_PAGE ? 'image' : 'text', readable, pageCount, charsPerPage: Math.round(perPage) };
}
function splitChapters(text) {
  return [{ title: '正文', text: String(text || '') }];
}

const MIN_CHARS_PER_PAGE = 30;

module.exports = {
  parsePdf, extract, buildFixedBook, pageGroupToc, headText,
  classify, readableCount, splitChapters, MIN_CHARS_PER_PAGE,
};
