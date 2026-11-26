<script setup>
import { computed } from 'vue';

const props = defineProps({
  chapter: { type: Object, default: null },
  bookTitle: { type: String, default: '' },
  chapterIndex: { type: Number, default: 0 },
  chapterTotal: { type: Number, default: 0 },
});

const emit = defineEmits(['scroll']);

// 兼容：优先用结构化 body/notes，否则回退到旧 text 按空行分段
const body = computed(() => {
  const paras = props.chapter?.body?.length
    ? props.chapter.body
    : (props.chapter?.text || '').split(/\n\s*\n/).filter(p => p.trim());
  return paras.map(p => {
    const isHeading = p.length <= 32 && !/[。！？!?；;，,、：:]/.test(p);
    return { text: p, heading: isHeading };
  });
});
const notes = computed(() => props.chapter?.notes || []);
</script>

<template>
  <div class="content" @scroll="emit('scroll', $event.target.scrollTop)">
    <article class="content-inner reader-width article-text">
      <h1 class="chapter-title">{{ chapter?.title || '暂无内容' }}</h1>
      <div class="title-rule"></div>

      <template v-for="(para, i) in body" :key="'b' + i">
        <h2 v-if="para.heading" class="body-subhead">{{ para.text }}</h2>
        <p v-else class="body-para">{{ para.text }}</p>
      </template>

      <section v-if="notes.length" class="notes">
        <div v-for="(note, i) in notes" :key="'n' + i" class="note">
          <div class="note-label">{{ note.label }}</div>
          <p v-for="(line, j) in note.text.split('\n')" :key="j" class="note-text">{{ line }}</p>
        </div>
      </section>

      <div v-if="!body.length" class="placeholder">选择一本书，或导入 PDF / MD / TXT 开始阅读。</div>
    </article>
  </div>
</template>

<style scoped>
.content { flex: 1; overflow-y: auto; padding: 40px 48px 64px; }
.chapter-title {
  font-size: 1.5em; margin: 0; font-weight: 500; text-align: center;
  text-indent: 0 !important; font-family: "Source Han Serif SC", "Songti SC", Georgia, serif;
  letter-spacing: 0.06em;
}
.title-rule { width: 56px; height: 2px; background: var(--accent); margin: 16px auto 32px; opacity: 0.6; }
.body-para { text-indent: 2em; }
.body-subhead {
  font-size: 1.05em; font-weight: 500; text-align: center; text-indent: 0;
  margin: 28px 0 12px; color: var(--text-main);
  font-family: "Source Han Serif SC", "Songti SC", Georgia, serif; letter-spacing: 0.04em;
}
.notes { margin-top: 40px; padding-top: 8px; }
.note {
  border-left: 3px solid var(--accent); background: var(--bg-panel);
  padding: 14px 18px; margin: 0 0 16px; border-radius: 0 6px 6px 0;
}
.note-label {
  font-size: 0.72em; color: var(--accent); letter-spacing: 2px;
  margin-bottom: 8px; text-indent: 0;
}
.note-text {
  font-size: 0.86em; color: var(--text-muted); line-height: 1.85;
  margin: 0 0 6px; text-indent: 2em; text-align: justify;
}
.note-text:last-child { margin-bottom: 0; }
.placeholder { color: var(--text-muted); text-indent: 0; }
</style>
