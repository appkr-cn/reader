// 书架流程回归：默认发现版面 / 图标跳转 / 点封面阅读 / 返回主页 / 3D 交互 / 搜索 / 概览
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

async function ensureBooks() {
  const list = await (await fetch(`${API}/books`)).json();
  if (list.length >= 3) return list;
  const titles = ['首页测试 甲', '首页测试 乙', '首页测试 丙'];
  for (const title of titles) {
    const form = new FormData();
    const text = `第一章 开始\n${title} 的第一段正文，用于书架交互测试。\n\n第二章 结束\n${title} 的第二段正文。\n`;
    form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
    form.append('title', title);
    const res = await fetch(`${API}/books/import`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`导入测试书失败：${res.status}`);
  }
  return (await (await fetch(`${API}/books`)).json());
}

async function main() {
  await ensureBooks();
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // 1) 主页默认落在「发现」版面（3D 书架）
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('打开即发现版面', await page.locator('.shelf-book').count() >= 3 && await page.locator('.reader').count() === 0);
  check('面包屑标注发现', (await page.locator('.home-chip .chip-cur').textContent()).trim() === '发现');
  check('发现版面不渲染封面宫格', await page.locator('.cover-card').count() === 0);

  // 1b) 左上角品牌图标：从宫格跳回发现主页
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  check('底部书架入口可达宫格', await page.locator('.cover-card').count() >= 3);
  await page.locator('.brand-home').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('点左上角图标跳回发现主页', await page.locator('.shelf-book').count() >= 3 && await page.locator('.cover-card').count() === 0);

  // 切回宫格，继续验证宫格流程
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const tinyFonts = await page.evaluate(() => {
    const sels = ['.app-label', '.sec-count', '.dock button', '.stat .app-label', '.brand-text small', '.cat-no'];
    return sels.map(s => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; });
  });
  check('描述性小号文字不小于 12px', tinyFonts.every(v => v >= 12), tinyFonts.join(','));
  check('顶部无横向书单', await page.locator('.book-chip').count() === 0);
  check('书架面包屑存在', await page.locator('.home-top .home-chip').count() === 1);
  check('书架页导入入口存在', await page.locator('.home-import').count() === 1);
  check('宫格封面带阅读入口提示', await page.locator('.cover-card .face-open').count() >= 3);

  // 2) 点封面 → 阅读 → 返回书架
  const gridTitle = (await page.locator('.cover-card .card-title').first().textContent()).trim();
  await page.locator('.cover-card').first().click();
  await page.waitForSelector('.reader', { timeout: 8000 });
  await page.waitForFunction(() =>
    !!document.querySelector('.chapter-title') || !!document.querySelector('.pdf-stage'),
    null, { timeout: 8000 });
  check('点封面进入阅读', (await page.locator('.book-name').textContent()).trim() === gridTitle,
    `${gridTitle} / ${await page.locator('.book-name').textContent()}`);
  check('阅读页无书单条', await page.locator('.book-chip').count() === 0);
  await page.locator('.topbar .tb.back').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('返回落到发现主页', await page.locator('.shelf-book').count() >= 3 && await page.locator('.reader').count() === 0);

  // 3) 发现页：手风琴书架（已在发现版面，点击仍幂等）
  await page.locator('.dock button', { hasText: '发现' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('书架渲染', await page.locator('.shelf-book').count() >= 3);
  check('书架有一本选中', await page.locator('.shelf-book[aria-selected="true"]').count() === 1);
  // 首屏只有选中书被拿起；没有鼠标交互时不会有指针态
  check('首屏无指针态', await page.locator('.shelf-book.active').count() === 0);
  const spineWidths = await page.$$eval('.shelf-book', (els) => els.map((e) => e.getBoundingClientRect().width));
  check('首屏整排都是书脊宽', Math.max(...spineWidths) < Math.min(...spineWidths) * 1.6,
    spineWidths.map(Math.round).join(','));

  // 纵深叠排：悬停即选中并向上拿起，其余书前后层压、层次保持不变
  const selectedTitle = (await page.locator('.info-title').textContent()).trim();
  await page.locator('.shelf-book').first().hover();
  await page.waitForTimeout(800);
  check('悬停即出现指针态', await page.locator('.shelf-book.active').count() === 1);
  check('拿起的正是悬停那本', (await page.locator('.shelf-book.selected .cover-title').textContent()).trim()
    === selectedTitle, selectedTitle);

  const shelfWidths = await page.$$eval('.shelf-book', (els) => els.map((e) => e.getBoundingClientRect().width));
  check('拿起不改变书宽（不放大）', Math.max(...shelfWidths) - Math.min(...shelfWidths) < 16,
    shelfWidths.map(Math.round).join(','));
  const lifted = await page.locator('.shelf-book.selected').evaluate((e) => getComputedStyle(e).transform);
  check('选中书只做向上位移', /matrix\(1, 0, 0, 1, 0, -/.test(lifted), lifted);
  const boxes = await page.$$eval('.shelf-book', (els) => els.map((e) => e.getBoundingClientRect().x));
  check('书按顺序前后叠压（x 递增）', boxes.every((x, i) => i === 0 || x > boxes[i - 1]));

  // 指针离开书架 → 指针态收起，但选中的那本仍保持向上拿起（信息区不丢）
  await page.mouse.move(4, 4);
  await page.waitForTimeout(850);
  const restWidths = await page.$$eval('.shelf-book', (els) => els.map((e) => e.getBoundingClientRect().width));
  check('指针移开后指针态收起', await page.locator('.shelf-book.active').count() === 0);
  check('指针移开后书宽不变', Math.max(...restWidths) < Math.min(...restWidths) * 1.6,
    restWidths.map(Math.round).join(','));
  check('指针移开后选中书仍保持拿起', await page.locator('.shelf-book.selected').count() === 1);

  // 书名牌版面固定：所有书按同一宽度排版，切换选中只是显影，不重排
  // 用 layout 尺寸（getComputedStyle），不受书脊 rotateY 透视投影影响
  const titleLayout = await page.$$eval('.shelf-book .cover-title', (els) => els.map((e) => {
    const cs = getComputedStyle(e);
    return [Math.round(parseFloat(cs.width)),
      Math.round(parseFloat(cs.height) / parseFloat(cs.lineHeight))];
  }));
  const faceWidths = [...new Set(titleLayout.map((t) => t[0]))];
  check('书名牌宽度不随书宽变化', faceWidths.length === 1, faceWidths.join(','));

  await page.locator('.shelf-book').nth(2).hover();
  await page.waitForTimeout(140);
  const mid = await page.locator('.shelf-book').nth(2).evaluate((b) => {
    const t = b.querySelector('.cover-title');
    return { title: Math.round(parseFloat(getComputedStyle(t).width)), slot: Math.round(b.getBoundingClientRect().width) };
  });
  check('切换途中书名不重排', mid.title === faceWidths[0], `标题 ${mid.title} / 槽位 ${mid.slot}`);
  await page.waitForTimeout(600);
  const after = await page.locator('.shelf-book').nth(2).evaluate((b) => {
    const t = b.querySelector('.cover-title');
    const cs = getComputedStyle(t);
    return { title: Math.round(parseFloat(cs.width)), lines: Math.round(parseFloat(cs.height) / parseFloat(cs.lineHeight)) };
  });
  check('切换完成后书名版面一致', after.title === faceWidths[0] && after.lines === titleLayout[2][1],
    `标题 ${after.title} 行数 ${after.lines}`);

  // 点击书架只换选中，不进入阅读
  const pickedTitle = await page.locator('.shelf-book').first().getAttribute('title');
  await page.locator('.shelf-book').first().click();
  await page.waitForTimeout(700);
  check('点击书架不跳转阅读', await page.locator('.reader').count() === 0);
  check('点击书架只切换选中',
    await page.locator('.shelf-book[aria-selected="true"]').getAttribute('title') === pickedTitle);
  check('选中信息联动', (await page.locator('.info-title').textContent()).trim() === pickedTitle,
    `${pickedTitle} / ${(await page.locator('.info-title').textContent()).trim()}`);

  // 点击后移开指针：封面收起，但选中（信息区 / 开卷按钮目标）不变
  await page.mouse.move(4, 4);
  await page.waitForTimeout(850);
  check('移开指针后指针态收起', await page.locator('.shelf-book.active').count() === 0);
  check('移开指针后选中不丢', (await page.locator('.info-title').textContent()).trim() === pickedTitle);

  const counterBefore = (await page.locator('.ctrl-count').textContent()).replace(/\s+/g, ' ');
  const titleBefore = await page.locator('.info-title').textContent();
  await page.locator('.step-btn').nth(1).click();
  await page.waitForTimeout(700);
  const counterAfter = (await page.locator('.ctrl-count').textContent()).replace(/\s+/g, ' ');
  const titleAfter = (await page.locator('.info-title').textContent());
  check('轮播下一本计数推进', counterBefore !== counterAfter, `${counterBefore} -> ${counterAfter}`);
  check('轮播下一本信息联动', titleBefore !== titleAfter, `${titleBefore} -> ${titleAfter}`);

  // 方向键
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(650);
  const titleAfterKey = await page.locator('.info-title').textContent();
  check('方向键切换书籍', titleAfterKey !== titleAfter);

  // 拖动切换（鼠标落在书架中部会顺带选中中间那本，所以往右拖 = 退回上一本）
  const shelfBox = await page.locator('.shelf').boundingBox();
  const cy = shelfBox.y + shelfBox.height * 0.55;
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, cy);
  await page.mouse.down();
  await page.mouse.move(shelfBox.x + shelfBox.width / 2 + 150, cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const titleAfterDrag = await page.locator('.info-title').textContent();
  check('拖动切换书籍', titleAfterDrag !== titleAfterKey, `${titleAfterKey} -> ${titleAfterDrag}`);
  check('拖动不会误开书籍', await page.locator('.reader').count() === 0);
  check('拖动后指针停留不误拿起', await page.locator('.shelf-book.active').count() === 0);

  // 回车不开卷：阅读只由下方按钮触发
  await page.evaluate(() => document.activeElement?.blur());
  const titleBeforeEnter = (await page.locator('.info-title').textContent()).trim();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  check('回车不直接开卷', await page.locator('.reader').count() === 0);
  await page.locator('.open-btn').click();
  await page.waitForSelector('.reader', { timeout: 8000 });
  check('下方按钮打开选中书籍', (await page.locator('.book-name').textContent()).trim() === titleBeforeEnter);

  // 4) 阅读中点击分类 → 回到宫格
  await page.locator('.cat-item').nth(1).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  check('阅读中点分类回到宫格', await page.locator('.cover-card').count() >= 3 && await page.locator('.reader').count() === 0);

  // 5) 搜索：/ → 输入 → Enter
  await page.locator('.dock button', { hasText: '发现' }).click();
  await page.waitForSelector('.shelf-book');
  const targetTitle = (await page.locator('.info-title').textContent()).trim();
  await page.locator('.home-top .search-btn').click();
  await page.waitForSelector('.search-panel');
  await page.locator('.search-row input').fill(targetTitle.slice(0, 4));
  await page.waitForTimeout(250);
  check('搜索返回结果', await page.locator('.result-row').count() >= 1);
  await page.locator('.search-row input').press('Enter');
  await page.waitForSelector('.reader', { timeout: 8000 });
  await page.waitForFunction(() =>
    !!document.querySelector('.chapter-title') || !!document.querySelector('.pdf-stage'),
    null, { timeout: 8000 });
  check('搜索回车打开书籍', (await page.locator('.book-name').textContent()).trim() === targetTitle);

  // 6) 概览与主题
  await page.locator('.topbar .tb.back').click();
  await page.waitForSelector('.shelf-book');
  await page.locator('.dock button', { hasText: '我的' }).click();
  await page.waitForSelector('.me-panel');
  check('概览面板统计', await page.locator('.me-stats div').count() === 4);
  await page.locator('.theme-cell', { hasText: '羊皮纸' }).click();
  await page.waitForTimeout(400);
  check('主题切换写回 documentElement', await page.evaluate(() =>
    document.documentElement.dataset.theme === 'sepia' && document.documentElement.dataset.ui === 'light'));
  await page.locator('.theme-cell', { hasText: '护眼' }).click();
  await page.waitForTimeout(300);
  await page.locator('.me-head .esc-btn').click();

  // 7) 斜杠搜索 / Esc
  await page.keyboard.press('/');
  await page.waitForSelector('.search-panel');
  check('斜杠打开搜索', await page.locator('.search-panel').count() === 1);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Esc 关闭搜索', await page.locator('.search-panel').count() === 0);

  check('书架交互全程无控制台错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
