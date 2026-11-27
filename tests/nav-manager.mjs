// 专项回归：左下角「新建分类」旁的「导航管理」浮层
// 需求原文：可以管理已有的导航分类（重命名 / 删除 / 上下移 / 新增 / 书数）。
// 约束：默认分类「全部书籍」不可改动；浮层 Teleport 到 body，折叠态也不被裁剪。
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会清空书库与测试分类，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const NAMES = ['导航管理 甲', '导航管理 乙', '导航管理 丙', '导航管理 丁'];
const RENAMED = '导航管理 乙改名';

const fixtureDir = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};
const listCats = async () => (await fetch(`${API}/categories`)).json();
const listBooks = async () => (await fetch(`${API}/books`)).json();
const createCat = async (name) => fetch(`${API}/categories`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name }),
});
const deleteCat = async (id) => fetch(`${API}/categories/${id}`, { method: 'DELETE' });

async function main() {
  // 干净环境
  for (const b of await listBooks()) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  for (const c of await listCats()) {
    if (NAMES.includes(c.name) || c.name === RENAMED || c.name.startsWith('导航管理 ')) {
      await deleteCat(c.id);
    }
  }
  for (const name of NAMES.slice(0, 3)) await createCat(name);
  const cats = await listCats();
  const catA = cats.find(c => c.name === NAMES[0]);
  check('前置：3 个测试分类已建立', !!catA && cats.length >= 4,
    JSON.stringify(cats.map(c => c.name)));

  // 给「甲」放 2 本书，验证每类书数统计
  for (const title of ['甲藏书一', '甲藏书二']) {
    const form = new FormData();
    const text = `第一章 开始\n${title} 的正文内容，用于验证导航管理里的分类藏书数统计，字数足够通过质量校验。\n\n`
      + `第二章 结束\n${title} 的收尾章节正文内容。\n`;
    form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
    form.append('title', title);
    form.append('categoryId', String(catA.id));
    const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
    if (!r.ok) throw new Error(`造样本失败：${r.status}`);
  }

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());   // 删除分类的 window.confirm
  await page.goto(BASE, { waitUntil: 'networkidle' });

  // ---------- A. 入口与 Teleport ----------
  check('新建分类旁有导航管理入口', await page.locator('.side-add .manage-btn').count() === 1
    && await page.locator('.side-add .add-btn').count() === 1);
  await page.locator('.manage-btn').click();
  await page.waitForSelector('.nm-panel', { timeout: 8000 });
  check('导航管理浮层打开', await page.locator('.nm-panel').count() === 1);
  const teleported = await page.locator('.nm-layer').evaluate(el => el.parentElement === document.body);
  check('浮层 Teleport 到 body（不被侧栏裁剪）', teleported);
  const rowCount = await page.locator('.nm-row').count();
  check('列出全部已有分类', rowCount === (await listCats()).length,
    `${rowCount} / ${(await listCats()).length}`);

  // ---------- B. 默认分类保护 + 书数 ----------
  const firstRow = page.locator('.nm-row').first();
  check('默认分类标注「默认」', (await firstRow.locator('.nm-tag').textContent()).trim() === '默认');
  check('默认分类无重命名按钮', await firstRow.getByRole('button', { name: '重命名' }).count() === 0);
  check('默认分类无删除按钮', await firstRow.getByRole('button', { name: '删除' }).count() === 0);
  check('默认分类无上下移按钮', await firstRow.getByRole('button', { name: '上移' }).count() === 0
    && await firstRow.getByRole('button', { name: '下移' }).count() === 0);
  check('默认分类书数为全部藏书', (await firstRow.locator('.nm-count').textContent()).trim() === '2 本',
    await firstRow.locator('.nm-count').textContent());
  const rowA = page.locator('.nm-row', { hasText: NAMES[0] });
  check('普通分类显示各自藏书数', (await rowA.locator('.nm-count').textContent()).trim() === '2 本',
    await rowA.locator('.nm-count').textContent());

  // ---------- C. 新增分类 ----------
  await page.locator('.nm-add-input').fill(NAMES[3]);
  await page.locator('.nm-foot').getByRole('button', { name: /新建/ }).click();
  await page.waitForFunction((n) => [...document.querySelectorAll('.nm-name')].some(e => e.textContent === n),
    NAMES[3], { timeout: 6000 });
  check('可在管理浮层里新增分类', (await listCats()).some(c => c.name === NAMES[3]));
  check('新增后行同步增加', await page.locator('.nm-row').count() === rowCount + 1,
    `${await page.locator('.nm-row').count()} / ${rowCount + 1}`);

  // ---------- D. 重命名 ----------
  const rowB = page.locator('.nm-row', { hasText: NAMES[1] });
  await rowB.getByRole('button', { name: '重命名' }).click();
  // 进入编辑态后行内文字被输入框取代，改用 .editing 定位
  await page.locator('.nm-row.editing .nm-edit-input').fill(RENAMED);
  await page.locator('.nm-row.editing').getByRole('button', { name: '保存' }).click();
  await page.waitForFunction((n) => [...document.querySelectorAll('.nm-name')].some(e => e.textContent === n),
    RENAMED, { timeout: 6000 });
  check('重命名写回后端', (await listCats()).some(c => c.name === RENAMED),
    JSON.stringify((await listCats()).map(c => c.name)));
  check('重命名同步左侧导航',
    (await page.locator('.cat-item').allTextContents()).some(t => t.includes(RENAMED)));

  // ---------- E. 上下移排序（默认分类固定首位） ----------
  const beforeOrder = (await listCats()).map(c => c.name);
  const rowC = page.locator('.nm-row', { hasText: NAMES[2] });
  await rowC.getByRole('button', { name: '上移' }).click();
  await page.waitForFunction((before) => {
    const now = [...document.querySelectorAll('.nm-name')].map(e => e.textContent);
    return now.join('|') !== before.join('|');
  }, beforeOrder, { timeout: 6000 });
  const afterOrder = (await listCats()).map(c => c.name);
  check('上移改变分类顺序', beforeOrder.join('|') !== afterOrder.join('|'),
    `${beforeOrder.join('|')} -> ${afterOrder.join('|')}`);
  check('默认分类仍固定在首位', afterOrder[0] === '全部书籍', afterOrder[0]);
  check('浮层内顺序与后端一致',
    (await page.locator('.nm-name').allTextContents()).join('|') === afterOrder.join('|'),
    (await page.locator('.nm-name').allTextContents()).join('|'));

  // ---------- F. 删除（含二次确认与书籍回收） ----------
  const rowD = page.locator('.nm-row', { hasText: NAMES[3] });
  await rowD.getByRole('button', { name: '删除' }).click();
  const confirming = page.locator('.nm-row.confirming');
  check('删除前出现行内二次确认', await confirming.locator('.nm-confirm-text').count() === 1);
  await confirming.getByRole('button', { name: '确认删除' }).click();
  await page.waitForFunction((n) => ![...document.querySelectorAll('.nm-name')].some(e => e.textContent === n),
    NAMES[3], { timeout: 6000 });
  check('删除写回后端', !(await listCats()).some(c => c.name === NAMES[3]),
    JSON.stringify((await listCats()).map(c => c.name)));

  // ---------- G. ESC 关闭 + 折叠态入口 ----------
  await page.keyboard.press('Escape');
  await page.waitForSelector('.nm-panel', { state: 'hidden', timeout: 5000 });
  check('ESC 关闭管理浮层', await page.locator('.nm-panel').count() === 0);
  await page.locator('.collapse-btn').click();
  check('侧栏折叠生效', await page.locator('.side.collapsed').count() === 1);
  const foldedBtn = page.locator('.cat-item.add-icon[aria-label="导航管理"]');
  check('折叠态也有导航管理图标入口', await foldedBtn.count() === 1);
  await foldedBtn.click();
  await page.waitForSelector('.nm-panel', { timeout: 8000 });
  check('折叠态打开浮层仍 Teleport 到 body',
    await page.locator('.nm-layer').evaluate(el => el.parentElement === document.body));
  await page.keyboard.press('Escape');
  // 折叠状态会持久化到后端，测完恢复展开，避免污染后续回归脚本
  await page.locator('.collapse-btn').click();
  await page.waitForSelector('.side.collapsed', { state: 'hidden', timeout: 5000 });

  check('全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
