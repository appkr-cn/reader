<script setup>
import { computed, ref, watch } from 'vue';

const props = defineProps({
  books: { type: Array, required: true },
  index: { type: Number, default: 0 },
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

/* 纵深叠排：越往右的书越「往里叠」——z 更高、压在前一本上、亮度略降。
   --zi / --depth 交给 CSS 计算层次，避免为每本书写一套规则。 */
function styleOf(book, i) {
  const last = Math.max(1, props.books.length - 1);
  return {
    '--hh': `${240 + (hash(book.title) % 14)}px`,
    '--bw': `${(hash(book.title) % 3) * 5}px`,
    '--zi': String(i + 1),
    '--depth': (i / last).toFixed(3),
  };
}

const current = computed(() => props.books[props.index] || null);

/* hovered 只表达「指针 / 焦点正停在哪本」，用于轻微描边与触屏、键盘反馈。
   真正的「拿起」由父级 index（selected）驱动并持续保持：
   选中哪本，哪本就向上浮起，其余层次不变。指针移开不会收回。 */
const hovered = ref(null);
const listKey = ref(props.books.map((b) => b.id).join('|'));

/* 悬停驻留判定：指针在书上停够 120ms 才切换「拿起」，快速滑过书单不会
   逐本触发切换；点击始终即时生效，不受驻留判定影响。 */
const HOVER_INTENT_MS = 120;
let hoverTimer = null;
let pendingIndex = null;
function clearHoverIntent() {
  if (hoverTimer != null) { clearTimeout(hoverTimer); hoverTimer = null; }
  pendingIndex = null;
}

watch(() => props.books.map((b) => b.id).join('|'), (key) => {
  // 书单变了（切分类 / 刷新）先清掉指针态与待触发的驻留
  if (key === listKey.value) return;
  listKey.value = key;
  hovered.value = null;
  clearHoverIntent();
});

/* ------------------------------------------------------------ 交互
   悬停（驻留 120ms）/ 点击 = 选中并拿起；横向拖动超过阈值翻一本，
   拖动过程中不响应悬停。点击始终即时，不受驻留判定影响。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;
let ignoreEnter = false;

function pick(i, e) {
  if (swallowClick) return;
  clearHoverIntent();
  if (i !== props.index) emit('select', i);
  // 触屏 / 键盘没有 hover：点中即给到指针态，直到点别处
  if (e && e.pointerType === 'touch') hovered.value = i;
}

function onEnter(i, e) {
  if (pointerId != null || dragging || ignoreEnter) return;
  if (e.pointerType === 'touch') return;
  hovered.value = i;              // 描边反馈即时
  clearHoverIntent();
  if (i === props.index) return;  // 已拿起，不必再排一次
  pendingIndex = i;
  hoverTimer = setTimeout(() => {
    hoverTimer = null;
    if (pendingIndex === i && hovered.value === i) emit('select', i);
    pendingIndex = null;
  }, HOVER_INTENT_MS);
}
function onLeaveBook(i) {
  if (hovered.value === i) hovered.value = null;
  if (pendingIndex === i) clearHoverIntent();
}
function onLeave() {
  ignoreEnter = false;
  hovered.value = null;
  clearHoverIntent();
}
function onFocusIn(i) {
  if (pointerId != null || dragging) return;
  clearHoverIntent();
  hovered.value = i;
}
function onFocusOut(i, e) {
  if (hovered.value !== i) return;
  // 焦点只是在书与书之间移动时交给 focusin 处理，别先收起再展开
  const next = e.relatedTarget;
  if (next && next.closest && next.closest('.shelf-book')) return;
  hovered.value = null;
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
  if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
    dragging = true;
    hovered.value = null;
    clearHoverIntent();
  }
}
function onPointerUp(e) {
  if (pointerId == null) return;
  const dx = e.clientX - downX;
  pointerId = null;
  if (dragging) {
    swallowClick = true;
    ignoreEnter = true;
    clearHoverIntent();
    setTimeout(() => { swallowClick = false; }, 160);
    if (Math.abs(dx) > 40) emit('step', dx > 0 ? -1 : 1);
  }
  dragging = false;
}
function onPointerCancel() {
  pointerId = null;
  dragging = false;
  hovered.value = null;
  clearHoverIntent();
}
</script>

<template>
  <div
    class="shelf"
    role="listbox"
    aria-roledescription="carousel"
    :aria-label="current ? `书架，当前选中《${current.title}》` : '书架'"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @pointerleave="onLeave"
  >
    <div class="shelf-grid" aria-hidden="true"></div>

    <div class="shelf-row">
      <button
        v-for="(book, i) in books"
        :key="book.id"
        class="shelf-book"
        :class="[kindOf(book), { active: hovered === i, selected: i === index }]"
        :style="styleOf(book, i)"
        :title="book.title"
        role="option"
        :aria-selected="i === index"
        :aria-label="i === index
          ? `${book.title}，第 ${i + 1} 本，共 ${books.length} 本，已向上拿起，用下方按钮开始阅读`
          : `${book.title}，第 ${i + 1} 本，共 ${books.length} 本，悬停或点击选中并拿起`"
        @pointerenter="onEnter(i, $event)"
        @pointerleave="onLeaveBook(i)"
        @focusin="onFocusIn(i)"
        @focusout="onFocusOut(i, $event)"
        @click="pick(i, $event)"
      >
        <span class="spine">
          <span class="spine-no">NO.{{ pad(i) }}</span>
          <span class="spine-title">{{ book.title }}</span>
          <span class="spine-foot">W·{{ pad(i) }}</span>
        </span>
      </button>
    </div>

    <div class="shelf-floor" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
/* ---------------------------------------------------------------- 舞台
   纵深叠排：书一张压一张往里叠，靠负 margin 叠压 + z-index + 轻微透视
   形成前后层次；选中的那本不前进、不放大，只在原位向上「拿起」，
   右侧由紧邻的一本让出一点净间距。不再放右侧文字名牌。 */
.shelf {
  position: relative;
  height: 372px;
  padding: 20px 26px 46px;
  /* 书脊宽度恢复上一版（V2）：clamp(44px, 4.8vw, 66px) */
  --card: clamp(44px, 4.8vw, 66px);
  /* 叠压量按同比例收窄，避免窄书脊被压得只剩一条缝 */
  --overlap: clamp(20px, 2vw, 30px);
  /* 拿起的书与右邻只留一点净间距，不再为文字名牌腾出大块留白 */
  --pick-gap: clamp(22px, 2.4vw, 34px);
  overflow: hidden;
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

.shelf-row {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 0;
  height: 100%;
  max-width: 1000px;
  margin: 0 auto;
  z-index: 1;
  perspective: 1300px;
}
/* 选中的若是最后一本，右侧没有书可让位，用行内留白补出同样的小间距 */
.shelf-row:has(.shelf-book.selected:last-child) { padding-right: var(--pick-gap); }

/* ---------------------------------------------------------------- 单本书 */
.shelf-book {
  position: relative;
  flex: 0 1 calc(var(--card) + var(--bw, 0px));
  min-width: 26px;
  height: var(--hh, 246px);
  margin-left: calc(-1 * var(--overlap));
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  overflow: visible;            /* 抬升阴影要能伸出书外 */
  z-index: var(--zi, 1);
  transform: rotateY(-7deg);
  transform-origin: left center;
  box-shadow: -14px 2px 22px -16px rgba(0, 0, 0, 0.65);
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  transition:
    transform 0.52s var(--app-ease-out),
    margin-left 0.52s var(--app-ease-out),
    box-shadow 0.42s var(--app-ease-out);
}
.shelf-book:first-child { margin-left: 0; }

/* 越往里越暗：压在前一本上的层次遮罩 */
.shelf-book::before {
  content: "";
  position: absolute;
  inset: 0;
  background: #000;
  opacity: calc(var(--depth, 0) * 0.3);
  pointer-events: none;
  z-index: 2;
  transition: opacity 0.4s var(--app-ease-out);
}
.shelf-book.selected::before { opacity: 0; }

/* 选中：原位向上拿起 —— 只改 Y 与转正，不改宽度、不 scale、不 translateZ 前推 */
.shelf-book.selected {
  z-index: 300;
  transform: translateY(-46px) rotateY(0deg);
  box-shadow:
    0 34px 48px -22px rgba(0, 0, 0, 0.82),
    -6px 12px 24px -18px rgba(0, 0, 0, 0.6);
}
/* 右侧只让出一点间距：紧邻的下一本从叠压改为正间距，后续书整体平移，总宽只 + 一个 gap */
.shelf-book.selected + .shelf-book {
  margin-left: var(--pick-gap);
}
/* 离架投影：书被拿起来后落在架面上的影子 */
.shelf-book.selected::after {
  content: "";
  position: absolute;
  left: 6%;
  right: 6%;
  bottom: -16px;
  height: 12px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.42);
  filter: blur(9px);
  pointer-events: none;
  z-index: -1;
}

.shelf-book.active .spine { border-color: var(--app-accent-strong); }
.shelf-book:focus-visible { outline: none; }
.shelf-book:focus-visible .spine { outline: 2px solid var(--app-accent-strong); outline-offset: -2px; }

/* ---------------------------------------------------------------- 书脊
   竖排书名 + 编号；右侧被下一本压住一部分，正是「纵深叠排」的层次来源。
   拿起的书 z 最高且右侧让开，书脊与书名完整露出。 */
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
  box-shadow:
    inset 2px 0 0 rgba(255, 255, 255, 0.13),
    inset 0 -14px 16px -14px rgba(0, 0, 0, 0.55);
  transition: border-color 0.3s var(--app-ease);
}
.shelf-book.stone .spine {
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.16), transparent 26%, rgba(255, 255, 255, 0.24) 54%, transparent 80%, rgba(0, 0, 0, 0.12)),
    var(--app-cover-stone);
  color: var(--app-cover-stone-ink);
}
.shelf-book.ink .spine {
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
/* 选中标记：书脚一条荧光 */
.shelf-book.selected .spine::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--app-accent);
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

/* ---------------------------------------------------------------- 架面 */
.shelf-floor {
  position: absolute;
  left: 26px;
  right: 26px;
  bottom: 46px;
  height: 1px;
  background: linear-gradient(to right, transparent, var(--app-line-strong) 10%, var(--app-line-strong) 90%, transparent);
  pointer-events: none;
}
.shelf-floor::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 1px;
  height: 10px;
  background: linear-gradient(to bottom, color-mix(in srgb, var(--app-ink) 9%, transparent), transparent);
}

@media (max-width: 1180px) {
  .shelf { padding: 16px 18px 44px; }
  .shelf-floor { left: 18px; right: 18px; bottom: 44px; }
}
@media (max-width: 900px) {
  .shelf {
    height: 320px;
    padding: 12px 12px 40px;
    --overlap: clamp(16px, 2.2vw, 24px);
    --pick-gap: clamp(18px, 2.6vw, 26px);
  }
  .shelf-floor { left: 12px; right: 12px; bottom: 40px; }
  .spine-title { font-size: 11.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book,
  .shelf-book::before { transition: none; }
}
</style>
