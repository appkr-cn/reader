// 专项回归：宫格 / 书架版式切换只在「当前导航页」内部完成
// 对应反馈：「左侧发现 / 全部书籍导航打开后，右侧书架-发现两个按钮和导航重复……
//            需要重新梳理，避免重复多余的功能或展示」
//           「面包屑-发现也改为纯文本不触发点击回到主页的设计」
//
// 核心契约：libraryView 只是「内容形态」，不得驱动导航归属（左侧高亮 / 面包屑 / 栏目标题）。
// 导航归属由 store.homeNav 独立表达：true = 发现主页（#0 发现），false = 某个分类页。
// 版式切换只保留底部 dock 一处，按钮名「宫格 / 书架」（书架 = 横排书脊陈列），
// 不再与左侧导航撞名；面包屑在所有导航页都只是纯文本位置标签，不可点、不回主页。
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;

const CAT_A = '形态测试甲';
const CAT_B = '形态测试乙';
const A_COUNT = 3;   // 分类甲的书数
const B_COUNT = 2;   // 分类乙的书数
const REST_COUNT = 2; // 未分类书数
const ALL_COUNT = A_COUNT + B_COUNT + REST_COUNT;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

const getJSON = async (url) => (await fetch(url)).json();

async function createCat(name) {
  const r = await fetch(`${API}/categories`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (!r.ok) throw new Error(`建分类失败：${r.status}`);
  return r.json();
}

async function importBook(title, categoryId) {
  const form = new FormData();
  const text = `第一章 开始\n${title} 的正文段落，用于形态切换回归测试，保证有足够可读中文以通过解析质量校验。\n\n`
    + `第二章 收尾\n收尾章节的正文段落内容，确保解析质量校验通过并生成完整目录与章节。\n`;
  form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
  form.append('title', title);
  if (categoryId != null) form.append('categoryId', String(categoryId));
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`导入失败：${r.status} ${await r.text()}`);
}

async function main() {
  // ---------- 构造干净环境：两个分类各有书，全部书籍另有未分类书 ----------
  const books0 = await getJSON(`${API}/books`);
  for (const b of books0) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  const cats0 = await getJSON(`${API}/categories`);
  for (const c of cats0) {
    if (c.name === CAT_A || c.name === CAT_B) {
      await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
    }
  }
  const catA = await createCat(CAT_A);
  const catB = await createCat(CAT_B);
  for (let i = 1; i <= A_COUNT; i++) await importBook(`甲书${i}`, catA.id);
  for (let i = 1; i <= B_COUNT; i++) await importBook(`乙书${i}`, catB.id);
  for (let i = 1; i <= REST_COUNT; i++) await importBook(`散书${i}`, null);
  const seeded = await getJSON(`${API}/books`);
  check('造样本书数量正确', seeded.length === ALL_COUNT, String(seeded.length));

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // 读取「导航归属」与「内容形态」，这是本测试的核心观测面
  const snap = () => page.evaluate(() => ({
    chip: document.querySelector('.home-chip .chip-cur')?.textContent.trim() || '',
    title: document.querySelector('.sec-title')?.textContent.trim() || '',
    discoverActive: !!document.querySelector('.discover-item.active'),
    catActive: [...document.querySelectorAll('.cat-item.active:not(.discover-item)')]
      .map(e => e.textContent.trim()),
    shelf: document.querySelectorAll('.shelf-book').length,
    cover: document.querySelectorAll('.cover-card').length,
  }));
  const navOf = (s) => `${s.chip}|${s.title}|disc=${s.discoverActive}|cats=${s.catActive.join(',')}`;
  const atHome = (s) => s.chip === '发现' && s.title === '最近更新'
    && s.discoverActive && s.catActive.length === 0;
  const atCat = (s, name) => s.chip === name && s.title === name
    && !s.discoverActive && s.catActive.some(c => c.includes(name));

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });

  const home0 = await snap();
  check('① 初始在发现主页（书脊形态）',
    atHome(home0) && home0.shelf >= ALL_COUNT && home0.cover === 0, navOf(home0));
  const homeNavKey = navOf(home0);

  // ---------- A0. 版式切换去重：只有底部 dock 一处，且用纯版式名 ----------
  check('② 区块头不再重复放第二组版式切换',
    await page.locator('.view-switch').count() === 0);
  const dockViews = (await page.locator('.dock button.dock-view').allTextContents()).map(s => s.trim());
  check('③ 版式按钮只一组、名为「宫格 / 书架」',
    dockViews.length === 2 && dockViews.join('|') === '宫格|书架', dockViews.join('|'));

  // ---------- A. 发现主页内切「宫格」：只变形态，导航归属不得变成分类页 ----------
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const homeGrid = await snap();
  check('④ 主页点 dock「宫格」→ 变为宫格', homeGrid.cover >= ALL_COUNT && homeGrid.shelf === 0,
    `cover=${homeGrid.cover} shelf=${homeGrid.shelf}`);
  check('⑤ 主页切宫格后导航归属不变（仍高亮 #0 发现，非「全部书籍」）',
    navOf(homeGrid) === homeNavKey, `${navOf(homeGrid)} != ${homeNavKey}`);

  // ---------- B. dock 来回切，导航归属始终不变 ----------
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('⑥ 主页 dock「书架」→ 回横排陈列且导航不变',
    (await snap()).shelf >= ALL_COUNT && navOf(await snap()) === homeNavKey);
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('⑦ 主页内反复来回切换，导航归属始终不变', navOf(await snap()) === homeNavKey);

  // ---------- C. 进入指定分类页 ----------
  await page.locator('.cat-item', { hasText: CAT_A }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const cat0 = await snap();
  check('⑧ 进入分类页：宫格 + 面包屑/标题/高亮都是该分类',
    atCat(cat0, CAT_A) && cat0.cover === A_COUNT && cat0.shelf === 0,
    `${navOf(cat0)} cover=${cat0.cover}`);
  const catNavKey = navOf(cat0);

  // ---------- D. 核心：在分类页点「书架」，绝不能跳到主导航 00 发现 ----------
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  const catShelf = await snap();
  check('⑨ 分类页点 dock「书架」→ 变为横排书脊形态', catShelf.shelf > 0 && catShelf.cover === 0,
    `shelf=${catShelf.shelf} cover=${catShelf.cover}`);
  check('⑩ 书架只展示当前分类的书（不是全部书籍）', catShelf.shelf === A_COUNT, String(catShelf.shelf));
  check('⑪ 分类页切书架后导航归属不变（不跳 #0 发现、面包屑/标题仍为分类名）',
    navOf(catShelf) === catNavKey, `${navOf(catShelf)} != ${catNavKey}`);
  check('⑫ 未伪装成「最近更新」', catShelf.title === CAT_A, catShelf.title);

  // ---------- E. 分类页内来回切形态，导航归属始终不变 ----------
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const catGrid = await snap();
  check('⑬ 分类页 dock「宫格」→ 回宫格且只显示当前分类',
    catGrid.cover === A_COUNT && navOf(catGrid) === catNavKey,
    `cover=${catGrid.cover} ${navOf(catGrid)}`);
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  check('⑭ 分类页内反复来回切换，导航归属始终不变', navOf(await snap()) === catNavKey);

  // ---------- F. 换到另一个分类，形态切换同样不跳页 ----------
  await page.locator('.cat-item', { hasText: CAT_B }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const catB0 = await snap();
  check('⑮ 切到分类乙：宫格 + 正确导航归属',
    atCat(catB0, CAT_B) && catB0.cover === B_COUNT, `${navOf(catB0)} cover=${catB0.cover}`);
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  const catBShelf = await snap();
  check('⑯ 分类乙切书架仍留在分类乙',
    catBShelf.shelf === B_COUNT && navOf(catBShelf) === navOf(catB0),
    `shelf=${catBShelf.shelf} ${navOf(catBShelf)}`);

  // ---------- G. 只有显式的「回主页」入口才真正改变导航归属 ----------
  await page.locator('.discover-item').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  const backByNav = await snap();
  check('⑰ 点左侧 #0 发现 → 真正回发现主页（全部书籍书脊）',
    atHome(backByNav) && backByNav.shelf >= ALL_COUNT, `${navOf(backByNav)} shelf=${backByNav.shelf}`);

  await page.locator('.cat-item', { hasText: CAT_A }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  await page.locator('.brand-home').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('⑱ 点左上角品牌图标 → 回发现主页', atHome(await snap()));

  // ---------- H. 面包屑统一为纯文本：发现页 / 分类页都不可点、不挂回主页跳转 ----------
  await page.locator('.cat-item', { hasText: CAT_B }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const catCrumb = await page.locator('.home-chip').evaluate((e) => ({
    tag: e.tagName.toLowerCase(),
    cursor: getComputedStyle(e).cursor,
    label: e.querySelector('.chip-cur')?.textContent.trim(),
    title: e.getAttribute('title'),
    ariaLabel: e.getAttribute('aria-label'),
  }));
  check('⑲ 分类页面包屑是纯文本（非按钮、无可点暗示）',
    catCrumb.tag !== 'button' && catCrumb.cursor === 'default' && catCrumb.title === null,
    JSON.stringify(catCrumb));
  check('⑳ 分类页面包屑标注当前分类', catCrumb.label === CAT_B, catCrumb.label);
  await page.locator('.home-chip').click();
  await page.waitForTimeout(350);
  check('㉑ 分类页点面包屑不跳回主页，仍留在分类乙', atCat(await snap(), CAT_B));

  await page.locator('.discover-item').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  const homeCrumb = await page.locator('.home-chip').evaluate((e) => ({
    tag: e.tagName.toLowerCase(), cursor: getComputedStyle(e).cursor,
    label: e.querySelector('.chip-cur')?.textContent.trim(),
    title: e.getAttribute('title'),
    ariaLabel: e.getAttribute('aria-label'),
  }));
  check('㉒ 发现页面包屑也是纯文本（非按钮、无回主页提示）',
    homeCrumb.tag !== 'button' && homeCrumb.cursor === 'default' && homeCrumb.title === null,
    JSON.stringify(homeCrumb));
  check('㉒b 发现页面包屑标注「发现」且无跳转语义',
    homeCrumb.label === '发现' && homeCrumb.ariaLabel === '当前位置', JSON.stringify(homeCrumb));
  await page.locator('.home-chip').click();
  await page.waitForTimeout(300);
  check('㉓ 发现页点面包屑不触发任何跳转，仍是发现主页', atHome(await snap()));

  // ---------- I. 主页内切形态后，显式回主页入口依旧可用且不被形态污染 ----------
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  check('㉔ 主页切宫格后仍判定为发现主页', atHome(await snap()));

  check('无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
