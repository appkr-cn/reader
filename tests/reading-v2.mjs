// V2 端到端：PDF 固定版式 + 书签大纲 + 中文 CMap 资源，以及新的正文文字搭配
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const BOOKMARK_PDF = 'D:/下载/抖音收藏/围炉夜话-分段-配释文.pdf';
// 这本用预定义 CJK CMap，缺 cMapUrl 时汉字整片不绘制（V1 的实际故障样本）
const CN_CMAP_PDF = 'D:/下载/抖音收藏/中国历代诗词 330 首.pdf';

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

async function upload(name, content, filename) {
  const form = new FormData();
  form.append('file', new Blob([content], { type: 'application/octet-stream' }), filename);
  const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}
const books = async () => (await (await fetch(`${API}/books`)).json());

async function main() {
  for (const b of await books()) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  // 版式设置也是跨会话持久化的，先复位到默认值
  await fetch(`${API}/settings`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fontFamily: 'serif', theme: 'eyeCare', fontSize: 18, lineHeight: 1.8 }),
  });

  const txt = await upload('txt',
    '第一章 文字搭配测试\n这是一段用于验证字族切换的正文，包含中文标点：，。！？与 English words 混排。\n\n第二章 结束\n第二段正文内容足够长，用来确认分页不会因字体切换而错乱。\n',
    '文字搭配测试.txt');
  check('TXT 样本导入成功', txt.res.status === 201, JSON.stringify(txt.data));
  const pdf = await upload('pdf', fs.readFileSync(BOOKMARK_PDF), '围炉夜话-分段-配释文.pdf');
  check('书签 PDF 样本导入成功', pdf.res.status === 201, JSON.stringify(pdf.data));
  const cn = await upload('pdf', fs.readFileSync(CN_CMAP_PDF), '中国历代诗词 330 首.pdf');
  check('中文 CMap PDF 样本导入成功', cn.res.status === 201, JSON.stringify(cn.data));

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const assetReqs = [];
  page.on('pageerror', e => errors.push('PAGE ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  page.on('request', r => {
    if (/\/pdfjs\/(cmaps|standard_fonts)\//.test(r.url())) assetReqs.push(r.url());
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('主页默认落在发现版面', await page.locator('.shelf-book').count() >= 1);
  const toShelf = async () => {
    await page.locator('.dock button', { hasText: '宫格' }).click();
    await page.waitForSelector('.cover-card', { timeout: 8000 });
  };
  await toShelf();

  // ---------- 文字搭配 ----------
  await page.locator('.cover-card', { hasText: '文字搭配测试' }).first().click();
  await page.waitForSelector('.article-text', { timeout: 8000 });
  check('默认字族为宋体', await page.evaluate(() => document.documentElement.dataset.font) === 'serif');
  const serifFamily = await page.locator('.article-text').evaluate(el => getComputedStyle(el).fontFamily);
  check('正文使用衬线字体链', /Georgia|Source Han Serif|Songti|SimSun|serif/i.test(serifFamily), serifFamily);
  const titleFamily = await page.locator('.chapter-title').evaluate(el => getComputedStyle(el).fontFamily);
  check('章标题使用无衬线链（与正文分层）', /PingFang|Microsoft YaHei|Segoe UI|sans-serif/i.test(titleFamily), titleFamily);
  check('正文行高来自设置', await page.locator('.article-text').evaluate(el =>
    Math.abs(parseFloat(getComputedStyle(el).lineHeight) / parseFloat(getComputedStyle(el).fontSize) - 1.8) < 0.05));

  await page.locator('.topbar .tb', { hasText: 'Aa' }).click();
  check('字体设置行存在', await page.locator('.layout-pop .font-seg button').count() === 3);
  await page.locator('.layout-pop .font-seg button', { hasText: '黑体' }).click();
  check('切到黑体后 data-font=sans', await page.evaluate(() => document.documentElement.dataset.font) === 'sans');
  const sansFamily = await page.locator('.article-text').evaluate(el => getComputedStyle(el).fontFamily);
  check('黑体字体链确实变化', sansFamily !== serifFamily, `${serifFamily} -> ${sansFamily}`);
  await page.locator('.layout-pop .font-seg button', { hasText: '楷体' }).click();
  check('切到楷体后 data-font=kai', await page.evaluate(() => document.documentElement.dataset.font) === 'kai');
  const kaiFamily = await page.locator('.article-text').evaluate(el => getComputedStyle(el).fontFamily);
  check('楷体字体链确实变化', kaiFamily !== sansFamily, kaiFamily);
  await page.locator('.layout-pop .font-seg button', { hasText: '宋体' }).click();
  const saved = await (await fetch(`${API}/settings`)).json();
  check('字族设置已持久化', saved.fontFamily === 'serif', String(saved.fontFamily));
  await page.locator('.layout-pop .pop-head button').click();

  // ---------- PDF 固定版式 ----------
  await page.locator('.topbar .tb.back').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  await toShelf();
  await page.locator('.cover-card', { hasText: '围炉夜话' }).first().click();
  await page.waitForSelector('.pdf-content', { timeout: 8000 });
  check('PDF 走固定页渲染而非重排正文', await page.locator('.surface-scroll').count() === 0);
  check('PDF 画布已渲染', await page.locator('canvas.pdf-canvas').evaluate(c => c.width > 100 && c.height > 100));
  check('无 PDF 渲染错误', await page.locator('.pdf-state.error').count() === 0,
    (await page.locator('.pdf-state').allTextContents()).join('|'));
  check('目录出现大纲/页面双视图', await page.locator('.toc-tabs button').count() === 2);
  check('默认落在大纲视图', await page.locator('.toc-tabs button.on').textContent() === '大纲');
  const outlineCount = await page.locator('.toc-list .toc-item').count();
  check('大纲列出原书书签', outlineCount > 100, String(outlineCount));
  check('大纲首项是原书章节名', (await page.locator('.toc-list .toc-item').first().textContent()).includes('书名页'));
  check('大纲项显示页码', await page.locator('.toc-list .toc-page').count() > 100);
  await page.locator('.toc-tabs button', { hasText: '页面' }).click();
  check('页面视图显示缩略图', await page.locator('.page-thumb').count() > 0);
  await page.locator('.toc-tabs button', { hasText: '大纲' }).click();
  await page.locator('.toc-list .toc-item').nth(4).click();
  await page.waitForTimeout(600);
  check('点大纲跳转对应源页', (await page.locator('.page-indicator').textContent()).includes('15'),
    await page.locator('.page-indicator').textContent());

  // PDF 字形不受字族切换影响
  await page.locator('.topbar .tb', { hasText: 'Aa' }).click();
  await page.locator('.layout-pop .font-seg button', { hasText: '黑体' }).click();
  check('切字体后 PDF 画布仍在', await page.locator('canvas.pdf-canvas').count() === 1);

  // 中文 CMap 样本：必须真的去取 cMap / 标准字体资源，否则汉字会整片消失
  assetReqs.length = 0;
  await page.locator('.layout-pop .pop-head button').click();
  await page.locator('.topbar .tb.back').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  await toShelf();
  await page.locator('.cover-card', { hasText: '中国历代诗词' }).first().click();
  await page.waitForSelector('canvas.pdf-canvas', { timeout: 8000 });
  await page.waitForTimeout(1800);
  check('中文 PDF 请求了 CMap / 标准字体资源', assetReqs.length > 0, assetReqs.slice(0, 3).join(' | '));
  check('中文 PDF 无渲染错误', await page.locator('.pdf-state.error').count() === 0,
    (await page.locator('.pdf-state').allTextContents()).join('|'));

  check('全程无控制台错误', errors.length === 0, errors.slice(0, 5).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
