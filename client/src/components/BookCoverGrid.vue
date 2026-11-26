<script setup>
const props = defineProps({
  books: { type: Array, required: true },
});
const emit = defineEmits(['open']);

const KINDS = ['paper', 'paper', 'stone', 'ink'];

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
  <div class="cover-grid">
    <button
      v-for="(book, i) in books"
      :key="book.id"
      class="cover-card"
      :class="kindOf(book)"
      :aria-label="`打开《${book.title}》`"
      @click="emit('open', book)"
    >
      <span class="cover-face">
        <span class="face-no">NO.{{ pad(i) }}</span>
        <span class="face-title">{{ book.title }}</span>
        <span class="face-foot">READING ARCHIVE</span>
        <span class="face-mark" aria-hidden="true"></span>
      </span>
      <span class="card-meta">
        <span class="card-title">{{ book.title }}</span>
        <span class="card-sub">
          <span>{{ book.author || '未署名' }}</span>
          <span class="dot" aria-hidden="true"></span>
          <span>{{ book.chapterCount || 0 }} 章</span>
          <span class="dot" aria-hidden="true"></span>
          <span>{{ (book.format || '').toUpperCase() }}</span>
        </span>
        <span class="card-progress" aria-hidden="true">
          <span class="bar" :style="{ width: progressOf(book) + '%' }"></span>
        </span>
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
  animation: app-reveal 0.5s var(--app-ease-out) both;
}
.cover-card:nth-child(2) { animation-delay: 0.04s; }
.cover-card:nth-child(3) { animation-delay: 0.08s; }
.cover-card:nth-child(4) { animation-delay: 0.12s; }
.cover-card:nth-child(5) { animation-delay: 0.16s; }
.cover-card:nth-child(6) { animation-delay: 0.2s; }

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
  font-size: 8px;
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
  font-size: 6.5px;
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
}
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
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  font-family: var(--app-mono);
  font-size: 9.5px;
  letter-spacing: 0.04em;
  color: var(--app-muted);
  white-space: nowrap;
  overflow: hidden;
}
.card-sub .dot { width: 2px; height: 2px; background: currentColor; border-radius: 50%; opacity: 0.6; }
.card-progress {
  display: block;
  height: 2px;
  margin-top: 9px;
  background: var(--app-line);
}
.card-progress .bar { display: block; height: 100%; background: var(--app-accent-strong); }
.grid-empty {
  grid-column: 1 / -1;
  padding: 48px 0;
  text-align: center;
  font-family: var(--app-mono);
  font-size: 11px;
  letter-spacing: 0.12em;
  color: var(--app-dim);
}
</style>
