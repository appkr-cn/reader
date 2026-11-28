// 书架批量管理回归：管理态 / 多选 / 全选 / 移动分类 / 删除确认 / 退出

import { launch } from './_browser.mjs';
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

const books = async () => (await (await fetch(`${API}/books`)).json());
const cats = async () => (await (await fetch(`${API}/categories`)).json());

async function ensureBooks(n = 4) {
  const list = await books();
  if (list.length >= n) return list;
  for (let i = list.length + 1; i <= n; i++) {
    const form = new FormData();
    const text = `第一章 起点\n管理测试第${i}本 的正文段落。\n\n第二章 终点\n第二段正文内容。\n`;
    form.append('file', new Blob([text], { type: 'text/plain' }), `book${i}.txt`);
    form.append('title', `管理测试${i}`);
    const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`导入测试书失败：${res.status}`);
  }
  return books();
}

// 隔离库可能刚被清空，分类自己兜底建一个，脚本才能重复跑
async function ensureCategory(name) {
  const found = (await cats()).find(c => c.name === name);
  if (found) return found;
  await fetch(`${API}/categories`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const created = (await cats()).find(c => c.name === name);
  if (!created) throw new Error(`建分类失败：${name}`);
  return created;
}

async function main() {
  await ensureBooks(4);
  const before = await books();
  const target = await ensureCategory('技术阅读');

  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('主页默认落在发现版面', await page.locator('.shelf-book').count() >= 1);
  // 管理态只在书架宫格生效，先切过去
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });

  // 1) 默认非管理态（宫格）
  check('宫格展示管理入口', await page.locator('.manage-toggle').count() === 1);
  check('默认无管理操作条', await page.locator('.manage-bar').count() === 0);
  check('默认无勾选徽标', await page.locator('.cover-card .pick').count() === 0);

  // 2) 进入管理态：点封面不再开书
  await page.locator('.manage-toggle').click();
  check('进入管理态出现操作条', await page.locator('.manage-bar').count() === 1);
  check('底部入口在管理态隐藏', await page.locator('.dock').count() === 0);
  check('封面出现勾选徽标', await page.locator('.cover-card .pick').count() === before.length);
  await page.locator('.cover-card').first().click();
  check('管理态点封面不进入阅读', await page.locator('.reader').count() === 0);
  check('点封面后变为选中', await page.locator('.cover-card.on').count() === 1);

  const countText = async () => (await page.locator('.mb-count').textContent()).replace(/\s+/g, ' ').trim();
  check('已选计数为 1', (await countText()).startsWith('01'), await countText());

  // 3) 多选 + 全选 / 取消全选
  await page.locator('.cover-card').nth(1).click();
  check('多选累加到 2 本', (await page.locator('.cover-card.on').count()) === 2);
  await page.locator('.mb-check').click();
  check('全选覆盖全部书', await page.locator('.cover-card.on').count() === before.length);
  check('全选后按钮文案切换', (await page.locator('.mb-check').textContent()).includes('取消全选'));
  await page.locator('.mb-check').click();
  check('取消全选清空勾选', await page.locator('.cover-card.on').count() === 0);

  // 4) 移动到分类
  await page.locator('.cover-card').nth(0).click();
  await page.locator('.cover-card').nth(1).click();
  const movingIds = await page.locator('.cover-card.on').evaluateAll(els =>
    els.map(el => el.querySelector('.card-title').textContent.trim()));
  await page.locator('.mb-move select').selectOption(String(target.id));
  await page.locator('.mb-move .mb-btn').click();
  await page.waitForFunction(() => !document.querySelector('.mb-count strong')?.textContent.includes('02'),
    null, { timeout: 5000 });
  check('移动后勾选清空', await page.locator('.cover-card.on').count() === 0);
  check('移动后出现提示', await page.locator('.meta-toast').count() === 1);
  const afterMove = await books();
  const movedOk = movingIds.every(t => afterMove.find(b => b.title === t)?.categoryId === target.id);
  check('后端分类已更新', movedOk, JSON.stringify(movingIds));

  // 5) 切换分类清空勾选
  await page.locator('.mb-check').click();
  await page.locator('.side .cat-item', { hasText: '技术阅读' }).first().click();
  await page.waitForTimeout(400);
  check('切换分类后勾选清空', await page.locator('.cover-card.on').count() === 0);
  check('管理态切分类后保留', await page.locator('.manage-bar').count() === 1);
  await page.locator('.side .cat-item', { hasText: '全部书籍' }).first().click();
  await page.waitForTimeout(400);

  // 6) 删除：先取消，再确认
  const beforeDelete = await books();
  await page.locator('.cover-card').first().click();
  const victimTitle = (await page.locator('.cover-card.on .card-title').textContent()).trim();
  await page.locator('.manage-bar .mb-btn.danger').click();
  check('删除前弹出确认框', await page.locator('.confirm-layer').count() === 1);
  check('确认框显示数量', (await page.locator('.confirm-title').textContent()).includes('1 本'));
  await page.locator('.confirm-panel .mb-btn.ghost').click();
  check('取消后不删除', (await books()).length === beforeDelete.length);
  check('取消后选中仍在', await page.locator('.cover-card.on').count() === 1);

  await page.locator('.manage-bar .mb-btn.danger').click();
  await page.locator('.confirm-panel .mb-btn.danger.solid').click();
  await page.waitForFunction(() => document.querySelectorAll('.confirm-layer').length === 0, null, { timeout: 5000 });
  const afterDelete = await books();
  check('删除后后端数量减少', afterDelete.length === beforeDelete.length - 1,
    `${beforeDelete.length} -> ${afterDelete.length}`);
  check('删除的是选中那本', !afterDelete.some(b => b.title === victimTitle),
    victimTitle);
  check('删除后勾选清空', await page.locator('.cover-card.on').count() === 0);
  check('删除后书架仍有书', await page.locator('.cover-card').count() === afterDelete.length);

  // 7) Esc 退出管理态
  await page.keyboard.press('Escape');
  check('Esc 退出管理态', await page.locator('.manage-bar').count() === 0 && await page.locator('.dock').count() === 1);

  check('全程无控制台错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
