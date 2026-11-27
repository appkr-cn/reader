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
function styleOf(book) {
  return {
    '--hh': `${240 + (hash(book.title) % 14)}px`,
    '--bw': `${(hash(book.title) % 3) * 5}px`,
  };
}

const current = computed(() => props.books[props.index] || null);
/* 哪一本正被鼠标指着、翻开成封面。null = 整排书脊。
   展开纯由指针进出决定：指针离开那本书（或离开整个书架）立刻收起，
   所以任何时候最多只有指针下那一本是展开的，书架静止时永远是整排书脊。 */
const hovered = ref(null);
const listKey = ref(props.books.map((b) => b.id).join('|'));

watch(() => props.books.map((b) => b.id).join('|'), (key) => {
  // 书单变了（切分类 / 刷新）先收回所有封面，恢复整排书脊
  if (key === listKey.value) return;
  listKey.value = key;
  hovered.value = null;
});

/* ------------------------------------------------------------ 交互
   悬停展开（手风琴），指针移开立刻收起；点击只确认选中，不进入阅读；
   横向拖动超过阈值翻一本，拖动过程中不响应悬停。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;
let ignoreEnter = false;

function pick(i, e) {
  if (swallowClick) return;
  if (i !== props.index) emit('select', i);
  // 触屏 / 键盘没有 hover：点中即展开，直到点别处
  if (e && e.pointerType === 'touch') hovered.value = i;
}

function onEnter(i, e) {
  if (pointerId != null || dragging || ignoreEnter) return;
  if (e.pointerType === 'touch') return;
  hovered.value = i;
  // 信息区与展开的那本保持一致，否则「看到封面 A、下方写着 B」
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
    // 拖动是「翻页手势」，不该顺手翻开某本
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
        :style="styleOf(book)"
        :title="book.title"
        role="option"
        :aria-selected="i === index"
        :aria-label="hovered === i
          ? `${book.title}，第 ${i + 1} 本，共 ${books.length} 本，已展开，用下方按钮开始阅读`
          : `${book.title}，第 ${i + 1} 本，共 ${books.length} 本，悬停查看封面，点击选中`"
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

        <span class="cover">
          <span class="cover-face">
            <span class="cover-no">NO.{{ pad(i) }}</span>
            <span class="cover-title">{{ book.title }}</span>
            <span class="cover-rule"></span>
            <span class="cover-foot">
              <span class="cover-sub">READING<br />ARCHIVE</span>
              <span class="cover-mark"></span>
            </span>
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
  /* 只动 flex-basis 一个变量：宽度从书脊宽平滑翻到封面宽；
     不参与收缩，保证展开位始终正好等于封面宽度，封面永不被裁 */
  flex: 0 0 var(--open);
  transform: translateY(-6px);
  box-shadow: 0 16px 30px -16px rgba(6, 10, 8, 0.55);
}
.shelf-book:focus-visible { outline: none; }
.shelf-book:focus-visible .spine { outline: 2px solid var(--app-accent-strong); outline-offset: -2px; }
.shelf-book:focus-visible .cover { outline: 2px solid var(--app-accent-strong); outline-offset: -3px; }

/* ---------------------------------------------------------------- 书脊
   窄条态：竖排书名 + 编号。宽度锁死在书的厚度上——展开时槽位变宽，
   书脊本身绝不被拉开，否则竖排书名会跟着槽宽漂移、看着像字被抻长。 */
.spine {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  max-width: calc(var(--spine) + var(--bw, 0px));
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
  /* 收起时等封面先退场，书脊到最后一小段才淡入，避免两种书名叠在一起 */
  transition: opacity 0.14s var(--app-ease) 0.4s, border-color 0.3s var(--app-ease);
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
/* 首屏整排书脊，用书脚一条荧光标记指出信息区对应的是哪一本 */
.shelf-book.selected .spine::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--app-accent);
}
/* 展开瞬间就收起书脊：从第一帧起看到的就是封面，不是被拉宽的书脊 */
.shelf-book.active .spine { opacity: 0; transition: opacity 0.08s var(--app-ease) 0s; }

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

/* ---------------------------------------------------------------- 封面
   两层：`.cover` 是随槽位伸缩的底板（只负责纸色与边框，永远铺满槽位，
   所以展开 / 收起过程中不会露出空隙）；`.cover-face` 才是真正的封面版面，
   宽高固定 = 一次算好的封面尺寸，展开只是把它从书脊侧裁切揭露出来。
   因此书名既不重排、也不被拉宽 —— 文字位置从第一帧就是最终位置。 */
.cover {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border: 1px solid var(--app-line-strong);
  background: var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  opacity: 0;
  pointer-events: none;
  /* 收缩到≈书脊厚度时才和书脊换手：两者底色相同，看不出接缝 */
  transition: opacity 0.12s var(--app-ease) 0.38s;
}
.cover-face {
  position: relative;
  display: flex;
  flex-direction: column;
  width: var(--open);
  height: 100%;
  padding: 16px 18px 15px 22px;
  opacity: 0;
  /* 收起时字先退场（此时槽位还宽），避免书名被裁成半截字 */
  transition: opacity 0.12s var(--app-ease) 0s;
}
.shelf-book.stone .cover { background: var(--app-cover-stone); color: var(--app-cover-stone-ink); }
.shelf-book.ink .cover {
  background:
    linear-gradient(146deg, rgba(255, 255, 255, 0.085), transparent 46%),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
}
.shelf-book.active .cover,
.shelf-book.active .cover-face {
  opacity: 1;
}
.shelf-book.active .cover {
  pointer-events: auto;
  /* 底板几乎立刻到位：它和书脊同色，瞬间替换不会跳，还能避开半透明的空窗 */
  transition: opacity 0.06s linear 0s;
}
/* 封面版面随揭露逐渐显影：字符被裁切的那一小段仍处于半透明，看不见「半个字」 */
.shelf-book.active .cover-face { transition: opacity 0.3s var(--app-ease) 0.04s; }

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
/* 书口：右缘的书页断面（跟着固定版面走，所以不会在动画中途冒出来） */
.cover-face::after {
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
  font-size: var(--app-fs-decor);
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
  text-wrap: balance;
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
  font-size: var(--app-fs-decor);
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
  .cover-title { font-size: 19px; }
}
@media (max-width: 900px) {
  .shelf { height: 320px; --gap: 5px; padding: 12px 12px 40px; }
  .shelf-floor { left: 12px; right: 12px; bottom: 40px; }
  .spine-title { font-size: 11.5px; }
  .cover-face { padding: 12px 12px 12px 16px; }
  .cover-title { font-size: 17px; }
  .cover-sub { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book { transition: none; }
}
</style>
