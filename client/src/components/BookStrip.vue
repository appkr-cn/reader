<script setup>
const props = defineProps({
  books: { type: Array, required: true },
  activeId: { type: String, default: '' },
  homeActive: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'home', 'import']);

function onFile(e) {
  const file = e.target.files?.[0];
  if (file) emit('import', file);
  e.target.value = '';
}
</script>

<template>
  <div class="strip-wrap">
    <div class="strip-label">当前书单 · 书名横向排布</div>
    <div class="strip">
      <div class="strip-fixed">
        <button class="home-chip" :class="{ active: homeActive }" @click="emit('home')">⌂ 初始页</button>
        <label v-if="books.length" class="import-chip" title="导入 PDF / MD / TXT">
          <span class="import-plus">＋</span><span>导入</span>
          <input type="file" accept=".pdf,.md,.markdown,.txt" @change="onFile" />
        </label>
        <span class="chip-divider" aria-hidden="true"></span>
      </div>
      <button
        v-for="book in books"
        :key="book.id"
        class="book-chip"
        :class="{ active: book.id === activeId }"
        @click="emit('select', book.id)"
      >{{ book.title }}</button>
      <span v-if="!books.length" class="empty-hint">当前分类暂无书籍，回到「初始页」导入 PDF / MD / TXT</span>
    </div>
  </div>
</template>

<style scoped>
.strip-wrap { padding: 12px 20px; border-bottom: 1px solid var(--border); background: var(--bg-panel); }
.strip-label { font-size: 11px; color: var(--text-muted); margin-bottom: 8px; letter-spacing: 0.5px; }
.strip { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; align-items: center; }
/* 初始页与顶部导入键固定在书单最左端，横向滚动时不被挤出 */
.strip-fixed {
  position: sticky; left: 0; z-index: 3;
  display: inline-flex; align-items: center; gap: 8px;
  background: var(--bg-panel); padding-right: 4px;
  box-shadow: 6px 0 8px -6px var(--bg-panel);
}
.book-chip, .import-chip, .home-chip {
  flex: 0 0 auto; padding: 6px 14px; border: 1px solid var(--border); border-radius: 999px;
  background: transparent; color: var(--text-muted); font-size: 13px; cursor: pointer; white-space: nowrap;
}
.book-chip:hover { border-color: var(--accent); color: var(--accent); }
.book-chip.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.home-chip:hover { border-color: var(--accent); color: var(--accent); }
.home-chip.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.import-chip {
  position: relative;
  display: inline-flex; align-items: center; gap: 4px;
  border-style: solid; border-color: var(--accent);
  background: var(--accent); color: var(--bg-paper);
  font-weight: 500;
}
.import-chip:hover { filter: brightness(1.08); }
.import-plus { font-size: 15px; line-height: 1; }
.import-chip input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
.chip-divider { flex: 0 0 1px; width: 1px; align-self: stretch; margin: 3px 4px; background: var(--border); }
.empty-hint { font-size: 12px; color: var(--text-summary); }
</style>
