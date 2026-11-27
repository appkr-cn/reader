const fs = require('fs');
const path = require('path');
const { renderToHtml, BASE_CSS } = require('@meshesha/pptxjs');
const { readCoreMeta } = require('../office-meta');

/**
 * PPTX → 幻灯片（导入时预渲染）
 * ---------------------------------------------------------------------------
 * 为什么在导入时渲染：一次解析、无数次阅读。客户端不必背 PPTXjs 的解析器、
 * 字体测量与 zip 解包，失败也能在导入阶段立刻暴露成一条明确报错。
 *
 * 产物：`data/cache/<bookId>/slides.json`
 *   { width, height, css, slides: [{ index, title, html, notes, hidden }] }
 * 其中 css 已合并「库的基础样式 + 本次渲染生成的类样式 + 静态样式表」，
 * 客户端注入一次即可；html 必须在 `.pptxjs` 容器内渲染，否则定位规则不生效。
 *
 * 已知局限：图表按 SVG 近似、SmartArt/艺术字、嵌入字体、动画与切换不还原。
 */

let cachedLibCss = null;

function readLibCss() {
  if (cachedLibCss != null) return cachedLibCss;
  try {
    // require.resolve('@meshesha/pptxjs') → dist/pptxjs.cjs，同目录下有 pptxjs.css
    const dist = path.dirname(require.resolve('@meshesha/pptxjs'));
    cachedLibCss = fs.readFileSync(path.join(dist, 'pptxjs.css'), 'utf8');
  } catch {
    cachedLibCss = '';
  }
  return cachedLibCss;
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function clip(s) {
  const t = String(s || '').trim();
  return t.length > 30 ? `${t.slice(0, 30)}…` : t;
}

// 幻灯片标题：PPTXjs 把每个文本段落渲染成 <span class='text-block' style='font-size:NNpx'>，
// 取字号最大的那一段——PowerPoint 里标题占位符就是全页最大的字。
// 直接取整页文本会把要点一起拼进目录。
function slideTitle(html, index) {
  const src = String(html || '');
  let best = null;
  const re = /<span([^>]*)>([\s\S]*?)<\/span>/g;
  let m;
  while ((m = re.exec(src))) {
    const attrs = m[1] || '';
    if (!/text-block/.test(attrs)) continue;
    const size = Number((attrs.match(/font-size:\s*([\d.]+)px/) || [])[1]) || 0;
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (!best || size > best.size) best = { size, text };
  }
  if (best) return clip(best.text);

  const all = decodeEntities(src.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return clip(all) || `第 ${index + 1} 页`;
}

async function parsePptx(buffer, ctx = {}) {
  let rendered;
  try {
    rendered = await renderToHtml(buffer, { skipHiddenSlides: false });
  } catch (err) {
    const e = new Error(`PowerPoint 解析失败：${err.message || '文件结构异常'}`);
    e.code = 'broken';
    throw e;
  }

  const slides = (rendered.slides || []).map((s, i) => ({
    index: i,
    title: slideTitle(s.html, i),
    html: s.html || '',
    notes: s.notes || '',
    hidden: !!s.hidden,
    error: s.error ? String(s.error.message || s.error) : null,
  }));

  if (!slides.length) {
    const err = new Error('演示文稿里没有幻灯片。');
    err.code = 'empty';
    throw err;
  }

  const css = [BASE_CSS, rendered.css || '', readLibCss()].filter(Boolean).join('\n');
  const payload = {
    width: Math.round(rendered.width) || 1280,
    height: Math.round(rendered.height) || 720,
    css,
    slides,
  };

  const json = JSON.stringify(payload);
  const slidesUrl = ctx.writeAsset
    ? ctx.writeAsset('slides.json', Buffer.from(json, 'utf8'), 'application/json')
    : `data:application/json;base64,${Buffer.from(json).toString('base64')}`;

  // 一章 = 一页幻灯片：进度、目录、翻页全部复用现有机制
  const sections = slides.map((s, i) => ({
    title: s.title || `第 ${i + 1} 页`,
    text: s.title,
    body: [],
    blocks: [],
  }));

  return {
    sections,
    toc: slides.map((s, i) => ({ label: s.title || `第 ${i + 1} 页`, chapterIndex: i })),
    metadata: await readCoreMeta(buffer),
    meta: {
      format: 'pptx',
      rendition: 'slides',
      layout: { width: payload.width, height: payload.height },
      slideCount: slides.length,
      slides: slidesUrl,
    },
  };
}

module.exports = { parsePptx };
