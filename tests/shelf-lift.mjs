// 专项回归：发现页书架「纵深叠排 + 向上拿起」
// 对应反馈：「参考纵深叠排，但选中的书不是向前并放大，而是原位向上并在右侧
//            空出一段距离，能看到书名，类似向上拿起的效果」
//
// 核心契约：静止时书前后层压形成纵深；选中的书只在原位向上 translateY，
// 不放大 / 不前推 / 不改宽度；紧邻下一本让出留白，留白里浮出书名牌；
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

  // 统一的观测面：层次、拿起位移、留白、书名牌
  const probe = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    const sel = document.querySelector('.shelf-book.selected');
    const i = els.indexOf(sel);
    const sr = sel.getBoundingClientRect();
    const nr = i + 1 < els.length ? els[i + 1].getBoundingClientRect() : null;
    const lift = sel.querySelector('.lift');
    const lr = lift.getBoundingClientRect();
    const others = els.filter((e) => e !== sel);
    const gaps = els.slice(0, -1).map((e, k) =>
      Math.round(e.getBoundingClientRect().right - els[k + 1].getBoundingClientRect().x));
    return {
      count: els.length,
      selectedIndex: i,
      selectedCount: els.filter((e) => e.classList.contains('selected')).length,
      activeCount: els.filter((e) => e.classList.contains('active')).length,
      transform: getComputedStyle(sel).transform,
      selWidth: Math.round(sr.width),
      widths: els.map((e) => Math.round(e.getBoundingClientRect().width)),
      selY: Math.round(sr.y),
      neighborY: nr ? Math.round(nr.y) : null,
      gapRight: nr ? Math.round(nr.x - sr.right) : null,
      normalGaps: gaps,
      zOthers: others.map((e) => Number(getComputedStyle(e).zIndex)),
      ziAll: els.map((e) => getComputedStyle(e).getPropertyValue('--zi').trim()),
      depths: els.map((e) => Number(getComputedStyle(e).getPropertyValue('--depth'))),
      otherTransform: others.length ? getComputedStyle(others[0]).transform : '',
      liftOpacity: getComputedStyle(lift).opacity,
      liftTitle: sel.querySelector('.cover-title')?.textContent.trim() || '',
      liftRight: Math.round(lr.right),
      neighborLeft: nr ? Math.round(nr.x) : null,
      infoTitle: document.querySelector('.info-title')?.textContent.trim() || '',
      shelfRight: Math.round(document.querySelector('.shelf').getBoundingClientRect().right),
      rowOverflow: (() => { const r = document.querySelector('.shelf-row'); return r.scrollWidth - r.clientWidth; })(),
    };
  });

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

  // ---------- B. 拿起态：原位向上 / 不放大 / 右侧留白 / 书名可见 ----------
  check('⑦ 选中书只做向上位移（scale = 1，无前推放大）',
    /matrix\(1, 0, 0, 1, 0, -/.test(a.transform), a.transform);
  check('⑧ 选中书宽度与其它书一致（未放大）',
    Math.max(...a.widths) - Math.min(...a.widths) < 16, a.widths.join(','));
  check('⑨ 选中书明显高于相邻书（向上拿起 ≥ 30px）',
    a.neighborY !== null && a.neighborY - a.selY >= 30, `${a.selY} / ${a.neighborY}`);
  check('⑩ 右侧空出一段距离', a.gapRight !== null && a.gapRight > 60
    && a.gapRight > Math.max(...a.normalGaps) * 2, `gap=${a.gapRight} normal=${a.normalGaps.join(',')}`);
  check('⑪ 书名牌可见且书名与信息区一致',
    a.liftOpacity === '1' && a.liftTitle === a.infoTitle, `${a.liftTitle} / ${a.infoTitle}`);
  check('⑫ 书名牌完全落在留白内，不压到右侧书',
    a.neighborLeft !== null && a.liftRight <= a.neighborLeft + 2,
    `liftRight=${a.liftRight} neighborLeft=${a.neighborLeft}`);
  await page.screenshot({ path: 'C:/Users/Administrator/AppData/Local/Temp/reader-shelf-lift.png' });

  // ---------- C. 换书：拿起跟随，其余层次保持不变 ----------
  await page.locator('.shelf-book').nth(3).hover();
  await page.waitForTimeout(900);
  const b = await probe();
  check('⑬ 悬停即切换选中并拿起', b.selectedIndex === 3 && b.selectedCount === 1, String(b.selectedIndex));
  check('⑭ 书名牌跟随新选中书', b.liftTitle === b.infoTitle && b.liftTitle !== a.liftTitle,
    `${a.liftTitle} -> ${b.liftTitle} / info ${b.infoTitle}`);
  check('⑮ 换书后右侧留白依旧存在', b.gapRight !== null && b.gapRight > 60, String(b.gapRight));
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
    c.selectedCount === 1 && c.liftOpacity === '1' && /matrix\(1, 0, 0, 1, 0, -/.test(c.transform),
    `${c.selectedCount} / ${c.liftOpacity} / ${c.transform}`);

  // ---------- E. 最后一本：右侧也要有留白且不被裁切 ----------
  await page.locator('.shelf-book').last().hover();
  await page.waitForTimeout(900);
  const d = await probe();
  check('⑲ 最后一本仍能向上拿起', d.selectedIndex === N - 1 && /matrix\(1, 0, 0, 1, 0, -/.test(d.transform),
    String(d.selectedIndex));
  check('⑳ 末本书名牌不被版面右缘裁切',
    d.liftRight <= d.shelfRight - 2 && d.liftOpacity === '1',
    `liftRight=${d.liftRight} shelfRight=${d.shelfRight} rowOverflow=${d.rowOverflow}`);

  // ---------- F. 手势与开卷入口 ----------
  const shelfBox = await page.locator('.shelf').boundingBox();
  const cy = shelfBox.y + shelfBox.height * 0.55;
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, cy);
  await page.mouse.down();
  await page.mouse.move(shelfBox.x + shelfBox.width / 2 - 150, cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  check('㉑ 拖动不误开书', await page.locator('.reader').count() === 0);
  check('㉒ 全程无控制台错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
