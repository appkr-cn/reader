// 专项回归：批量导入「整理台」+ 推荐语落库与书架展示
// 需求原文：右上角导入改为多选；选中后先逐本整理（书名精简 / 作者 / 归属导航 /
// 推荐语），确认后才解析入库；推荐语展示在书架模式选中书的信息区书名之后。
import fs from 'node:fs';
import path from 'node:path';

import { launch } from './_browser.mjs';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const CAT = '整理台测试分类';

const fixtureDir = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(fixtureDir, { recursive: true });
const f1 = path.join(fixtureDir, '批量整理_甲.txt');
const f2 = path.join(fixtureDir, '批量整理_乙.txt');
const f3 = path.join(fixtureDir, '批量整理_丙.txt');
const bad = path.join(fixtureDir, '不可识别的坏文件.xyz');
const body = (name) =>
  `第一章 开始\n${name} 的第一段正文内容，用于验证批量导入整理流程能正常解析并建立目录骨架，字数足够通过质量校验。\n\n`
  + `第二章 结束\n${name} 的收尾章节正文内容，确保解析成功。\n`;
fs.writeFileSync(f1, body('甲'));
fs.writeFileSync(f2, body('乙'));
fs.writeFileSync(f3, body('丙'));
fs.writeFileSync(bad, Buffer.from([0x00, 0x01, 0x02, 0x03, 0xff, 0xfe, 0x00, 0x10]));

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};
const listBooks = async () => (await fetch(`${API}/books`)).json();

async function main() {
  // 干净环境：清空书库与遗留测试分类
  for (const b of await listBooks()) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  const cats0 = await (await fetch(`${API}/categories`)).json();
  for (const c of cats0) {
    if (c.name === CAT) await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
  }

  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // 末尾会故意导入一个无法识别的文件来验证「失败清单」，该请求预期返回 415，
  // 浏览器会把它记成一条资源加载错误，属于预期噪声，不计入控制台错误断言。
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (/Failed to load resource: the server responded with a status of 415/.test(m.text())) return;
    errors.push(m.text());
  });
  await page.goto(BASE, { waitUntil: 'networkidle' });

  // 用 UI 新建分类，顺便确认新增「管理」按钮后「新建分类」入口仍可用
  await page.locator('.add-btn').click();
  await page.locator('.side-add input').fill(CAT);
  await page.locator('.side-add input').press('Enter');
  await page.waitForFunction((name) =>
    [...document.querySelectorAll('.cat-item')].some(el => el.textContent.includes(name)),
    CAT, { timeout: 6000 });
  const cats = await (await fetch(`${API}/categories`)).json();
  const cat = cats.find(c => c.name === CAT);
  check('测试分类已创建', !!cat, JSON.stringify(cats.map(c => c.name)));

  // ---------- A. 多选后先弹整理台，不立即解析 ----------
  check('导入入口支持多选', await page.locator('.home-import input[type=file]').getAttribute('multiple') !== null);
  await page.locator('.home-import input[type=file]').setInputFiles([f1, f2]);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  check('多选 2 个文件后进入整理台', await page.locator('.org-row').count() === 2,
    String(await page.locator('.org-row').count()));
  check('整理台列出全部待导入文件',
    (await page.locator('.org-file').allTextContents()).some(t => t.includes('批量整理_甲.txt'))
    && (await page.locator('.org-file').allTextContents()).some(t => t.includes('批量整理_乙.txt')));
  check('确认前没有解析遮罩', await page.locator('.import-overlay').count() === 0);
  check('确认前书库仍为空', (await listBooks()).length === 0);
  check('整理台提示确认后才入库',
    (await page.locator('.org-head-mid').textContent()).includes('确认后'),
    await page.locator('.org-head-mid').textContent());

  // ---------- B. 逐本字段齐全且可编辑 ----------
  check('每本都有书名输入框', await page.locator('.org-row .f-title input').count() === 2);
  check('每本都有作者输入框', await page.locator('.org-row .f-author input').count() === 2);
  check('每本都有归属导航下拉', await page.locator('.org-row .f-cat select').count() === 2);
  check('每本都有推荐语文本域', await page.locator('.org-row .f-reco textarea').count() === 2);
  const draftTitle = await page.locator('.org-row .f-title input').first().inputValue();
  check('书名预填为文件名精简结果', draftTitle.includes('批量整理_甲'), draftTitle);

  await page.locator('.org-row').nth(0).locator('.f-title input').fill('精简后的甲');
  await page.locator('.org-row').nth(0).locator('.f-author input').fill('甲作者');
  await page.locator('.org-row').nth(0).locator('.f-reco textarea').fill('甲书推荐语：值得慢慢读。');
  await page.locator('.org-row').nth(0).locator('.f-cat select').selectOption(String(cat.id));
  check('逐本字段可编辑',
    (await page.locator('.org-row').nth(0).locator('.f-title input').inputValue()) === '精简后的甲'
    && (await page.locator('.org-row').nth(0).locator('.f-reco textarea').inputValue()).includes('值得慢慢读'));

  // ---------- C. 统一归类 / 移除 / 追加 ----------
  await page.locator('.org-bulk select').selectOption(String(cat.id));
  await page.locator('.org-bulk-apply').click();
  const catValues = await page.locator('.org-row .f-cat select')
    .evaluateAll(els => els.map(el => el.value));
  check('统一归类应用到全部', catValues.length === 2 && catValues.every(v => v === String(cat.id)),
    JSON.stringify(catValues));

  await page.locator('.org-remove').nth(1).click();
  check('可移除待导入文件', await page.locator('.org-row').count() === 1);
  await page.locator('.org-hidden-file').setInputFiles(f3);
  check('可追加文件', await page.locator('.org-row').count() === 2);
  check('追加文件沿用统一归类',
    (await page.locator('.org-row .f-cat select').evaluateAll(els => els.map(el => el.value)))
      .every(v => v === String(cat.id)));

  // ---------- D. 确认后才逐本解析入库 ----------
  const shown = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
  await page.locator('.org-btn.primary').click();
  await shown;
  const hintText = await page.locator('.import-hint').textContent();
  check('批量导入显示逐本解析提示', /解析|骨架/.test(hintText), hintText);
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.shelf-book').length >= 2,
    null, { timeout: 10000 });
  check('整理台确认后关闭', await page.locator('.org-panel').count() === 0);

  const books = await listBooks();
  check('只导入整理台里留下的 2 本', books.length === 2, String(books.length));
  const b1 = books.find(b => b.fileName === '批量整理_甲.txt');
  const b3 = books.find(b => b.fileName === '批量整理_丙.txt');
  check('被移除的文件没有入库', !books.some(b => b.fileName === '批量整理_乙.txt'));
  check('精简重命名落库', b1?.title === '精简后的甲', String(b1?.title));
  check('作者落库', b1?.author === '甲作者', String(b1?.author));
  check('推荐语落库', b1?.recommendation === '甲书推荐语：值得慢慢读。', String(b1?.recommendation));
  check('逐本归属导航落库', Number(b1?.categoryId) === Number(cat.id),
    JSON.stringify({ got: b1?.categoryId, expect: cat.id }));
  check('追加文件也归入指定导航', Number(b3?.categoryId) === Number(cat.id),
    JSON.stringify({ got: b3?.categoryId, expect: cat.id }));

  const detail = await (await fetch(`${API}/books/${b1.id}`)).json();
  check('详情接口返回 recommendation', detail.recommendation === '甲书推荐语：值得慢慢读。',
    String(detail.recommendation));
  const put = await fetch(`${API}/books/${b1.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recommendation: '改过的推荐语' }),
  });
  check('PUT 可更新推荐语', put.ok, String(put.status));
  const updated = await (await fetch(`${API}/books/${b1.id}`)).json();
  check('更新后能读到新推荐语', updated.recommendation === '改过的推荐语', String(updated.recommendation));

  // ---------- E. 推荐语展示在书架选中书的信息区（书名之后、开始阅读区域内） ----------
  // 前端 books 是导入时刷新的快照，断言落地时的推荐语即可（PUT 为接口级校验）
  await page.locator('.shelf-book', { hasText: '精简后的甲' }).first().click();
  await page.waitForFunction(() => document.querySelector('.info-title')?.textContent.includes('精简后的甲'),
    null, { timeout: 6000 });
  check('书架信息区书名与选中书一致',
    (await page.locator('.info-title').textContent()).includes('精简后的甲'));
  check('推荐语展示在信息区内', await page.locator('.book-info .info-reco').count() === 1);
  check('推荐语文本正确',
    (await page.locator('.book-info .info-reco').textContent()).includes('甲书推荐语：值得慢慢读。'),
    await page.locator('.book-info .info-reco').textContent());
  const recoOrder = await page.locator('.book-info .info-head').evaluate(el => {
    const kids = [...el.children].map(c => c.className);
    const title = el.querySelector('.info-title');
    const reco = el.querySelector('.info-reco');
    const tr = title.getBoundingClientRect();
    const rr = reco.getBoundingClientRect();
    return {
      kids,
      recoIdx: kids.findIndex(c => c.includes('info-reco')),
      titleIdx: kids.findIndex(c => c.includes('info-title')),
      // 同一行：竖直区间重叠，且推荐语起点在书名终点右侧
      sameLine: rr.top < tr.bottom - 4 && rr.bottom > tr.top + 4,
      rightOfTitle: rr.left >= tr.right - 1,
    };
  });
  check('推荐语位于书名之后（同一行右侧）',
    recoOrder.recoIdx > recoOrder.titleIdx && recoOrder.sameLine && recoOrder.rightOfTitle,
    JSON.stringify(recoOrder));
  check('信息区仍有开始阅读按钮', await page.locator('.book-info .open-btn').count() === 1);

  // ---------- F. 单本失败不阻断，并给出失败清单 ----------
  let alertMsg = '';
  page.once('dialog', async d => { alertMsg = d.message(); await d.accept(); });
  await page.locator('.home-import input[type=file]').setInputFiles(bad);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  const shown2 = page.waitForSelector('.import-hint', { state: 'visible', timeout: 15000 });
  await page.locator('.org-btn.primary').click();
  await shown2;
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  check('失败清单给出提示', alertMsg.includes('以下未成功'), alertMsg);
  check('失败文件未入库', (await listBooks()).length === 2, String((await listBooks()).length));

  check('全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
