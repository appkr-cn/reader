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

watch(() => props.books.map((b) => b.id).join('|'), (key) => {
  // 书单变了（切分类 / 刷新）先清掉指针态
  if (key === listKey.value) return;
  listKey.value = key;
  hovered.value = null;
});

/* ------------------------------------------------------------ 交互
   悬停 / 点击 = 选中并拿起；横向拖动超过阈值翻一本，拖动过程中不响应悬停。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;
let ignoreEnter = false;

function pick(i, e) {
  if (swallowClick) return;
  if (i !== props.index) emit('select', i);
  // 触屏 / 键盘没有 hover：点中即给到指针态，直到点别处
  if (e && e.pointerType === 'touch') hovered.value = i;
}

function onEnter(i, e) {
  if (pointerId != null || dragging || ignoreEnter) return;
  if (e.pointerType === 'touch') return;
  hovered.value = i;
  // 信息区、拿起的那本、书名名牌三者始终保持一致
  if (i !== props.index) emit('select', i);
}
function onLeaveBook(i) {
  if (hovered.value === i) hovered.value = null;
}
function onLeave() {
  ignoreEnter = false;
  hovered.value = null;
}
function onFocusIn(i) {
  if (pointerId != null || dragging) return;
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
  }
}
function onPointerUp(e) {
  if (pointerId == null) return;
  const dx = e.clientX - downX;
  pointerId = null;
  if (dragging) {
    swallowClick = true;
    ignoreEnter = true;
    setTimeout(() => { swallowClick = false; }, 160);
    if (Math.abs(dx) > 40) emit('step', dx > 0 ? -1 : 1);
  }
  dragging = false;
}
function onPointerCancel() {
  pointerId = null;
  dragging = false;
  hovered.value = null;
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

        <!-- 拿起后右侧留白处浮出的书名牌：横排大字书名，选中时才显影 -->
        <span class="lift" aria-hidden="true">
          <span class="lift-face">
            <span class="cover-no">NO.{{ pad(i) }}</span>
            <span class="cover-title">{{ book.title }}</span>
            <span class="cover-rule"></span>
            <span class="cover-foot">READING<br />ARCHIVE</span>
          </span>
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
   右侧由紧邻的一本让出一段距离，留白处浮出书名牌。 */
.shelf {
  position: relative;
  height: 372px;
  padding: 20px 26px 46px;
  --card: clamp(74px, 7vw, 98px);
  --overlap: clamp(30px, 3vw, 44px);
  /* 留白 = lift-gap - overlap；名牌宽度按这个差值算，保证绝不压到右侧的书 */
  --lift-gap: clamp(140px, 14vw, 190px);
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
/* 选中的若是最后一本，右侧没有书可让位，用行内留白把名牌顶出来 */
.shelf-row:has(.shelf-book.selected:last-child) { padding-right: var(--lift-gap); }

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
  overflow: visible;            /* 名牌与抬升阴影要能伸出书外 */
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
/* 右侧空出一段距离：只给紧邻的下一本让位，后续书整体平移，总宽只 + 一个 gap */
.shelf-book.selected + .shelf-book {
  margin-left: calc(-1 * var(--overlap) + var(--lift-gap));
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

/* ---------------------------------------------------------------- 书名牌
   拿起后浮在右侧留白里：荧光序号 + 横排大字书名，宽度固定，
   所以书名一次排版、永不重排或拉伸。 */
.lift {
  position: absolute;
  top: 50%;
  left: calc(100% + 10px);
  /* 留白 = --lift-gap - --overlap；再留 14px 余量，名牌完全落在空出的距离里 */
  width: calc(var(--lift-gap) - var(--overlap) - 14px);
  transform: translateY(-42%) translateX(-8px);
  display: flex;
  opacity: 0;
  pointer-events: none;
  z-index: 4;
  transition:
    opacity 0.28s var(--app-ease-out) 0s,
    transform 0.42s var(--app-ease-out) 0s;
}
.shelf-book.selected .lift {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
  transition-delay: 0.14s;
}
.lift-face {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 4px 0 4px 12px;
  border-left: 2px solid var(--app-accent);
  color: var(--app-ink);
}
.cover-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.14em;
  color: var(--app-accent-strong);
}
.cover-title {
  flex: 0 0 auto;
  margin: 9px 0;
  font-family: var(--app-serif);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.45;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
.cover-rule {
  flex: 0 0 auto;
  width: 26px;
  height: 1px;
  background: currentColor;
  opacity: 0.35;
}
.cover-foot {
  flex: 0 0 auto;
  margin-top: 10px;
  font-family: var(--app-mono);
  font-size: var(--app-fs-decor);
  line-height: 1.6;
  letter-spacing: 0.12em;
  opacity: 0.45;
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
  .cover-title { font-size: 16px; }
}
@media (max-width: 900px) {
  .shelf {
    height: 320px;
    padding: 12px 12px 40px;
    --card: clamp(62px, 8vw, 78px);
    --overlap: clamp(24px, 3.2vw, 32px);
    --lift-gap: clamp(112px, 15vw, 148px);
  }
  .shelf-floor { left: 12px; right: 12px; bottom: 40px; }
  .spine-title { font-size: 11.5px; }
  .lift { left: calc(100% + 8px); }
  .lift-face { padding-left: 9px; }
  .cover-title { font-size: 14px; }
  .cover-foot { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book,
  .shelf-book::before,
  .lift { transition: none; }
}
</style>
