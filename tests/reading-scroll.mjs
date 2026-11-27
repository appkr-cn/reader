// 专项回归：翻页 / 换章后视角回到页首
// 对应反馈：「点击文章阅读时，切换下一页，视角总是在页尾位置，要手动滑动上翻到页面顶部，
//            我想每一次都刷新停留在页面顶部」。
//
// 根因：阅读区的滚动容器是复用的 DOM，换章 / 换页只替换里面的内容，scrollTop 不会重置。
//   - 连续滚动模式：章节已缓存时内容不塌陷，浏览器没机会把 scrollTop 夹回 0，
//     跳回读过的章节会从页尾开始（实测残留 13427px）。
//   - 图片型 PDF：canvas 重绘但 .pdf-stage 的 scrollTop 保留（实测残留 815px）。
// 契约：任何翻页 / 换章 / 版式切换后滚动位置都是 0；缩放、适应模式、resize 不重置，
//       不打断正在阅读的位置。
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PDF = 'D:/下载/抖音收藏/围炉夜话-分段-配释文.pdf';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function importTxt(title) {
  const para = '这是一段用于验证阅读区滚动位置的正文段落，包含足够的中文文字以便让连续滚动模式产生明显的滚动条，从而观察翻页之后视角是否仍然停留在上一页的尾部。书中记载，山有木兮木有枝，心悦君兮君不知；读至此处的读者往往已经滚动了很长一段距离，此时若切换到下一页而滚动位置没有被重置，就会看到新内容的末尾而不是开头。';
  const body = Array.from({ length: 80 }, (_, i) => `第 ${i + 1} 段 ${para}`).join('\n\n');
  const text = `第一章 起\n${body}\n\n第二章 收\n${body}\n`;
  const form = new FormData();
  form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
  form.append('title', title);
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`TXT 导入失败：${r.status} ${await r.text()}`);
}

async function importPdf() {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(PDF)], { type: 'application/pdf' }), '围炉夜话-分段-配释文.pdf');
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`PDF 导入失败：${r.status} ${await r.text()}`);
}

const resetSettings = () => fetch(`${API}/settings`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ flow: 'paginated', doublePage: false, tocOpen: true }),
});

async function toShelf(page) {
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
}
async function scrollToBottom(page, sel) {
  await page.evaluate(sel => { const el = document.querySelector(sel); el.scrollTop = el.scrollHeight; }, sel);
  await page.waitForTimeout(220);
  return page.evaluate(sel => Math.round(document.querySelector(sel).scrollTop), sel);
}
const textState = page => page.evaluate(() => {
  const el = document.querySelector('.surface-scroll');
  return {
    top: Math.round(el?.scrollTop ?? -1),
    sh: el?.scrollHeight ?? 0,
    ch: el?.clientHeight ?? 0,
    chapter: document.querySelector('.chapter-title')?.textContent.trim() || '',
    indicator: document.querySelector('.page-indicator')?.textContent.trim() || '',
    cls: el?.className || '',
  };
});
const pdfState = page => page.evaluate(() => {
  const el = document.querySelector('.pdf-stage');
  return {
    top: Math.round(el?.scrollTop ?? -1),
    left: Math.round(el?.scrollLeft ?? -1),
    sh: el?.scrollHeight ?? 0,
    ch: el?.clientHeight ?? 0,
    indicator: document.querySelector('.page-indicator')?.textContent.trim() || '',
  };
});

async function main() {
  if (!fs.existsSync(PDF)) throw new Error(`缺少 PDF 样本：${PDF}`);
  const books0 = await (await fetch(`${API}/books`)).json();
  for (const b of books0) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  await resetSettings();
  await importTxt('滚动位置长文');
  await importPdf();
  const seeded = await (await fetch(`${API}/books`)).json();
  check('① 样本书就绪（长文 + PDF）', seeded.length === 2, String(seeded.length));

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });
  await toShelf(page);

  // ---------- A. 连续滚动模式 ----------
  await page.locator('.cover-card', { hasText: '滚动位置长文' }).first().click();
  await page.waitForSelector('.article-text', { timeout: 8000 });
  await page.locator('.topbar .seg button', { hasText: '滚动' }).click();
  await page.waitForTimeout(600);
  let a = await textState(page);
  check('② 滚动模式生效且内容确实超出一屏', a.cls.includes('flow-scrolled') && a.sh > a.ch * 2,
    `sh=${a.sh} ch=${a.ch}`);
  check('③ 首次打开视角在页首', a.top === 0 && a.chapter.includes('第一章'), JSON.stringify(a));

  const bottomA = await scrollToBottom(page, '.surface-scroll');
  check('④ 能手动滚到页尾', bottomA > 1000, String(bottomA));

  await page.locator('.nav-btn.ghost', { hasText: '下一章' }).click();
  await page.waitForTimeout(700);
  a = await textState(page);
  check('⑤ 点「下一章」后视角回到页首', a.top === 0 && a.chapter.includes('第二章'), JSON.stringify(a));

  // 核心：跳回已缓存章节时 DOM 不塌陷，修复前 scrollTop 会原样继承
  const bottomB = await scrollToBottom(page, '.surface-scroll');
  await page.locator('.toc-item').first().click();
  await page.waitForTimeout(700);
  a = await textState(page);
  check('⑥ 目录跳回已缓存章节，视角不留在页尾', bottomB > 1000 && a.top === 0 && a.chapter.includes('第一章'),
    `滚到 ${bottomB} → 跳章后 ${a.top} / ${a.chapter}`);

  await scrollToBottom(page, '.surface-scroll');
  await page.locator('.toc-item').nth(1).click();
  await page.waitForTimeout(700);
  a = await textState(page);
  check('⑦ 目录跳到另一已缓存章节同样回页首', a.top === 0 && a.chapter.includes('第二章'), JSON.stringify(a));

  await scrollToBottom(page, '.surface-scroll');
  await page.locator('.nav-btn.ghost', { hasText: '上一章' }).click();
  await page.waitForTimeout(700);
  a = await textState(page);
  check('⑧ 点「上一章」后视角回到页首', a.top === 0 && a.chapter.includes('第一章'), JSON.stringify(a));

  await scrollToBottom(page, '.surface-scroll');
  await page.locator('.topbar .seg button', { hasText: '分页' }).click();
  await page.waitForTimeout(700);
  a = await textState(page);
  check('⑨ 切回分页版式也回到页首', a.top === 0 && a.cls.includes('flow-paginated'), JSON.stringify(a));

  const pageBefore = a.indicator;
  await page.locator('.nav-btn', { hasText: '下一页' }).click();
  await page.waitForTimeout(600);
  a = await textState(page);
  check('⑩ 分页模式「下一页」页码推进且视角在页首',
    a.indicator !== pageBefore && a.top === 0, `${pageBefore} → ${a.indicator} top=${a.top}`);

  await page.locator('.topbar .seg button', { hasText: '滚动' }).click();
  await page.waitForTimeout(600);
  check('⑪ 再切回滚动模式仍在页首', (await textState(page)).top === 0);

  // flow 是全局持久化设置，PDF 的「下一页」按钮受 flow !== 'scrolled' 控制；
  // 回到分页再离开，保证下一段能拿到翻页按钮，也顺带验证来回切换不残留位置。
  await page.locator('.topbar .seg button', { hasText: '分页' }).click();
  await page.waitForTimeout(600);
  check('⑪b 切回分页后仍在页首', (await textState(page)).top === 0);

  // ---------- B. 图片型 PDF ----------
  await page.locator('.topbar .tb.back').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  await toShelf(page);
  await page.locator('.cover-card', { hasText: '围炉夜话' }).first().click();
  await page.waitForSelector('canvas.pdf-canvas', { timeout: 10000 });
  await page.waitForTimeout(900);
  let p = await pdfState(page);
  check('⑫ PDF 原页渲染且确实可滚动', p.sh > p.ch + 100 && p.indicator.includes('第 1 /'), JSON.stringify(p));

  const bottomP = await scrollToBottom(page, '.pdf-stage');
  check('⑬ PDF 能滚到页尾', bottomP > 100, String(bottomP));

  await page.locator('.nav-btn', { hasText: '下一页' }).click();
  await page.waitForTimeout(1200);
  p = await pdfState(page);
  check('⑭ PDF「下一页」后视角回到页首',
    p.top === 0 && p.left === 0 && p.indicator.includes('第 2 /'),
    `滚到 ${bottomP} → 翻页后 ${JSON.stringify(p)}`);

  await scrollToBottom(page, '.pdf-stage');
  await page.locator('.nav-btn', { hasText: '上一页' }).click();
  await page.waitForTimeout(1200);
  p = await pdfState(page);
  check('⑮ PDF「上一页」后同样回到页首',
    p.top === 0 && p.indicator.includes('第 1 /'), JSON.stringify(p));

  // 缩放不是翻页，不应把正在阅读的位置拉回顶部
  const midP = await page.evaluate(() => {
    const el = document.querySelector('.pdf-stage');
    el.scrollTop = Math.round(el.scrollHeight / 2);
    return Math.round(el.scrollTop);
  });
  await page.locator('.pdf-tools .tb.icon', { hasText: '＋' }).click();
  await page.waitForTimeout(900);
  p = await pdfState(page);
  check('⑯ 缩放不误重置阅读位置（只在换页时归零）', midP > 100 && p.top > 0,
    `缩放前 ${midP} → 缩放后 ${p.top}`);

  check('⑰ 全程无控制台错误', errors.length === 0, errors.slice(0, 4).join(' | '));

  await browser.close();
  // 版式设置是跨会话持久化的，复位以免影响后续回归
  await resetSettings();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
