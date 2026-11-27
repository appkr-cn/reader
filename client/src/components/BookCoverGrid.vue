<script setup>
const props = defineProps({
  books: { type: Array, required: true },
  // 管理态：点封面改为勾选，不再直接开书
  selectable: { type: Boolean, default: false },
  selected: { type: Array, default: () => [] },
});
const emit = defineEmits(['open', 'toggle']);

const KINDS = ['paper', 'paper', 'stone', 'ink'];

function isOn(book) { return props.selected.includes(book.id); }
function onCard(book) {
  if (props.selectable) emit('toggle', book);
  else emit('open', book);
}

function hash(str) {
  let h = 0;
  for (let i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) % 9973;
  return h;
}
function kindOf(book) { return KINDS[hash(book.title) % KINDS.length]; }
function pad(i) { return String(i + 1).padStart(3, '0'); }
function progressOf(book) {
  if (!book.chapterCount) return 0;
  return Math.min(100, Math.round((book.progressChapter || 0) / book.chapterCount * 100));
}
</script>

<template>
  <div class="cover-grid" :class="{ selecting: selectable }">
    <button
      v-for="(book, i) in books"
      :key="book.id"
      class="cover-card"
      :class="[kindOf(book), { on: isOn(book) }]"
      :role="selectable ? 'checkbox' : undefined"
      :aria-checked="selectable ? isOn(book) : undefined"
      :aria-label="selectable ? `选择《${book.title}》` : `打开《${book.title}》`"
      @click="onCard(book)"
    >
      <span v-if="selectable" class="pick" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19 7.5" /></svg>
      </span>
      <span class="cover-face">
        <span class="face-no">NO.{{ pad(i) }}</span>
        <span class="face-title">{{ book.title }}</span>
        <span class="face-foot">READING ARCHIVE</span>
        <span class="face-mark" aria-hidden="true"></span>
        <span class="face-open" aria-hidden="true">
          <span>{{ progressOf(book) > 0 ? '继续阅读' : '开始阅读' }}</span>
          <i>↗</i>
        </span>
      </span>
      <span class="card-meta">
        <span class="card-title">{{ book.title }}</span>
        <span class="card-sub">{{ book.author || '未署名' }}</span>
      </span>
    </button>
    <p v-if="!books.length" class="grid-empty">书架还是空的。从「本地」导入第一本书。</p>
  </div>
</template>

<style scoped>
.cover-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(184px, 1fr));
  gap: 22px 18px;
}
.cover-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  container-type: inline-size;
  animation: app-reveal 0.5s var(--app-ease-out) both;
}
.cover-card:nth-child(2) { animation-delay: 0.04s; }
.cover-card:nth-child(3) { animation-delay: 0.08s; }
.cover-card:nth-child(4) { animation-delay: 0.12s; }
.cover-card:nth-child(5) { animation-delay: 0.16s; }
.cover-card:nth-child(6) { animation-delay: 0.2s; }
.cover-card:focus-visible { outline: none; }
.cover-card:focus-visible .cover-face {
  outline: 2px solid var(--app-accent-strong);
  outline-offset: 3px;
}

.cover-face {
  position: relative;
  display: flex;
  flex-direction: column;
  aspect-ratio: 3 / 4.15;
  padding: 14px 14px 14px 22px;
  border: 1px solid var(--app-line-strong);
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.12) 0 1px, transparent 1px 7px, rgba(0, 0, 0, 0.04) 7px 8px, transparent 8px),
    var(--app-cover-paper);
  color: var(--app-cover-paper-ink);
  transition: transform 0.3s var(--app-ease), box-shadow 0.3s var(--app-ease);
  overflow: hidden;
}
.cover-card.stone .cover-face {
  background:
    linear-gradient(90deg, rgba(0, 0, 0, 0.14) 0 1px, transparent 1px 7px, rgba(0, 0, 0, 0.05) 7px 8px, transparent 8px),
    var(--app-cover-stone);
  color: var(--app-cover-stone-ink);
}
.cover-card.ink .cover-face {
  background:
    linear-gradient(90deg, rgba(255, 255, 255, 0.16) 0 1px, transparent 1px 7px, rgba(255, 255, 255, 0.05) 7px 8px, transparent 8px),
    var(--app-cover-ink);
  color: var(--app-cover-ink-text);
}
.cover-card:hover .cover-face {
  transform: translateY(-4px) rotateY(-4deg);
  box-shadow: var(--app-shadow-lift);
}
.face-no {
  font-family: var(--app-mono);
  font-size: var(--app-fs-decor);
  letter-spacing: 0.14em;
  opacity: 0.6;
}
.face-title {
  flex: 0 0 auto;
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
.face-foot {
  font-family: var(--app-mono);
  font-size: var(--app-fs-decor);
  letter-spacing: 0.14em;
  opacity: 0.45;
  margin-top: 8px;
  padding-bottom: 4px;
}
.face-mark {
  position: absolute;
  right: 12px;
  bottom: 12px;
  width: 8px;
  height: 8px;
  background: var(--app-accent);
  transition: opacity 0.2s var(--app-ease);
}
.face-open {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 14px;
  background: var(--app-accent);
  color: var(--app-accent-ink);
  font-family: var(--app-mono);
  /* 按封面宽度等比缩放：≤148px 封面 11.5px，≥215px 封面封顶 13.5px */
  font-size: clamp(11.5px, 6.3cqw, 13.5px);
  font-weight: 700;
  letter-spacing: 0.09em;
  line-height: 1.1;
  opacity: 0;
  transform: translateY(100%);
  transition: opacity 0.24s var(--app-ease), transform 0.28s var(--app-ease-out);
}
.face-open i {
  font-style: normal;
  font-size: 16px;
  line-height: 1;
  transform: translateY(-0.5px);
}
.cover-card:hover .face-open,
.cover-card:focus-visible .face-open { opacity: 1; transform: translateY(0); }
.cover-card:hover .face-mark,
.cover-card:focus-visible .face-mark { opacity: 0; }

/* 管理态：右上角勾选徽标，选中后封面描边压暗，悬停仍只是抬起 */
.pick {
  position: absolute;
  z-index: 2;
  top: 8px;
  right: 8px;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--app-line-strong);
  border-radius: 50%;
  background: color-mix(in srgb, var(--app-panel) 88%, transparent);
  color: transparent;
  transition: background 0.18s, border-color 0.18s, color 0.18s;
}
.pick svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.cover-card { position: relative; }
.cover-card.on .pick {
  background: var(--app-accent);
  border-color: var(--app-accent);
  color: var(--app-accent-ink);
}
.cover-grid.selecting .cover-card .face-open { display: none; }
.cover-card.on .cover-face {
  outline: 2px solid var(--app-accent-strong);
  outline-offset: 3px;
}
.cover-card.on .face-title { opacity: 0.86; }
.card-title {
  display: block;
  font-size: 14px;
  font-weight: 600;
  color: var(--app-ink);
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card-sub {
  display: block;
  margin-top: 4px;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.06em;
  color: var(--app-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.grid-empty {
  grid-column: 1 / -1;
  padding: 48px 0;
  text-align: center;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  color: var(--app-dim);
}

/* 窄屏收小封面，保持一屏多本，避免单本过大 */
@media (max-width: 980px) {
  .cover-grid {
    grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
    gap: 18px 14px;
  }
  .cover-face { padding: 12px 12px 12px 18px; }
  .face-title { font-size: 17px; }
  .card-title { font-size: 13px; }
  .face-open { padding: 10px 12px; }
  .face-open i { font-size: 13.5px; }
}
</style>
