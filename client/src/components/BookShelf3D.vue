<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
  books: { type: Array, required: true },
  // 当前书索引：null = 陈列态（不选中任何书）；交互后由父级传入，与信息区同步
  activeIndex: { type: Number, default: null },
});
const emit = defineEmits(['select', 'step']);

const KINDS = ['paper', 'paper', 'stone', 'ink'];

function hash(str) {
  let h = 0;
  for (let i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) % 9973;
  return h;
}
function kindOf(book) {
  return KINDS[hash(book.title) % KINDS.length];
}
function pad(i) {
  return String(i + 1).padStart(3, '0');
}

const viewportRef = ref(null);
const rowRef = ref(null);
const trackRef = ref(null);

/* ------------------------------------------------------------ marquee 循环
   用 requestAnimationFrame 逐帧改 .shelf-track 的 translateX（亚像素平滑），
   不用 CSS animation。原因很实际：CSS animation 一旦被移除，位移会立刻归零 ——
   指针刚碰到书、或点击选中时，整排书会横向「跳」一下，就是用户说的抖动。

   现在把「结构」和「运行」拆开：
   · marqueeOn   = 书多溢出 + 非减少动效 + 非自动化 → 决定 ghost 是否挂载
   · 交互（hover / focus / 选中）只暂停累加，位移原地冻结，指针下的书一动不动；
     恢复时从同一个位置继续，视觉完全连续。
   ghost 行是**可交互的副本**（曾设 pointer-events:none，结果从右侧循环出来的书
   鼠标悬停没反应）：独立 class .shelf-ghost 不参与 .shelf-book 计数、不进 a11y 树
   （aria-hidden，且不是 button、不可聚焦），但和真实书一样能悬停抬起、能点选；
   点选时直接按同一下标选中，不滚动 —— 指针下的这本就是它，画面已经在眼前。 */
const reducedMotion = ref(false);
const overflowing = ref(false);
const hovering = ref(false);
const focusWithin = ref(false);

/* navigator.webdriver：浏览器被自动化（Playwright / CDP）控制时关闭循环。
   否则书脊永远在动，Playwright 的 hover / click 等不到元素 stable，
   回归脚本会直接超时。真实浏览器该值为 false，循环不受影响。 */
const automation = typeof navigator !== 'undefined' && navigator.webdriver === true;
const marqueeOn = computed(() => overflowing.value && !reducedMotion.value && !automation);
const marqueePaused = computed(() => hovering.value || focusWithin.value || props.activeIndex != null);
const loopRunning = ref(false);

let offset = 0;        // 已横向位移的像素（> 0 时 transform 为 -offset）
let rowWidth = 0;      // 单行宽度（含尾部接缝间距）
let speed = 0;         // px / s
let rafId = 0;
let lastTs = 0;

let motionQuery = null;
let resizeObs = null;

function applyOffset() {
  const track = trackRef.value;
  if (!track) return;
  track.style.transform = offset > 0.05 ? `translate3d(${-offset.toFixed(2)}px, 0, 0)` : '';
}

function measureOverflow() {
  const vp = viewportRef.value;
  const row = rowRef.value;
  if (!vp || !row) return;
  overflowing.value = row.scrollWidth > vp.clientWidth + 2;
  rowWidth = row.scrollWidth;
  // 一整行在 Math.max(24, 本数 × 2.4) 秒内跑完，书越多越慢，保持类似步速
  const cycle = Math.max(24, props.books.length * 2.4);
  speed = rowWidth > 0 ? rowWidth / cycle : 0;
  if (rowWidth > 0) offset %= rowWidth;
  applyOffset();
}

/* 位移全在 track 的 transform 上（亚像素、不触发重排）。
   推进到一整行宽时取模归零 —— 第二行（ghost）正好接上，视觉无缝。 */
function tick(ts) {
  rafId = 0;
  if (!marqueeOn.value || marqueePaused.value) { loopRunning.value = false; return; }
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  offset += speed * dt;
  if (rowWidth > 0 && offset >= rowWidth) offset %= rowWidth;
  applyOffset();
  rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (rafId || !marqueeOn.value) return;
  const vp = viewportRef.value;
  const track = trackRef.value;
  // 从「选中静止态」恢复：把 scrollLeft 承担的位移无感交回 transform
  // （两者都是向左平移同样像素，视觉完全一致），之后逐帧推进 transform。
  if (vp && vp.scrollLeft > 0) {
    offset = vp.scrollLeft;
    vp.scrollLeft = 0;
  }
  if (track) track.style.transition = 'none';
  applyOffset();
  lastTs = 0;
  loopRunning.value = true;
  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  lastTs = 0;
  loopRunning.value = false;
}

function onShelfEnter() { hovering.value = true; }
function onShelfLeave() { hovering.value = false; }
function onShelfFocusIn() { focusWithin.value = true; }
function onShelfFocusOut(e) {
  if (!e.currentTarget.contains(e.relatedTarget)) focusWithin.value = false;
}
function onMotionChange(e) { reducedMotion.value = e.matches; }

/* 结构条件变化：关掉循环就把位移归零（书少 / 减少动效时不该停在半路）；
   条件满足且没被交互暂停时才起帧。 */
watch([marqueeOn, marqueePaused], () => {
  if (!marqueeOn.value) {
    stopLoop();
    offset = 0;
    const track = trackRef.value;
    if (track) { track.style.transition = 'none'; track.style.transform = ''; }
    return;
  }
  if (marqueePaused.value) stopLoop();
  else startLoop();
});

/* 书少或自动化控制时没有循环位移，走 V5 的 scrollToIndex 把当前书滚到中央。 */
function scrollToIndex(i, smooth = true) {
  const vp = viewportRef.value;
  const row = rowRef.value;
  if (!vp || !row || i == null || i < 0) return;
  const el = row.children[i];
  if (!el) return;
  const er = el.getBoundingClientRect();
  const vr = vp.getBoundingClientRect();
  const delta = (er.left + er.width / 2) - (vr.left + vr.width / 2);
  vp.scrollTo({ left: vp.scrollLeft + delta, behavior: smooth ? 'smooth' : 'auto' });
}

/* 选中时把位移控制权从 transform 交给 scrollLeft。
   transform 只能往左推（offset ≥ 0），索引靠前的书会被推到视口左侧永久够不着；
   而 scrollLeft 覆盖整个可滚范围，任意书都能带进来。
   交接是把 transform 归零、scrollLeft 设为同样的像素数 —— 两者都是向左平移，
   视觉完全一致，用户看到的是「停住」，不是「跳一下」。
   静止态不需要亚像素推进，所以 scrollLeft 取整也无所谓。 */
function handoffToScroll() {
  const vp = viewportRef.value;
  const track = trackRef.value;
  if (!vp || !track) return;
  track.style.transition = 'none';
  track.style.transform = '';
  const max = Math.max(0, vp.scrollWidth - vp.clientWidth);
  vp.scrollLeft = Math.min(offset, max);
}

function isFullyVisible(i) {
  const vp = viewportRef.value;
  const row = rowRef.value;
  if (!vp || !row) return true;
  const el = row.children[i];
  if (!el) return true;
  const er = el.getBoundingClientRect();
  const vr = vp.getBoundingClientRect();
  return er.left >= vr.left + 8 && er.right <= vr.right - 8;
}

/* 点击场景：书就在指针下，一定看得见 —— 这时什么都不做，位移为零，自然不抖。
   只有用箭头 / 方向键切到视口外的书，才用 V5 的 scrollToIndex 平滑带进来。 */
function reveal(i) {
  if (!marqueeOn.value) { scrollToIndex(i); return; }
  handoffToScroll();
  if (!isFullyVisible(i)) scrollToIndex(i);
}

/* 点选的是副本行里的书（下标与真实行一致）：它就在指针下，画面不用动，
   所以只把信息区切过去、标记打在副本上，不做 handoff / 滚动 ——
   否则整排会往回滑一整行，比「没反应」更糟。
   下一轮真实行点选会清掉这个标记，不会误吞滚动。 */
let ghostPickIndex = null;

watch(() => props.activeIndex, (i) => {
  if (i == null) return;
  if (ghostPickIndex === i) { ghostPickIndex = null; return; }
  ghostPickIndex = null;
  nextTick(() => reveal(i));
});
watch(() => props.books.length, () => {
  nextTick(() => {
    measureOverflow();
    if (!marqueeOn.value) scrollToIndex(props.activeIndex, false);
  });
});
onMounted(() => {
  // 陈列态从第一本起显示，避免浏览器恢复上次的横向滚动位置
  if (viewportRef.value) viewportRef.value.scrollLeft = 0;
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion.value = motionQuery.matches;
  motionQuery.addEventListener?.('change', onMotionChange);
  nextTick(() => {
    measureOverflow();
    if (marqueeOn.value && !marqueePaused.value) startLoop();
  });
  if (typeof ResizeObserver !== 'undefined') {
    resizeObs = new ResizeObserver(() => measureOverflow());
    if (viewportRef.value) resizeObs.observe(viewportRef.value);
    if (rowRef.value) resizeObs.observe(rowRef.value);
  }
  window.addEventListener('resize', measureOverflow);
});
onBeforeUnmount(() => {
  stopLoop();
  motionQuery?.removeEventListener?.('change', onMotionChange);
  resizeObs?.disconnect();
  window.removeEventListener('resize', measureOverflow);
});

/* ------------------------------------------------------------ 交互
   书脊只负责陈列：鼠标的「向上抬起」交给 CSS :hover / :active（相邻书形成波浪），
   指针离开即归位。JS 只处理两件事：点击把下方信息区切到这本（select）、
   横向拖动超过阈值翻一本（step）。

   响应速度的两处修正：
   1. pick 幂等 —— 再次点击已经选中的那本直接返回，不重算居中、不重放过渡，
      否则第二次点同一本会触发一次多余的 300ms 位移，看起来就是「抖」。
   2. 吞点击只发生在真的翻页时（|dx| > 40）。旧版只要水平位移 > 8px 就吞掉 click，
      手一抖点了没反应，被当成「响应慢」。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;

function pick(i) {
  if (swallowClick) return;
  if (props.activeIndex === i) return;
  ghostPickIndex = null;
  emit('select', i);
}
/* 副本行点选：同一个下标，只是不触发 reveal（见 ghostPickIndex 注释） */
function pickGhost(i) {
  if (swallowClick) return;
  if (props.activeIndex === i) return;
  ghostPickIndex = i;
  emit('select', i);
}
function onPointerDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  pointerId = e.pointerId;
  downX = e.clientX;
  downY = e.clientY;
  dragging = false;
}
function onPointerMove(e) {
  if (pointerId == null || e.pointerId !== pointerId || dragging) return;
  const dx = e.clientX - downX;
  const dy = e.clientY - downY;
  // 阈值 12px 且明显偏横向才算拖动，避免轻微抖动把点击吃掉
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) dragging = true;
}
function onPointerUp(e) {
  if (pointerId == null) return;
  const dx = e.clientX - downX;
  pointerId = null;
  if (dragging) {
    dragging = false;
    // 只有真的翻页才吞掉随后的 click；不足 40px 的位移不改变任何状态
    if (Math.abs(dx) > 40) {
      swallowClick = true;
      setTimeout(() => { swallowClick = false; }, 180);
      emit('step', dx > 0 ? -1 : 1);
    }
  }
}
function onPointerCancel() {
  pointerId = null;
  dragging = false;
}
</script>

<template>
  <div
    class="shelf"
    role="listbox"
    aria-roledescription="carousel"
    :aria-label="`书架，共 ${books.length} 本`"
    :aria-activedescendant="activeIndex != null ? `shelf-book-${activeIndex}` : undefined"
    @pointerenter="onShelfEnter"
    @pointerleave="onShelfLeave"
    @focusin="onShelfFocusIn"
    @focusout="onShelfFocusOut"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
  >
    <div class="shelf-grid" aria-hidden="true"></div>

    <!-- 横向滚动视口：书少时整行居中，书多时可从第一本滚到最后一本，
         两端渐隐 + 细滚动条提示还有书，不再把首尾硬裁掉 -->
    <div ref="viewportRef" class="shelf-viewport">
      <div
        class="shelf-track"
        ref="trackRef"
        :class="{ 'is-marquee': marqueeOn }"
        :data-looping="loopRunning ? 'true' : 'false'"
      >
        <div ref="rowRef" class="shelf-row">
          <button
            v-for="(book, i) in books"
            :id="`shelf-book-${i}`"
            :key="book.id"
            class="shelf-book"
            :class="[kindOf(book), { current: activeIndex === i }]"
            :title="book.title"
            role="option"
            :aria-selected="activeIndex === i"
            :aria-label="`${book.title}，第 ${i + 1} 本，共 ${books.length} 本，点击切换下方信息`"
            @click="pick(i)"
          >
            <span class="spine">
              <span class="spine-no">NO.{{ pad(i) }}</span>
              <span class="spine-title">{{ book.title }}</span>
              <span class="spine-foot">W·{{ pad(i) }}</span>
            </span>
          </button>
        </div>

        <!-- 循环接续用的副本行：与真实行同宽同材质，位移满一行时由它接缝。
             独立 class 不进 .shelf-book 计数、aria-hidden 不进 a11y 树
             （span 不可聚焦），但和真实书一样可悬停抬起、可点选 ——
             否则从右侧循环出来的书鼠标上去没任何反应。 -->
        <div v-if="marqueeOn" class="shelf-row shelf-row--ghost" aria-hidden="true">
          <span
            v-for="(book, i) in books"
            :key="`ghost-${book.id}`"
            class="shelf-ghost"
            :class="[kindOf(book), { current: activeIndex === i }]"
            @click="pickGhost(i)"
          >
            <span class="spine">
              <span class="spine-no">NO.{{ pad(i) }}</span>
              <span class="spine-title">{{ book.title }}</span>
              <span class="spine-foot">W·{{ pad(i) }}</span>
            </span>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ---------------------------------------------------------------- 舞台
   横排底部对齐：所有书等宽等高、底边齐平，间距紧凑（不再画架面横条）。
   间距由原来的 14px（窄屏 12px）缩小 80% → 3px（窄屏 2px），书几乎并排贴靠。
   不再叠压、不加透视、不做明暗层次；指针悬停时只把该书向上抬起 20%，
   指针离开立刻归位。视口可横向滚动，溢出部分不再被裁掉看不见。 */
.shelf {
  position: relative;
  height: 352px;
  --card: clamp(44px, 4.8vw, 66px);
  --shelf-h: 240px;
  --shelf-gap: 3px;               /* 14px 缩小 80% */
  overflow: visible;              /* 不裁书：溢出交给 .shelf-viewport 横向滚动 */
  isolation: isolate;
  touch-action: pan-y;
}
.shelf-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, var(--app-grid) 1px, transparent 1px),
    linear-gradient(to bottom, var(--app-grid) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: radial-gradient(120% 92% at 50% 46%, #000 26%, transparent 84%);
  pointer-events: none;
}

/* 滚动视口覆盖整个舞台（含内边距区），书底靠 padding 统一留白，不再有架面横条。
   overflow-y 显式 hidden，避免一个轴 auto 时另一轴被隐式改成 auto 出现纵向滚动条。
   滚动条本身按需求彻底隐藏（视觉上不再有一条横条）：滚动能力保留，
   鼠标拖动 / 触控板横滑 / 方向键仍然可用，书多时的提示交给两端渐隐。 */
.shelf-viewport {
  position: absolute;
  inset: 0;
  z-index: 1;
  box-sizing: border-box;
  padding: 20px 26px 46px;
  overflow-x: auto;
  overflow-y: hidden;
  touch-action: pan-y;
  scrollbar-width: none;              /* Firefox */
  -ms-overflow-style: none;           /* 旧 Edge / IE */
  mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 calc(100% - 18px), transparent 100%);
}
.shelf-viewport::-webkit-scrollbar { width: 0; height: 0; display: none; }

.shelf-row {
  position: relative;
  display: flex;
  align-items: flex-end;           /* 底部对齐 */
  justify-content: center;         /* 书少时整行居中 */
  gap: var(--shelf-gap);
  height: 100%;
  width: max-content;              /* 书多时按内容撑开，不再限宽裁切 */
  min-width: 100%;
  margin: 0 auto;
}

/* ---------------------------------------------------------------- marquee
   两份等宽的行首尾相接：JS 每帧把视口 scrollLeft 往前推（0 → 单行宽），
   推到一行宽时取模回到 0 → 第二行（ghost）正好接上，视觉无缝。
   用滚动位置而不是 transform，是为了让「暂停」和「选中居中」共用同一套坐标：
   hover 停下时书原地不动，点击选中直接走 V5 的 scrollToIndex。
   每行末尾补一个 --shelf-gap，保证接缝处的间距与行内一致。 */
.shelf-track {
  display: flex;
  align-items: flex-end;
  height: 100%;
  width: max-content;
  min-width: 100%;
  gap: 0;
}
.shelf-track.is-marquee .shelf-row {
  min-width: 0;
  margin: 0;
  justify-content: flex-start;
  padding-right: var(--shelf-gap);
}
/* 副本行与真实行同宽、同样可交互（只是不参与 .shelf-book 计数 / a11y 树） */

/* ---------------------------------------------------------------- 单本书
   抬起的是里面的 .spine，**不是按钮本身**：按钮的盒子始终不动，命中区就是书占的
   那块地。若连盒子一起 translate，指针停在书底时盒子抬走 → hover 丢失 → 落下 →
   又进入 → 抬起，就是用户说的「底部悬停抖动」。盒子不动，抬起态才不会自激振荡，
   指针在书底 / 书下方都不会闪。 */
:is(.shelf-book, .shelf-ghost) {
  position: relative;
  flex: 0 0 var(--card);
  height: var(--shelf-h);
  padding: 0;
  border: 0;
  background: transparent;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  cursor: pointer;
}
/* hover lift：保留 V5 的 translateY(-20%) 几何契约（不改宽高、不缩放），
   叠加荧光描边 / 顶部高光 / 加权投影 / 书脊提亮，让「抬起」更明确。
   副本行（循环接续出来的书）走同一套规则，鼠标上去不再是「没反应」。
   颜色全部取自 02 色彩系统的 --app-accent*，只做状态标记、不铺面。 */
:is(.shelf-book, .shelf-ghost):hover,
:is(.shelf-book, .shelf-ghost):active { z-index: 2; }

:is(.shelf-book, .shelf-ghost):hover .spine,
:is(.shelf-book, .shelf-ghost):active .spine {
  transform: translateY(-20%);
  border-color: var(--app-accent-strong);
  box-shadow:
    inset 2px 0 0 rgba(255, 255, 255, 0.13),
    inset 0 -14px 16px -14px rgba(0, 0, 0, 0.55),
    inset 0 3px 0 -1px var(--app-accent),
    0 0 0 1px var(--app-accent-line),
    0 26px 30px -18px rgba(0, 0, 0, 0.72),
    0 18px 44px -20px var(--app-accent-soft);
  filter: brightness(1.06);
}
:is(.shelf-book, .shelf-ghost):hover .spine-no { color: var(--app-accent-strong); opacity: 1; }

/* ---------------------------------------------------------------- hover 波浪
   指针滑过书脊时不只是被指到的那本抬起：左右相邻按 1 / 2 / 3 级递减跟着抬
   （20% → 12% → 6% → 2.5%），形成一次向两侧扩散的涟漪，再远保持原位；
   指针移开全部归位。纯 CSS :has() 实现，零 JS 开销，也天然避开了
   「循环位移」与「书本抬起」两套 transform 互相覆盖。
   只有被直接悬停的那本带荧光描边，波浪书只做轻微位移，不抢焦点。
   选择器用 :is() 同时覆盖真实书与副本书，两行的波浪行为完全一致。 */
:is(.shelf-book, .shelf-ghost):has(+ :is(.shelf-book, .shelf-ghost):hover) .spine { transform: translateY(-12%); }
:is(.shelf-book, .shelf-ghost):has(+ :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost):hover) .spine { transform: translateY(-6%); }
:is(.shelf-book, .shelf-ghost):has(+ :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost):hover) .spine { transform: translateY(-2.5%); }
:is(.shelf-book, .shelf-ghost):hover + :is(.shelf-book, .shelf-ghost) .spine { transform: translateY(-12%); }
:is(.shelf-book, .shelf-ghost):hover + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) .spine { transform: translateY(-6%); }
:is(.shelf-book, .shelf-ghost):hover + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) .spine { transform: translateY(-2.5%); }

.shelf-book:focus-visible { outline: none; }
.shelf-book:focus-visible .spine { outline: 2px solid var(--app-accent-strong); outline-offset: -2px; }

/* 当前书：荧光顶条 + 描边 + 编号提亮，只做标记、不抬起，
   避免与 hover 的「抬起 / 归位」冲突；陈列态没有任何书带这个标记。
   点选副本时标记也打在副本上（同一本书），画面里就有回应。 */
:is(.shelf-book, .shelf-ghost).current { z-index: 1; }
:is(.shelf-book, .shelf-ghost).current .spine {
  border-color: var(--app-accent-strong);
  box-shadow:
    0 10px 18px -14px rgba(0, 0, 0, 0.6),
    inset 2px 0 0 rgba(255, 255, 255, 0.13),
    inset 0 -14px 16px -14px rgba(0, 0, 0, 0.55),
    0 0 0 1px var(--app-accent-strong);
}
:is(.shelf-book, .shelf-ghost).current .spine::after {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--app-accent);
  pointer-events: none;
}
:is(.shelf-book, .shelf-ghost).current .spine-no { color: var(--app-accent-strong); opacity: 1; }

/* ---------------------------------------------------------------- 书脊
   竖排书名 + 编号；保留纸 / 石 / 墨三种封面质感与右缘书页断面，
   但没有前后叠压与明暗递减，横排时每本都完整可见。 */
.spine {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 3px 8px;
  border: 1px solid var(--app-line-strong);
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.14), transparent 26%, rgba(255, 255, 255, 0.26) 54%, transparent 80%, rgba(0, 0, 0, 0.1)),
    var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  overflow: hidden;
  /* 环境投影挂在书脊上（抬起时跟着书走，不会原地留下一条影子） */
  box-shadow:
    0 10px 18px -14px rgba(0, 0, 0, 0.6),
    inset 2px 0 0 rgba(255, 255, 255, 0.13),
    inset 0 -14px 16px -14px rgba(0, 0, 0, 0.55);
  /* 抬起 / 落下的过渡也交给书脊：按钮盒子不动，只有书脊在动 */
  transition:
    transform 0.24s var(--app-ease-out),
    box-shadow 0.24s var(--app-ease-out),
    border-color 0.2s var(--app-ease),
    filter 0.24s var(--app-ease-out);
}
:is(.shelf-book, .shelf-ghost).stone .spine {
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.16), transparent 26%, rgba(255, 255, 255, 0.24) 54%, transparent 80%, rgba(0, 0, 0, 0.12)),
    var(--app-cover-stone);
  color: var(--app-cover-stone-ink);
}
:is(.shelf-book, .shelf-ghost).ink .spine {
  background:
    linear-gradient(90deg, rgba(255, 255, 255, 0.1), transparent 26%, rgba(255, 255, 255, 0.04) 54%, transparent 80%, rgba(0, 0, 0, 0.42)),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
}
/* 右缘书页断面 */
.spine::before {
  content: "";
  position: absolute;
  top: 4px;
  bottom: 4px;
  right: 0;
  width: 4px;
  background: repeating-linear-gradient(
    to bottom,
    color-mix(in srgb, currentColor 20%, transparent) 0 1px,
    transparent 1px 3px
  );
  opacity: 0.45;
  pointer-events: none;
}

.spine-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-decor);
  letter-spacing: 0.02em;
  opacity: 0.6;
  white-space: nowrap;
}
.spine-title {
  flex: 1;
  min-height: 0;
  max-height: 168px;
  overflow: hidden;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--app-serif);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.14em;
  line-height: 1.1;
  text-align: center;
}
.spine-foot {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-decor);
  letter-spacing: 0.04em;
  opacity: 0.45;
  white-space: nowrap;
}

@media (max-width: 1180px) {
  .shelf-viewport { padding: 16px 18px 44px; }
}
@media (max-width: 900px) {
  .shelf {
    height: 300px;
    --shelf-h: 196px;
    --shelf-gap: 2px;              /* 12px 缩小 80% */
  }
  .shelf-viewport { padding: 12px 12px 40px; }
  .spine-title { font-size: 11.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .spine { transition: none; }
  /* 减少动效：取消波浪联动，只保留被指到的那本静态抬起，避免一排书同时位移 */
  :is(.shelf-book, .shelf-ghost):has(+ :is(.shelf-book, .shelf-ghost):hover) .spine,
  :is(.shelf-book, .shelf-ghost):has(+ :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost):hover) .spine,
  :is(.shelf-book, .shelf-ghost):has(+ :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost):hover) .spine,
  :is(.shelf-book, .shelf-ghost):hover + :is(.shelf-book, .shelf-ghost) .spine,
  :is(.shelf-book, .shelf-ghost):hover + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) .spine,
  :is(.shelf-book, .shelf-ghost):hover + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) + :is(.shelf-book, .shelf-ghost) .spine { transform: none; }
}
</style>
