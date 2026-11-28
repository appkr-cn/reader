// 左侧导航：分类重命名 / 删除 / 排序，以及折叠态浮层与底部布局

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

const getCats = async () => (await (await fetch(`${API}/categories`)).json());
const setSetting = (patch) => fetch(`${API}/settings`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
});

async function main() {
  await setSetting({ sidebarCollapsed: false });
  // 清理上次中断遗留的测试分类，保证可重复运行
  for (const c of await getCats()) {
    if (/^导航测试/.test(c.name)) {
      await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
    }
  }
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.side');

  // ---------------- 新建分类 ----------------
  await page.locator('.add-btn').click();
  await page.locator('.side-add input').fill('导航测试分类');
  await page.locator('.side-add input').press('Enter');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes('导航测试分类')),
    null, { timeout: 6000 });
  check('新建分类出现在侧栏', await page.locator('.cat-item', { hasText: '导航测试分类' }).count() === 1);
  check('新建分类写入后端', (await getCats()).some(c => c.name === '导航测试分类'));

  // 再建一个锚点分类：排序用例要有一个可交换的邻居，避免测试分类位次为 1 时按钮禁用
  await page.locator('.add-btn').click();
  await page.locator('.side-add input').fill('导航测试锚点');
  await page.locator('.side-add input').press('Enter');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes('导航测试锚点')),
    null, { timeout: 6000 });

  const target = page.locator('.cat-item', { hasText: '导航测试分类' });
  const defaultRow = page.locator('.cat-item', { hasText: '全部书籍' });

  // ---------------- 导航行不再有行内操作入口 ----------------
  // 分类的重命名 / 排序 / 删除统一收进左下角「管理」浮层，导航行只是纯选择按钮。
  check('导航行没有 ⋯ 操作按钮', await page.locator('.cat-more').count() === 0);
  check('默认分类同样无行内操作', await defaultRow.locator('.cat-more').count() === 0);
  await target.hover();
  await page.waitForTimeout(280);
  check('悬停导航行也不出现操作条', await page.locator('.cat-ops').count() === 0);
  check('行内重命名输入已移除', await page.locator('.cat-edit').count() === 0);

  // ---------------- 管理浮层：重命名 ----------------
  await page.locator('.manage-btn').click();
  await page.waitForSelector('.nm-panel');
  await page.locator('.nm-row', { hasText: '导航测试分类' })
    .getByRole('button', { name: '重命名' }).click();
  await page.locator('.nm-row.editing .nm-edit-input').fill('导航测试改名');
  await page.locator('.nm-row.editing').getByRole('button', { name: '保存' }).click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes('导航测试改名')),
    null, { timeout: 6000 });
  check('管理浮层重命名同步到侧栏', await page.locator('.cat-item', { hasText: '导航测试改名' }).count() === 1);
  check('重命名写入后端', (await getCats()).some(c => c.name === '导航测试改名'));

  // ---------------- 管理浮层：排序 ----------------
  const before = (await getCats()).map(c => c.name);
  await page.locator('.nm-row', { hasText: '导航测试改名' })
    .getByRole('button', { name: '下移' }).click();
  await page.waitForTimeout(700);
  const after = (await getCats()).map(c => c.name);
  const iBefore = before.indexOf('导航测试改名');
  const iAfter = after.indexOf('导航测试改名');
  check('管理浮层下移改变分类顺序', iAfter === iBefore + 1, `${before.join(',')} -> ${after.join(',')}`);
  // 下移是「与下一个分类交换」，锚点会来到改名项之前
  check('锚点随交换移到改名项之前',
    (await getCats()).map(c => c.name).indexOf('导航测试锚点') === iAfter - 1);
  const sideNames = (await page.locator('.cat-item:not(.discover-item) .cat-name').allTextContents())
    .map(t => t.trim());
  check('侧栏顺序与后端一致',
    sideNames.join('|') === (await getCats()).map(c => c.name).join('|'),
    `${sideNames.join('|')} vs ${(await getCats()).map(c => c.name).join('|')}`);

  // ---------------- 管理浮层：删除 ----------------
  await page.locator('.nm-row', { hasText: '导航测试改名' })
    .getByRole('button', { name: '删除' }).click();
  await page.locator('.nm-row.confirming').getByRole('button', { name: '确认删除' }).click();
  await page.waitForFunction(() =>
    ![...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes('导航测试改名')),
    null, { timeout: 6000 });
  check('删除分类从侧栏移除', await page.locator('.cat-item', { hasText: '导航测试改名' }).count() === 0);
  check('删除分类同步后端', !(await getCats()).some(c => c.name === '导航测试改名'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('.nm-panel', { state: 'hidden', timeout: 5000 });

  // 清掉锚点，别留给后续脚本
  for (const c of await getCats()) {
    if (c.name === '导航测试锚点') await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
  }

  // ---------------- 折叠态 ----------------
  await page.locator('.collapse-btn').click();
  await page.waitForSelector('.side.collapsed');
  await page.waitForTimeout(400);
  check('折叠态无底部横条', await page.locator('.collapsed-foot').count() === 0);
  // 折叠态有两个同构图标：新建分类 + 导航管理，按 aria-label 区分
  check('折叠态新建与管理入口都在列表内',
    await page.locator('.cat-list .add-icon[aria-label="新建分类"]').count() === 1 &&
    await page.locator('.cat-list .add-icon[aria-label="导航管理"]').count() === 1);

  await page.locator('.cat-item').nth(1).hover();
  await page.waitForTimeout(400);
  const tip = await page.locator('.nav-tip').evaluate(el => {
    const r = el.getBoundingClientRect();
    const side = document.querySelector('.side').getBoundingClientRect();
    return {
      text: el.textContent,
      left: r.left,
      width: r.width,
      viewport: window.innerWidth,
      sideRight: side.right,
      z: Number(getComputedStyle(el).zIndex),
      // 提示挂在 body 下，天然不受侧栏 overflow 裁剪
      underBody: el.parentElement === document.body,
    };
  });
  check('折叠态提示文字正确', tip.text.length > 0, JSON.stringify(tip));
  check('折叠态提示完整露在侧栏外', tip.left >= tip.sideRight + 8, JSON.stringify(tip));
  check('折叠态提示挂在 body 且层级最高', tip.z >= 1000 && tip.underBody, JSON.stringify(tip));
  check('折叠态提示未被视口裁切', tip.left + tip.width <= tip.viewport, JSON.stringify(tip));

  // 折叠态新建：点 + 展开并聚焦输入
  await page.locator('.add-icon[aria-label="新建分类"]').click();
  await page.waitForFunction(() => !document.querySelector('.side.collapsed'), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const addFocused = await page.evaluate(() => document.activeElement?.closest('.side-add') !== null);
  check('折叠态点新建会展开并聚焦输入', addFocused);

  check('导航交互全程无控制台错误', errors.length === 0, errors.join(' | '));

  await setSetting({ sidebarCollapsed: false });
  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
