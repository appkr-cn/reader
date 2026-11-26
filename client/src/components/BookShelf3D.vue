<script setup>
import { computed } from 'vue';

const props = defineProps({
  books: { type: Array, required: true },
  index: { type: Number, default: 0 },
});
const emit = defineEmits(['select', 'open']);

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
  return 206 + (hash(book.title) % 21);
}

const current = computed(() => props.books[props.index] || null);

// 环形取景：当前书固定居中，左右各取最多 4 本，首尾相连
const visible = computed(() => {
  const n = props.books.length;
  if (!n) return [];
  const half = Math.min(4, Math.floor(n / 2));
  const start = n % 2 === 0 ? -half + 1 : -half;
  const out = [];
  for (let off = start; off <= half; off++) {
    const i = (props.index + off + n) % n;
    out.push({ book: props.books[i], i, off });
  }
  return out;
});

function styleOf(item) {
  const abs = Math.abs(item.off);
  return {
    '--off': item.off,
    '--dir': Math.sign(item.off),
    '--abs': abs,
    '--ry': item.off < 0 ? '9deg' : item.off > 0 ? '-9deg' : '0deg',
    '--hh': `${heightOf(item.book)}px`,
    zIndex: String(30 - abs),
  };
}

function pick(i) {
  if (i !== props.index) emit('select', i);
  else emit('open', props.books[i]);
}
function open(i) {
  emit('open', props.books[i]);
}
</script>

<template>
  <div
    class="shelf"
    role="listbox"
    aria-roledescription="carousel"
    :aria-label="current ? `书架，当前选中《${current.title}》` : '书架'"
  >
    <div class="shelf-grid" aria-hidden="true"></div>

    <button
      v-for="item in visible"
      :key="item.book.id"
      class="shelf-book"
      :class="[kindOf(item.book), { active: item.off === 0, 'side-left': item.off < 0, 'side-right': item.off > 0 }]"
      :style="styleOf(item)"
      role="option"
      :aria-selected="item.off === 0"
      :aria-label="`${item.book.title}，第 ${item.i + 1} 本，共 ${books.length} 本`"
      @click="pick(item.i)"
      @dblclick="open(item.i)"
    >
      <span class="book-3d">
        <span class="book-spine">
          <span class="spine-band"></span>
          <span class="spine-no">NO.{{ pad(item.i) }}</span>
          <span class="spine-title">{{ item.book.title }}</span>
          <span class="spine-foot">W-{{ pad(item.i) }}</span>
        </span>

        <span class="book-cover">
          <span class="cover-no">NO.{{ pad(item.i) }}</span>
          <span class="cover-title">{{ item.book.title }}</span>
          <span class="cover-rule"></span>
          <span class="cover-sub">READING<br />ARCHIVE</span>
          <span class="cover-mark"></span>
        </span>

        <span class="book-pages" aria-hidden="true"></span>
      </span>
      <span class="book-shadow" aria-hidden="true"></span>
    </button>

    <div class="shelf-floor" aria-hidden="true"></div>
  </div>
</template>

<style scoped>
.shelf {
  position: relative;
  height: 312px;
  padding: 18px 36px 40px;
  --active-half: 76px;
  --spine-gap: 13px;
  --spine-step: 33px;
  perspective: 1500px;
  overflow: hidden;
  isolation: isolate;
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

/* ------------------------------------------------------------ 单本书 */
.shelf-book {
  position: absolute;
  left: 50%;
  bottom: 38px;
  width: 27px;
  height: var(--hh, 216px);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  transform-style: preserve-3d;
  transform:
    translateX(-50%)
    translateX(calc(var(--dir, 0) * (var(--active-half) + var(--spine-gap) + (var(--abs, 0) - 1) * var(--spine-step))))
    translateZ(calc(var(--abs, 0) * -18px))
    translateY(calc(var(--abs, 0) * 2px))
    rotateY(var(--ry, 0deg))
    scale(calc(1 - var(--abs, 0) * 0.012));
  transition:
    width 0.5s var(--app-ease-out),
    height 0.5s var(--app-ease-out),
    transform 0.55s var(--app-ease-out),
    opacity 0.35s var(--app-ease);
}
.shelf-book.active {
  width: 152px;
  height: 250px;
  z-index: 40 !important;
  transform:
    translateX(-50%)
    translateZ(50px)
    translateY(-8px)
    rotateY(-12deg)
    rotateX(1.5deg)
    scale(1);
}

.book-3d {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
}

/* 书脊 */
.book-spine {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 10px 3px 8px;
  border: 1px solid var(--app-line-strong);
  border-radius: 1px 2px 2px 1px;
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.1), transparent 22%, rgba(255, 255, 255, 0.28) 52%, transparent 78%, rgba(0, 0, 0, 0.08)),
    var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  overflow: hidden;
  transition: width 0.5s var(--app-ease-out), padding 0.5s var(--app-ease-out);
}
.shelf-book.stone .book-spine {
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.12), transparent 22%, rgba(255, 255, 255, 0.3) 52%, transparent 78%, rgba(0, 0, 0, 0.1)),
    var(--app-cover-stone);
  color: var(--app-cover-stone-ink);
}
.shelf-book.ink .book-spine {
  background:
    linear-gradient(90deg, rgba(255, 255, 255, 0.16), transparent 24%, rgba(255, 255, 255, 0.05) 54%, transparent 80%, rgba(0, 0, 0, 0.4)),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
  border-color: var(--app-line-strong);
}
.spine-band {
  flex: 0 0 auto;
  width: 12px;
  height: 2px;
  background: currentColor;
  opacity: 0.55;
}
.spine-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 7.5px;
  letter-spacing: 0.04em;
  opacity: 0.62;
  writing-mode: horizontal-tb;
  white-space: nowrap;
}
.spine-title {
  flex: 1;
  min-height: 0;
  max-height: 138px;
  overflow: hidden;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-family: var(--app-serif);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  line-height: 1.15;
  text-align: center;
}
.spine-foot {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: 6.5px;
  letter-spacing: 0.06em;
  opacity: 0.5;
  writing-mode: horizontal-tb;
}

/* 封面：仅选中时展开 */
.book-cover {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 18px;
  right: 0;
  display: flex;
  flex-direction: column;
  padding: 12px 13px 22px 14px;
  border: 1px solid var(--app-line-strong);
  border-left: 0;
  background: var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  opacity: 0;
  transform: translateX(10px);
  pointer-events: none;
  transition: opacity 0.28s var(--app-ease), transform 0.4s var(--app-ease-out);
}
.shelf-book.stone .book-cover { background: var(--app-cover-stone); color: var(--app-cover-stone-ink); }
.shelf-book.ink .book-cover { background: var(--app-cover-ink); color: var(--app-cover-ink-text); }
.shelf-book.active .book-cover { opacity: 1; transform: translateX(0); pointer-events: auto; }
.shelf-book.active .book-spine {
  width: 18px;
  padding-left: 0;
  padding-right: 0;
  gap: 0;
}
.shelf-book.active .spine-title,
.shelf-book.active .spine-no,
.shelf-book.active .spine-foot,
.shelf-book.active .spine-band { opacity: 0; }

.cover-no {
  font-family: var(--app-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
  opacity: 0.6;
}
.cover-title {
  flex: 0 0 auto;
  min-height: 0;
  margin: auto 0;
  font-family: var(--app-serif);
  font-size: 19px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.55;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
.cover-rule { width: 18px; height: 1px; background: currentColor; opacity: 0.4; margin-bottom: 8px; }
.cover-sub {
  font-family: var(--app-mono);
  font-size: 6.5px;
  line-height: 1.5;
  letter-spacing: 0.12em;
  opacity: 0.5;
}
.cover-mark {
  position: absolute;
  right: 10px;
  bottom: 10px;
  width: 8px;
  height: 8px;
  background: var(--app-accent);
}
.shelf-book.ink .cover-mark { background: var(--app-accent); }

/* 书页侧边与投影 */
.book-pages {
  position: absolute;
  top: 2px;
  bottom: 2px;
  right: -3px;
  width: 4px;
  background: repeating-linear-gradient(
    to bottom,
    var(--app-cover-paper) 0 1px,
    var(--app-line-strong) 1px 2px
  );
  opacity: 0;
  transform: skewY(0deg);
  transition: opacity 0.3s;
}
.shelf-book.active .book-pages { opacity: 0.55; }
.book-shadow {
  position: absolute;
  left: -4px;
  right: -4px;
  bottom: -10px;
  height: 12px;
  background: radial-gradient(ellipse at 50% 50%, rgba(10, 14, 12, 0.22), transparent 70%);
  opacity: 0.7;
  filter: blur(2px);
  pointer-events: none;
}

/* 架面 */
.shelf-floor {
  position: absolute;
  left: 6%;
  right: 6%;
  bottom: 34px;
  height: 1px;
  background: linear-gradient(to right, transparent, var(--app-line-strong) 12%, var(--app-line-strong) 88%, transparent);
  pointer-events: none;
}

/* 悬停：未选中的书也给出反馈 */
.shelf-book:not(.active):hover {
  transform:
    translateX(-50%)
    translateX(calc(var(--dir, 0) * (var(--active-half) + var(--spine-gap) + (var(--abs, 0) - 1) * var(--spine-step))))
    translateZ(calc(var(--abs, 0) * -18px + 24px))
    translateY(-6px)
    rotateY(var(--ry, 0deg))
    scale(calc(1 - var(--abs, 0) * 0.012));
}
.shelf-book:not(.active):hover .book-spine { border-color: var(--app-accent-strong); }

@media (max-width: 1180px) {
  .shelf { padding-left: 20px; padding-right: 20px; gap: 6px; }
  .shelf { --active-half: 68px; }
  .shelf-book.active { width: 136px; }
}
@media (max-width: 900px) {
  .shelf { height: 280px; padding: 12px 12px 34px; --active-half: 61px; --spine-step: 27px; --spine-gap: 10px; }
  .shelf-book.active { width: 122px; height: 224px; }
  .shelf-book { height: calc(var(--hh, 216px) * 0.9); }
  .cover-title { font-size: 18px; }
}
@media (prefers-reduced-motion: reduce) {
  .shelf-book, .book-cover { transition: none; }
}
</style>
