// 浮层开合回归：阅读页「Aa 字体与版式」「⚙ 内容管理」、侧栏「＋ 新建分类」
// 三个区域都必须遵守「点外部空白处收起」。
// 对应反馈：鼠标移出后点击非模块区域未能关闭窗口。

import { launch } from './_browser.mjs';
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

// 自己造一本书，不依赖库里现成内容（dedupe / e2e 会把书清空）
async function ensureBook() {
  const list = await (await fetch(`${API}/books`)).json();
  if (list.length) return list[0].id;
  const text = '第一章 起步\n浮层测试用的正文段落，内容足够通过导入质量校验。\n\n'
    + '第二章 收束\n第二段正文，确保章节切分正常。\n';
  const form = new FormData();
  form.append('file', new Blob([text], { type: 'text/plain' }), 'popover-test.txt');
  form.append('title', '浮层开合测试');
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`造样本失败：${r.status}`);
  const book = await r.json();
  return book.id;
}

async function main() {
  const bookId = await ensureBook();
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  try {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForSelector('.shelf-book', { timeout: 10000 });
    await page.locator('.dock button', { hasText: '宫格' }).click();
    await page.waitForSelector('.cover-card');
    await page.locator('.cover-card').first().click();
    await page.waitForSelector('.reader .topbar', { timeout: 10000 });

    // ---------- A. 字体与版式 ----------
    await page.locator('.tb-layout').click();
    await page.waitForSelector('.layout-pop', { timeout: 4000 });
    check('Aa 打开版式浮层', await page.locator('.layout-pop').count() === 1);
    await page.locator('.layout-pop .pop-head strong').click();
    await page.waitForTimeout(180);
    check('点浮层内部不关闭', await page.locator('.layout-pop').count() === 1);
    await page.locator('.book-name').click();
    await page.waitForSelector('.layout-pop', { state: 'hidden', timeout: 3000 });
    check('点外部空白关闭版式浮层', await page.locator('.layout-pop').count() === 0);

    await page.locator('.tb-layout').click();
    await page.waitForSelector('.layout-pop');
    await page.locator('.tb-layout').click();
    await page.waitForSelector('.layout-pop', { state: 'hidden', timeout: 3000 });
    check('再点 Aa 自身可收起', await page.locator('.layout-pop').count() === 0);

    // ---------- B. 内容管理 ----------
    await page.locator('.tb-manage').click();
    await page.waitForSelector('.manage-pop', { timeout: 4000 });
    check('⚙ 打开内容管理浮层', await page.locator('.manage-pop').count() === 1);
    const note = await page.locator('.manage-pop .pop-note').textContent();
    check('内容管理文案指向左下角「管理」', note.includes('左下角') && !note.includes('⋯'), note);
    await page.locator('.bottombar .lbl').first().click();
    await page.waitForSelector('.manage-pop', { state: 'hidden', timeout: 3000 });
    check('点外部空白关闭内容管理', await page.locator('.manage-pop').count() === 0);

    // 打开 Aa 后再点 ⚙：两个浮层互斥，只剩内容管理
    await page.locator('.tb-layout').click();
    await page.waitForSelector('.layout-pop');
    await page.locator('.tb-manage').click();
    await page.waitForSelector('.manage-pop');
    check('两个浮层互斥', await page.locator('.layout-pop').count() === 0);
    await page.locator('.book-name').click();
    await page.waitForSelector('.manage-pop', { state: 'hidden', timeout: 3000 });

    // ---------- C. 侧栏新建分类 ----------
    await page.locator('.add-btn').click();
    await page.waitForSelector('.side-add input', { timeout: 4000 });
    check('新建分类展开输入框', await page.locator('.side-add input').count() === 1);
    await page.locator('.side-add input').click();
    await page.waitForTimeout(150);
    check('点输入框内部不收起', await page.locator('.side-add input').count() === 1);
    await page.locator('.book-name').click();
    await page.waitForSelector('.side-add input', { state: 'hidden', timeout: 3000 });
    check('点外部空白收起新建输入框', await page.locator('.side-add input').count() === 0);

    // 重开一次，确认状态没有卡死
    await page.locator('.add-btn').click();
    await page.waitForSelector('.side-add input', { timeout: 4000 });
    check('收起后可再次展开', await page.locator('.side-add input').count() === 1);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.side-add input', { state: 'hidden', timeout: 3000 });
    check('Esc 也可收起', await page.locator('.side-add input').count() === 0);

    check('全程无控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    await browser.close();
    // 只删自己造的书，不动库里原有内容
    const own = (await (await fetch(`${API}/books`)).json()).filter(b => b.id === bookId);
    if (own.length && own[0].title === '浮层开合测试') {
      await fetch(`${API}/books/${bookId}`, { method: 'DELETE' });
    }
  }

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
