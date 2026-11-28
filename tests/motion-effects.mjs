// 专项回归：开始阅读 border-beam / 书脊 hover lift 增强 / 书架 marquee 循环
// 对应反馈：「给开始阅读添加一个 borderbeam 效果，颜色遵循色彩设计文档。
//            给书架的书单书脊增加一个鼠标悬停的 hover lift 效果，
//            整个列表设置为 marquee 效果循环」
//
// 兼容契约（与 V5 书架不打架）：
//   1. marquee 只在「书多溢出 + 陈列态（activeIndex == null）+ 指针/焦点不在书架
//      + 非 reduced-motion + 非自动化控制」时运行；任意交互立即暂停并回退到 V5 静态联动。
//   2. ghost 行是纯视觉副本：aria-hidden + inert + pointer-events:none，
//      用 .shelf-ghost 独立 class，不污染 .shelf-book 计数，且书脊材质与真实行一致。
//   3. hover lift 保留 V5 的 translateY(-20%) 几何契约，只叠加荧光描边 / 顶部高光。
//   4. border-beam 颜色只取 --app-accent*，光弧 1.5px、reduced-motion 下静止淡出。
//
// 本脚本会清空并重建书库，强制要求显式指定隔离测试环境，禁止默认指向生产。

import { launch } from './_browser.mjs';
if (!process.env.READER_TEST_BASE || !process.env.READER_TEST_API) {
  throw new Error('必须设置 READER_TEST_BASE 与 READER_TEST_API 指向隔离测试环境');
}
const BASE = process.env.READER_TEST_BASE;
const API = process.env.READER_TEST_API;
const N = 18;   // 真实溢出规模，与 shelf-lift.mjs 一致

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name} ${detail}`); }
};

async function importBook(title) {
  const form = new FormData();
  const text = `第一章 起\n${title} 的正文段落，用于动效专项回归测试，保证有足够可读中文以通过解析质量校验。\n\n`
    + `第二章 收\n收尾章节的正文段落内容，确保解析质量校验通过并生成完整目录与章节。\n`;
  form.append('file', new Blob([text], { type: 'text/plain' }), `${title}.txt`);
  form.append('title', title);
  const r = await fetch(`${API}/books/import`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`导入失败：${r.status} ${await r.text()}`);
}

async function clearBooks() {
  const books = await (await fetch(`${API}/books`)).json();
  for (const b of books) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
}

// 从 computed transform 里取出 translateY 的像素值（2D matrix 的第 6 个值）
function tyOf(t) {
  if (t === 'none') return 0;
  const m = t.match(/matrix\(([^)]+)\)/);
  if (!m) return NaN;
  const p = m[1].split(',').map(Number);
  return p.length === 6 ? p[5] : NaN;
}
// 取出 translateX（第 5 个值）：循环位移挂在这里
function txOf(t) {
  if (!t || t === 'none') return 0;
  const m = t.match(/matrix\(([^)]+)\)/);
  if (!m) return 0;
  const p = m[1].split(',').map(Number);
  return p.length === 6 ? p[4] : 0;
}

// 让页面看起来像普通浏览器：Playwright 默认 navigator.webdriver === true，
// 业务代码会在自动化控制下关闭装饰性无限动画（见 BookShelf3D.vue 注释）。
const fakeHuman = () => {
  Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
};

async function main() {
  // ---------- 构造干净环境 ----------
  await clearBooks();
  for (let i = 1; i <= N; i++) await importBook(`动效书${i}`);
  const seeded = await (await fetch(`${API}/books`)).json();
  check('A1 造样本书数量正确（真实溢出规模）', seeded.length === N, String(seeded.length));

  const browser = await launch();
  const errors = [];
  const attach = (p) => {
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  };

  // ---------- 主页面：模拟真实浏览器，观察默认动效 ----------
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  attach(page);
  await page.addInitScript(fakeHuman);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });
  await page.waitForTimeout(600);

  // ---------- B. border-beam ----------
  const beam = await page.evaluate(() => {
    const btn = document.querySelector('.open-btn');
    if (!btn) return null;
    const before = getComputedStyle(btn, '::before');
    const after = getComputedStyle(btn, '::after');
    const root = getComputedStyle(document.documentElement);
    return {
      label: btn.textContent.trim(),
      bg: before.backgroundImage,
      anim: before.animationName,
      dur: before.animationDuration,
      afterInset: after.inset,
      afterBg: after.backgroundColor,
      btnBg: getComputedStyle(btn).backgroundColor,
      angle: root.getPropertyValue('--app-beam-angle').trim(),
      accent: root.getPropertyValue('--app-accent').trim(),
    };
  });
  check('B1 开始阅读按钮存在且文案正常', !!beam && /开始阅读|继续阅读/.test(beam.label), beam?.label || 'null');
  check('B2 ::before 是旋转的 conic-gradient 光束',
    !!beam && beam.bg.includes('conic-gradient') && beam.anim === 'app-beam-spin',
    `${beam?.bg?.slice(0, 60)} / ${beam?.anim}`);
  check('B3 光束颜色遵循 02 色彩系统（--app-accent #53ff18 / --app-accent-strong #2f9c09）',
    !!beam && /83,\s*255,\s*24/.test(beam.bg) && /47,\s*156,\s*9/.test(beam.bg),
    beam?.bg?.slice(0, 160) || '');
  check('B4 ::after 内衬遮罩只留 1.5px 光弧，底色与按钮一致',
    !!beam && /1\.5px/.test(beam.afterInset) && beam.afterBg === beam.btnBg,
    `${beam?.afterInset} / ${beam?.afterBg} / ${beam?.btnBg}`);
  check('B5 @property --app-beam-angle 已注册（角度可逐帧动画）',
    !!beam && /deg/.test(beam.angle) && beam.accent === '#53ff18',
    `angle=${beam?.angle} accent=${beam?.accent}`);

  // ---------- C. marquee 基础结构 ----------
  const mq = await page.evaluate(() => {
    const track = document.querySelector('.shelf-track');
    const rows = [...document.querySelectorAll('.shelf-track > .shelf-row')];
    const real = rows[0];
    const ghost = document.querySelector('.shelf-row--ghost');
    const books = [...document.querySelectorAll('.shelf-book')];
    const ghosts = [...document.querySelectorAll('.shelf-ghost')];
    if (!track || !real) return null;
    const r1 = real.querySelector('.spine');
    const g1 = ghost?.querySelector('.spine');
    const cs1 = r1 ? getComputedStyle(r1) : null;
    const cg1 = g1 ? getComputedStyle(g1) : null;
    return {
      isMarquee: track.classList.contains('is-marquee'),
      looping: track.getAttribute('data-looping'),
      rowCount: rows.length,
      bookCount: books.length,
      ghostCount: ghosts.length,
      ghostAriaHidden: ghost?.getAttribute('aria-hidden'),
      ghostInert: ghost?.hasAttribute('inert'),
      ghostPointer: ghost ? getComputedStyle(ghost).pointerEvents : '',
      trackWidth: Math.round(track.getBoundingClientRect().width),
      rowWidth: Math.round(real.getBoundingClientRect().width),
      spineBgSame: !!cs1 && !!cg1
        && cs1.backgroundImage === cg1.backgroundImage
        && cs1.backgroundColor === cg1.backgroundColor,
      spineTextSame: !!cs1 && !!cg1 && cs1.color === cg1.color,
      rowOverflow: real.scrollWidth - real.clientWidth,
      scrollbarH: (() => {
        const vp = document.querySelector('.shelf-viewport');
        return vp ? vp.offsetHeight - vp.clientHeight : -1;
      })(),
      viewportScrollable: (() => {
        const vp = document.querySelector('.shelf-viewport');
        return vp ? vp.scrollWidth > vp.clientWidth : false;
      })(),
    };
  });
  check('C1 书多溢出时默认启用 marquee 循环',
    !!mq && mq.isMarquee && mq.looping === 'true' && mq.viewportScrollable,
    `isMarquee=${mq?.isMarquee} looping=${mq?.looping} scrollable=${mq?.viewportScrollable}`);
  check('C2 track 由真实行 + ghost 行两份组成',
    !!mq && mq.rowCount === 2 && mq.ghostCount === N,
    `rows=${mq?.rowCount} ghosts=${mq?.ghostCount}`);
  check('C3 ghost 不污染 .shelf-book 计数', !!mq && mq.bookCount === N, String(mq?.bookCount));
  check('C4 副本不进 a11y 树，但可悬停 / 可点选（不再是 inert + pointer-events:none）',
    !!mq && mq.ghostAriaHidden === 'true' && !mq.ghostInert && mq.ghostPointer === 'auto',
    `${mq?.ghostAriaHidden} / inert=${mq?.ghostInert} / ${mq?.ghostPointer}`);
  check('C5 ghost 行书脊材质与真实行一致（接缝无色差）',
    !!mq && mq.spineBgSame && mq.spineTextSame,
    `bg=${mq?.spineBgSame} text=${mq?.spineTextSame}`);
  check('C6 两份行等宽，位移一整行即无缝接回', 
    !!mq && Math.abs(mq.trackWidth - 2 * mq.rowWidth) <= 4,
    `track=${mq?.trackWidth} row=${mq?.rowWidth}`);
  check('C8 书架下的横向滚动条已隐藏（不再有横条）',
    !!mq && mq.scrollbarH === 0, String(mq?.scrollbarH));

  // 动画确实在跑（两次采样的 transform 不同）
  const t1 = await page.evaluate(() => getComputedStyle(document.querySelector('.shelf-track')).transform);
  await page.waitForTimeout(500);
  const t2 = await page.evaluate(() => getComputedStyle(document.querySelector('.shelf-track')).transform);
  check('C7 循环位移持续运行（两次采样位置不同）', t1 !== t2, `${t1} -> ${t2}`);

  // ---------- D. 交互暂停：原地冻结，不归零（这正是抖动的根因） ----------
  const shelfBox = await page.locator('.shelf').boundingBox();
  const beforePause = await page.evaluate(() => ({
    transform: getComputedStyle(document.querySelector('.shelf-track')).transform,
  }));
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, shelfBox.y + 6);
  await page.waitForTimeout(260);
  const paused = await page.evaluate(() => ({
    looping: document.querySelector('.shelf-track')?.getAttribute('data-looping'),
    transform: getComputedStyle(document.querySelector('.shelf-track')).transform,
  }));
  const drift = Math.abs(txOf(paused.transform) - txOf(beforePause.transform));
  check('D1 指针进入书架后立即暂停，且停在原处（不归零、不跳动）',
    paused.looping === 'false' && Math.abs(txOf(paused.transform)) > 5 && drift < 40,
    `looping=${paused.looping} tx=${txOf(paused.transform).toFixed(1)} 漂移=${drift.toFixed(1)}px`);

  await page.waitForTimeout(400);
  const stillFrozen = await page.evaluate(() => getComputedStyle(document.querySelector('.shelf-track')).transform);
  check('D1b 暂停后位移完全静止（不发生缓慢回弹）',
    stillFrozen === paused.transform, `${txOf(paused.transform).toFixed(1)} -> ${txOf(stillFrozen).toFixed(1)}`);

  // ---------- E. hover lift 增强 + 波浪 ----------
  await page.locator('.shelf-book').nth(3).hover();
  await page.waitForTimeout(360);
  const hv = await page.evaluate(() => {
    const els = [...document.querySelectorAll('.shelf-book')];
    const e = els[3];
    const cs = getComputedStyle(e);
    const sp = getComputedStyle(e.querySelector('.spine'));
    // 抬起挂在内层 .spine 上：按钮盒子固定不动，书底 hover 才不会自激抖动
    const info = els.map(x => {
      const s = getComputedStyle(x.querySelector('.spine'));
      return { ty: (() => {
        const m = s.transform.match(/matrix\(([^)]+)\)/);
        return m ? Number(m[1].split(',')[5]) : 0;
      })(), h: x.getBoundingClientRect().height, boxTy: getComputedStyle(x).transform };
    });
    return {
      ty: info[3].ty,
      h: info[3].h,
      info,
      buttonTy: info[3].boxTy,
      spineShadow: sp.boxShadow,
      spineBorder: sp.borderColor,
    };
  });
  check('E1 hover 仍保持 V5 的 translateY(-20%) 几何契约',
    Math.abs(hv.ty + hv.h * 0.2) < 2, `ty=${hv.ty} h=${hv.h}`);
  check('E1b 悬停形成波浪：相邻按距离递减，第三级之外不动', (() => {
    const pct = (i) => Math.round((hv.info[i].ty / hv.info[i].h) * 1000) / 10;
    return Math.abs(pct(3) + 20) <= 1
      && Math.abs(pct(2) + 12) <= 1 && Math.abs(pct(4) + 12) <= 1
      && Math.abs(pct(1) + 6) <= 1 && Math.abs(pct(5) + 6) <= 1
      && Math.abs(pct(0) + 2.5) <= 1 && Math.abs(pct(6) + 2.5) <= 1
      && hv.info.slice(7).every(x => x.ty === 0);
  })(), hv.info.map((x, i) => `${i}:${x.ty.toFixed(1)}`).join(' '));
  check('E2 hover 叠加荧光描边 / 投影（--app-accent-line），且挂在书脊上随书抬起',
    /47,\s*156,\s*9/.test(hv.spineShadow), hv.spineShadow.slice(0, 160));
  check('E2b 抬起只作用于书脊：按钮盒子不动（书底不会因盒子抬走而丢 hover）',
    hv.buttonTy === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(hv.buttonTy), String(hv.buttonTy));
  check('E3 hover 书脊顶部高光取 --app-accent',
    /83,\s*255,\s*24/.test(hv.spineShadow) && /47,\s*156,\s*9/.test(hv.spineBorder),
    `shadow=${hv.spineShadow.slice(0, 120)} border=${hv.spineBorder}`);

  // 指针停在书底 3px 内：抬起高度 48px 远大于这段距离，若盒子跟着抬就会
  // 「抬起 → 指针落到书外 → 落下 → 再抬起」无限自激；盒子固定时位移应稳定不动。
  const bottomAnchor = await page.evaluate(() => {
    const b = document.querySelectorAll('.shelf-book')[3];
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, bottom: r.bottom, h: r.height };
  });
  await page.mouse.move(bottomAnchor.x, bottomAnchor.bottom - 3);
  await page.waitForTimeout(340);
  const bottomSamples = [];
  for (let k = 0; k < 6; k++) {
    bottomSamples.push(await page.evaluate(() => {
      const s = getComputedStyle(document.querySelectorAll('.shelf-book')[3].querySelector('.spine')).transform;
      const m = s.match(/matrix\(([^)]+)\)/);
      return m ? Number(m[1].split(',')[5]) : 0;
    }));
    await page.waitForTimeout(80);
  }
  check('E6 指针停在书底时抬起稳定（不自激抖动）',
    bottomSamples.every(v => Math.abs(v - bottomSamples[0]) < 0.6)
      && Math.abs(bottomSamples[0] + 0.2 * bottomAnchor.h) < 3,
    `${bottomSamples.map(v => v.toFixed(1)).join(' ')} / 期望 ${(-0.2 * bottomAnchor.h).toFixed(1)}`);

  await page.mouse.move(4, 4);
  await page.waitForTimeout(360);
  const afterLeave = await page.evaluate(() => ({
    flat: [...document.querySelectorAll('.shelf-book')].every(e => {
      const t = getComputedStyle(e).transform;
      return t === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(t);
    }),
    looping: document.querySelector('.shelf-track')?.getAttribute('data-looping'),
  }));
  check('E4 指针移开后书脊归位', afterLeave.flat, String(afterLeave.flat));
  check('E5 指针移开后恢复循环', afterLeave.looping === 'true', String(afterLeave.looping));

  // 选中当前书 → 循环停止；点击瞬间书不应有任何位移（抖动根因）
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, shelfBox.y + 6);
  await page.waitForTimeout(220);
  const pickedTitle = (await page.locator('.shelf-book').nth(5).getAttribute('title')).trim();
  const beforeClick = await page.evaluate(() => {
    const r = document.querySelectorAll('.shelf-book')[5].getBoundingClientRect();
    return { left: r.left, top: r.top };
  });
  await page.locator('.shelf-book').nth(5).click();
  await page.waitForTimeout(120);
  const afterClick = await page.evaluate(() => {
    const r = document.querySelectorAll('.shelf-book')[5].getBoundingClientRect();
    return { left: r.left, top: r.top };
  });
  await page.waitForTimeout(420);
  const picked = await page.evaluate(() => ({
    looping: document.querySelector('.shelf-track')?.getAttribute('data-looping'),
    current: document.querySelectorAll('.shelf-book.current').length,
    ariaSelected: document.querySelectorAll('.shelf-book[aria-selected="true"]').length,
    infoTitle: document.querySelector('.info-title')?.textContent.trim() || '',
  }));
  const clickShift = Math.abs(afterClick.left - beforeClick.left);
  check('D2 点击选中：书在原地不动（位移 < 3px），没有抖动',
    clickShift < 3, `水平位移=${clickShift.toFixed(2)}px`);
  check('D3 选中当前书后循环停止且 V5 联动照常',
    picked.looping === 'false' && picked.current === 1 && picked.ariaSelected === 1
    && picked.infoTitle === pickedTitle,
    `${JSON.stringify(picked)} / ${pickedTitle}`);

  // 二次点击同一本：幂等，不重复触发滚动 / 位移
  const anchor = await page.evaluate(() => {
    const vp = document.querySelector('.shelf-viewport');
    const r = document.querySelectorAll('.shelf-book')[5].getBoundingClientRect();
    return { sl: Math.round(vp.scrollLeft), left: Math.round(r.left) };
  });
  await page.locator('.shelf-book').nth(5).click();
  await page.waitForTimeout(360);
  const again = await page.evaluate(() => {
    const vp = document.querySelector('.shelf-viewport');
    const r = document.querySelectorAll('.shelf-book')[5].getBoundingClientRect();
    return { sl: Math.round(vp.scrollLeft), left: Math.round(r.left) };
  });
  check('D4 二次点击同一本幂等（滚动位置与书的位置都不变）',
    again.sl === anchor.sl && Math.abs(again.left - anchor.left) <= 1,
    JSON.stringify({ anchor, again }));

  // ---------- G. 循环接续出来的副本：与真实书同样的 hover / 波浪 / 点选 ----------
  // 单独的页面：前面的用例已经选中过书，activeIndex != null 时循环是暂停的。
  const pGhost = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  attach(pGhost);
  await pGhost.addInitScript(fakeHuman);
  await pGhost.goto(BASE, { waitUntil: 'networkidle' });
  await pGhost.waitForSelector('.shelf-book', { timeout: 10000 });
  // 等副本行里有书真正滚进视野（视口之外时无从悬停）
  await pGhost.waitForFunction(() => {
    const vp = document.querySelector('.shelf-viewport')?.getBoundingClientRect();
    if (!vp) return false;
    return [...document.querySelectorAll('.shelf-ghost')].some(g => {
      const r = g.getBoundingClientRect();
      return r.width > 20 && r.left > vp.left + 60 && r.right < vp.right - 60;
    });
  }, null, { timeout: 45000 });

  const ghostTarget = await pGhost.evaluate(() => {
    const vp = document.querySelector('.shelf-viewport').getBoundingClientRect();
    const ghosts = [...document.querySelectorAll('.shelf-ghost')];
    const i = ghosts.findIndex(g => {
      const r = g.getBoundingClientRect();
      return r.width > 20 && r.left > vp.left + 60 && r.right < vp.right - 60;
    });
    const r = ghosts[i].getBoundingClientRect();
    return {
      i,
      x: r.left + r.width / 2,
      y: r.top + r.height * 0.5,
      title: ghosts[i].querySelector('.spine-title').textContent.trim(),
    };
  });

  // 用坐标进入而不是 locator.hover()：书还在循环位移，Playwright 会一直等 stable
  await pGhost.mouse.move(ghostTarget.x, ghostTarget.y);
  await pGhost.waitForTimeout(380);
  const ghostHover = await pGhost.evaluate((i) => {
    const spineTy = (el) => {
      const t = getComputedStyle(el.querySelector('.spine')).transform;
      const m = t.match(/matrix\(([^)]+)\)/);
      return m ? Number(m[1].split(',')[5]) : 0;
    };
    const ghosts = [...document.querySelectorAll('.shelf-ghost')];
    return {
      self: spineTy(ghosts[i]),
      h: ghosts[i].getBoundingClientRect().height,
      left: ghosts[i - 1] ? spineTy(ghosts[i - 1]) : null,
      right: ghosts[i + 1] ? spineTy(ghosts[i + 1]) : null,
      looping: document.querySelector('.shelf-track').getAttribute('data-looping'),
    };
  }, ghostTarget.i);
  check('G1 循环出来的副本同样抬起 20%，左右波浪照常递减',
    Math.abs(ghostHover.self + 0.2 * ghostHover.h) < 2
      && (ghostHover.left === null || Math.abs(ghostHover.left + 0.12 * ghostHover.h) < 2)
      && (ghostHover.right === null || Math.abs(ghostHover.right + 0.12 * ghostHover.h) < 2),
    JSON.stringify(ghostHover));
  check('G2 副本悬停时循环暂停（效果不会被位移带走）',
    ghostHover.looping === 'false', String(ghostHover.looping));

  // 点选副本：信息区切到这本，标记打在副本上，整排不滚动（画面已经在眼前）
  const ghostBefore = await pGhost.evaluate(() => ({
    sl: document.querySelector('.shelf-viewport').scrollLeft,
    tx: getComputedStyle(document.querySelector('.shelf-track')).transform,
  }));
  await pGhost.mouse.click(ghostTarget.x, ghostTarget.y);
  await pGhost.waitForTimeout(420);
  const ghostAfter = await pGhost.evaluate(() => ({
    sl: document.querySelector('.shelf-viewport').scrollLeft,
    tx: getComputedStyle(document.querySelector('.shelf-track')).transform,
    title: document.querySelector('.info-title')?.textContent.trim() || '',
    ghostCurrent: document.querySelectorAll('.shelf-ghost.current').length,
    bookCurrent: document.querySelectorAll('.shelf-book.current').length,
  }));
  check('G3 点选副本：信息区切到这本书',
    ghostAfter.title === ghostTarget.title, `${ghostTarget.title} / ${ghostAfter.title}`);
  check('G4 点选副本：标记打在副本上，当前书仍唯一',
    ghostAfter.ghostCurrent === 1 && ghostAfter.bookCurrent === 1, JSON.stringify(ghostAfter));
  check('G5 点选副本不触发整排滚动（滚动位置与位移都不变）',
    ghostAfter.sl === ghostBefore.sl && ghostAfter.tx === ghostBefore.tx,
    `${JSON.stringify(ghostBefore)} -> ${JSON.stringify(ghostAfter)}`);
  await pGhost.screenshot({ path: 'tests/_shot-ghost.png' });
  await pGhost.close();

  // ---------- F. 关闭条件 ----------
  const pAuto = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  attach(pAuto);
  await pAuto.goto(BASE, { waitUntil: 'networkidle' });
  await pAuto.waitForSelector('.shelf-book', { timeout: 10000 });
  await pAuto.waitForTimeout(500);
  check('F1 自动化控制（navigator.webdriver）下关闭循环，保障回归可用',
    await pAuto.locator('.shelf-track.is-marquee').count() === 0
    && await pAuto.locator('.shelf-row--ghost').count() === 0);
  await pAuto.close();

  const pReduced = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  attach(pReduced);
  await pReduced.addInitScript(fakeHuman);
  await pReduced.goto(BASE, { waitUntil: 'networkidle' });
  await pReduced.waitForSelector('.shelf-book', { timeout: 10000 });
  await pReduced.waitForTimeout(500);
  const reduced = await pReduced.evaluate(() => ({
    isMarquee: document.querySelector('.shelf-track')?.classList.contains('is-marquee'),
    beamAnim: getComputedStyle(document.querySelector('.open-btn'), '::before').animationName,
    beamOpacity: getComputedStyle(document.querySelector('.open-btn'), '::before').opacity,
  }));
  check('F2 prefers-reduced-motion 下关闭 marquee', reduced.isMarquee === false, JSON.stringify(reduced));
  check('F3 prefers-reduced-motion 下 border-beam 静止并淡出',
    reduced.beamAnim === 'none' && Number(reduced.beamOpacity) === 0, JSON.stringify(reduced));
  await pReduced.close();

  // 书少不溢出：删到 3 本后刷新，应回到 V5 居中陈列、不循环
  const now = await (await fetch(`${API}/books`)).json();
  for (const b of now.slice(3)) await fetch(`${API}/books/${b.id}`, { method: 'DELETE' });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.shelf-book', { timeout: 10000 });
  await page.waitForTimeout(500);
  const few = await page.evaluate(() => ({
    count: document.querySelectorAll('.shelf-book').length,
    isMarquee: document.querySelector('.shelf-track')?.classList.contains('is-marquee'),
    rowJustify: getComputedStyle(document.querySelector('.shelf-row')).justifyContent,
  }));
  check('F4 书少不溢出时不循环、保持 V5 居中陈列',
    few.count === 3 && few.isMarquee === false && few.rowJustify === 'center',
    JSON.stringify(few));

  // ---------- H. 无控制台错误 ----------
  check('H1 全程无控制台错误 / 未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();

  // 恢复隔离库到 N 本，保证后续只读诊断脚本仍有足够样本
  await clearBooks();
  for (let i = 1; i <= N; i++) await importBook(`动效书${i}`);

  console.log(`\n结果: ${pass} 通过, ${fail} 失败`);
  if (fail > 0) process.exitCode = 1;
}

main().catch(e => { console.error(e); process.exitCode = 1; });
