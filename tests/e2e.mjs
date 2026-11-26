import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会导入并删除书籍，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const tmp = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(tmp, { recursive: true });

const txtPath = path.join(tmp, 'e2e-book.txt');
const longChapter = Array.from({ length: 45 }, (_, i) =>
  `这是第一章的第${i + 1}段正文内容，用于验证固定高度分页功能是否正常工作，文字足够多以便产生多个页面。`
).join('\n\n');
fs.writeFileSync(txtPath, `第一章 开始\n这是端到端测试的第一章正文，内容需要被正确解析并显示在阅读器中。\n\n${longChapter}\n\n第二章 过程\n这是第二章的正文，用于验证翻页功能是否正常。\n\n第三章 结束\n这是第三章的正文，用于验证进度保存。\n`);

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

async function main() {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  check('页面加载无运行时错误', errors.length === 0, errors.join(' | '));
  check('侧栏分类渲染', await page.locator('.cat-item').count() >= 5);
  check('侧栏含初始页入口', await page.locator('.home-item').count() === 1);
  check('顶部导航含初始页入口', await page.locator('.home-chip').count() === 1);
  check('空书库展示居中导入', await page.locator('.home-import').count() === 1);
  check('空书库顶部无导入键', await page.locator('.import-chip').count() === 0);

  // 从初始页导入 TXT：先给出解析/缓存提示，随后自动刷新页面
  const hintPromise = page.waitForSelector('.import-hint', { timeout: 10000 })
    .then(() => page.locator('.import-hint').textContent());
  const navPromise = page.waitForNavigation({ waitUntil: 'networkidle', timeout: 20000 });
  await page.locator('.home-import input[type=file]').setInputFiles(txtPath);
  const hintText = await hintPromise;
  check('导入显示解析缓存提示', /解析|缓存/.test(hintText), hintText);
  await navPromise;
  await page.waitForFunction(() => document.querySelectorAll('.book-chip').length >= 1, null, { timeout: 10000 });
  check('导入后书籍出现在书名横排', await page.locator('.book-chip').count() >= 1);
  check('刷新后解析提示消失', await page.locator('.import-hint').count() === 0);

  // 有书时顶部导入键固定在书单最左端，横向滚动后仍在原位
  const importBox = await page.locator('.import-chip').boundingBox();
  const firstBookBox = await page.locator('.book-chip').first().boundingBox().catch(() => null);
  check('导入按钮独立于书单最左侧', importBox && (!firstBookBox || importBox.x < firstBookBox.x),
    JSON.stringify(importBox));
  await page.locator('.strip').evaluate(el => { el.scrollLeft = 300; });
  await page.waitForTimeout(150);
  const importBoxAfter = await page.locator('.import-chip').boundingBox();
  check('横向滚动后导入按钮仍固定', Math.abs(importBox.x - importBoxAfter.x) < 2,
    `${importBox.x} -> ${importBoxAfter.x}`);

  const activeChip = page.locator('.book-chip.active');
  check('导入后自动选中书籍', await activeChip.count() === 1);

  await page.waitForFunction(() => {
    const t = document.querySelector('.chapter-title');
    return t && t.textContent.includes('第一章');
  }, null, { timeout: 10000 });
  check('正文渲染第一章', (await page.locator('.chapter-title').textContent()).includes('第一章'));
  check('正文段落渲染', await page.locator('.body-para, .body-subhead').count() >= 1);
  check('三段式：无释文书隐藏释文区', await page.locator('.note').count() === 0);

  // 悬浮目录（默认隐藏，hover 浮出，目录项来自文件章节标题而非页码）
  check('目录 rail 常驻', await page.locator('.toc-wrap .toc-rail').count() === 1);
  check('目录默认隐藏', await page.locator('.toc-fly.show').count() === 0);
  check('目录渲染条目', await page.locator('.toc-item').count() === 3);
  const tocLabels = await page.locator('.toc-item .toc-name').allTextContents();
  check('目录文字非页码', tocLabels.every(t => !/^\d+\s*\/\s*\d+$/.test(t.trim())) && tocLabels[0].includes('第一章'), tocLabels.join(' | '));
  await page.locator('.toc-rail').hover();
  await page.waitForTimeout(250);
  check('hover 浮出目录', await page.locator('.toc-fly.show').count() === 1);
  await page.locator('.toc-item').nth(2).click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第三章'), null, { timeout: 5000 });
  check('目录点击跳转章节', (await page.locator('.chapter-title').textContent()).includes('第三章'));
  check('点击后浮层收起', await page.locator('.toc-fly.show').count() === 0);
  await page.mouse.move(700, 500);
  await page.waitForTimeout(250);
  await page.locator('.toc-rail').hover();
  await page.waitForFunction(() => document.querySelector('.toc-fly.show'), null, { timeout: 5000 });
  await page.locator('.toc-item').first().click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第一章'), null, { timeout: 5000 });

  // 固定高度分页
  await page.waitForFunction(() => {
    const m = document.querySelector('.page-indicator')?.textContent.match(/(\d+)\s*\/\s*(\d+)/);
    return m && Number(m[2]) >= 2;
  }, null, { timeout: 5000 });
  check('长章自动分为多页', Number((await page.locator('.page-indicator').textContent()).match(/\/\s*(\d+)/)[1]) >= 2);
  const colGeom = await page.locator('.page-columns').evaluate(el => ({
    w: el.clientWidth, scroll: el.scrollWidth, cw: parseFloat(getComputedStyle(el).columnWidth),
  }));
  check('列宽等于视口宽（分页不露相邻列）', Math.abs(colGeom.w - colGeom.cw) <= 1, JSON.stringify(colGeom));
  const pageBefore = await page.locator('.page-indicator').textContent();
  const fillBefore = await page.locator('.progress-fill').evaluate(el => el.style.width);
  await page.locator('.page-btn').last().click();
  await page.waitForTimeout(200);
  check('章内下一页生效', (await page.locator('.page-indicator').textContent()) !== pageBefore,
    pageBefore + ' -> ' + (await page.locator('.page-indicator').textContent()));
  const tx = await page.locator('.page-columns').evaluate(el => getComputedStyle(el).transform);
  check('翻页偏移已应用', tx !== 'none' && tx !== 'matrix(1, 0, 0, 1, 0, 0)', tx);
  const fillAfter = await page.locator('.progress-fill').evaluate(el => el.style.width);
  check('进度条随翻页同步推进', fillBefore !== fillAfter, `${fillBefore} -> ${fillAfter}`);
  const pv = (await page.locator('.progress-value').textContent()).match(/(\d+)%/);
  check('进度条数值等于本章进度', !!pv && parseFloat(fillAfter) === Number(pv[1]),
    `${fillAfter} vs ${pv?.[1]}`);

  // 翻页与换章职责分离：翻到章末不会自动换章，边界按钮禁用
  for (let i = 0; i < 80; i++) {
    const btn = page.locator('.page-btn').last();
    if (await btn.isDisabled()) break;
    await btn.click();
  }
  check('章末下一页按钮禁用', await page.locator('.page-btn').last().isDisabled());
  check('章末仍停留在当前章', (await page.locator('.chapter-title').textContent()).includes('第一章'));
  for (let i = 0; i < 80; i++) {
    const btn = page.locator('.page-btn').first();
    if (await btn.isDisabled()) break;
    await btn.click();
  }
  check('章首上一页按钮禁用', await page.locator('.page-btn').first().isDisabled());
  check('章首仍停留在当前章', (await page.locator('.chapter-title').textContent()).includes('第一章'));

  // 目录悬浮：移开鼠标后自动收起
  await page.mouse.move(700, 500);
  await page.waitForTimeout(250);
  await page.locator('.toc-rail').hover();
  await page.waitForFunction(() => document.querySelector('.toc-fly.show'), null, { timeout: 5000 });
  check('目录再次浮出', await page.locator('.toc-fly.show').count() === 1);
  await page.mouse.move(700, 500);
  await page.waitForTimeout(350);
  check('移开鼠标目录自动收起', await page.locator('.toc-fly.show').count() === 0);

  // 正文摘录背景
  const summary = await page.locator('.summary-body').textContent();
  check('正文摘录背景生成', summary.includes('正文') && summary.length > 10, summary.slice(0, 60));
  check('正文摘录无目录标签', !/【|】/.test(summary), summary.slice(0, 60));

  // 翻页
  await page.getByRole('button', { name: '下一章 →' }).click();
  await page.waitForFunction(() => {
    const t = document.querySelector('.chapter-title');
    return t && t.textContent.includes('第二章');
  }, null, { timeout: 5000 });
  check('下一章按钮生效', (await page.locator('.chapter-title').textContent()).includes('第二章'));

  await page.getByRole('button', { name: '← 上一章' }).click();
  await page.waitForFunction(() => {
    const t = document.querySelector('.chapter-title');
    return t && t.textContent.includes('第一章');
  }, null, { timeout: 5000 });
  check('上一章按钮生效', (await page.locator('.chapter-title').textContent()).includes('第一章'));

  // 主题切换
  await page.locator('.swatch.dark').click();
  check('主题切换为夜间', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark');
  await page.locator('.swatch.eyeCare').click();
  check('主题切回护眼', await page.evaluate(() => document.documentElement.dataset.theme) === 'eyeCare');

  // 字号行距
  await page.locator('input[type=range]').first().evaluate((el) => {
    el.value = '22';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--reader-font-size').trim() === '22px',
    null, { timeout: 3000 });
  check('字号设置生效', await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--reader-font-size').trim()) === '22px');

  // 三纸左上角错位
  const stackOffset = await page.evaluate(() => {
    const back = document.querySelector('.paper-back');
    const front = document.querySelector('.paper-front');
    if (!back || !front) return null;
    const b = back.getBoundingClientRect();
    const f = front.getBoundingClientRect();
    return { dx: Math.round(f.left - b.left), dy: Math.round(f.top - b.top) };
  });
  check('三纸层次露出左上角', stackOffset && stackOffset.dx > 0 && stackOffset.dy > 0,
    JSON.stringify(stackOffset));

  // 侧栏折叠 + 图标 + 浮层
  await page.locator('.collapse-btn').click();
  check('侧栏折叠生效', await page.locator('.side.collapsed').count() === 1);
  check('折叠态显示 SVG 图标', await page.locator('.cat-item .cat-icon').count() >= 5);
  check('折叠态无文字分类名', await page.locator('.cat-item .cat-name').count() === 0);
  await page.locator('.cat-item').first().hover();
  await page.waitForTimeout(300);
  const popOpacity = await page.locator('.cat-popover').first().evaluate(el => getComputedStyle(el).opacity);
  check('hover 浮出分类名', Number(popOpacity) > 0.9, popOpacity);
  await page.locator('.collapse-btn').click();
  check('侧栏展开生效', await page.locator('.side.collapsed').count() === 0);

  // 分类切换（第 0 项是初始页，第 1 项是全部书籍）
  await page.locator('.cat-item').nth(1).click();
  await page.waitForTimeout(300);
  check('全部书籍分类恢复列表', await page.locator('.book-chip').count() >= 1);
  await page.locator('.cat-item').nth(2).click();
  await page.waitForTimeout(300);
  check('空分类展示初始页', await page.locator('.home-import').count() === 1);
  check('空分类顶部无导入键', await page.locator('.import-chip').count() === 0);
  await page.locator('.cat-item').nth(1).click();
  await page.waitForTimeout(300);
  check('从空分类切回全部书籍', await page.locator('.book-chip').count() >= 1);
  // 顶部初始页入口
  await page.locator('.home-chip').click();
  await page.waitForTimeout(300);
  check('顶部初始页入口生效', await page.locator('.home-import').count() === 1);
  await page.locator('.cat-item').nth(1).click();
  await page.waitForTimeout(300);
  check('从初始页切回全部书籍', await page.locator('.book-chip').count() >= 1);

  // 进度保存（后端验证）
  await page.getByRole('button', { name: '下一章 →' }).click();
  await page.waitForTimeout(500);
  const books = await (await fetch(`${API}/books`)).json();
  check('进度写入后端', books[0]?.progressChapter === 1, JSON.stringify(books[0]?.progressChapter));

  // 重新加载后进度恢复
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  check('刷新后进度恢复', (await page.locator('.chapter-title').textContent()).includes('第二章'));

  // 设置持久化
  const settings = await (await fetch(`${API}/settings`)).json();
  check('主题持久化到后端', settings.theme === 'eyeCare', JSON.stringify(settings));
  check('字号持久化到后端', settings.fontSize === 22, JSON.stringify(settings));

  // 内容管理面板：重命名书籍
  await page.getByRole('button', { name: '阅读设置' }).click();
  check('管理面板打开', await page.locator('.setting-pop').count() === 1);
  const titleInput = page.locator('.pop-row input').first();
  check('书名预填当前书籍', (await titleInput.inputValue()).includes('e2e-book'), await titleInput.inputValue());
  await titleInput.fill('重命名测试');
  await page.locator('.pop-row').first().getByRole('button', { name: '重命名' }).click();
  await page.waitForFunction(() => document.querySelector('.book-chip.active')?.textContent.includes('重命名测试'),
    null, { timeout: 5000 });
  check('书籍重命名生效', (await page.locator('.book-chip.active').textContent()).includes('重命名测试'));

  // 删除书籍（确认框）
  page.once('dialog', d => d.accept());
  await page.locator('.pop-row').first().getByRole('button', { name: '删除' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.book-chip').length === 0, null, { timeout: 5000 });
  check('书籍删除生效', await page.locator('.book-chip').count() === 0);
  const afterDelete = await (await fetch(`${API}/books`)).json();
  check('删除同步后端', afterDelete.length === 0, JSON.stringify(afterDelete.length));

  check('全程无控制台错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
