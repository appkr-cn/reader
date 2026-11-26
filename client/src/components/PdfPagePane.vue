<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const props = defineProps({
  bookId: { type: String, required: true },
  page: { type: Number, default: 0 },
  pageCount: { type: Number, default: 0 },
});
const emit = defineEmits(['pages-change', 'page-change']);

const canvasRef = ref(null);
const stageRef = ref(null);
const loading = ref(true);
const error = ref('');
let doc = null;
let renderTask = null;
let cancelled = false;

async function loadDoc() {
  error.value = '';
  loading.value = true;
  try {
    const res = await fetch(`/api/books/${props.bookId}/file`);
    if (!res.ok) throw new Error('原文件读取失败');
    const data = await res.arrayBuffer();
    doc = await pdfjsLib.getDocument({ data }).promise;
    if (cancelled) return;
    emit('pages-change', doc.numPages);
    await renderPage();
  } catch (e) {
    if (!cancelled) error.value = e.message || 'PDF 渲染失败';
  } finally {
    if (!cancelled) loading.value = false;
  }
}

async function renderPage() {
  if (!doc || !canvasRef.value || !stageRef.value) return;
  if (renderTask) { renderTask.cancel(); renderTask = null; }
  try {
    const page = await doc.getPage(Math.min(props.page + 1, doc.numPages));
    if (cancelled || !canvasRef.value) return;
    const stage = stageRef.value;
    const available = stage.clientWidth - 40;
    const base = page.getViewport({ scale: 1 });
    const scale = Math.max(0.2, Math.min(2, available / base.width));
    const viewport = page.getViewport({ scale });
    const canvas = canvasRef.value;
    const ctx = canvas.getContext('2d');
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    renderTask = page.render({ canvasContext: ctx, viewport });
    await renderTask.promise;
  } catch (e) {
    if (e?.name === 'RenderingCancelledException') return;
    if (!cancelled) error.value = e.message || '页面渲染失败';
  }
}

watch(() => props.bookId, () => { doc?.destroy?.(); doc = null; loadDoc(); });
watch(() => props.page, () => renderPage());
let resizeTimer;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(renderPage, 120);
}

onMounted(() => { loadDoc(); window.addEventListener('resize', onResize); });
onBeforeUnmount(() => {
  cancelled = true;
  clearTimeout(resizeTimer);
  window.removeEventListener('resize', onResize);
  if (renderTask) renderTask.cancel();
  doc?.destroy?.();
});
</script>

<template>
  <div class="pdf-content">
    <div ref="stageRef" class="pdf-stage">
      <canvas ref="canvasRef" class="pdf-canvas" />
      <div v-if="loading" class="pdf-state">正在加载原文件…</div>
      <div v-if="error" class="pdf-state error">{{ error }}</div>
    </div>
    <div class="pdf-bar">
      <div class="page-nav">
        <button class="page-btn" :disabled="page <= 0" @click="emit('page-change', page - 1)">‹ 上一页</button>
        <span class="page-indicator">{{ page + 1 }} / {{ pageCount || '—' }} 页 · 源文件</span>
        <button class="page-btn" :disabled="page >= pageCount - 1" @click="emit('page-change', page + 1)">下一页 ›</button>
      </div>
      <div class="progress-wrap">
        <div class="progress-label">
          <span>本章阅读进度 · 翻页同步</span>
          <span class="progress-value">{{ pageCount ? Math.round((page + 1) / pageCount * 100) : 0 }}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: (pageCount ? (page + 1) / pageCount * 100 : 0) + '%' }"></div>
        </div>
        <div class="progress-sub">
          <span>原文件逐页呈现，未做文字重排</span>
          <span>换段请用右侧「上一章 / 下一章」或悬浮目录</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pdf-content { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.pdf-stage {
  flex: 1; min-height: 0; overflow: auto; position: relative;
  padding: 24px 20px 8px; display: flex; justify-content: center;
}
.pdf-canvas { display: block; background: #fff; box-shadow: 0 2px 12px var(--bg-paper-shadow); }
.pdf-state {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 13px; color: var(--text-muted); background: var(--bg-paper);
}
.pdf-state.error { color: #c0392b; }
.pdf-bar {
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
