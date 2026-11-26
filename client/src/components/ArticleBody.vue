<script setup>
import { computed } from 'vue';

const props = defineProps({
  section: { type: Object, default: null },
  title: { type: String, default: '' },
});

// 兼容：优先用结构化 body，否则回退到 text 按空行分段
const body = computed(() => {
  const sec = props.section;
  const paras = sec?.body?.length
    ? sec.body
    : (sec?.text || '').split(/\n\s*\n/).filter(p => p.trim());
  return paras.map((p) => ({
    text: p,
    heading: p.length <= 32 && !/[。！？!?；;，,、：:]/.test(p),
  }));
});
const notes = computed(() => props.section?.notes || []);

function noteLines(note) {
  return String(note?.text || '').split('\n').filter(Boolean);
}
</script>

<template>
  <article class="article-text">
    <h1 class="chapter-title">{{ title || section?.title || '暂无内容' }}</h1>
    <div class="title-rule"></div>

    <p v-if="section?.error" class="load-error">正文加载失败：{{ section.error }}</p>

    <template v-for="(para, i) in body" :key="'b' + i">
      <h2 v-if="para.heading" class="body-subhead">{{ para.text }}</h2>
      <p v-else class="body-para">{{ para.text }}</p>
    </template>

    <section v-if="notes.length" class="notes">
      <div v-for="(note, i) in notes" :key="'n' + i" class="note">
        <div class="note-label">【{{ note.label }}】</div>
        <p v-for="(line, j) in noteLines(note)" :key="j" class="note-text">{{ line }}</p>
      </div>
    </section>

    <p v-if="!body.length && !section?.error" class="placeholder">正在加载正文…</p>
  </article>
</template>

<style scoped>
.article-text {
  font-family: "Source Han Serif SC", "Songti SC", Georgia, serif;
  font-size: var(--reader-font-size, 18px);
  line-height: var(--reader-line-height, 1.9);
  color: var(--text-main);
  text-align: var(--align, justify);
  text-justify: inter-ideograph;
  letter-spacing: 0.02em;
}
.chapter-title {
  font-size: 1.5em; font-weight: 500; text-align: center; margin: 0 0 6px;
  letter-spacing: 0.08em; break-after: avoid;
}
.title-rule { width: 52px; height: 2px; background: var(--accent); opacity: 0.65; margin: 14px auto 30px; }
.body-para {
  margin: 0 0 var(--para-gap, 14px);
  text-indent: var(--indent, 2em);
  text-align: var(--align, justify);
}
.body-subhead {
  font-size: 1.05em; font-weight: 500; text-align: center; text-indent: 0;
  margin: 26px 0 12px; letter-spacing: 0.05em; break-after: avoid;
}
.notes { margin-top: 34px; padding-top: 6px; }
.note {
  border-left: 3px solid var(--accent); background: var(--bg-paper-edge);
  padding: 11px 15px; margin: 0 0 12px; border-radius: 0 6px 6px 0; break-inside: avoid;
}
.note-label { font-size: 0.72em; color: var(--accent); letter-spacing: 2px; margin-bottom: 6px; }
.note-text {
  font-size: 0.86em; color: var(--text-muted); line-height: 1.85;
  margin: 0 0 5px; text-indent: 2em; text-align: justify;
}
.note-text:last-child { margin-bottom: 0; }
.placeholder, .load-error { color: var(--text-muted); text-indent: 0; }
.load-error { color: #c0392b; }
</style>
