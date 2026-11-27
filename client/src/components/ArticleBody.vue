<script setup>
import { computed } from 'vue';

const props = defineProps({
  section: { type: Object, default: null },
  title: { type: String, default: '' },
});
const emit = defineEmits(['content-resize']);

// 块模型：服务端已把正文整理成 [{ t, ... }]，前端只按类型渲染
const blocks = computed(() => {
  const list = props.section?.blocks;
  return Array.isArray(list) && list.length ? list.filter(b => b && b.t) : null;
});

// 兼容：没有 blocks 的旧章节继续走 body / text 段落
const body = computed(() => {
  if (blocks.value) return [];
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

function onImgLoad() {
  // 图片撑高正文后必须重新分页，否则页数与页码偏移都会错
  emit('content-resize');
}
</script>

<template>
  <article class="article-text">
    <h1 class="chapter-title">{{ title || section?.title || '暂无内容' }}</h1>
    <div class="title-rule"></div>

    <p v-if="section?.error" class="load-error">正文加载失败：{{ section.error }}</p>

    <template v-if="blocks">
      <template v-for="(b, i) in blocks" :key="'k' + i">
        <hr v-if="b.t === 'hr'" class="body-hr" />
        <h2
          v-else-if="b.t === 'h'"
          class="body-subhead"
          :class="{ 'is-title': b.level === 1 }"
        >{{ b.text }}</h2>
        <figure v-else-if="b.t === 'img'" class="body-figure">
          <img
            class="body-img"
            :src="b.src"
            :alt="b.alt || ''"
            :width="b.w || undefined"
            :height="b.h || undefined"
            @load="onImgLoad"
            @error="onImgLoad"
          />
          <figcaption v-if="b.caption" class="body-caption">{{ b.caption }}</figcaption>
        </figure>
        <blockquote v-else-if="b.t === 'quote'" class="body-quote">
          <p v-if="b.html" v-html="b.html"></p>
          <p v-else>{{ b.text }}</p>
        </blockquote>
        <component
          v-else-if="b.t === 'list'"
          :is="b.ordered ? 'ol' : 'ul'"
          class="body-list"
        >
          <li v-for="(item, j) in b.items || []" :key="j">{{ item }}</li>
        </component>
        <pre v-else-if="b.t === 'code'" class="body-code"><code>{{ b.text }}</code></pre>
        <div v-else-if="b.t === 'table'" class="body-table" v-html="b.html"></div>
        <p v-else-if="b.html" class="body-para" v-html="b.html"></p>
        <p v-else class="body-para">{{ b.text }}</p>
      </template>
    </template>

    <template v-else>
      <template v-for="(para, i) in body" :key="'b' + i">
        <h2 v-if="para.heading" class="body-subhead">{{ para.text }}</h2>
        <p v-else class="body-para">{{ para.text }}</p>
      </template>
    </template>

    <section v-if="notes.length" class="notes">
      <div v-for="(note, i) in notes" :key="'n' + i" class="note">
        <div class="note-label">【{{ note.label }}】</div>
        <p v-for="(line, j) in noteLines(note)" :key="j" class="note-text">{{ line }}</p>
      </div>
    </section>

    <p v-if="!blocks && !body.length && !section?.error" class="placeholder">正在加载正文…</p>
  </article>
</template>

<style scoped>
.article-text {
  font-family: var(--reader-font-family, serif);
  font-size: var(--reader-font-size, 18px);
  font-weight: var(--reader-font-weight, 400);
  line-height: var(--reader-line-height, 1.8);
  letter-spacing: var(--reader-letter-spacing, 0.01em);
  color: var(--text-main);
  text-align: var(--align, justify);
  text-justify: inter-ideograph;
  line-break: strict;
  overflow-wrap: break-word;
  font-variant-numeric: tabular-nums;
}
/* 标题借无衬线链与正文形成字族对比，是主流阅读器的通用做法 */
.chapter-title {
  font-family: var(--font-sans, sans-serif);
  font-size: var(--reader-title-size, 1.55em);
  font-weight: var(--reader-title-weight, 600);
  line-height: 1.4;
  text-align: center; margin: 0 0 6px;
  letter-spacing: var(--reader-title-tracking, 0.06em);
  text-indent: 0; break-after: avoid;
}
.title-rule { width: 52px; height: 2px; background: var(--accent); opacity: 0.65; margin: 14px auto 30px; }
.body-para {
  margin: 0 0 var(--para-gap, 14px);
  text-indent: var(--indent, 2em);
  text-align: var(--align, justify);
}
.body-subhead {
  font-family: var(--font-sans, sans-serif);
  font-size: var(--reader-subhead-size, 1.12em);
  font-weight: 600; line-height: 1.5;
  text-align: center; text-indent: 0;
  margin: 26px 0 12px; letter-spacing: 0.03em; break-after: avoid;
}
.body-subhead.is-title { font-size: 1.2em; margin-top: 34px; }

/* 块模型新增元素：图片 / 引用 / 列表 / 代码 / 表格 */
.body-figure { margin: 18px 0 20px; text-align: center; break-inside: avoid; }
.body-img {
  max-width: 100%; height: auto; border-radius: 2px;
  background: var(--bg-paper-edge);
}
.body-caption {
  margin-top: 8px; font-size: var(--reader-caption-size, 0.78em);
  line-height: 1.6; letter-spacing: 0.03em;
  color: var(--text-muted); text-indent: 0;
}
.body-quote {
  margin: 16px 0; padding: 2px 16px; border-left: 3px solid var(--accent);
  color: var(--text-muted); font-size: var(--reader-quote-size, 0.95em);
  line-height: 1.75; break-inside: avoid;
}
.body-quote :deep(p) { margin: 8px 0; text-indent: 0; }
.body-list {
  margin: 10px 0 16px; padding-left: 1.6em;
  font-size: var(--reader-list-size, 0.95em); line-height: 1.7;
}
.body-list li { margin: 4px 0; text-indent: 0; }
.body-code {
  margin: 14px 0; padding: 12px 14px; overflow-x: auto;
  background: var(--bg-paper-edge); border-radius: 3px;
  font-family: var(--font-mono, monospace);
  font-size: var(--reader-code-size, 0.84em); line-height: 1.65;
  letter-spacing: 0; text-align: left; text-indent: 0;
}
.body-code code { white-space: pre; }
.body-table { margin: 14px 0; overflow-x: auto; }
.body-table :deep(table) { border-collapse: collapse; width: 100%; font-size: 0.88em; line-height: 1.7; }
.body-table :deep(th),
.body-table :deep(td) { border: 1px solid var(--border); padding: 6px 10px; text-indent: 0; }
.body-table :deep(th) { background: var(--bg-paper-edge); font-weight: 600; }
.body-hr { border: 0; border-top: 1px solid var(--border); margin: 26px auto; width: 40%; }

.notes { margin-top: 34px; padding-top: 6px; }
.note {
  border-left: 3px solid var(--accent); background: var(--bg-paper-edge);
  padding: 11px 15px; margin: 0 0 12px; border-radius: 0 6px 6px 0; break-inside: avoid;
}
.note-label {
  font-family: var(--font-sans, sans-serif);
  font-size: var(--reader-caption-size, 0.78em); font-weight: 500;
  color: var(--accent); letter-spacing: 0.09em; margin-bottom: 6px; text-indent: 0;
}
.note-text {
  font-size: var(--reader-note-size, 0.86em); color: var(--text-muted); line-height: 1.75;
  margin: 0 0 5px; text-indent: var(--indent, 2em); text-align: justify;
}
.note-text:last-child { margin-bottom: 0; }
.placeholder, .load-error { color: var(--text-muted); text-indent: 0; }
.load-error { color: #c0392b; }
</style>
