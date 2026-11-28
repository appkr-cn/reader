// 书架流程回归：默认发现版面 / 图标跳转 / 点封面阅读 / 返回主页 / 3D 交互 / 搜索 / 概览

import { readFileSync } from 'node:fs';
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
  const browser = await launch();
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
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  check('底部「宫格」入口可达封面宫格', await page.locator('.cover-card').count() >= 3);
  await page.locator('.brand-home').click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('点左上角图标跳回发现主页', await page.locator('.shelf-book').count() >= 3 && await page.locator('.cover-card').count() === 0);

  // 切回宫格，继续验证宫格流程
  await page.locator('.dock button', { hasText: '宫格' }).click();
  await page.waitForSelector('.cover-card', { timeout: 8000 });
  const tinyFonts = await page.evaluate(() => {
    const sels = ['.app-label', '.sec-count', '.dock button', '.stat .app-label', '.brand-text small', '.cat-no'];
    return sels.map(s => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; });
  });
  check('描述性小号文字不小于 12px', tinyFonts.every(v => v >= 12), tinyFonts.join(','));
  check('顶部无横向书单', await page.locator('.book-chip').count() === 0);
  check('书架面包屑存在', await page.locator('.home-top .home-chip').count() === 1);
  check('书架页导入入口存在', await page.locator('.home-import').count() === 1);

  // 顶栏仓库外链：地址固定、新窗口打开、切断 opener（少一项都会被这条挡住）
  const repo = await page.evaluate(() => {
    const a = document.querySelector('.home-top a.repo-btn');
    if (!a) return null;
    const cs = getComputedStyle(a);
    return {
      href: a.getAttribute('href'),
      target: a.getAttribute('target'),
      rel: a.getAttribute('rel') || '',
      label: a.getAttribute('aria-label') || '',
      visible: cs.display !== 'none' && a.getBoundingClientRect().width > 0,
      svgFill: getComputedStyle(a.querySelector('svg')).fill,
    };
  });
  check('顶栏有 GitHub 仓库入口且指向 appkr-cn/reader',
    !!repo && repo.href === 'https://github.com/appkr-cn/reader', JSON.stringify(repo));
  check('仓库入口新窗口打开并切断 opener',
    !!repo && repo.target === '_blank' && /noopener/.test(repo.rel) && /noreferrer/.test(repo.rel),
    repo ? `${repo.target} / ${repo.rel}` : 'missing');
  check('仓库入口 1440 宽可见、图标为实心填充',
    !!repo && repo.visible && repo.svgFill !== 'none', JSON.stringify(repo && { v: repo.visible, f: repo.svgFill }));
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

  // 3) 发现页：横排书脊陈列（已在发现版面，点击仍幂等）
  await page.locator('.dock button', { hasText: '书架' }).click();
  await page.waitForSelector('.shelf-book', { timeout: 8000 });
  check('书架渲染', await page.locator('.shelf-book').count() >= 3);
  check('默认不选中任何书',
    await page.locator('.shelf-book.selected').count() === 0
      && await page.locator('.shelf-book.current').count() === 0
      && await page.locator('.shelf-book[aria-selected="true"]').count() === 0);
  check('书架有横向滚动视口', await page.locator('.shelf-viewport').count() === 1);

  // 静止态：等宽等高、底部对齐、间距由 14px 缩小 80% 至 3px，没有书被抬起
  const rest = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    const rs = els.map(e => e.getBoundingClientRect());
    return {
      widths: rs.map(r => Math.round(r.width)),
      heights: rs.map(r => Math.round(r.height)),
      bottoms: rs.map(r => Math.round(r.bottom)),
      gaps: rs.slice(0, -1).map((r, k) => Math.round(rs[k + 1].x - r.right)),
      // 抬起挂在内层 .spine 上（按钮盒子保持不动，避免书底 hover 自激抖动）
      transforms: els.map(e => getComputedStyle(e.querySelector('.spine')).transform),
    };
  });
  check('所有书高度一致', Math.max(...rest.heights) - Math.min(...rest.heights) < 2, rest.heights.join(','));
  check('所有书宽度一致', Math.max(...rest.widths) - Math.min(...rest.widths) < 2, rest.widths.join(','));
  check('底部对齐', Math.max(...rest.bottoms) - Math.min(...rest.bottoms) < 2, rest.bottoms.join(','));
  check('间距缩小 80% 至约 3px 且均匀',
    rest.gaps.length > 0 && rest.gaps.every(g => g >= 2 && g <= 4) && new Set(rest.gaps).size === 1,
    rest.gaps.join(','));
  check('默认整齐陈列（无书被抬起）', rest.transforms.every(t => t === 'none'), rest.transforms.join(' | '));

  // hover：只把指针那本向上抬起 20%，鼠标移开归位；不动信息区、不产生选中
  const infoBefore = (await page.locator('.info-title').textContent()).trim();
  await page.locator('.shelf-book').first().hover();
  await page.waitForTimeout(320);
  const hover = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    return {
      transforms: els.map(e => getComputedStyle(e.querySelector('.spine')).transform),
      heights: els.map(e => Math.round(e.getBoundingClientRect().height)),
      widths: els.map(e => Math.round(e.getBoundingClientRect().width)),
      info: document.querySelector('.info-title')?.textContent.trim() || '',
      selected: document.querySelectorAll('.shelf-book.current, .shelf-book.selected').length,
    };
  });
  const m = hover.transforms[0].match(/matrix\(([^)]+)\)/);
  const p = m ? m[1].split(',').map(Number) : [];
  const liftTy = m ? p[5] : 0;
  check('悬停该书垂直向上 20%', Math.abs(liftTy + 0.2 * hover.heights[0]) <= 1.5,
    `ty=${liftTy} 20%*h=${(0.2 * hover.heights[0]).toFixed(1)}`);
  check('悬停形成波浪：相邻递减抬起，远处不动', (() => {
    const ty = (t) => {
      if (!t) return 0;
      const mm = t.match(/matrix\(([^)]+)\)/);
      return mm ? Number(mm[1].split(',')[5]) : 0;
    };
    const n = hover.transforms.length;
    const pct = (i) => Math.round((ty(hover.transforms[i]) / hover.heights[i]) * 1000) / 10;
    return Math.abs(pct(0) + 20) <= 1
      && (n < 2 || Math.abs(pct(1) + 12) <= 1)
      && (n < 3 || Math.abs(pct(2) + 6) <= 1)
      && (n < 4 || Math.abs(pct(3) + 2.5) <= 1)
      && hover.transforms.slice(4).every(t => t === 'none');
  })(), hover.transforms.join(' | '));
  check('悬停不改变书宽高',
    Math.max(...hover.widths) - Math.min(...hover.widths) < 2
      && Math.max(...hover.heights) - Math.min(...hover.heights) < 2);
  check('悬停不改变信息区、不产生选中', hover.info === infoBefore && hover.selected === 0,
    `${infoBefore} -> ${hover.info}`);

  await page.mouse.move(4, 4);
  await page.waitForTimeout(320);
  const afterLeave = await page.$$eval('.shelf-book', els => els.map(e => getComputedStyle(e.querySelector('.spine')).transform));
  check('鼠标移开后归位', afterLeave.every(t => t === 'none'), afterLeave.join(' | '));
  check('右侧无文字名牌', await page.locator('.shelf .lift, .shelf .cover-title').count() === 0);

  // 点击书脊：信息区切到该本、书脊出现当前书标记，不进入阅读、不抬起书
  const pickedTitle = await page.locator('.shelf-book').first().getAttribute('title');
  await page.locator('.shelf-book').first().click();
  await page.waitForTimeout(320);
  check('点击书架不跳转阅读', await page.locator('.reader').count() === 0);
  check('点击后信息区联动', (await page.locator('.info-title').textContent()).trim() === pickedTitle,
    `${pickedTitle} / ${(await page.locator('.info-title').textContent()).trim()}`);
  check('点击后出现唯一的当前书标记',
    await page.locator('.shelf-book.current').count() === 1
      && await page.locator('.shelf-book[aria-selected="true"]').count() === 1);
  check('当前书标记与信息区书名一致',
    (await page.locator('.shelf-book.current').getAttribute('title')).trim()
      === (await page.locator('.info-title').textContent()).trim());

  // 点击后移开指针：书归位，信息区保持
  await page.mouse.move(4, 4);
  await page.waitForTimeout(320);
  check('移开指针后书归位',
    (await page.$$eval('.shelf-book', els => els.map(e => getComputedStyle(e.querySelector('.spine')).transform))).every(t => t === 'none'));
  check('移开指针后信息区不丢', (await page.locator('.info-title').textContent()).trim() === pickedTitle);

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

  // 拖动切换（hover 不再改动信息区，拖动仍由书架发出 step，从当前 index 推进）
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
  check('拖动后当前书标记仍唯一',
    await page.locator('.shelf-book.current').count() === 1
      && (await page.locator('.shelf-book.current').getAttribute('title')).trim()
        === (await page.locator('.info-title').textContent()).trim());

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
  await page.locator('.dock button', { hasText: '书架' }).click();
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

  // 8) 版本徽标必须与根 package.json 一致：发版只改一处、漏同步会在回归里立刻暴露
  const pkgVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  const badge = (await page.locator('.side-version').innerText()).replace(/\s+/g, ' ').trim();
  const stage = (pkgVersion.split('-')[1] || 'stable').split('.')[0].toUpperCase();
  check('侧栏版本徽标与 package.json 同步',
    badge.includes(`v${pkgVersion}`) && badge.includes(stage),
    `期望 ${stage} v${pkgVersion} / 实际 ${badge}`);

  check('书架交互全程无控制台错误', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
