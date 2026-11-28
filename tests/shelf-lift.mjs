// 专项回归：发现页书架「横排底部对齐 + hover 抬起 20% + 横向滚动 + 当前书联动」（V5）
// 对应反馈：
//   「删除叠放…横排底部对齐…hover 向上 20%…高度一致…默认不选中任何书」
//   「书与书之间的间距缩小 80%」
//   「书架的排列溢出部分无法展示出来，下方的切换也没有和对应的选中书本状态关联」
//
// 核心契约：
//   1. 静止等宽等高、底边齐平（书单下方不再有架面横条）、间距 3px；默认无任何 current / selected / 抬起。
//   2. 书多时 .shelf-viewport 可横向滚动：首屏第一本完整可见，滚到末尾能看到最后一本；
//      两端渐隐提示还有书，不再把首尾硬裁掉。
//   3. 交互（点击书脊 / 箭头 / 方向键 / 拖动）后，当前书出现唯一 .current 标记与
//      aria-selected=true，与下方信息区书名一致，并自动滚入可视区。
//   4. 只有 :hover 抬起该书 20%，移开归位；焦点态 / 当前书标记都不抬书。

import { launch } from './_browser.mjs';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const N = 18;   // 与用户实际书库规模一致，真实覆盖「书多溢出」场景

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function importBook(title) {
  const form = new FormData();
  const text = `第一章 起\n${title} 的正文段落，用于横排书架回归测试，保证有足够可读中文以通过解析质量校验。\n\n`
    + `第二章 收\n收尾章节的正文段落内容，确保解析质量校验通过并生成完整目录与章节。\n`;
  form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
  form.append('title', title);
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`导入失败：${r.status} ${await r.text()}`);
}

// 从 computed transform 里取出 translateY 的像素值（2D matrix 的第 6 个值）
function tyOf(t) {
  if (t === 'none') return 0;
  const m = t.match(/matrix\(([^)]+)\)/);
  if (!m) return NaN;
  const p = m[1].split(',').map(Number);
  return p.length === 6 ? p[5] : NaN;
}

async function main() {
  // ---------- 构造干净环境 ----------
  const books0 = await (await fetch(`${API}/books`)).json();
  for (const b of books0) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  for (let i = 1; i <= N; i++) await importBook(`横排书${i}`);
  const seeded = await (await fetch(`${API}/books`)).json();
  check('A1 造样本书数量正确（真实溢出规模）', seeded.length === N, String(seeded.length));

  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // 统一观测面：尺寸 / 对齐 / 间距 / 变换 / 当前书 / 滚动视口 / 裁剪
  const probe = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    const rs = els.map(e => e.getBoundingClientRect());
    const shelf = document.querySelector('.shelf');
    const sr = shelf.getBoundingClientRect();
    const vp = document.querySelector('.shelf-viewport');
    const cur = document.querySelector('.shelf-book.current');
    const vr = vp?.getBoundingClientRect();
    const vcs = vp ? getComputedStyle(vp) : null;
    const shelfCs = getComputedStyle(shelf);
    const firstCs = els.length ? getComputedStyle(els[0]) : null;
    return {
      count: els.length,
      selectedCount: document.querySelectorAll('.shelf-book.selected').length,
      currentCount: document.querySelectorAll('.shelf-book.current').length,
      ariaSelected: document.querySelectorAll('.shelf-book[aria-selected="true"]').length,
      captionCount: document.querySelectorAll('.shelf .lift, .shelf .cover-title').length,
      widths: rs.map(r => Math.round(r.width)),
      heights: rs.map(r => Math.round(r.height)),
      bottoms: rs.map(r => Math.round(r.bottom)),
      gaps: rs.slice(0, -1).map((r, k) => Math.round(rs[k + 1].x - r.right)),
      // 抬起挂在内层 .spine 上：按钮盒子不动，书底 hover 才不会自激抖动
      transforms: els.map(e => getComputedStyle(e.querySelector('.spine')).transform),
      cardToken: shelfCs.getPropertyValue('--card').trim().replace(/\s+/g, ''),
      gapToken: shelfCs.getPropertyValue('--shelf-gap').trim(),
      hToken: shelfCs.getPropertyValue('--shelf-h').trim(),
      legacyTokens: firstCs
        ? ['--overlap', '--pick-gap', '--zi', '--depth'].filter(t => firstCs.getPropertyValue(t).trim() !== '')
        : [],
      infoTitle: document.querySelector('.info-title')?.textContent.trim() || '',
      rowOverflow: (() => { const r = document.querySelector('.shelf-row'); return r.scrollWidth - r.clientWidth; })(),
      viewport: vp ? {
        exists: true,
        scrollWidth: vp.scrollWidth,
        clientWidth: vp.clientWidth,
        scrollLeft: Math.round(vp.scrollLeft),
        maxScroll: vp.scrollWidth - vp.clientWidth,
        // 横向滚动条占位：按需求彻底隐藏后应为 0
        scrollbarH: vp.offsetHeight - vp.clientHeight,
        faded: vcs.maskImage !== 'none' || vcs.webkitMaskImage !== 'none',
      } : { exists: false },
      firstVisible: rs.length ? rs[0].left >= sr.left - 1 : false,
      clippedLeft: rs.filter(r => r.left < sr.left - 1).length,
      clippedRight: rs.filter(r => r.right > sr.right + 1).length,
      curTitle: cur ? cur.getAttribute('title') : null,
      curVisible: cur && vr
        ? (cur.getBoundingClientRect().left >= vr.left - 1 && cur.getBoundingClientRect().right <= vr.right + 1)
        : null,
      // 架面横条已按需求移除，这里只统计残留数量，不再读取其位置
      floorCount: document.querySelectorAll('.shelf-floor').length,
    };
  });

  const setScroll = (left) => page.evaluate((v) => {
    const vp = document.querySelector('.shelf-viewport');
    if (v === 'end') vp.scrollLeft = vp.scrollWidth;
    else vp.scrollLeft = v;
  }, left);

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });
  await page.waitForTimeout(500);
  const a = await probe();

  // ---------- A. 静止态：横排陈列，默认不选中 ----------
  check('A2 书全部渲染', a.count === N, String(a.count));
  check('A3 默认不选中任何书（无 current / selected / aria-selected=true）',
    a.currentCount === 0 && a.selectedCount === 0 && a.ariaSelected === 0,
    `${a.currentCount} / ${a.selectedCount} / ${a.ariaSelected}`);
  check('A4 默认整齐陈列（没有书被抬起）',
    a.transforms.every(t => t === 'none'), a.transforms.join(' | '));
  check('A5 所有书高度一致',
    Math.max(...a.heights) - Math.min(...a.heights) < 2, a.heights.join(','));
  check('A6 所有书宽度一致',
    Math.max(...a.widths) - Math.min(...a.widths) < 2, a.widths.join(','));
  check('A7 底部对齐',
    Math.max(...a.bottoms) - Math.min(...a.bottoms) < 2, a.bottoms.join(','));
  check('A8 书架视图内不再有架面横条', a.floorCount === 0, String(a.floorCount));
  check('A8b 横向滚动条已隐藏（不再有书单下的横条）',
    a.viewport.exists && a.viewport.scrollbarH === 0, String(a.viewport.scrollbarH));
  check('A9 间距缩小 80% 至约 3px 且均匀',
    a.gaps.length > 0 && a.gaps.every(g => g >= 2 && g <= 4) && new Set(a.gaps).size === 1
      && a.gapToken === '3px',
    `${a.gaps.join(',')} token=${a.gapToken}`);
  check('A10 无叠压、无遗留叠放令牌',
    a.gaps.every(g => g > 0) && a.legacyTokens.length === 0,
    `gaps=${a.gaps.join(',')} legacy=${a.legacyTokens.join(',')}`);
  check('A11 右侧无文字名牌', a.captionCount === 0, String(a.captionCount));
  check('A12 书脊宽度沿用上一版令牌',
    a.cardToken === 'clamp(44px,4.8vw,66px)' && a.hToken === '240px',
    `${a.cardToken} / ${a.hToken}`);
  await page.screenshot({ path: 'tests/_shot-shelf-lift.png' });

  // ---------- B. 溢出可达：滚动视口 + 首尾都能看到 ----------
  check('B1 横向滚动视口存在且两端渐隐',
    a.viewport.exists && a.viewport.faded, JSON.stringify(a.viewport));
  check('B2 书多时视口可横向滚动',
    a.viewport.exists && a.viewport.scrollWidth > a.viewport.clientWidth,
    `${a.viewport.scrollWidth} / ${a.viewport.clientWidth}`);
  check('B3 首屏第一本完整可见、左侧 0 本被裁',
    a.firstVisible && a.clippedLeft === 0, `clippedLeft=${a.clippedLeft}`);
  check('B4 初始不主动滚动', a.viewport.scrollLeft === 0, String(a.viewport.scrollLeft));
  await setScroll('end');
  await page.waitForTimeout(350);
  const right = await probe();
  check('B5 滚到末尾后右侧 0 本被裁（最后一本可见）',
    right.clippedRight === 0, `clippedRight=${right.clippedRight}`);
  check('B6 末尾确实滚到底',
    right.viewport.scrollLeft >= right.viewport.maxScroll - 2,
    `${right.viewport.scrollLeft} / ${right.viewport.maxScroll}`);
  await setScroll(0);
  await page.waitForTimeout(350);

  // ---------- C. hover：只抬起指针那本 20%，移开归位 ----------
  const infoBefore = a.infoTitle;
  await page.locator('.shelf-book').nth(2).hover();
  await page.waitForTimeout(320);
  const h = await probe();
  const liftTy = tyOf(h.transforms[2]);
  check('C1 悬停该书垂直向上 20%',
    Math.abs(liftTy + 0.2 * h.heights[2]) <= 1.5,
    `ty=${liftTy} 20%*h=${(0.2 * h.heights[2]).toFixed(1)}`);
  check('C2 悬停形成波浪：相邻按距离递减抬起，远处归位', (() => {
    // 指针在第 3 本（index 2）：本身 -20%，左右 1 本 -12%，左右 2 本 -6%，再远不动
    const pct = (i) => Math.round((tyOf(h.transforms[i]) / h.heights[i]) * 1000) / 10;
    const ok = Math.abs(pct(2) + 20) <= 1
      && Math.abs(pct(1) + 12) <= 1 && Math.abs(pct(3) + 12) <= 1
      && Math.abs(pct(0) + 6) <= 1 && Math.abs(pct(4) + 6) <= 1
      && Math.abs(pct(5) + 2.5) <= 1
      && h.transforms.every((t, i) => i < 6 || tyOf(t) === 0);
    return ok;
  })(), h.transforms.map((t, i) => `${i}:${tyOf(t).toFixed(1)}`).join(' '));
  check('C3 悬停不改变任何书的宽高',
    Math.max(...h.widths) - Math.min(...h.widths) < 2
      && Math.max(...h.heights) - Math.min(...h.heights) < 2,
    `${h.widths.join(',')} / ${h.heights.join(',')}`);
  check('C4 悬停不改变信息区、也不产生当前书标记',
    h.infoTitle === infoBefore && h.currentCount === 0 && h.ariaSelected === 0,
    `${infoBefore} -> ${h.infoTitle}`);

  await page.mouse.move(4, 4);
  await page.waitForTimeout(320);
  const rest = await probe();
  check('C5 鼠标丢失后归位',
    rest.transforms.every(t => t === 'none'), rest.transforms.join(' | '));

  // ---------- D. 数据联动：点击 / 轮播 / 方向键 / 拖动 ----------
  const target = (await page.locator('.shelf-book').nth(4).getAttribute('title')).trim();
  await page.locator('.shelf-book').nth(4).click();
  await page.mouse.move(4, 4);
  await page.waitForTimeout(500);
  const c = await probe();
  check('D1 点击书脊不进入阅读', await page.locator('.reader').count() === 0);
  check('D2 点击后信息区联动到该书', c.infoTitle === target, `${target} / ${c.infoTitle}`);
  check('D3 点击后当前书标记唯一且 aria-selected=true',
    c.currentCount === 1 && c.ariaSelected === 1,
    `current=${c.currentCount} aria=${c.ariaSelected}`);
  check('D4 当前书与下方信息区书名一致', c.curTitle === c.infoTitle,
    `${c.curTitle} / ${c.infoTitle}`);
  check('D5 当前书在可视区内', c.curVisible === true, String(c.curVisible));
  check('D6 当前书标记 / 焦点态都不抬书（移开鼠标后无残留抬起）',
    c.transforms.every(t => t === 'none'), c.transforms.join(' | '));

  const t0 = (await page.locator('.info-title').textContent()).trim();
  await page.locator('.step-btn').nth(1).click();
  await page.waitForTimeout(500);
  const c1 = await probe();
  check('D7 轮播按钮推进信息区', t0 !== c1.infoTitle, `${t0} -> ${c1.infoTitle}`);
  check('D8 轮播后当前书标记仍与信息区一致',
    c1.currentCount === 1 && c1.curTitle === c1.infoTitle,
    `${c1.curTitle} / ${c1.infoTitle}`);

  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  const c2 = await probe();
  check('D9 方向键切换信息区', c2.infoTitle !== c1.infoTitle, `${c1.infoTitle} -> ${c2.infoTitle}`);
  check('D10 方向键后当前书标记仍与信息区一致',
    c2.currentCount === 1 && c2.curTitle === c2.infoTitle,
    `${c2.curTitle} / ${c2.infoTitle}`);

  const shelfBox = await page.locator('.shelf').boundingBox();
  const cy = shelfBox.y + shelfBox.height * 0.55;
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, cy);
  await page.mouse.down();
  await page.mouse.move(shelfBox.x + shelfBox.width / 2 - 150, cy, { steps: 10 });
  await page.mouse.up();
  await page.mouse.move(4, 4);
  await page.waitForTimeout(500);
  const c3 = await probe();
  check('D11 横向拖动换一本', c3.infoTitle !== c2.infoTitle, `${c2.infoTitle} -> ${c3.infoTitle}`);
  check('D12 拖动不误开书', await page.locator('.reader').count() === 0);
  check('D13 拖动后当前书标记仍唯一',
    c3.currentCount === 1 && c3.curTitle === c3.infoTitle,
    `${c3.curTitle} / ${c3.infoTitle}`);

  // ---------- E. 自动滚动：切到最后一本书时把它带进视野 ----------
  for (let i = 0; i < N + 2; i++) {
    const n = (await page.locator('.ctrl-count strong').textContent()).trim();
    if (n === String(N).padStart(2, '0')) break;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(1000);
  const e = await probe();
  check('E1 切到最后一本书', (await page.locator('.ctrl-count strong').textContent()).trim()
    === String(N).padStart(2, '0'));
  check('E2 自动横向滚动已发生', e.viewport.scrollLeft > 0, String(e.viewport.scrollLeft));
  check('E3 最后一本书在可视区内', e.curVisible === true, String(e.curVisible));
  check('E4 末尾不再被裁', e.clippedRight === 0, `clippedRight=${e.clippedRight}`);
  check('E5 当前书仍唯一且与信息区一致',
    e.currentCount === 1 && e.curTitle === e.infoTitle,
    `${e.curTitle} / ${e.infoTitle}`);

  check('F1 行内不溢出、全程无控制台错误',
    e.rowOverflow <= 2 && errors.length === 0,
    `overflow=${e.rowOverflow} errors=${errors.slice(0, 3).join(' | ')}`);

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
