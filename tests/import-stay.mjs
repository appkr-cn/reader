// 专项回归：导入后留在当前导航页 + 面包屑在所有导航页都只是纯文本位置标签
// 对应反馈：「在指定导航页内，导入文件后跳到主页了，我想它留在当前页」
//           「面包屑-发现也改为纯文本不触发点击回到主页的设计」
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const CAT = '导入留页测试分类';
const FILE_NAME = '留在当前页测试书.txt';

const fixtureDir = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });
const txt = path.join(fixtureDir, FILE_NAME);
fs.writeFileSync(txt,
  '第一章 开始\n留在当前页测试书 正文，用于验证导入后停留在当前导航页。补足以通过质量校验的可读中文内容。\n\n'
  + '第二章 结束\n收尾章节正文，确保解析质量校验通过，需要足够的可读字符。\n');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function main() {
  // 清空书库与遗留测试分类，构造干净环境
  const books0 = await (await fetch(`${API}/books`)).json();
  for (const b of books0) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  const cats0 = await (await fetch(`${API}/categories`)).json();
  for (const c of cats0) {
    if (c.name === CAT) await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
  }
  // 造样本书，保证发现版面非空、可观察
  for (const title of ['留页样本 甲', '留页样本 乙', '留页样本 丙']) {
    const form = new FormData();
    const text = `第一章 开始\n${title} 的第一段正文内容，足够长以通过解析质量校验。\n\n第二章 结束\n${title} 的收尾章节正文内容。\n`;
    form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
    form.append('title', title);
    const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
    if (!r.ok) throw new Error(`造样本失败：${r.status}`);
  }

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  const chipCur = async () => (await page.locator('.home-chip .chip-cur').textContent()).trim();
  // 批量导入流程：选文件 → 整理台 → 点「确认加入书架」才会解析入库
  const importFile = async (file) => {
    await page.locator('.home-import input[type=file]').setInputFiles(file);
    await page.waitForSelector('.org-panel', { timeout: 10000 });
    const shown = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
    await page.locator('.org-btn.primary').click();
    await shown;
    await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  };

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });

  // 用 UI 新建分类（与 nav.mjs 一致，避免直接依赖建分类接口细节）
  await page.locator('.add-btn').click();
  await page.locator('.side-add input').fill(CAT);
  await page.locator('.side-add input').press('Enter');
  await page.waitForFunction((name) =>
    [...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes(name)),
    CAT, { timeout: 6000 });
  const categories = await (await fetch(`${API}/categories`)).json();
  const cat = categories.find(c => c.name === CAT);
  check('测试分类已创建', !!cat, JSON.stringify(categories.map(c => c.name)));

  // ---------- A. 发现页面包屑：纯文本位置标签，不挂任何回主页跳转 ----------
  check('初始在发现主页', await chipCur() === '发现' && await page.locator('.shelf-book').count() >= 3);
  const homeChip = await page.locator('.home-chip').evaluate((e) => ({
    tag: e.tagName.toLowerCase(),
    cursor: getComputedStyle(e).cursor,
    title: e.getAttribute('title'),
    ariaLabel: e.getAttribute('aria-label'),
  }));
  check('发现页面包屑是纯文本（非按钮、无可点暗示）',
    homeChip.tag !== 'button' && homeChip.cursor === 'default' && homeChip.title === null,
    JSON.stringify(homeChip));
  check('发现页面包屑无跳转语义', homeChip.ariaLabel === '当前位置', JSON.stringify(homeChip));
  // 从宫格形态点面包屑：若还挂着 goHome()，会跳回发现版面；纯文本则原地不动
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  await page.locator('.home-chip').click();
  await page.waitForTimeout(350);
  check('发现页点面包屑不触发 goHome，仍停在宫格',
    await page.locator('.cover-card').count() >= 1 && await page.locator('.shelf-book').count() === 0);
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('切回书架后仍在发现主页', await chipCur() === '发现', await chipCur());

  // ---------- B. 进入指定分类，导入后应留在当前分类页 ----------
  await page.locator('.cat-item', { hasText: CAT }).click();
  await page.waitForTimeout(350);
  check('进入指定分类', await chipCur() === CAT, await chipCur());
  check('该分类初始无书', await page.locator('.cover-card').count() === 0);

  await importFile(txt);
  check('导入后仍留在当前分类页', await chipCur() === CAT, await chipCur());
  check('导入后未跳回发现主页', await page.locator('.shelf-book').count() === 0);
  check('导入后未跳进阅读页', await page.locator('.reader').count() === 0);
  await page.waitForSelector('.cover-card', { timeout: 10000 });
  const coverTexts = await page.locator('.cover-card').allTextContents();
  check('新书出现在当前分类', coverTexts.some(t => t.includes('留在当前页测试书')), coverTexts.join(' | '));

  const list = await (await fetch(`${API}/books`)).json();
  const imported = list.find(b => String(b.fileName || '').includes('留在当前页测试书'));
  check('后端把新书归入当前分类',
    !!imported && Number(imported.categoryId) === Number(cat.id),
    JSON.stringify({ categoryId: imported?.categoryId, expect: cat.id }));

  // ---------- C. 分类页面包屑同样是纯文本：点击不跳回主页 ----------
  const catChip = await page.locator('.home-chip').evaluate((e) => ({
    tag: e.tagName.toLowerCase(),
    cursor: getComputedStyle(e).cursor,
    label: e.querySelector('.chip-cur')?.textContent.trim(),
    title: e.getAttribute('title'),
  }));
  check('分类页面包屑是纯文本（非按钮、无回主页提示）',
    catChip.tag !== 'button' && catChip.cursor === 'default' && catChip.title === null,
    JSON.stringify(catChip));
  check('分类页面包屑标注当前分类', catChip.label === CAT, catChip.label);
  await page.locator('.home-chip').click();
  await page.waitForTimeout(350);
  check('分类页点面包屑仍留在当前分类页',
    await page.locator('.cover-card').count() >= 1 && await page.locator('.shelf-book').count() === 0);
  check('分类页点面包屑不跳回发现主页', await chipCur() === CAT, await chipCur());
  const after = await (await fetch(`${API}/books`)).json();
  check('书库含新导入书（共 4 本）', after.length === 4, String(after.length));

  check('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
