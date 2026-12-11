// 专项回归：全局内容判重（SHA-256）与重复文件清理入口
// 判据只对上传的原始字节算哈希，文件名 / 书名不参与判定（同名不同内容必须放行）。
import fs from 'node:fs';
import path from 'node:path';

import { launch } from './_browser.mjs';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
// 本脚本会真实删除重复副本，禁止误指生产后端
if (/127\.0\.0\.1:3104\b|localhost:3104\b/.test(process.env.READER_TEST_API)) {
  throw new Error('判重专项会删除数据，禁止指向生产 3104');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;

const fixtureDir = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });
const X = '第一章 判重正文\n这是用于验证内容哈希判重的原始文件正文，字数足够通过解析质量校验。\n\n第二章 结束\n收尾章节内容。\n';
const Y = '第一章 另一本书\n这是同名但内容完全不同的另一份文件，用来验证不会按文件名误杀。\n\n第二章 结束\n另一份收尾章节内容。\n';
const Z = '第一章 全新的一本\n这是第三本内容独立的书，用来验证批量里只有重复项被跳过。\n\n第二章 结束\n第三本收尾章节内容。\n';
const fOriginal = path.join(fixtureDir, '判重_原本.txt');
const fCopy = path.join(fixtureDir, '判重_改名副本.txt');
const fNew = path.join(fixtureDir, '判重_新书.txt');
fs.writeFileSync(fOriginal, X);
fs.writeFileSync(fCopy, X);        // 字节完全相同、文件名不同
fs.writeFileSync(fNew, Z);

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}
const listBooks = async () => (await fetch(`${API}/books`)).json();
const cleanBooks = async () => {
  for (const b of await listBooks()) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
};
const dupGroups = async () => (await fetch(`${API}/books/duplicates`)).json();
const importRaw = async (name, content, extra = {}) => {
  const form = new FormData();
  form.append('file', new Blob([content], { type: 'text/plain' }), name);
  for (const [k, v] of Object.entries(extra)) form.append(k, String(v));
  const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  return { status: res.status, data: await res.json() };
};
const checkHashes = async (hashes) => (await fetch(`${API}/books/check-duplicates`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ hashes }),
})).json();

async function main() {
  await cleanBooks();
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const dialogs = [];
  page.on('pageerror', e => errors.push(e.message));
  // 409 是判重命中的预期结果，浏览器会记一条资源加载错误，不计入噪声断言
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (/409|415/.test(m.text())) return;
    errors.push(m.text());
  });
  page.on('dialog', async d => { dialogs.push(d.message()); await d.accept(); });
  await page.goto(BASE, { waitUntil: 'networkidle' });

  // ---------- A. 后端权威判重 ----------
  const a = await importRaw('dup-A.txt', X);
  check('首次导入成功并返回内容指纹',
    a.status === 201 && /^[a-f0-9]{64}$/.test(a.data.contentHash || '') && a.data.fileSize > 0,
    JSON.stringify(a.data).slice(0, 160));
  const hx = a.data.contentHash;
  const b = await importRaw('dup-B.txt', X);
  check('同内容不同文件名被拦截', b.status === 409 && b.data.code === 'duplicate',
    `${b.status} ${JSON.stringify(b.data).slice(0, 140)}`);
  check('409 返回库内已有书信息', !!b.data.duplicateOf?.id && !!b.data.duplicateOf?.title,
    JSON.stringify(b.data.duplicateOf));
  const c = await importRaw('dup-A.txt', Y);
  check('同名不同内容正常放行（不误杀）', c.status === 201 && c.data.contentHash !== hx, `${c.status}`);
  const hy = c.data.contentHash;
  const d = await importRaw('dup-D.txt', X, { force: 'true' });
  check('force=true 显式放行重复内容', d.status === 201, `${d.status}`);
  const chk = await checkHashes([hx, hy, '0'.repeat(64)]);
  check('预检接口精确命中已有哈希',
    Object.keys(chk.matches || {}).length === 2 && !!chk.matches[hx] && !!chk.matches[hy],
    JSON.stringify(chk.matches).slice(0, 160));
  const g1 = await dupGroups();
  check('重复组接口按哈希分组',
    g1.groups.length === 1 && g1.groups[0].count === 2 && g1.redundant === 1,
    JSON.stringify(g1).slice(0, 200));
  const books1 = await listBooks();
  check('列表每本都带 contentHash 与 fileSize',
    books1.length === 3 && books1.every(bk => /^[a-f0-9]{64}$/.test(bk.contentHash || '') && bk.fileSize > 0),
    String(books1.length));
  await cleanBooks();
  check('清空后重复组归零', (await dupGroups()).groups.length === 0);

  // ---------- B. 整理台预检：默认跳过重复 ----------
  await page.locator('.home-import input[type=file]').setInputFiles(fOriginal);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  const h1 = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
  await page.locator('.org-btn.primary').click();
  await h1;
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  check('UI 导入原本书成功', (await listBooks()).length === 1);

  await page.locator('.home-import input[type=file]').setInputFiles([fCopy, fNew]);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  await page.waitForSelector('.org-dup', { timeout: 10000 });
  check('整理台标记出重复文件', await page.locator('.org-dup').count() === 1,
    String(await page.locator('.org-dup').count()));
  const dupText = await page.locator('.org-dup-text').first().textContent();
  check('重复提示指向库内已有书名', dupText.includes('判重_原本'), dupText);
  const headText = await page.locator('.org-head-mid').textContent();
  check('头部显示检测到 1 本已存在', headText.includes('检测到 1 本已存在'), headText);
  const btnText = await page.locator('.org-btn.primary').textContent();
  check('确认按钮只计未重复的书', btnText.includes('（1 本）'), btnText);
  const h2 = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
  await page.locator('.org-btn.primary').click();
  await h2;
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  const afterB = await listBooks();
  check('重复项未入库、新书正常入库', afterB.length === 2 && dialogs.length === 0,
    `books=${afterB.length} dialogs=${dialogs.length}`);

  // ---------- C. 「仍要导入」显式放行 ----------
  await page.locator('.home-import input[type=file]').setInputFiles(fCopy);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  await page.waitForSelector('.org-dup', { timeout: 10000 });
  await page.locator('.org-dup-force input').check();
  check('勾选「仍要导入」后重新计入该本',
    (await page.locator('.org-btn.primary').textContent()).includes('（1 本）'));
  const h3 = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
  await page.locator('.org-btn.primary').click();
  await h3;
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  check('force 后重复副本确实入库', (await listBooks()).length === 3, String((await listBooks()).length));
  check('重复组随之出现', (await dupGroups()).groups.length === 1);

  // ---------- D. 预检失效时后端 409 兜底 ----------
  await page.route('**/api/books/check-duplicates', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ matches: {} }) }));
  await page.locator('.home-import input[type=file]').setInputFiles(fCopy);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  await page.waitForTimeout(400);
  check('预检不可用时整理台不标重复', await page.locator('.org-dup').count() === 0);
  const h4 = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
  await page.locator('.org-btn.primary').click();
  await h4;
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  await page.waitForTimeout(300);
  const lastMsg = dialogs.at(-1) || '';
  check('后端 409 归入跳过清单并汇总',
    lastMsg.includes('已跳过 1 本重复') && lastMsg.includes('已在书架、已跳过'), dialogs.join(' | '));
  check('兜底路径未产生新书', (await listBooks()).length === 3, String((await listBooks()).length));
  await page.unroute('**/api/books/check-duplicates');

  // ---------- E. 书架「找出重复」清理入口 ----------
  await page.locator('.side .cat-item', { hasText: '全部书籍' }).first().click();
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  await page.locator('.manage-toggle').click();
  check('管理条出现「找出重复」入口',
    await page.locator('.manage-bar .mb-btn', { hasText: '找出重复' }).count() === 1);
  await page.locator('.manage-bar .mb-btn', { hasText: '找出重复' }).click();
  await page.waitForSelector('.meta-toast', { timeout: 5000 });
  const toast = await page.locator('.meta-toast').textContent();
  check('清理入口报出重复组数', toast.includes('发现 1 组重复'), toast);
  check('多余副本被自动选中', await page.locator('.cover-card.on').count() === 1,
    String(await page.locator('.cover-card.on').count()));
  await page.locator('.manage-bar .mb-btn.danger').click();
  await page.locator('.confirm-panel .mb-btn.danger.solid').click();
  await page.waitForFunction(() => document.querySelectorAll('.cover-card.on').length === 0,
    null, { timeout: 10000 });
  check('清理后重复组归零', (await dupGroups()).groups.length === 0,
    JSON.stringify(await dupGroups()).slice(0, 160));
  check('清理只删除多余副本', (await listBooks()).length === 2, String((await listBooks()).length));

  check('全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));
  await cleanBooks();
  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
