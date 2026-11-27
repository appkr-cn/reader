// 专项回归：发现页书架「纵深叠排 + 向上拿起」（V3 精简版）
// 对应反馈：「书脊宽度恢复到上一版」+「右侧文字描述删掉，只保留向上效果，
//            右侧留一点间距」+「鼠标响应太快，快速滑过时文字来不及渲染」。
//
// 核心契约：静止时书前后层压形成纵深；选中的书只在原位向上 translateY，
// 不放大 / 不前推 / 不改宽度；紧邻下一本让出一点净间距（--pick-gap），
// 右侧不再有文字名牌；悬停驻留 120ms 才切换，快速滑过不逐本拿起；
// 其余书的层次保持不变，指针移开不收回。
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// 本脚本会清空书库，强制要求显式指定隔离测试环境，禁止默认指向生产
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const N = 6;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function importBook(title) {
  const form = new FormData();
  const text = `第一章 起\n${title} 的正文段落，用于纵深叠排书架回归测试，保证有足够可读中文以通过解析质量校验。\n\n`
    + `第二章 收\n收尾章节的正文段落内容，确保解析质量校验通过并生成完整目录与章节。\n`;
  form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
  form.append('title', title);
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`导入失败：${r.status} ${await r.text()}`);
}

async function main() {
  // ---------- 构造干净环境 ----------
  const books0 = await (await fetch(`${API}/books`)).json();
  for (const b of books0) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  for (let i = 1; i <= N; i++) await importBook(`叠排书${i}`);
  const seeded = await (await fetch(`${API}/books`)).json();
  check('造样本书数量正确', seeded.length === N, String(seeded.length));

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // 统一的观测面：层次、拿起位移、右侧间距、宽度令牌、文字名牌残留
  const probe = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    const sel = document.querySelector('.shelf-book.selected');
    const i = els.indexOf(sel);
    const sr = sel.getBoundingClientRect();
    const nr = i + 1 < els.length ? els[i + 1].getBoundingClientRect() : null;
    const others = els.filter((e) => e !== sel);
    const gaps = els.slice(0, -1).map((e, k) =>
      Math.round(e.getBoundingClientRect().right - els[k + 1].getBoundingClientRect().x));
    const shelfCs = getComputedStyle(document.querySelector('.shelf'));
    return {
      count: els.length,
      selectedIndex: i,
      selectedCount: els.filter((e) => e.classList.contains('selected')).length,
      activeCount: els.filter((e) => e.classList.contains('active')).length,
      transform: getComputedStyle(sel).transform,
      widths: els.map((e) => Math.round(e.getBoundingClientRect().width)),
      selY: Math.round(sr.y),
      neighborY: nr ? Math.round(nr.y) : null,
      gapRight: nr ? Math.round(nr.x - sr.right) : null,
      normalGaps: gaps,
      zOthers: others.map((e) => Number(getComputedStyle(e).zIndex)),
      ziAll: els.map((e) => getComputedStyle(e).getPropertyValue('--zi').trim()),
      depths: els.map((e) => Number(getComputedStyle(e).getPropertyValue('--depth'))),
      otherTransform: others.length ? getComputedStyle(others[0]).transform : '',
      cardToken: shelfCs.getPropertyValue('--card').trim().replace(/\s+/g, ''),
      pickGapToken: shelfCs.getPropertyValue('--pick-gap').trim(),
      captionCount: document.querySelectorAll('.shelf .lift, .shelf .lift-face, .shelf .cover-title').length,
      tailPad: Math.round(parseFloat(getComputedStyle(document.querySelector('.shelf-row')).paddingRight)),
      infoTitle: document.querySelector('.info-title')?.textContent.trim() || '',
      shelfRight: Math.round(document.querySelector('.shelf').getBoundingClientRect().right),
      rowOverflow: (() => { const r = document.querySelector('.shelf-row'); return r.scrollWidth - r.clientWidth; })(),
    };
  });
  const selectedIndexNow = () => page.evaluate(() =>
    [...document.querySelectorAll('.shelf-book')].findIndex((e) => e.classList.contains('selected')));

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });
  await page.waitForTimeout(900);
  const a = await probe();

  // ---------- A. 静止态：纵深叠排 ----------
  check('① 书全部渲染', a.count === N, String(a.count));
  check('② 只有一本被拿起', a.selectedCount === 1, String(a.selectedCount));
  check('③ 非选中书 z-index 递增（前后层次）',
    a.zOthers.every((v, k) => k === 0 || v > a.zOthers[k - 1]), a.zOthers.join(','));
  check('④ 明暗随纵深递减（--depth 递增）',
    a.depths.every((v, k) => k === 0 || v >= a.depths[k - 1]), a.depths.join(','));
  check('⑤ 相邻书前后叠压（有负向重叠）',
    a.normalGaps.filter((g) => g > 0).length >= a.normalGaps.length - 1, a.normalGaps.join(','));
  check('⑥ 非选中书带透视侧倾（3D 变换）',
    /matrix3d/.test(a.otherTransform), a.otherTransform.slice(0, 40));

  // ---------- B. 拿起态：原位向上 / 不放大 / 右侧小间距 / 无文字名牌 ----------
  check('⑦ 选中书只做向上位移（scale = 1，无前推放大）',
    /matrix\(1, 0, 0, 1, 0, -/.test(a.transform), a.transform);
  check('⑧ 选中书宽度与其它书一致（未放大）',
    Math.max(...a.widths) - Math.min(...a.widths) < 16, a.widths.join(','));
  check('⑨ 选中书明显高于相邻书（向上拿起 ≥ 30px）',
    a.neighborY !== null && a.neighborY - a.selY >= 30, `${a.selY} / ${a.neighborY}`);
  check('⑩ 右侧只留一点净间距（不再大块留白）',
    a.gapRight !== null && a.gapRight >= 10 && a.gapRight <= 60,
    `gap=${a.gapRight} normal=${a.normalGaps.join(',')} token=${a.pickGapToken}`);
  check('⑪ 右侧文字名牌已彻底移除',
    a.captionCount === 0, String(a.captionCount));
  check('⑫ 书脊宽度恢复上一版令牌，且书宽不超标',
    a.cardToken === 'clamp(44px,4.8vw,66px)' && Math.max(...a.widths) <= 80,
    `${a.cardToken} / ${a.widths.join(',')}`);
  await page.screenshot({ path: 'C:/Users/Administrator/AppData/Local/Temp/reader-shelf-lift.png' });

  // ---------- C. 换书：拿起跟随，其余层次保持不变 ----------
  await page.locator('.shelf-book').nth(3).hover();
  await page.waitForTimeout(900);
  const b = await probe();
  check('⑬ 悬停驻留后切换选中并拿起', b.selectedIndex === 3 && b.selectedCount === 1, String(b.selectedIndex));
  check('⑭ 信息区跟随新选中书，且仍无文字名牌',
    b.infoTitle !== a.infoTitle && b.captionCount === 0,
    `${a.infoTitle} -> ${b.infoTitle} / caption ${b.captionCount}`);
  check('⑮ 换书后右侧间距依旧',
    b.gapRight !== null && b.gapRight >= 10 && b.gapRight <= 60, String(b.gapRight));
  check('⑯ 换书不改变任何书的固有层次（--zi / --depth 不变）',
    JSON.stringify(b.ziAll) === JSON.stringify(a.ziAll)
      && JSON.stringify(b.depths) === JSON.stringify(a.depths),
    `${a.ziAll.join(',')} -> ${b.ziAll.join(',')}`);

  // ---------- D. 指针移开不收回 ----------
  await page.mouse.move(4, 4);
  await page.waitForTimeout(850);
  const c = await probe();
  check('⑰ 指针移开后指针态收起', c.activeCount === 0, String(c.activeCount));
  check('⑱ 指针移开后选中书仍保持拿起',
    c.selectedCount === 1 && /matrix\(1, 0, 0, 1, 0, -/.test(c.transform),
    `${c.selectedCount} / ${c.transform}`);

  // ---------- E. 最后一本：右侧也要有小间距且不被裁切 ----------
  await page.locator('.shelf-book').last().hover();
  await page.waitForTimeout(900);
  const d = await probe();
  check('⑲ 最后一本仍能向上拿起', d.selectedIndex === N - 1 && /matrix\(1, 0, 0, 1, 0, -/.test(d.transform),
    String(d.selectedIndex));
  check('⑳ 末本尾部补出小间距且不溢出、无文字残留',
    d.tailPad > 0 && d.rowOverflow <= 2 && d.captionCount === 0,
    `tailPad=${d.tailPad} rowOverflow=${d.rowOverflow} shelfRight=${d.shelfRight}`);

  // ---------- F2. 快速掠过：驻留判定，不逐本拿起 ----------
  const beforeQuick = await selectedIndexNow();
  const box2 = await page.locator('.shelf-book').nth(2).boundingBox();
  await page.mouse.move(box2.x + Math.min(14, box2.width / 3), box2.y + box2.height * 0.55);
  const quick = await selectedIndexNow();
  check('㉑ 快速掠过不立即逐本拿起（驻留判定）', quick === beforeQuick,
    `${beforeQuick} -> ${quick}`);
  await page.waitForTimeout(260);
  const settled = await selectedIndexNow();
  check('㉒ 驻留后正常拿起指针停留那本', settled === 2, String(settled));

  // ---------- G. 手势与开卷入口 ----------
  const shelfBox = await page.locator('.shelf').boundingBox();
  const cy = shelfBox.y + shelfBox.height * 0.55;
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, cy);
  await page.mouse.down();
  await page.mouse.move(shelfBox.x + shelfBox.width / 2 - 150, cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  check('㉓ 拖动不误开书', await page.locator('.reader').count() === 0);
  check('㉔ 全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
