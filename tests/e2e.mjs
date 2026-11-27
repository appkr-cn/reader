import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会导入并删除书籍，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const tmp = path.join(process.cwd(), 'tests', 'fixtures');
fs.mkdirSync(tmp, { recursive: true });

const txtPath = path.join(tmp, 'e2e-book.txt');
const longChapter = Array.from({ length: 45 }, (_, i) =>
  `这是第一章的第${i + 1}段正文内容，用于验证固定高度分页功能是否正常工作，文字足够多以便产生多个页面。`
).join('\n\n');
fs.writeFileSync(txtPath, `第一章 开始\n这是端到端测试的第一章正文，内容需要被正确解析并显示在阅读器中。\n\n${longChapter}\n\n第二章 过程\n这是第二章的正文，用于验证翻页功能是否正常。\n\n第三章 结束\n这是第三章的正文，用于验证进度保存。\n`);

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
}

async function main() {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  check('页面加载无运行时错误', errors.length === 0, errors.join(' | '));
  check('侧栏分类渲染', await page.locator('.cat-item').count() >= 5);
  check('侧栏含发现入口', await page.locator('.discover-item').count() === 1);
  check('默认落在发现主页（空库空态）', (await page.locator('.empty-title').textContent()) === '书架还是空的');
  check('面包屑标注发现', (await page.locator('.home-chip .chip-cur').textContent()).trim() === '发现');
  check('顶部含位置面包屑', await page.locator('.home-chip').count() === 1);
  check('空书库展示居中导入', await page.locator('.home-import').count() === 1);
  check('顶部横向书单已移除', await page.locator('.book-chip').count() === 0);

  // 从发现主页导入 TXT：选文件先弹「整理台」，确认后才解析入库；
  // 解析提示可见，完成后原地刷新书库、留在当前页（不再整页 reload）
  await page.locator('.home-import input[type=file]').setInputFiles(txtPath);
  await page.waitForSelector('.org-panel', { timeout: 10000 });
  check('批量导入先进入整理台、未立即解析', await page.locator('.org-row').count() === 1 &&
    await page.locator('.import-overlay').count() === 0);
  const hintPromise = page.waitForSelector('.import-hint', { timeout: 15000 })
    .then(() => page.locator('.import-hint').textContent());
  await page.locator('.org-btn.primary').click();
  const hintText = await hintPromise;
  check('导入显示解析提示', /解析|骨架|缓存/.test(hintText), hintText);
  await page.waitForSelector('.import-overlay', { state: 'hidden', timeout: 30000 });
  await page.waitForFunction(() => document.querySelectorAll('.shelf-book').length >= 1, null, { timeout: 10000 });
  check('导入后书籍出现在发现版面', await page.locator('.shelf-book').count() >= 1);
  check('导入后解析提示消失', await page.locator('.import-hint').count() === 0);
  check('导入后仍留在当前页（发现主页）', (await page.locator('.home-chip .chip-cur').textContent()).trim() === '发现');
  check('导入后仍无横向书单', await page.locator('.book-chip').count() === 0);

  // 切到书架宫格，点封面进入阅读流程
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  await page.locator('.cover-card').first().click();
  await page.waitForSelector('.reader', { timeout: 8000 });
  check('阅读页无横向书单', await page.locator('.book-chip').count() === 0);
  check('阅读页有返回书架入口', await page.locator('.topbar .tb.back').count() === 1);

  await page.waitForFunction(() => {
    const t = document.querySelector('.chapter-title');
    return t && t.textContent.includes('第一章');
  }, null, { timeout: 10000 });
  check('正文渲染第一章', (await page.locator('.chapter-title').textContent()).includes('第一章'));
  check('正文段落渲染', await page.locator('.body-para, .body-subhead').count() >= 1);
  check('三段式：无释文书隐藏释文区', await page.locator('.note').count() === 0);

  // 骨架化：详情只给章节元数据，正文走按需接口
  const bookList = await (await fetch(`${API}/books`)).json();
  const bookId = bookList[0]?.id;
  const detail = await (await fetch(`${API}/books/${bookId}`)).json();
  check('详情返回骨架（rendition/sections）',
    detail.skeleton?.rendition === 'reflowable' && Array.isArray(detail.skeleton?.sections), JSON.stringify(detail.skeleton?.rendition));
  check('详情不再返回章节正文', detail.chapters?.length >= 1 && !('body' in detail.chapters[0]),
    JSON.stringify(detail.chapters?.[0]));
  check('详情不再返回摘要字段', !('summary' in detail));
  const sec0 = await (await fetch(`${API}/books/${bookId}/sections/0`)).json();
  check('单节按需加载返回正文', Array.isArray(sec0.body) && sec0.body.length > 0, JSON.stringify(sec0).slice(0, 80));
  const sec404 = await fetch(`${API}/books/${bookId}/sections/999`);
  check('越界章节返回 404', sec404.status === 404, String(sec404.status));

  // 新正文区：整幅书页铺满舞台 + 正文栏居中限宽 + 页眉页脚跟随栏宽 + 无摘要
  const sheet = await page.locator('.sheet').evaluate(el => {
    const r = el.getBoundingClientRect();
    const stage = el.parentElement.getBoundingClientRect();
    const paper = el.querySelector('.paper-root').getBoundingClientRect();
    const view = el.querySelector('.page-viewport').getBoundingClientRect();
    const ps = getComputedStyle(el.querySelector('.paper-root'));
    const root = getComputedStyle(document.documentElement);
    return {
      w: Math.round(r.width),
      maxW: Math.round(parseFloat(getComputedStyle(el).maxWidth)),
      leftGap: Math.round(r.left - stage.left),
      rightGap: Math.round(stage.right - r.right),
      paperW: Math.round(paper.width),
      viewW: Math.round(view.width),
      measure: parseFloat(root.getPropertyValue('--measure')),
      padX: parseFloat(root.getPropertyValue('--pad-x')),
      border: ps.borderTopWidth,
      shadow: ps.boxShadow,
      radius: ps.borderTopLeftRadius,
    };
  });
  check('书页为居中限宽整幅纸面', Math.abs(sheet.w - sheet.maxW) <= 2 && Math.abs(sheet.leftGap - sheet.rightGap) <= 3,
    JSON.stringify(sheet));
  check('纸张铺满整页不留卡片边', sheet.paperW === sheet.w && sheet.border === '0px' && sheet.shadow === 'none' && sheet.radius === '0px',
    JSON.stringify(sheet));
  check('正文栏宽等于栏宽设置', Math.abs(sheet.viewW - sheet.measure) <= 2, `${sheet.viewW} / ${sheet.measure}`);
  const align = await page.evaluate(() => {
    const head = document.querySelector('.page-head span').getBoundingClientRect();
    const foot = document.querySelector('.page-foot span:last-child').getBoundingClientRect();
    const view = document.querySelector('.page-viewport').getBoundingClientRect();
    return { head: Math.round(head.left - view.left), foot: Math.round(view.right - foot.right) };
  });
  check('页眉页脚与正文栏左右对齐', Math.abs(align.head) <= 1 && Math.abs(align.foot) <= 1, JSON.stringify(align));
  check('页眉显示书名与章名', (await page.locator('.page-head').textContent()).includes('第一章'));
  check('页脚显示章节位置', (await page.locator('.page-foot').textContent()).includes('章'));
  check('摘要层已移除', await page.locator('.summary-head, .summary-body, .summary-pane').count() === 0);
  check('三纸叠层已移除', await page.locator('.paper-back, .paper-front').count() === 0);

  // 目录侧栏：文本目录常驻、来自章节标题、可收起
  check('目录侧栏常驻', await page.locator('.toc-sidebar').count() === 1);
  check('目录标题为章节结构', (await page.locator('.toc-head').textContent()).includes('章节'));
  check('目录渲染条目', await page.locator('.toc-item').count() === 3);
  const tocLabels = await page.locator('.toc-item .toc-name').allTextContents();
  check('目录文字来自章节标题', tocLabels[0].includes('第一章') && !/^\d+\s*\/\s*\d+$/.test(tocLabels[0].trim()),
    tocLabels.join(' | '));
  await page.locator('.toc-item').nth(2).click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第三章'), null, { timeout: 5000 });
  check('目录点击跳转章节', (await page.locator('.chapter-title').textContent()).includes('第三章'));
  check('目录项高亮当前章', (await page.locator('.toc-item.active').textContent()).includes('第三章'));
  await page.locator('.topbar .toc-btn').click();
  await page.waitForTimeout(250);
  check('目录可收起', await page.locator('.toc-sidebar').count() === 0);
  await page.locator('.topbar .toc-btn').click();
  await page.waitForTimeout(250);
  check('目录可重新展开', await page.locator('.toc-sidebar').count() === 1);

  // 回到第一章验证分页
  await page.locator('.toc-item').first().click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第一章'), null, { timeout: 5000 });
  await page.waitForFunction(() => {
    const m = document.querySelector('.page-indicator')?.textContent.match(/(\d+)\s*\/\s*(\d+)/);
    return m && Number(m[2]) >= 2;
  }, null, { timeout: 5000 });
  check('长章自动分为多页', Number((await page.locator('.page-indicator').textContent()).match(/\/\s*(\d+)/)[1]) >= 2);

  const colGeom = await page.locator('.page-columns').evaluate(el => ({
    w: el.clientWidth, scroll: el.scrollWidth, cw: parseFloat(getComputedStyle(el).columnWidth),
  }));
  check('列宽等于视口宽（分页不露相邻列）', Math.abs(colGeom.w - colGeom.cw) <= 1, JSON.stringify(colGeom));

  const pageBefore = await page.locator('.page-indicator').textContent();
  const fillBefore = await page.locator('.progress-fill').evaluate(el => el.style.width);
  await page.getByRole('button', { name: '下一页 ›', exact: true }).click();
  await page.waitForTimeout(250);
  check('章内下一页生效', (await page.locator('.page-indicator').textContent()) !== pageBefore,
    pageBefore + ' -> ' + (await page.locator('.page-indicator').textContent()));
  const tx = await page.locator('.page-columns').evaluate(el => getComputedStyle(el).transform);
  check('翻页偏移已应用', tx !== 'none' && tx !== 'matrix(1, 0, 0, 1, 0, 0)', tx);
  const fillAfter = await page.locator('.progress-fill').evaluate(el => el.style.width);
  check('进度条随翻页同步推进', fillBefore !== fillAfter, `${fillBefore} -> ${fillAfter}`);

  // 翻页与换章职责分离：翻到章末不换章，边界按钮禁用
  for (let i = 0; i < 80; i++) {
    const btn = page.getByRole('button', { name: '下一页 ›', exact: true });
    if (await btn.isDisabled()) break;
    await btn.click();
  }
  check('章末下一页按钮禁用', await page.getByRole('button', { name: '下一页 ›', exact: true }).isDisabled());
  check('章末仍停留在当前章', (await page.locator('.chapter-title').textContent()).includes('第一章'));
  for (let i = 0; i < 80; i++) {
    const btn = page.getByRole('button', { name: '‹ 上一页', exact: true });
    if (await btn.isDisabled()) break;
    await btn.click();
  }
  check('章首上一页按钮禁用', await page.getByRole('button', { name: '‹ 上一页', exact: true }).isDisabled());
  check('章首仍停留在当前章', (await page.locator('.chapter-title').textContent()).includes('第一章'));

  // 换章按钮
  await page.getByRole('button', { name: '下一章 ›', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第二章'), null, { timeout: 5000 });
  check('下一章按钮生效', (await page.locator('.chapter-title').textContent()).includes('第二章'));
  await page.getByRole('button', { name: '‹ 上一章', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第一章'), null, { timeout: 5000 });
  check('上一章按钮生效', (await page.locator('.chapter-title').textContent()).includes('第一章'));

  // 版式浮层：字号 / 主题 / 栏宽
  await page.locator('.topbar .tb', { hasText: 'Aa' }).click();
  check('版式浮层打开', await page.locator('.layout-pop').count() === 1);
  await page.locator('.layout-pop input[type=range]').first().evaluate((el) => {
    el.value = '22';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--reader-font-size').trim() === '22px',
    null, { timeout: 3000 });
  check('字号设置生效', await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--reader-font-size').trim()) === '22px');

  await page.locator('.layout-pop .swatch').nth(2).click();
  check('主题切换为夜间', await page.evaluate(() => document.documentElement.dataset.theme) === 'dark');
  await page.locator('.layout-pop .swatch').nth(0).click();
  check('主题切回护眼', await page.evaluate(() => document.documentElement.dataset.theme) === 'eyeCare');

  await page.locator('.layout-pop input[type=range]').nth(2).evaluate((el) => {
    el.value = '600';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  check('栏宽设置生效', (await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--measure').trim())) === '600px');
  await page.locator('.layout-pop .pop-head button').click();

  // 滚动 / 双页
  await page.locator('.seg button', { hasText: '滚动' }).click();
  await page.waitForTimeout(350);
  check('滚动模式生效', (await page.locator('.surface-scroll').evaluate(el => getComputedStyle(el).overflowY)) === 'auto');
  check('滚动模式页码提示', (await page.locator('.page-indicator').textContent()).includes('连续滚动'));
  await page.locator('.seg button', { hasText: '分页' }).click();
  await page.waitForTimeout(400);
  await page.locator('.seg button', { hasText: '双页' }).click();
  await page.waitForTimeout(500);
  const dbl = await page.locator('.page-columns').evaluate(el => parseFloat(getComputedStyle(el).columnWidth));
  const viewW = await page.locator('.page-viewport').evaluate(el => el.clientWidth);
  check('双页模式列宽为半幅', dbl < viewW * 0.6, `${dbl} / ${viewW}`);
  await page.locator('.seg button', { hasText: '双页' }).click();
  await page.waitForTimeout(400);

  // 沉浸模式：工具条只淡出，正文尺寸与分页完全不动
  const stageMetrics = () => page.evaluate(() => {
    const stage = document.querySelector('.stage').getBoundingClientRect();
    const cols = document.querySelector('.page-columns');
    return {
      h: Math.round(stage.height * 100) / 100,
      w: Math.round(stage.width * 100) / 100,
      cols: cols ? cols.scrollWidth : 0,
      transform: cols ? cols.style.transform : '',
      label: document.querySelector('.page-indicator').textContent.trim(),
    };
  });
  const mBefore = await stageMetrics();
  await page.locator('.stage').click({ position: { x: 140, y: 140 } });
  await page.waitForTimeout(400);
  check('沉浸模式收起工具栏', await page.locator('.reader').evaluate(el => el.classList.contains('chrome-hidden')));
  check('沉浸时顶栏淡出但仍占位', await page.locator('.topbar').evaluate(el => {
    const r = el.getBoundingClientRect();
    return getComputedStyle(el).opacity === '0' && r.height >= 43.5;
  }));
  check('沉浸时页眉页脚保留占位', await page.locator('.page-head, .page-foot').count() === 2);
  const mHidden = await stageMetrics();
  check('沉浸不改变正文尺寸', mBefore.h === mHidden.h && mBefore.w === mHidden.w,
    `${mBefore.h}x${mBefore.w} -> ${mHidden.h}x${mHidden.w}`);
  check('沉浸不触发重新分页', mBefore.cols === mHidden.cols && mBefore.transform === mHidden.transform,
    `${mBefore.cols}/${mBefore.transform} -> ${mHidden.cols}/${mHidden.transform}`);
  check('沉浸不跳页', mBefore.label === mHidden.label, `${mBefore.label} -> ${mHidden.label}`);

  // 边缘唤出：指针贴窗口上沿，工具条淡入，尺寸依旧不变
  await page.mouse.move(700, 6, { steps: 3 });
  await page.waitForTimeout(320);
  check('指针贴上沿唤出工具栏', await page.locator('.topbar').evaluate(el => getComputedStyle(el).opacity === '1'));
  const mPeek = await stageMetrics();
  check('唤出时正文尺寸仍不变', mPeek.h === mBefore.h && mPeek.transform === mBefore.transform,
    `${mBefore.h}/${mBefore.transform} -> ${mPeek.h}/${mPeek.transform}`);
  await page.mouse.move(700, 420, { steps: 4 });
  await page.waitForTimeout(320);
  check('指针离开上沿再收起', await page.locator('.topbar').evaluate(el => getComputedStyle(el).opacity === '0'));

  await page.locator('.stage').click({ position: { x: 140, y: 140 } });
  await page.waitForTimeout(400);
  check('再次点击正文恢复工具栏', await page.locator('.reader').evaluate(el => !el.classList.contains('chrome-hidden')));
  const mBack = await stageMetrics();
  check('恢复后正文尺寸不变', mBack.h === mBefore.h && mBack.transform === mBefore.transform,
    `${mBefore.h}/${mBefore.transform} -> ${mBack.h}/${mBack.transform}`);

  // 顶栏图标：返回是箭头，目录带文字，两者之间有分隔线
  check('返回按钮改用箭头图标', await page.locator('.topbar .back svg path').getAttribute('d') === 'M19 12H6M12 6l-6 6 6 6');
  check('返回与目录之间有分隔线', await page.locator('.topbar .back + .sep').count() === 1);
  check('目录按钮带文字标签', (await page.locator('.toc-txt').textContent()).trim() === '目录');

  // 侧栏折叠 + 图标 + 浮层
  await page.locator('.collapse-btn').click();
  check('侧栏折叠生效', await page.locator('.side.collapsed').count() === 1);
  check('折叠态显示 SVG 图标', await page.locator('.cat-item .cat-icon').count() >= 5);
  check('折叠态无文字分类名', await page.locator('.cat-item .cat-name').count() === 0);
  await page.locator('.cat-item').first().hover();
  await page.waitForTimeout(300);
  // 折叠提示改为 teleport 到 body 的 .nav-tip，不再被侧栏 overflow 裁剪
  await page.waitForSelector('.nav-tip', { timeout: 4000 });
  const tipInfo = await page.locator('.nav-tip').first().evaluate(el => {
    const r = el.getBoundingClientRect();
    const side = document.querySelector('.side').getBoundingClientRect();
    return { text: el.textContent, left: r.left, sideRight: side.right, z: Number(getComputedStyle(el).zIndex) };
  });
  check('hover 浮出分类名', tipInfo.text.length > 0, JSON.stringify(tipInfo));
  check('浮层不被侧栏裁剪且层级最高', tipInfo.left >= tipInfo.sideRight && tipInfo.z >= 1000, JSON.stringify(tipInfo));
  await page.locator('.collapse-btn').click();
  check('侧栏展开生效', await page.locator('.side.collapsed').count() === 0);

  // 分类切换（第 0 项是发现，第 1 项是全部书籍，第 2 项为空分类）
  await page.locator('.cat-item').nth(1).click();
  await page.waitForTimeout(400);
  check('全部书籍分类展示宫格', await page.locator('.cover-card').count() >= 1);
  await page.locator('.cat-item').nth(2).click();
  await page.waitForTimeout(400);
  check('空分类展示空态', await page.locator('.empty-title').count() === 1 && await page.locator('.cover-card').count() === 0);
  check('空分类保留导入入口', await page.locator('.home-import').count() === 1);
  await page.locator('.cat-item').nth(1).click();
  await page.waitForTimeout(400);
  check('从空分类切回全部书籍', await page.locator('.cover-card').count() >= 1);
  // 分类页面包屑只做位置文本：不是按钮、无「可点」暗示，点击也不该跳回主页
  const catChip = await page.locator('.home-chip').evaluate((e) => ({
    tag: e.tagName.toLowerCase(),
    cursor: getComputedStyle(e).cursor,
    label: e.querySelector('.chip-cur')?.textContent.trim(),
  }));
  check('分类页面包屑是纯文本（非按钮）',
    catChip.tag !== 'button' && catChip.cursor === 'default', JSON.stringify(catChip));
  check('分类页面包屑标注当前分类', catChip.label === '全部书籍', JSON.stringify(catChip));
  await page.locator('.home-chip').click();
  await page.waitForTimeout(400);
  check('分类页点面包屑仍留在当前分类页',
    await page.locator('.cover-card').count() >= 1 && await page.locator('.shelf-book').count() === 0
    && (await page.locator('.home-chip .chip-cur').textContent()).trim() === '全部书籍');
  // 回宫格继续进度流程
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });

  // 进度保存（后端验证）
  await page.locator('.cover-card').first().click();
  await page.waitForSelector('.reader', { timeout: 8000 });
  await page.getByRole('button', { name: '下一章 ›', exact: true }).click();
  await page.waitForTimeout(600);
  check('进度写入后端', (await (await fetch(`${API}/books/${bookId}`)).json()).progressChapter === 1);

  // 重新加载后默认回到发现主页，再切宫格开书恢复进度
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('.shelf-book').length >= 1, null, { timeout: 8000 });
  check('刷新后默认回到发现主页', await page.locator('.shelf-book').count() >= 1 && await page.locator('.reader').count() === 0);
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  await page.locator('.cover-card').first().click();
  await page.waitForFunction(() => document.querySelector('.chapter-title')?.textContent.includes('第二章'), null, { timeout: 8000 });
  check('刷新后进度恢复', (await page.locator('.chapter-title').textContent()).includes('第二章'));

  // 设置持久化
  const settings = await (await fetch(`${API}/settings`)).json();
  check('主题持久化到后端', settings.theme === 'eyeCare', JSON.stringify(settings.theme));
  check('字号持久化到后端', settings.fontSize === 22, JSON.stringify(settings.fontSize));
  check('栏宽持久化到后端', settings.measure === 600, JSON.stringify(settings.measure));

  // 内容管理：重命名
  await page.locator('.topbar .tb', { hasText: '⚙' }).click();
  check('管理面板打开', await page.locator('.manage-pop').count() === 1);
  const titleInput = page.locator('.manage-pop .pop-row input').first();
  check('书名预填当前书籍', (await titleInput.inputValue()).includes('e2e-book'), await titleInput.inputValue());
  await titleInput.fill('重命名测试');
  await page.locator('.manage-pop .pop-row').first().getByRole('button', { name: '重命名' }).click();
  await page.waitForFunction(() => document.querySelector('.book-name')?.textContent.includes('重命名测试'),
    null, { timeout: 5000 });
  check('书籍重命名生效', (await page.locator('.book-name').textContent()).includes('重命名测试'));

  // 删除书籍（确认框）
  page.once('dialog', d => d.accept());
  await page.locator('.manage-pop .pop-row').first().getByRole('button', { name: '删除' }).click();
  await page.waitForFunction(() => !!document.querySelector('.empty-title'), null, { timeout: 5000 });
  check('删除后回到发现主页空态', await page.locator('.cover-card').count() === 0 && await page.locator('.empty-title').count() === 1);
  check('删除同步后端', (await (await fetch(`${API}/books`)).json()).length === 0);

  check('全程无控制台错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
