<script setup>
const props = defineProps({
  books: { type: Array, required: true },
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

/* ------------------------------------------------------------ 交互
   书脊只负责陈列：鼠标 / 键盘 / 触屏的「向上抬起」交给 CSS :hover / :focus-visible /
   :active，指针离开即归位。JS 只处理两件事：点击把下方信息区切到这本（select）、
   横向拖动超过阈值翻一本（step）；拖动结束吞掉误触发的 click。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;

function pick(i) {
  if (swallowClick) return;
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
  if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) dragging = true;
}
function onPointerUp(e) {
  if (pointerId == null) return;
  const dx = e.clientX - downX;
  pointerId = null;
  if (dragging) {
    swallowClick = true;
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
    :aria-label="`书架，共 ${books.length} 本`"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
  >
    <div class="shelf-grid" aria-hidden="true"></div>

    <div class="shelf-row">
      <button
        v-for="(book, i) in books"
        :key="book.id"
        class="shelf-book"
        :class="kindOf(book)"
        :title="book.title"
        role="option"
        :aria-selected="false"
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

    <div class="shelf-floor" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
/* ---------------------------------------------------------------- 舞台
   横排底部对齐：所有书等宽等高，底部贴齐架面，间距紧凑。
   间距由原来的 14px（窄屏 12px）缩小 80% → 3px（窄屏 2px），书几乎并排贴靠。
   不再叠压、不加透视、不做明暗层次；指针悬停时只把该书向上抬起 20%，
   指针离开立刻归位。默认整齐陈列，没有任何书处于选中 / 拿起状态。 */
.shelf {
  position: relative;
  height: 352px;
  padding: 20px 26px 46px;
  --card: clamp(44px, 4.8vw, 66px);
  --shelf-h: 240px;
  --shelf-gap: 3px;               /* 14px 缩小 80% */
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
  align-items: flex-end;           /* 底部对齐 */
  justify-content: center;
  gap: var(--shelf-gap);
  height: 100%;
  max-width: 1000px;
  margin: 0 auto;
  z-index: 1;
}

/* ---------------------------------------------------------------- 单本书 */
.shelf-book {
  position: relative;
  flex: 0 0 var(--card);
  height: var(--shelf-h);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  box-shadow: 0 10px 18px -14px rgba(0, 0, 0, 0.6);
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  transition:
    transform 0.24s var(--app-ease-out),
    box-shadow 0.24s var(--app-ease-out);
}
/* 抬起：自身高度的 20%，纯 translateY；不缩放、不推进、不改宽高 */
.shelf-book:hover,
.shelf-book:focus-visible,
.shelf-book:active {
  transform: translateY(-20%);
  box-shadow: 0 26px 30px -18px rgba(0, 0, 0, 0.72);
  z-index: 2;
}
.shelf-book:focus-visible { outline: none; }
.shelf-book:focus-visible .spine { outline: 2px solid var(--app-accent-strong); outline-offset: -2px; }
.shelf-book:hover .spine { border-color: var(--app-accent-strong); }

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
  box-shadow:
    inset 2px 0 0 rgba(255, 255, 255, 0.13),
    inset 0 -14px 16px -14px rgba(0, 0, 0, 0.55);
  transition: border-color 0.2s var(--app-ease);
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
    height: 300px;
    padding: 12px 12px 40px;
    --shelf-h: 196px;
    --shelf-gap: 2px;              /* 12px 缩小 80% */
  }
  .shelf-floor { left: 12px; right: 12px; bottom: 40px; }
  .spine-title { font-size: 11.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book { transition: none; }
}
</style>
