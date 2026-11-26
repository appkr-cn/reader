// 首页（3D 书架 / 搜索 / 书架网格 / 概览）交互回归
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

async function ensureBooks() {
  const list = await (await fetch(`${API}/books`)).json();
  if (list.length >= 3) return list;
  const titles = ['首页测试 甲', '首页测试 乙', '首页测试 丙'];
  for (const title of titles) {
    const form = new FormData();
    const text = `第一章 开始\n${title} 的第一段正文，用于首页交互测试。\n\n第二章 结束\n${title} 的第二段正文。\n`;
    form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
    form.append('title', title);
    const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`导入测试书失败：${res.status}`);
  }
  return (await (await fetch(`${API}/books`)).json());
}

async function main() {
  await ensureBooks();
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.locator('.home-item').click();
  await page.waitForSelector('.catalog', { timeout: 8000 });

  check('初始页品牌入口存在', await page.locator('.home-top .home-chip').count() === 1);
  check('首页导入入口存在', await page.locator('.home-import').count() === 1);
  check('3D 书架渲染', await page.locator('.shelf-book').count() >= 3);
  check('书架有一本居中选中', await page.locator('.shelf-book.active').count() === 1);

  const counterBefore = (await page.locator('.ctrl-count').textContent()).replace(/\s+/g, ' ');
  const titleBefore = await page.locator('.info-title').textContent();
  await page.locator('.step-btn').nth(1).click();
  await page.waitForTimeout(700);
  const counterAfter = (await page.locator('.ctrl-count').textContent()).replace(/\s+/g, ' ');
  const titleAfter = await page.locator('.info-title').textContent();
  check('轮播下一本计数推进', counterBefore !== counterAfter, `${counterBefore} -> ${counterAfter}`);
  check('轮播下一本信息联动', titleBefore !== titleAfter, `${titleBefore} -> ${titleAfter}`);

  // 键盘切换
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  check('方向键切换书籍', (await page.locator('.info-title').textContent()) !== titleAfter);

  // 搜索：→ 输入 → Enter
  const targetTitle = (await page.locator('.info-title').textContent()).trim();
  await page.locator('.home-top .icon-btn').click();
  await page.waitForSelector('.search-panel');
  await page.locator('.search-row input').fill(targetTitle.slice(0, 4));
  await page.waitForTimeout(250);
  check('搜索返回结果', await page.locator('.result-row').count() >= 1);
  await page.locator('.search-row input').press('Enter');
  await page.waitForSelector('.reader', { timeout: 8000 });
  await page.waitForFunction(() =>
    !!document.querySelector('.chapter-title') || !!document.querySelector('.pdf-stage'),
    null, { timeout: 8000 });
  check('搜索回车打开书籍', await page.locator('.chapter-title, .pdf-stage').count() >= 1);
  await page.waitForFunction(() => !!document.querySelector('.book-chip.active'), null, { timeout: 8000 });
  check('打开书籍后顶部索引出现', await page.locator('.book-chip.active').count() === 1);

  // 回到首页 → 书架网格
  await page.locator('.home-chip').click();
  await page.waitForSelector('.catalog');
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForTimeout(500);
  check('书架网格渲染', await page.locator('.cover-card').count() >= 3);
  await page.locator('.cover-card').first().click();
  await page.waitForSelector('.reader', { timeout: 8000 });
  check('网格点击打开书籍', await page.locator('.chapter-title').count() === 1);

  // 概览与主题
  await page.locator('.home-chip').click();
  await page.waitForSelector('.catalog');
  await page.locator('.dock button', { hasText: '我的' }).click();
  await page.waitForSelector('.me-panel');
  check('概览面板统计', await page.locator('.me-stats div').count() === 4);
  await page.locator('.theme-cell', { hasText: '羊皮纸' }).click();
  await page.waitForTimeout(400);
  check('主题切换写回 documentElement', await page.evaluate(() =>
    document.documentElement.dataset.theme === 'sepia' && document.documentElement.dataset.ui === 'light'));
  await page.locator('.theme-cell', { hasText: '护眼' }).click();
  await page.waitForTimeout(300);
  await page.locator('.me-head .esc-btn').click();

  // 斜杠搜索 / Esc
  await page.keyboard.press('/');
  await page.waitForSelector('.search-panel');
  check('斜杠打开搜索', await page.locator('.search-panel').count() === 1);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Esc 关闭搜索', await page.locator('.search-panel').count() === 0);

  check('首页交互全程无控制台错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
