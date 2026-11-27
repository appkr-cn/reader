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
function heightOf(book) {
  return 238 + (hash(book.title) % 20);
}

const current = computed(() => props.books[props.index] || null);

// 环形取景：当前书固定居中，左右各取最多 4 本，首尾相连。
// 书多时取奇数本保证居中；只有两三本时按实际数量铺开。
const visible = computed(() => {
  const n = props.books.length;
  if (!n) return [];
  const half = n <= 3 ? Math.floor(n / 2) : Math.min(4, Math.floor((n - 1) / 2));
  const start = n <= 3 && n % 2 === 0 ? -half + 1 : -half;
  const out = [];
  for (let off = start; off <= half; off++) {
    const i = (props.index + off + n) % n;
    out.push({ book: props.books[i], i, off });
  }
  return out;
});

// 只把「环上的位置」交给 CSS，排布 / 透视 / 抽取角度全部由样式计算
function styleOf(item) {
  return {
    '--dir': Math.sign(item.off),
    '--n': Math.abs(item.off),
    '--hh': `${heightOf(item.book)}px`,
  };
}

/* 书架只做展示：点击只改变选中，不进入阅读 */
function pick(i) {
  if (swallowClick) return;
  if (i !== props.index) emit('select', i);
}

/* ------------------------------------------------------------ 拖动切换
   横向拖动超过阈值则翻一本；小幅拖动只吞掉点击，避免误选。 */
let downX = 0;
let downY = 0;
let pointerId = null;
let dragging = false;
let swallowClick = false;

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
    setTimeout(() => { swallowClick = false; }, 140);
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
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
  >
    <div class="shelf-grid" aria-hidden="true"></div>
    <span class="shelf-fade left" aria-hidden="true"></span>
    <span class="shelf-fade right" aria-hidden="true"></span>

    <button
      v-for="item in visible"
      :key="item.book.id"
      class="shelf-book"
      :class="[kindOf(item.book), { active: item.off === 0 }]"
      :style="styleOf(item)"
      :title="item.book.title"
      role="option"
      :aria-selected="item.off === 0"
      :aria-label="item.off === 0
        ? `${item.book.title}，第 ${item.i + 1} 本，共 ${books.length} 本，已选中，用下方按钮开始阅读`
        : `${item.book.title}，第 ${item.i + 1} 本，共 ${books.length} 本，点击选中`"
      @click="pick(item.i)"
    >
      <span class="book-3d">
        <span class="face-spine">
          <span class="spine-band"></span>
          <span class="spine-no">NO.{{ pad(item.i) }}</span>
          <span class="spine-title">{{ item.book.title }}</span>
          <span class="spine-foot">W-{{ pad(item.i) }}</span>
        </span>

        <span class="face-cover">
          <span class="cover-no">NO.{{ pad(item.i) }}</span>
          <span class="cover-title">{{ item.book.title }}</span>
          <span class="cover-rule"></span>
          <span class="cover-foot">
            <span class="cover-sub">READING<br />ARCHIVE</span>
            <span class="cover-mark"></span>
          </span>
        </span>
      </span>
      <span class="book-shadow" aria-hidden="true"></span>
    </button>

    <div class="shelf-floor" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
/* 三维舞台：透视在容器上，每本书是一个独立的小盒子 */
.shelf {
  position: relative;
  height: 382px;
  padding: 16px 30px 50px;
  --thick: 38px;   /* 书厚 = 书脊宽 */
  --depth: 152px;  /* 书深 = 封面宽 */
  --gap: 14px;     /* 相邻书间隙 */
  --step-z: 30px;  /* 每远一本后退的深度 */
  perspective: 1600px;
  perspective-origin: 47% 42%;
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
  mask-image: radial-gradient(120% 90% at 50% 40%, #000 30%, transparent 82%);
  pointer-events: none;
}

/* 两侧渐隐：提示还有书 */
.shelf-fade {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 62px;
  z-index: 120;
  pointer-events: none;
}
.shelf-fade.left { left: 0; background: linear-gradient(to right, var(--app-bg), transparent); }
.shelf-fade.right { right: 0; background: linear-gradient(to left, var(--app-bg), transparent); }

/* ------------------------------------------------------------ 单本书
   --x 由 --dir / --n 推导：选中书占封面宽度，其余书只占书脊厚度 */
.shelf-book {
  position: absolute;
  left: 50%;
  bottom: 50px;
  width: var(--thick);
  height: var(--hh, 236px);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  transform-style: preserve-3d;
  --x: calc(
    var(--dir, 0) *
    (var(--depth) / 2 + var(--gap) + var(--thick) / 2 +
    (var(--n, 0) - 1) * (var(--thick) + var(--gap)))
  );
  --lift: 0px;
  --z: calc(var(--n, 0) * var(--step-z) * -1);
  --sw: calc(var(--thick) + 24px);
  transform: translate3d(calc(var(--x) - 50%), var(--lift), var(--z));
  transition: transform 0.62s var(--app-ease-out);
  z-index: calc(60 - var(--n, 0) * 8);
}

/* 书体：绕书脊中心竖直轴转动，0° = 书脊正对读者 */
.book-3d {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transform: rotateY(calc(var(--dir, 0) * -14deg));
  transition: transform 0.62s var(--app-ease-out);
}

/* 悬停：从架上提起来，书脊转向一侧，露出封面 */
.shelf-book:not(.active):hover,
.shelf-book:not(.active):focus-visible {
  --lift: -20px;
  --z: calc(var(--n, 0) * var(--step-z) * -1 + 54px);
  z-index: 80;
}
.shelf-book:not(.active):hover .book-3d,
.shelf-book:not(.active):focus-visible .book-3d {
  transform: rotateY(-44deg);
}
.shelf-book:not(.active):hover .spine-title,
.shelf-book:not(.active):focus-visible .spine-title { opacity: 0; }
.shelf-book:not(.active):focus-visible {
  outline: 2px solid var(--app-accent-strong);
  outline-offset: 5px;
}

/* 选中：整本书抽出架面并转向读者，封面正对，书脊退到左侧 */
.shelf-book.active {
  --lift: 0px;
  --z: 132px;
  --sw: calc(var(--depth) * 0.8);
  z-index: 90;
  cursor: default;
  transform: translate3d(calc(var(--x) - 50% - 7px), var(--lift), var(--z));
}
.shelf-book.active .book-3d {
  transform: rotateY(-68deg);
}

/* ------------------------------------------------------------ 书脊 */
.face-spine {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 11px 4px 9px;
  border: 1px solid var(--app-line-strong);
  border-radius: 1px 2px 2px 1px;
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.1), transparent 22%, rgba(255, 255, 255, 0.28) 52%, transparent 78%, rgba(0, 0, 0, 0.08)),
    var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  overflow: hidden;
  transition: border-color 0.3s var(--app-ease);
}
.shelf-book.stone .face-spine {
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.12), transparent 22%, rgba(255, 255, 255, 0.3) 52%, transparent 78%, rgba(0, 0, 0, 0.1)),
    var(--app-cover-stone);
  color: var(--app-cover-stone-ink);
}
.shelf-book.ink .face-spine {
  background:
    linear-gradient(90deg, rgba(255, 255, 255, 0.16), transparent 24%, rgba(255, 255, 255, 0.05) 54%, transparent 80%, rgba(0, 0, 0, 0.4)),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
}
.shelf-book:not(.active):hover .face-spine { border-color: var(--app-accent-strong); }

.spine-band {
  flex: 0 0 auto;
  width: 14px;
  height: 2px;
  background: currentColor;
  opacity: 0.55;
  transition: opacity 0.3s;
}
.spine-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  opacity: 0.62;
  white-space: nowrap;
  transition: opacity 0.25s;
}
.spine-title {
  flex: 1;
  min-height: 0;
  max-height: 150px;
  overflow: hidden;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--app-serif);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  line-height: 1.15;
  text-align: center;
  transition: opacity 0.3s;
}
.spine-foot {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
  opacity: 0.5;
  transition: opacity 0.25s;
}
/* 转向读者后书脊被压扁，文字淡出 */
.shelf-book.active .spine-title,
.shelf-book.active .spine-no,
.shelf-book.active .spine-foot,
.shelf-book.active .spine-band { opacity: 0; }

/* ------------------------------------------------------------ 封面
   贴在书脊右缘、朝 +X 的侧面上；书体转向读者后成为正面。
   未转向时完全不可见，避免从侧面漏出一条白边。 */
.face-cover {
  position: absolute;
  top: 0;
  left: 50%;
  width: var(--depth);
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 14px 16px 15px;
  border: 1px solid var(--app-line-strong);
  background: var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  overflow: hidden;
  visibility: hidden;
  transition: visibility 0s linear 0.64s;
  transform: translateX(calc(var(--depth) / -2)) rotateY(90deg);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.03), 0 12px 26px rgba(8, 12, 10, 0.18);
}
.shelf-book.stone .face-cover { background: var(--app-cover-stone); color: var(--app-cover-stone-ink); }
.shelf-book.ink .face-cover {
  background:
    linear-gradient(146deg, rgba(255, 255, 255, 0.085), transparent 46%),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
}
.shelf-book:hover .face-cover,
.shelf-book:focus-visible .face-cover,
.shelf-book.active .face-cover { visibility: visible; transition-delay: 0s; }

/* 书口：右缘露出的书页断面 */
.face-cover::after {
  content: "";
  position: absolute;
  top: 3px;
  bottom: 3px;
  right: 0;
  width: 4px;
  background: repeating-linear-gradient(
    to bottom,
    color-mix(in srgb, currentColor 22%, transparent) 0 1px,
    transparent 1px 3px
  );
  opacity: 0.5;
  pointer-events: none;
}

/* 封面靠书脊一侧的折痕阴影，让转过来的封面仍有厚度 */
.face-cover::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 12px;
  background: linear-gradient(to right, rgba(0, 0, 0, 0.26), rgba(0, 0, 0, 0.06) 55%, transparent);
  pointer-events: none;
}

.cover-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 8.5px;
  letter-spacing: 0.14em;
  opacity: 0.6;
}
.cover-title {
  flex: 0 0 auto;
  margin: 24px 0 0;
  font-family: var(--app-serif);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.5;
  text-align: center;
  padding: 0 2px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
.cover-rule {
  flex: 0 0 auto;
  width: 24px;
  height: 1px;
  margin-top: auto;
  background: currentColor;
  opacity: 0.38;
}
.cover-foot {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  margin-top: 11px;
}
.cover-sub {
  font-family: var(--app-mono);
  font-size: 7px;
  line-height: 1.55;
  letter-spacing: 0.12em;
  opacity: 0.5;
}
.cover-mark {
  width: 10px;
  height: 10px;
  background: var(--app-accent);
}

/* ------------------------------------------------------------ 投影：留在架面上，不随书升起 */
.book-shadow {
  position: absolute;
  left: 50%;
  bottom: -3px;
  width: var(--sw);
  height: 10px;
  transform: translateX(-50%) translateY(calc(-1 * var(--lift)));
  background: radial-gradient(ellipse at 50% 50%, rgba(10, 14, 12, 0.26), transparent 72%);
  filter: blur(2px);
  opacity: 0.75;
  pointer-events: none;
  transition: width 0.6s var(--app-ease-out), opacity 0.5s, transform 0.62s var(--app-ease-out);
}
.shelf-book.active .book-shadow { opacity: 0.5; }

/* ------------------------------------------------------------ 架面 */
.shelf::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 96px;
  background: radial-gradient(76% 100% at 50% 100%, color-mix(in srgb, var(--app-ink) 7%, transparent), transparent 72%);
  pointer-events: none;
}
.shelf-floor {
  position: absolute;
  left: 4%;
  right: 4%;
  bottom: 46px;
  height: 1px;
  background: linear-gradient(to right, transparent, var(--app-line-strong) 14%, var(--app-line-strong) 86%, transparent);
  pointer-events: none;
}
/* 架板厚度：线下方一小段渐隐 */
.shelf-floor::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 1px;
  height: 8px;
  background: linear-gradient(to bottom, color-mix(in srgb, var(--app-ink) 9%, transparent), transparent);
}

@media (max-width: 1180px) {
  .shelf {
    --depth: 146px;
    --thick: 30px;
    --gap: 9px;
    --step-z: 27px;
    padding-left: 18px;
    padding-right: 18px;
  }
  .cover-title { font-size: 19px; }
}
@media (max-width: 900px) {
  .shelf {
    height: 322px;
    padding: 12px 12px 42px;
    --depth: 122px;
    --thick: 24px;
    --gap: 7px;
    --step-z: 21px;
  }
  .shelf-book { bottom: 42px; }
  .shelf-floor { bottom: 39px; }
  .shelf-book.active { --lift: -30px; --z: 90px; }
  .cover-title { font-size: 17px; margin-top: 16px; }
  .face-cover { padding: 11px 12px 12px; }
  .spine-title { font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book, .book-3d, .book-shadow { transition: none; }
}
</style>
