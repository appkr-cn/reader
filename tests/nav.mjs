// 左侧导航：分类重命名 / 删除 / 排序，以及折叠态浮层与底部布局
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
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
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

  const target = page.locator('.cat-item', { hasText: '导航测试分类' });
  const defaultRow = page.locator('.cat-item', { hasText: '全部书籍' });

  // ---------------- 默认分类不可编辑 ----------------
  check('默认分类无操作入口', await defaultRow.locator('.cat-more').count() === 0);

  // ---------------- ⋯ 显隐 ----------------
  const opacityIdle = await target.locator('.cat-more').evaluate(el => getComputedStyle(el).opacity);
  await target.hover();
  await page.waitForTimeout(320);
  const opacityHover = await target.locator('.cat-more').evaluate(el => getComputedStyle(el).opacity);
  check('⋯ 平时隐藏、悬停显形', Number(opacityIdle) < 0.1 && Number(opacityHover) > 0.9,
    `${opacityIdle} -> ${opacityHover}`);

  await target.locator('.cat-more').click();
  await page.waitForSelector('.cat-ops');
  const opsText = (await page.locator('.cat-ops button').allTextContents()).join('|');
  check('操作条包含重命名与删除', /重命名/.test(opsText) && /删除/.test(opsText), opsText);
  check('操作条包含上下移', /↑/.test(opsText) && /↓/.test(opsText), opsText);

  // 点外部关闭
  await page.locator('.main').click({ position: { x: 400, y: 300 } });
  await page.waitForTimeout(200);
  check('点击外部关闭操作条', await page.locator('.cat-ops').count() === 0);

  // ---------------- 重命名 ----------------
  await target.hover();
  await target.locator('.cat-more').click();
  await page.locator('.cat-ops button', { hasText: '重命名' }).click();
  await page.waitForSelector('.cat-edit input');
  check('重命名进入行内输入', await page.locator('.cat-edit input').inputValue() === '导航测试分类');
  const focused = await page.evaluate(() => document.activeElement?.tagName === 'INPUT');
  check('重命名输入框自动聚焦', focused);

  await page.locator('.cat-edit input').fill('导航测试改名');
  await page.locator('.cat-edit input').press('Enter');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes('导航测试改名')),
    null, { timeout: 6000 });
  check('重命名即时生效', await page.locator('.cat-item', { hasText: '导航测试改名' }).count() === 1);
  check('重命名写入后端', (await getCats()).some(c => c.name === '导航测试改名'));

  // Esc 取消
  const row2 = page.locator('.cat-item', { hasText: '导航测试改名' });
  await row2.hover();
  await row2.locator('.cat-more').click();
  await page.locator('.cat-ops button', { hasText: '重命名' }).click();
  await page.locator('.cat-edit input').fill('不应保存的名字');
  await page.locator('.cat-edit input').press('Escape');
  await page.waitForTimeout(300);
  check('Esc 取消重命名不落库', (await getCats()).some(c => c.name === '导航测试改名'));
  check('取消后回到普通行', await page.locator('.cat-edit').count() === 0);

  // ---------------- 排序 ----------------
  const before = (await getCats()).map(c => c.name);
  const moved = page.locator('.cat-item', { hasText: '导航测试改名' });
  await moved.hover();
  await moved.locator('.cat-more').click();
  await page.locator('.cat-ops button.sq').first().click();
  await page.waitForTimeout(500);
  const after = (await getCats()).map(c => c.name);
  const iBefore = before.indexOf('导航测试改名');
  const iAfter = after.indexOf('导航测试改名');
  check('上移改变分类顺序', iAfter === iBefore - 1, `${before.join(',')} -> ${after.join(',')}`);

  // ---------------- 删除 ----------------
  // 上移后操作条仍挂在原分类上，先点外部收起，避免再次点 ⋯ 把菜单关掉
  await page.locator('.main').click({ position: { x: 400, y: 300 } });
  await page.waitForTimeout(200);
  const delRow = page.locator('.cat-item', { hasText: '导航测试改名' });
  await delRow.hover();
  await delRow.locator('.cat-more').click();
  page.once('dialog', d => d.accept());
  await page.locator('.cat-ops button', { hasText: '删除' }).click();
  await page.waitForFunction(() =>
    ![...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes('导航测试改名')),
    null, { timeout: 6000 });
  check('删除分类从侧栏移除', await page.locator('.cat-item', { hasText: '导航测试改名' }).count() === 0);
  check('删除分类同步后端', !(await getCats()).some(c => c.name === '导航测试改名'));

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
