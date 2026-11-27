// 专项回归：顶部搜索区的「编辑书目」入口 + 已有书籍信息编辑台
// 需求原文：已有的书单没有可编辑的推荐语、作者设置等功能，
// 想在顶部搜索按钮区域设置一个可操作能力。
// 覆盖：顶部入口 / Teleport / 书单搜索 / 四字段编辑落库 / 书架信息区展示 /
// 清空推荐语 / 搜索结果行行内编辑定位 / 多本连续编辑统一保存 / dirty 关闭确认。
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
// 硬防护：本脚本会改书名/作者，绝不能打到生产（3001 后端 / 5173 前端）
if (/127\.0\.0\.1:(3001|5173)\b/.test(BASE) || /:3001\b/.test(API)) {
  throw new Error(`禁止指向生产环境：BASE=${BASE} API=${API}`);
}
const CAT = '编辑台测试分类';

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}
const listBooks = async () => (await fetch(`${API}/books`)).json();
const listCats = async () => (await fetch(`${API}/categories`)).json();
const cleanBooks = async () => {
  for (const b of await listBooks()) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
};
const importRaw = async (name, content, extra = {}) => {
  const form = new FormData();
  form.append('file', new Blob([content], { type: 'text/plain' }), name);
  for (const [k, v] of Object.entries(extra)) form.append(k, String(v));
  const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  return { status: res.status, data: await res.json() };
};
const bookByTitle = async (t) => (await listBooks()).find(b => b.title === t);
const titleInput = '.be-form input[aria-label="书名"]';
const authorInput = '.be-form input[aria-label="作者"]';
const recoInput = '.be-form textarea[aria-label="推荐语"]';
const catSelect = '.be-form select[aria-label="归属导航分类"]';
const saveBtn = '.be-foot .be-btn.primary';

async function main() {
  // ---------- 干净环境：清空书库 / 分类，建 1 个测试分类 ----------
  await cleanBooks();
  for (const c of await listCats()) {
    if (c.name === CAT) await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
  }
  await fetch(`${API}/settings`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sidebarCollapsed: false, flow: 'paginated' }),
  });
  const catRes = await fetch(`${API}/categories`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: CAT }),
  });
  check('测试分类创建成功', catRes.ok, String(catRes.status));
  const cat = (await listCats()).find(c => c.name === CAT);
  check('测试分类可读', !!cat, JSON.stringify((await listCats()).map(c => c.name)));

  const text = (tag) => `第一章 开始\n${tag} 的第一段正文内容，用于验证书籍信息编辑流程，字数足够通过解析质量校验。\n\n`
    + `第二章 结束\n${tag} 的收尾章节正文内容，确保解析成功并可正常打开阅读。\n`;
  const a = await importRaw('编辑测试_甲.txt', text('甲'), {
    title: '可编辑的甲', author: '原作者甲',
    recommendation: '原来的推荐语甲', categoryId: cat.id,
  });
  const b = await importRaw('编辑测试_乙.txt', text('乙'), { title: '可编辑的乙' });
  check('两本测试书导入成功', a.status === 201 && b.status === 201,
    `${a.status}/${b.status}`);
  check('甲初始带推荐语与分类',
    (await bookByTitle('可编辑的甲'))?.recommendation === '原来的推荐语甲'
    && (await bookByTitle('可编辑的甲'))?.categoryId === cat.id);

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });

  // ---------- A. 顶部搜索区的编辑入口 ----------
  check('顶部搜索区有编辑书目按钮', await page.locator('.home-top .edit-btn').count() === 1);
  check('编辑按钮 aria-label 明确',
    (await page.locator('.home-top .edit-btn').getAttribute('aria-label')) === '编辑书目信息');
  const adjacency = await page.locator('.home-top').evaluate(el => {
    const kids = [...el.children].map(c => c.className);
    const s = kids.findIndex(c => c.includes('search-btn'));
    const e = kids.findIndex(c => c.includes('edit-btn'));
    return { s, e, delta: e - s };
  });
  check('编辑按钮紧邻搜索按钮', adjacency.delta === 1, JSON.stringify(adjacency));

  await page.locator('.home-top .edit-btn').click();
  await page.waitForSelector('.be-panel', { timeout: 8000 });
  check('编辑台 Teleport 到 body',
    await page.locator('.be-layer').evaluate(el => el.parentElement === document.body));
  check('书单列出全部 2 本', await page.locator('.be-row').count() === 2,
    String(await page.locator('.be-row').count()));
  check('表单四个字段齐全',
    await page.locator(titleInput).count() === 1 && await page.locator(authorInput).count() === 1
    && await page.locator(recoInput).count() === 1 && await page.locator(catSelect).count() === 1);
  check('无改动时保存按钮禁用', await page.locator(saveBtn).isDisabled());

  // ---------- B. 书单搜索过滤 ----------
  await page.locator('.be-search input').fill('乙');
  await page.waitForTimeout(150);
  check('书单搜索按书名过滤',
    await page.locator('.be-row').count() === 1
    && (await page.locator('.be-row').first().textContent()).includes('可编辑的乙'));
  await page.locator('.be-search input').fill('');
  await page.waitForTimeout(150);
  check('清空搜索恢复全部书', await page.locator('.be-row').count() === 2);

  // ---------- C. 逐本字段预填 + 单本编辑保存 ----------
  await page.locator('.be-row', { hasText: '可编辑的甲' }).click();
  check('书名预填为库内值', await page.locator(titleInput).inputValue() === '可编辑的甲');
  check('作者预填为库内值', await page.locator(authorInput).inputValue() === '原作者甲');
  check('推荐语预填为库内值', await page.locator(recoInput).inputValue() === '原来的推荐语甲');
  check('归属导航预填为库内值', await page.locator(catSelect).inputValue() === String(cat.id));
  check('归属导航含「未分类」与测试分类',
    (await page.locator(`${catSelect} option`).allTextContents()).includes('未分类')
    && (await page.locator(`${catSelect} option`).allTextContents()).includes(CAT));

  await page.locator(titleInput).fill('改过的甲');
  await page.locator(authorInput).fill('改过的作者');
  await page.locator(recoInput).fill('新的推荐语：值得反复读。');
  await page.locator(catSelect).selectOption('');
  check('该行出现未保存标记', await page.locator('.be-row.dirty').count() === 1);
  check('保存按钮显示 1 本待保存',
    (await page.locator(saveBtn).textContent()).includes('保存修改（1）'),
    await page.locator(saveBtn).textContent());
  await page.locator(saveBtn).click();
  await page.waitForFunction(() =>
    document.querySelector('.be-note')?.textContent.includes('已保存 1 本'),
    null, { timeout: 10000 });
  const updated = await bookByTitle('改过的甲');
  check('书名 / 作者 / 推荐语 / 分类均已落库',
    !!updated && updated.author === '改过的作者'
    && updated.recommendation === '新的推荐语：值得反复读。'
    && updated.categoryId == null, JSON.stringify(updated));
  check('保存后 dirty 清零', await page.locator('.be-row.dirty').count() === 0);

  // 手动改过的书不应被「重新识别」覆盖
  const re = await (await fetch(`${API}/books/reidentify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  })).json();
  check('手动改过的书名不被重新识别覆盖',
    !!(await bookByTitle('改过的甲')) && re.skipped >= 1, JSON.stringify(re));

  // ---------- D. 修改反映到书架信息区 ----------
  await page.locator('.be-foot .be-btn.ghost').click();
  await page.waitForSelector('.be-panel', { state: 'hidden' });
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  await page.locator('.shelf-book', { hasText: '改过的甲' }).first().click();
  await page.waitForFunction(() =>
    document.querySelector('.info-title')?.textContent.includes('改过的甲'),
    null, { timeout: 8000 });
  check('书架信息区显示新书名',
    (await page.locator('.info-title').textContent()).includes('改过的甲'));
  check('书架信息区显示新推荐语',
    (await page.locator('.book-info .info-reco').textContent()).includes('新的推荐语'),
    await page.locator('.book-info .info-reco').textContent());

  // ---------- E. 清空推荐语后信息区不再渲染 ----------
  await page.locator('.home-top .edit-btn').click();
  await page.waitForSelector('.be-panel');
  await page.locator('.be-row', { hasText: '改过的甲' }).click();
  await page.locator(recoInput).fill('');
  await page.locator(saveBtn).click();
  await page.waitForFunction(() =>
    document.querySelector('.be-note')?.textContent.includes('已保存 1 本'),
    null, { timeout: 10000 });
  check('API 中推荐语已清空', (await bookByTitle('改过的甲'))?.recommendation === '');
  await page.locator('.be-foot .be-btn.ghost').click();
  await page.waitForSelector('.be-panel', { state: 'hidden' });
  await page.waitForFunction(() => !document.querySelector('.info-reco'), null, { timeout: 8000 });
  check('书架信息区不再显示推荐语', await page.locator('.book-info .info-reco').count() === 0);

  // ---------- F. 搜索结果行的行内编辑入口 ----------
  await page.locator('.home-top .search-btn').click();
  await page.waitForSelector('.search-panel');
  await page.locator('.search-row input').fill('可编辑的乙');
  await page.waitForTimeout(250);
  check('搜索结果行仍保留 button.result-row',
    await page.locator('.result-item .result-row').count() === 1);
  check('搜索结果行有编辑入口', await page.locator('.result-item .result-edit').count() === 1);
  await page.locator('.result-item .result-edit').click();
  await page.waitForSelector('.be-panel', { timeout: 8000 });
  // 搜索层有 fade 过渡，等淡出完成再断言（编辑台 z-index 更高，过程中不会串层）
  await page.waitForSelector('.search-panel', { state: 'hidden', timeout: 6000 });
  check('行内编辑关闭搜索层', await page.locator('.search-panel').count() === 0);
  check('行内编辑定位到该书',
    (await page.locator('.be-row.on').textContent()).includes('可编辑的乙'),
    await page.locator('.be-row.on').textContent());
  check('行内编辑不进入阅读页', await page.locator('.reader').count() === 0);

  // ---------- G. 多本连续编辑、草稿保留、统一保存、dirty 关闭确认 ----------
  await page.locator(titleInput).fill('乙改名了');
  await page.locator('.be-row', { hasText: '改过的甲' }).click();
  await page.locator(authorInput).fill('甲的新作者');
  check('两本都标记为 dirty', await page.locator('.be-row.dirty').count() === 2,
    String(await page.locator('.be-row.dirty').count()));
  check('保存按钮显示 2 本待保存',
    (await page.locator(saveBtn).textContent()).includes('保存修改（2）'),
    await page.locator(saveBtn).textContent());
  await page.locator('.be-row', { hasText: '可编辑的乙' }).click();
  check('切书不丢未保存草稿', await page.locator(titleInput).inputValue() === '乙改名了');

  await page.keyboard.press('Escape');
  check('ESC 触发未保存修改确认', await page.locator('.be-confirm').count() === 1);
  await page.locator('.be-confirm button', { hasText: '继续编辑' }).click();
  check('「继续编辑」保留编辑台与改动',
    await page.locator('.be-confirm').count() === 0
    && await page.locator('.be-panel').count() === 1
    && await page.locator('.be-row.dirty').count() === 2);

  await page.locator(saveBtn).click();
  await page.waitForFunction(() =>
    document.querySelector('.be-note')?.textContent.includes('已保存 2 本'),
    null, { timeout: 12000 });
  const books2 = await listBooks();
  check('两本修改一次性落库',
    books2.some(x => x.title === '乙改名了')
    && books2.some(x => x.title === '改过的甲' && x.author === '甲的新作者'),
    JSON.stringify(books2.map(x => ({ t: x.title, a: x.author }))));
  await page.keyboard.press('Escape');
  await page.waitForSelector('.be-panel', { state: 'hidden' });
  check('无改动时 ESC 直接关闭', await page.locator('.be-panel').count() === 0);

  // ---------- H. 编辑台按当前导航范围筛选书单 ----------
  // 把「乙改名了」归到测试分类，甲留在未分类：分类页打开时只应看到乙
  const yId = (await bookByTitle('乙改名了'))?.id;
  await fetch(`${API}/books/${yId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ categoryId: cat.id }),
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 8000 });

  await page.locator('.cat-item', { hasText: CAT }).click();
  await page.waitForTimeout(450);
  await page.locator('.home-top .edit-btn').click();
  await page.waitForSelector('.be-panel', { timeout: 8000 });
  check('分类页打开：范围标签显示该导航名',
    (await page.locator('.be-scope strong').textContent()).trim() === CAT,
    await page.locator('.be-scope strong').textContent());
  check('分类页打开：左栏只列该导航下的书',
    await page.locator('.be-row').count() === 1
    && (await page.locator('.be-row').first().textContent()).includes('乙改名了'),
    String(await page.locator('.be-row').count()));
  await page.locator('.be-foot .be-btn.ghost').click();
  await page.waitForSelector('.be-panel', { state: 'hidden' });

  await page.locator('.brand-home').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  await page.waitForTimeout(350);
  await page.locator('.home-top .edit-btn').click();
  await page.waitForSelector('.be-panel', { timeout: 8000 });
  check('主页打开：范围标签为全部书单',
    (await page.locator('.be-scope strong').textContent()).trim() === '全部书单',
    await page.locator('.be-scope strong').textContent());
  check('主页打开：列出全部书单', await page.locator('.be-row').count() === 2,
    String(await page.locator('.be-row').count()));

  // ---------- I. 保存并关闭 + 推荐语回传到书架信息区 ----------
  await page.locator('.be-row', { hasText: '乙改名了' }).click();
  await page.locator(recoInput).fill('回传测试推荐语');
  await page.locator('.be-foot .be-btn.ghost').click();   // footer 的「关闭」
  await page.waitForSelector('.be-confirm', { timeout: 6000 });
  check('未保存关闭确认条提供「保存并关闭」主操作',
    await page.locator('.be-confirm .be-btn.primary', { hasText: '保存并关闭' }).count() === 1);
  await page.locator('.be-confirm .be-btn.primary').click();
  await page.waitForSelector('.be-panel', { state: 'hidden', timeout: 12000 });
  check('保存并关闭后推荐语已落库',
    (await bookByTitle('乙改名了'))?.recommendation === '回传测试推荐语',
    String((await bookByTitle('乙改名了'))?.recommendation));
  // 关闭后书架自动定位到刚编辑的那本：信息区书名与推荐语同时到位
  await page.waitForFunction(() =>
    document.querySelector('.info-title')?.textContent.includes('乙改名了'),
    null, { timeout: 8000 });
  check('关闭后书架选中定位到刚编辑的书',
    (await page.locator('.info-title').textContent()).includes('乙改名了'));
  check('推荐语回传到书架信息区',
    await page.locator('.book-info .info-reco').count() === 1
    && (await page.locator('.book-info .info-reco').textContent()).includes('回传测试推荐语'),
    await page.locator('.book-info .info-reco').count()
      ? await page.locator('.book-info .info-reco').textContent() : '(无)');

  check('全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  // ---------- 清理 ----------
  await cleanBooks();
  for (const c of await listCats()) {
    if (c.name === CAT) await fetch(`${API}/categories/${c.id}`, { method: 'DELETE' });
  }
  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
