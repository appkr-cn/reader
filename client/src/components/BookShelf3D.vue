<script setup>
import { computed } from 'vue';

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
function styleOf(book) {
  return {
    '--hh': `${240 + (hash(book.title) % 14)}px`,
    '--bw': `${(hash(book.title) % 3) * 5}px`,
  };
}

const current = computed(() => props.books[props.index] || null);
// 展开位大约占整排的 30%，其余书平分剩余空间；比例随书数变化
const activeGrow = computed(() => Math.max(1.8, 0.4 * (props.books.length - 1)).toFixed(2));

/* ------------------------------------------------------------ 交互
   悬停即展开（手风琴）；点击只确认选中，不进入阅读；
   横向拖动超过阈值翻一本，拖动过程中不响应悬停。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;
let ignoreEnter = false;

function pick(i) {
  if (swallowClick) return;
  if (i !== props.index) emit('select', i);
}

function onEnter(i, e) {
  if (pointerId != null || dragging || ignoreEnter) return;
  if (e.pointerType === 'touch') return;
  pick(i);
}
function onLeave() {
  ignoreEnter = false;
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
  if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) dragging = true;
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
}
</script>

<template>
  <div
    class="shelf"
    role="listbox"
    aria-roledescription="carousel"
    :aria-label="current ? `书架，当前选中《${current.title}》` : '书架'"
    :style="{ '--ag': activeGrow }"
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
        :class="[kindOf(book), { active: i === index }]"
        :style="styleOf(book)"
        :title="book.title"
        role="option"
        :aria-selected="i === index"
        :aria-label="i === index
          ? `${book.title}，第 ${i + 1} 本，共 ${books.length} 本，已展开，用下方按钮开始阅读`
          : `${book.title}，第 ${i + 1} 本，共 ${books.length} 本，悬停或点击展开`"
        @pointerenter="onEnter(i, $event)"
        @click="pick(i)"
      >
        <span class="spine">
          <span class="spine-no">NO.{{ pad(i) }}</span>
          <span class="spine-title">{{ book.title }}</span>
          <span class="spine-foot">W·{{ pad(i) }}</span>
        </span>

        <span class="cover">
          <span class="cover-no">NO.{{ pad(i) }}</span>
          <span class="cover-title">{{ book.title }}</span>
          <span class="cover-rule"></span>
          <span class="cover-foot">
            <span class="cover-sub">READING<br />ARCHIVE</span>
            <span class="cover-mark"></span>
          </span>
        </span>
      </button>
    </div>

    <div class="shelf-floor" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
/* ---------------------------------------------------------------- 舞台
   手风琴布局：整排书铺满内容宽度，只有「展开位」拿走固定宽度，
   其余书按 flex 比例让出空间，因此永远不会互相重叠。 */
.shelf {
  position: relative;
  height: 372px;
  padding: 20px 26px 46px;
  --gap: 6px;
  --spine: clamp(44px, 4.8vw, 66px);
  --open: clamp(190px, 22vw, 236px);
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
  gap: var(--gap);
  height: 100%;
  max-width: 900px;
  margin: 0 auto;
  z-index: 1;
}

/* ---------------------------------------------------------------- 单本书 */
.shelf-book {
  position: relative;
  flex: 0 1 calc(var(--spine) + var(--bw, 0px));
  min-width: 18px;
  height: var(--hh, 246px);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  overflow: hidden;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  transition:
    flex-basis 0.56s cubic-bezier(0.66, 0, 0.34, 1),
    transform 0.42s var(--app-ease-out),
    box-shadow 0.42s var(--app-ease-out);
}
/* 展开位：拿走固定宽度，正好等于封面宽度，展开过程只做「揭开」，文字不重排 */
.shelf-book.active {
  /* 只动 flex-basis 一个变量：宽度从书脊宽平滑翻到封面宽 */
  flex: 0 1 var(--open);
  cursor: default;
  transform: translateY(-6px);
  box-shadow: 0 16px 30px -16px rgba(6, 10, 8, 0.55);
}
/* 悬停提示：只轻提一点，宽度仍由选中决定，避免两本同时变大撞在一起 */
.shelf-book:not(.active):hover {
  transform: translateY(-9px);
  box-shadow: 0 12px 22px -14px rgba(6, 10, 8, 0.45);
}
.shelf-book:focus-visible { outline: none; }
.shelf-book:focus-visible .spine { outline: 2px solid var(--app-accent-strong); outline-offset: -2px; }
.shelf-book:focus-visible .cover { outline: 2px solid var(--app-accent-strong); outline-offset: -3px; }

/* ---------------------------------------------------------------- 书脊
   窄条态：竖排书名 + 编号，展开时淡出 */
.spine {
  position: absolute;
  inset: 0;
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
  box-shadow: inset 0 -14px 16px -14px rgba(0, 0, 0, 0.55);
  transition: opacity 0.2s var(--app-ease), border-color 0.3s var(--app-ease);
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
.shelf-book:not(.active):hover .spine { border-color: var(--app-accent-strong); }
.shelf-book.active .spine { opacity: 0; }

.spine-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 7.5px;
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
  font-size: 6.5px;
  letter-spacing: 0.04em;
  opacity: 0.45;
  white-space: nowrap;
}

/* ---------------------------------------------------------------- 封面 */
.cover {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px 18px 15px 22px;
  border: 1px solid var(--app-line-strong);
  background: var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.26s var(--app-ease);
}
.shelf-book.stone .cover { background: var(--app-cover-stone); color: var(--app-cover-stone-ink); }
.shelf-book.ink .cover {
  background:
    linear-gradient(146deg, rgba(255, 255, 255, 0.085), transparent 46%),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
}
.shelf-book.active .cover {
  opacity: 1;
  transition-delay: 0.15s;
  pointer-events: auto;
}

/* 左侧书脊压痕：展开后仍看得出这是从书脊翻开的一本书 */
.cover::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 13px;
  background: linear-gradient(to right, rgba(0, 0, 0, 0.3), rgba(0, 0, 0, 0.05) 62%, transparent);
  pointer-events: none;
}
/* 书口：右缘的书页断面 */
.cover::after {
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

.cover-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 8.5px;
  letter-spacing: 0.14em;
  opacity: 0.55;
}
.cover-title {
  flex: 0 0 auto;
  margin: auto 0;
  padding: 0 4px;
  font-family: var(--app-serif);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.5;
  text-align: center;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
.cover-rule {
  flex: 0 0 auto;
  width: 26px;
  height: 1px;
  margin-top: auto;
  background: currentColor;
  opacity: 0.35;
}
.cover-foot {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 8px;
  margin-top: 10px;
}
.cover-sub {
  font-family: var(--app-mono);
  font-size: 6.5px;
  line-height: 1.6;
  letter-spacing: 0.12em;
  opacity: 0.45;
}
.cover-mark {
  width: 9px;
  height: 9px;
  margin-left: auto;
  background: var(--app-accent);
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
  .cover-title { font-size: 19px; margin-top: 20px; }
}
@media (max-width: 900px) {
  .shelf { height: 320px; --gap: 5px; padding: 12px 12px 40px; }
  .shelf-floor { left: 12px; right: 12px; bottom: 40px; }
  .spine-title { font-size: 11.5px; }
  .cover { padding: 12px 12px 12px 16px; }
  .cover-title { font-size: 17px; margin-top: 14px; }
  .cover-sub { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book { transition: none; }
}
</style>
