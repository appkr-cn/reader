<script setup>
const props = defineProps({
  books: { type: Array, required: true },
  activeId: { type: String, default: '' },
  homeActive: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'home', 'import']);

function pad(n) { return String(n).padStart(2, '0'); }

function onFile(e) {
  const file = e.target.files?.[0];
  if (file) emit('import', file);
  e.target.value = '';
}
</script>

<template>
  <div class="strip-wrap">
    <div class="strip-head">
      <span class="app-label">INDEX / 书单</span>
      <span class="strip-count">{{ pad(books.length) }}</span>
    </div>
    <div class="strip">
      <div class="strip-fixed">
        <button class="home-chip" title="初始页" @click="emit('home')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />
          </svg>
          <span>初始页</span>
        </button>
        <label v-if="books.length" class="import-chip" title="导入 PDF / MD / TXT">
          <span class="import-plus" aria-hidden="true">＋</span><span>导入</span>
          <input type="file" accept=".pdf,.md,.markdown,.txt" aria-label="导入文件" @change="onFile" />
        </label>
        <span class="chip-divider" aria-hidden="true"></span>
      </div>
      <button
        v-for="(book, i) in books"
        :key="book.id"
        class="book-chip"
        :class="{ active: book.id === activeId }"
        :title="book.title"
        @click="emit('select', book.id)"
      >
        <span class="chip-no">{{ pad(i + 1) }}</span>
        <span class="chip-title">{{ book.title }}</span>
      </button>
      <span v-if="!books.length" class="empty-hint">当前分类暂无书籍，回到「初始页」导入 PDF / MD / TXT</span>
    </div>
  </div>
</template>

<style scoped>
.strip-wrap {
  flex: 0 0 auto;
  padding: 9px 20px 10px;
  border-bottom: 1px solid var(--app-line);
  background: var(--app-panel);
  font-family: var(--app-sans);
  color: var(--app-ink);
}
.strip-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 7px;
}
.strip-head .app-label { font-size: 8px; letter-spacing: 0.18em; }
.strip-head::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--app-line-faint);
}
.strip-count {
  font-family: var(--app-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--app-dim);
}

.strip {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 1px;
  align-items: center;
  scrollbar-width: thin;
}
.strip-fixed {
  position: sticky;
  left: 0;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--app-panel);
  padding-right: 6px;
  box-shadow: 8px 0 10px -8px var(--app-line-strong);
}
.home-chip,
.import-chip,
.book-chip {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 11px;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  font-size: 11.5px;
  letter-spacing: 0.02em;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.16s, border-color 0.16s, background 0.16s;
}
.home-chip svg {
  width: 13px;
  height: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linejoin: round;
}
.home-chip:hover { color: var(--app-ink); border-color: var(--app-line-strong); }
.book-chip:hover { color: var(--app-ink); border-color: var(--app-line-strong); background: var(--app-panel-soft); }
.book-chip.active {
  background: var(--app-ink);
  border-color: var(--app-ink);
  color: var(--app-panel);
}
.chip-no {
  font-family: var(--app-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  color: var(--app-dim);
}
.book-chip.active .chip-no { color: var(--app-accent); }
.chip-title {
  max-width: 168px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.import-chip {
  border-color: var(--app-accent);
  background: var(--app-accent);
  color: var(--app-accent-ink);
  font-weight: 600;
  clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%);
}
.import-chip:hover { filter: brightness(0.96); }
.import-plus { font-size: 13px; line-height: 1; }
.import-chip input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
.import-chip { position: relative; }
.chip-divider {
  flex: 0 0 1px;
  width: 1px;
  height: 20px;
  margin: 0 4px;
  background: var(--app-line);
}
.empty-hint {
  font-family: var(--app-mono);
  font-size: 9.5px;
  letter-spacing: 0.06em;
  color: var(--app-dim);
}
</style>
