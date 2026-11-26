<script setup>
defineProps({
  summary: { type: String, default: '' },
  title: { type: String, default: '' },
  sourceType: { type: String, default: '' },
});
</script>

<template>
  <div class="summary" :title="title">
    <div class="summary-head">{{ sourceType === 'pdf-image' ? '原页呈现 · 背景层' : '正文摘录 · 背景层' }}</div>
    <div class="summary-body">{{ summary || '导入书籍后自动生成正文摘录' }}</div>
  </div>
</template>

<style scoped>
.summary {
  width: 18%; flex: 0 0 18%; padding: 24px 18px; overflow: hidden;
  color: var(--text-summary); user-select: none; pointer-events: none;
}
.summary-head { font-size: 11px; letter-spacing: 2px; margin-bottom: 20px; opacity: 0.7; }
.summary-body {
  font-size: 13px; line-height: 2.1; white-space: pre-wrap;
  max-height: calc(100vh - 260px); overflow: hidden;
  -webkit-mask-image: linear-gradient(to bottom, #000 60%, transparent);
  mask-image: linear-gradient(to bottom, #000 60%, transparent);
}
</style>
