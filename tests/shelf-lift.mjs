// 专项回归：发现页书架「横排底部对齐 + hover 抬起 20%」（V4）
// 对应反馈：「删除叠放的设计，改为横排底部对齐，保持小间距大约一个字号，
//            鼠标滑过时垂直向上 20%，鼠标丢失时归位。所有书的高度一致。
//            发现页依旧保持默认不选中任何书的陈列状态」
//           「书脊设计的书与书之间的间距缩小 80%」。
//
// 核心契约：静止时所有书等宽等高、底部贴齐架面、相邻间距由 14px 缩小 80% 至 3px；
// 默认没有任何书处于选中 / 拿起状态；指针悬停只把该书 translateY(-20%)，
// 移开即归位。点击书脊只把下方信息区切到该本，拖动 / 轮播 / 方向键仍可用。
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
  check('① 造样本书数量正确', seeded.length === N, String(seeded.length));

  const browser = await chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  // 统一观测面：尺寸 / 对齐 / 间距 / 变换 / 选中态 / 遗留令牌
  const probe = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    const rs = els.map(e => e.getBoundingClientRect());
    const shelfCs = getComputedStyle(document.querySelector('.shelf'));
    const firstCs = els.length ? getComputedStyle(els[0]) : null;
    return {
      count: els.length,
      selectedCount: document.querySelectorAll('.shelf-book.selected').length,
      ariaSelected: document.querySelectorAll('.shelf-book[aria-selected="true"]').length,
      captionCount: document.querySelectorAll('.shelf .lift, .shelf .cover-title').length,
      widths: rs.map(r => Math.round(r.width)),
      heights: rs.map(r => Math.round(r.height)),
      bottoms: rs.map(r => Math.round(r.bottom)),
      gaps: rs.slice(0, -1).map((r, k) => Math.round(rs[k + 1].x - r.right)),
      transforms: els.map(e => getComputedStyle(e).transform),
      cardToken: shelfCs.getPropertyValue('--card').trim().replace(/\s+/g, ''),
      gapToken: shelfCs.getPropertyValue('--shelf-gap').trim(),
      hToken: shelfCs.getPropertyValue('--shelf-h').trim(),
      legacyTokens: firstCs
        ? ['--overlap', '--pick-gap', '--zi', '--depth'].filter(t => firstCs.getPropertyValue(t).trim() !== '')
        : [],
      infoTitle: document.querySelector('.info-title')?.textContent.trim() || '',
      rowOverflow: (() => { const r = document.querySelector('.shelf-row'); return r.scrollWidth - r.clientWidth; })(),
    };
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });
  await page.waitForTimeout(500);
  const a = await probe();

  // ---------- A. 静止态：横排陈列，默认不选中 ----------
  check('② 书全部渲染', a.count === N, String(a.count));
  check('③ 默认不选中任何书（无 .selected / aria-selected=true）',
    a.selectedCount === 0 && a.ariaSelected === 0, `${a.selectedCount} / ${a.ariaSelected}`);
  check('④ 默认整齐陈列（没有书被抬起）',
    a.transforms.every(t => t === 'none'), a.transforms.join(' | '));
  check('⑤ 所有书高度一致',
    Math.max(...a.heights) - Math.min(...a.heights) < 2, a.heights.join(','));
  check('⑥ 所有书宽度一致',
    Math.max(...a.widths) - Math.min(...a.widths) < 2, a.widths.join(','));
  check('⑦ 底部对齐',
    Math.max(...a.bottoms) - Math.min(...a.bottoms) < 2, a.bottoms.join(','));
  check('⑧ 间距缩小 80% 至约 3px 且均匀',
    a.gaps.length > 0 && a.gaps.every(g => g >= 2 && g <= 4) && new Set(a.gaps).size === 1
      && a.gapToken === '3px',
    `${a.gaps.join(',')} token=${a.gapToken}`);
  check('⑨ 无叠压、无遗留叠放令牌',
    a.gaps.every(g => g > 0) && a.legacyTokens.length === 0,
    `gaps=${a.gaps.join(',')} legacy=${a.legacyTokens.join(',')}`);
  check('⑩ 右侧无文字名牌', a.captionCount === 0, String(a.captionCount));
  check('⑪ 书脊宽度沿用上一版令牌',
    a.cardToken === 'clamp(44px,4.8vw,66px)' && a.hToken === '240px',
    `${a.cardToken} / ${a.hToken}`);
  await page.screenshot({ path: 'C:/Users/Administrator/AppData/Local/Temp/reader-shelf-lift.png' });

  // ---------- B. hover：只抬起指针那本 20%，移开归位 ----------
  const infoBefore = a.infoTitle;
  await page.locator('.shelf-book').nth(2).hover();
  await page.waitForTimeout(320);
  const h = await probe();
  const liftTy = tyOf(h.transforms[2]);
  check('⑫ 悬停该书垂直向上 20%',
    Math.abs(liftTy + 0.2 * h.heights[2]) <= 1.5,
    `ty=${liftTy} 20%*h=${(0.2 * h.heights[2]).toFixed(1)}`);
  check('⑬ 其余书保持原位',
    h.transforms.every((t, i) => i === 2 || t === 'none'), h.transforms.join(' | '));
  check('⑭ 悬停不改变任何书的宽高',
    Math.max(...h.widths) - Math.min(...h.widths) < 2
      && Math.max(...h.heights) - Math.min(...h.heights) < 2,
    `${h.widths.join(',')} / ${h.heights.join(',')}`);
  check('⑮ 悬停不改变信息区、也不产生选中态',
    h.infoTitle === infoBefore && h.selectedCount === 0 && h.ariaSelected === 0,
    `${infoBefore} -> ${h.infoTitle}`);

  await page.mouse.move(4, 4);
  await page.waitForTimeout(320);
  const rest = await probe();
  check('⑯ 鼠标丢失后归位',
    rest.transforms.every(t => t === 'none'), rest.transforms.join(' | '));

  // ---------- C. 数据联动：点击 / 轮播 / 方向键 / 拖动仍可用 ----------
  const target = (await page.locator('.shelf-book').nth(4).getAttribute('title')).trim();
  await page.locator('.shelf-book').nth(4).click();
  await page.waitForTimeout(300);
  const c = await probe();
  check('⑰ 点击书脊不进入阅读', await page.locator('.reader').count() === 0);
  check('⑱ 点击后信息区联动到该书', c.infoTitle === target, `${target} / ${c.infoTitle}`);
  check('⑲ 点击后仍无任何书被选中', c.selectedCount === 0 && c.ariaSelected === 0);

  const t0 = (await page.locator('.info-title').textContent()).trim();
  await page.locator('.step-btn').nth(1).click();
  await page.waitForTimeout(300);
  const t1 = (await page.locator('.info-title').textContent()).trim();
  check('⑳ 轮播按钮推进信息区', t0 !== t1, `${t0} -> ${t1}`);

  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const t2 = (await page.locator('.info-title').textContent()).trim();
  check('㉑ 方向键切换信息区', t2 !== t1, `${t1} -> ${t2}`);

  const shelfBox = await page.locator('.shelf').boundingBox();
  const cy = shelfBox.y + shelfBox.height * 0.55;
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, cy);
  await page.mouse.down();
  await page.mouse.move(shelfBox.x + shelfBox.width / 2 - 150, cy, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const t3 = (await page.locator('.info-title').textContent()).trim();
  check('㉒ 横向拖动换一本', t3 !== t2, `${t2} -> ${t3}`);
  check('㉓ 拖动不误开书', await page.locator('.reader').count() === 0);

  const d = await probe();
  check('㉔ 行内不溢出、全程无控制台错误',
    d.rowOverflow <= 2 && errors.length === 0,
    `overflow=${d.rowOverflow} errors=${errors.slice(0, 3).join(' | ')}`);

  await browser.close();
  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  process.exit(fail ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
