<script setup>
import { computed } from 'vue';

const props = defineProps({
  chapter: { type: Object, default: null },
  bookTitle: { type: String, default: '' },
  chapterIndex: { type: Number, default: 0 },
  chapterTotal: { type: Number, default: 0 },
});

const emit = defineEmits(['scroll']);

const paragraphs = computed(() => {
  if (!props.chapter?.text) return [];
  return props.chapter.text.split(/\n\s*\n/).filter(p => p.trim());
});
</script>

<template>
  <div class="content" @scroll="emit('scroll', $event.target.scrollTop)">
    <div class="content-inner reader-width article-text">
      <div class="meta">{{ bookTitle }} · 第 {{ chapterIndex + 1 }} / {{ chapterTotal }} 章</div>
      <h1 class="chapter-title">{{ chapter?.title || '暂无内容' }}</h1>
      <p v-for="(para, i) in paragraphs" :key="i">{{ para }}</p>
      <div v-if="!paragraphs.length" class="placeholder">选择一本书，或导入 PDF / MD / TXT 开始阅读。</div>
    </div>
  </div>
</template>

<style scoped>
.content { flex: 1; overflow-y: auto; padding: 40px 48px 64px; }
.meta { font-size: 12px; color: var(--text-muted); margin-bottom: 14px; text-indent: 0 !important; }
.chapter-title { font-size: 1.5em; margin: 0 0 32px; font-weight: 500; text-indent: 0 !important; }
.placeholder { color: var(--text-muted); text-indent: 0; }
</style>
