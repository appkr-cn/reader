<script setup>
const props = defineProps({
  books: { type: Array, required: true },
  activeId: { type: String, default: '' },
});
const emit = defineEmits(['select', 'import']);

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
      <button
        v-for="book in books"
        :key="book.id"
        class="book-chip"
        :class="{ active: book.id === activeId }"
        @click="emit('select', book.id)"
      >{{ book.title }}</button>
      <label class="import-chip">
        + 导入
        <input type="file" accept=".pdf,.md,.markdown,.txt" @change="onFile" />
      </label>
      <span v-if="!books.length" class="empty-hint">暂无书籍，点击「+ 导入」添加 PDF / MD / TXT</span>
    </div>
  </div>
</template>

<style scoped>
.strip-wrap { padding: 12px 20px; border-bottom: 1px solid var(--border); background: var(--bg-panel); }
.strip-label { font-size: 11px; color: var(--text-muted); margin-bottom: 8px; letter-spacing: 0.5px; }
.strip { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; align-items: center; }
.book-chip, .import-chip {
  flex: 0 0 auto; padding: 6px 14px; border: 1px solid var(--border); border-radius: 999px;
  background: transparent; color: var(--text-muted); font-size: 13px; cursor: pointer; white-space: nowrap;
}
.book-chip:hover, .import-chip:hover { border-color: var(--accent); color: var(--accent); }
.book-chip.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.import-chip { position: relative; border-style: dashed; }
.import-chip input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
.empty-hint { font-size: 12px; color: var(--text-summary); }
</style>
