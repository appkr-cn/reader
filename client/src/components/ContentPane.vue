<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';

const props = defineProps({
  chapter: { type: Object, default: null },
  bookTitle: { type: String, default: '' },
  chapterIndex: { type: Number, default: 0 },
  chapterTotal: { type: Number, default: 0 },
  page: { type: Number, default: 0 },
  overallProgress: { type: Number, default: 0 },
  chapterProgress: { type: Number, default: 0 },
});

const emit = defineEmits(['page-change', 'pages-change', 'next-chapter', 'prev-chapter']);

const viewportRef = ref(null);
const columnsRef = ref(null);
const pageWidth = ref(0);
const totalPages = ref(1);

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

// 测量分页：固定高度下多列自动分栏，总宽 / 页宽 = 页数
async function measure() {
  await nextTick();
  const cols = columnsRef.value;
  if (!cols) return;
  const w = cols.clientWidth;
  if (!w) return;
  pageWidth.value = w;
  // 列宽等于容器宽，才能一列正好一页
  cols.style.columnWidth = `${w}px`;
  await nextTick();
  const pages = Math.max(1, Math.round(cols.scrollWidth / w));
  if (pages !== totalPages.value) {
    totalPages.value = pages;
    emit('pages-change', pages);
  }
  applyOffset();
}

function applyOffset() {
  const cols = columnsRef.value;
  if (cols) cols.style.transform = `translateX(-${props.page * pageWidth.value}px)`;
}

watch(() => props.chapter, () => { totalPages.value = 1; measure(); });
watch(() => props.page, applyOffset);
watch(() => [props.bookTitle, props.chapterIndex], () => measure());

let ro;
onMounted(() => {
  measure();
  if (typeof ResizeObserver !== 'undefined' && viewportRef.value) {
    ro = new ResizeObserver(() => measure());
    ro.observe(viewportRef.value);
  }
  window.addEventListener('resize', measure);
});
onBeforeUnmount(() => {
  if (ro) ro.disconnect();
  window.removeEventListener('resize', measure);
});

function prev() {
  if (props.page > 0) emit('page-change', props.page - 1);
  else emit('prev-chapter');
}
function next() {
  if (props.page < totalPages.value - 1) emit('page-change', props.page + 1);
  else emit('next-chapter');
}
</script>

<template>
  <div class="content">
    <div ref="viewportRef" class="page-viewport">
      <div ref="columnsRef" class="page-columns article-text">
        <article class="article-inner">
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
    </div>

    <div class="page-bar">
      <div class="page-nav">
        <button class="page-btn" :disabled="page <= 0 && chapterIndex <= 0" @click="prev">‹ 上一页</button>
        <span class="page-indicator">{{ page + 1 }} / {{ totalPages }} 页 · 本章</span>
        <button class="page-btn" :disabled="page >= totalPages - 1 && chapterIndex >= chapterTotal - 1" @click="next">下一页 ›</button>
      </div>
      <div class="progress-wrap">
        <div class="progress-label">
          <span>全书阅读进度</span>
          <span class="progress-value">{{ overallProgress }}% · 第 {{ chapterIndex + 1 }} / {{ chapterTotal }} 节</span>
        </div>
        <div class="progress-track"><div class="progress-fill" :style="{ width: overallProgress + '%' }"></div></div>
        <div class="progress-sub">
          <span>本章进度 {{ chapterProgress }}%</span>
          <span>翻至章末自动进入下一节</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.content { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.page-viewport {
  flex: 1; min-height: 0; overflow: hidden; position: relative;
  padding: 24px 0 8px;
}
.page-columns {
  height: 100%; column-gap: 0; column-fill: auto;
  transform: translateX(0); will-change: transform;
}
.article-inner { break-inside: auto; }
/* 留白用元素内边距，保证列宽 = 视口宽，翻页不露相邻列 */
.chapter-title, .body-para, .body-subhead, .note, .placeholder { padding-left: 40px; padding-right: 40px; }
.chapter-title {
  font-size: 1.5em; margin: 0; font-weight: 500; text-align: center;
  text-indent: 0 !important; font-family: "Source Han Serif SC", "Songti SC", Georgia, serif;
  letter-spacing: 0.06em;
  break-after: avoid;
}
.title-rule { width: 56px; height: 2px; background: var(--accent); margin: 16px auto 32px; opacity: 0.6; }
.body-para { text-indent: 2em; }
.body-subhead {
  font-size: 1.05em; font-weight: 500; text-align: center; text-indent: 0;
  margin: 28px 0 12px; color: var(--text-main);
  font-family: "Source Han Serif SC", "Songti SC", Georgia, serif; letter-spacing: 0.04em;
  break-after: avoid;
}
.notes { margin-top: 40px; padding-top: 8px; }
.note {
  border-left: 3px solid var(--accent); background: var(--bg-panel);
  padding: 14px 18px; margin: 0 0 16px; border-radius: 0 6px 6px 0;
  break-inside: avoid;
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

.page-bar {
  flex: 0 0 auto; padding: 10px 40px 14px; border-top: 1px solid var(--border);
  background: var(--bg-paper); border-radius: 0 0 4px 4px;
}
.page-nav { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; }
.page-btn {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 5px 12px; font-size: 12px; cursor: pointer; white-space: nowrap;
}
.page-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.page-btn:disabled { opacity: 0.35; cursor: default; }
.page-indicator { font-size: 12px; color: var(--text-muted); }
.progress-label, .progress-sub { display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted); }
.progress-label { margin-bottom: 5px; }
.progress-value { color: var(--text-main); font-size: 12px; }
.progress-sub { margin-top: 4px; opacity: 0.8; }
.progress-track { height: 6px; border-radius: 3px; background: var(--bg-paper-edge); overflow: hidden; }
.progress-fill { height: 100%; background: var(--accent); border-radius: 3px; transition: width 0.2s; }
</style>
