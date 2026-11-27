<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { loadPdfDocument } from '../lib/pdf';

const props = defineProps({
  bookId: { type: String, required: true },
  page: { type: Number, default: 0 },
});
const emit = defineEmits(['page-count']);

const canvasRef = ref(null);
const stageRef = ref(null);
const loading = ref(true);
const error = ref('');
const fitMode = ref('width');
const zoom = ref(1);
const contrast = ref(1);

let doc = null;
let renderTask = null;
let cancelled = false;

async function loadDoc() {
  error.value = '';
  loading.value = true;
  try {
    doc = await loadPdfDocument(props.bookId);
    if (cancelled) return;
    emit('page-count', doc.numPages);
    // 等一帧让目录/工具栏完成布局，避免按错误的可视宽度计算缩放
    await new Promise(r => requestAnimationFrame(() => r()));
    if (cancelled) return;
    await renderPage({ top: true });
  } catch (e) {
    if (!cancelled) error.value = e.message || 'PDF 渲染失败';
  } finally {
    if (!cancelled) loading.value = false;
  }
}

/* 换页后视角回到页首。`.pdf-stage` 是复用的滚动容器，翻页只重绘 canvas，
   scrollTop 会原样保留上一页滚到的位置（实测停在 815px 的页尾）。
   只在换页 / 换书时归零；缩放、适应模式切换、窗口 / 侧栏 resize 不重置，
   否则会把正在阅读的位置拉回顶部。 */
function resetStageScroll() {
  const stage = stageRef.value;
  if (!stage) return;
  stage.scrollTop = 0;
  stage.scrollLeft = 0;
}

async function renderPage({ top = false } = {}) {
  if (top) resetStageScroll();
  if (!doc || !canvasRef.value || !stageRef.value) return;
  if (renderTask) { renderTask.cancel(); renderTask = null; }
  try {
    const page = await doc.getPage(Math.min(props.page + 1, doc.numPages));
    if (cancelled || !canvasRef.value) return;
    const stage = stageRef.value;
    const base = page.getViewport({ scale: 1 });
    // 用边框盒尺寸（受父级约束）而非 clientWidth，避免被内容撑开时算大
    const cs = getComputedStyle(stage);
    const rect = stage.getBoundingClientRect();
    const availW = Math.max(rect.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), 240);
    const availH = Math.max(rect.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), 240);
    const fitScale = fitMode.value === 'width' ? availW / base.width : availH / base.height;
    const scale = Math.max(0.15, Math.min(3, fitScale * zoom.value));
    const viewport = page.getViewport({ scale });
    const canvas = canvasRef.value;
    const ctx = canvas.getContext('2d');
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * ratio);
    canvas.height = Math.floor(viewport.height * ratio);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    // canvas 尺寸变化会重新撑开滚动区，尺寸落定后再归零一次
    if (top) resetStageScroll();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    renderTask = page.render({ canvasContext: ctx, viewport });
    await renderTask.promise;
  } catch (e) {
    if (e?.name === 'RenderingCancelledException') return;
    if (!cancelled) error.value = e.message || '页面渲染失败';
  }
}

function zoomBy(factor) {
  zoom.value = Math.max(0.5, Math.min(3, zoom.value * factor));
  renderPage();
}
function setFit(mode) {
  fitMode.value = mode;
  zoom.value = 1;
  renderPage();
}

watch(() => props.bookId, () => { doc?.destroy?.(); doc = null; loadDoc(); });
watch(() => props.page, () => renderPage({ top: true }));

let resizeTimer;
let ro;
function onResize() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => renderPage(), 120);
}

onMounted(() => {
  loadDoc();
  window.addEventListener('resize', onResize);
  // 目录开合、浮层变化都会改变可视宽度，需要重算适配比例
  if (typeof ResizeObserver !== 'undefined' && stageRef.value) {
    ro = new ResizeObserver(onResize);
    ro.observe(stageRef.value);
  }
});
onBeforeUnmount(() => {
  cancelled = true;
  clearTimeout(resizeTimer);
  window.removeEventListener('resize', onResize);
  if (ro) ro.disconnect();
  if (renderTask) renderTask.cancel();
  doc?.destroy?.();
});
</script>

<template>
  <div class="pdf-content">
    <div class="pdf-tools">
      <button class="tb" :class="{ on: fitMode === 'width' }" @click="setFit('width')">适应宽度</button>
      <button class="tb" :class="{ on: fitMode === 'height' }" @click="setFit('height')">适应页高</button>
      <span class="sep" />
      <span class="lbl">对比度</span>
      <input
        type="range" min="50" max="200" :value="contrast * 100"
        @input="contrast = Number($event.target.value) / 100"
      />
      <span class="lbl">{{ Math.round(contrast * 100) }}%</span>
      <span class="sep" />
      <button class="tb icon" @click="zoomBy(1.1)">＋</button>
      <button class="tb icon" @click="zoomBy(0.9)">－</button>
    </div>

    <div ref="stageRef" class="pdf-stage">
      <canvas ref="canvasRef" class="pdf-canvas" :style="{ filter: `contrast(${contrast})` }" />
      <div v-if="loading" class="pdf-state">正在加载原文件…</div>
      <div v-if="error" class="pdf-state error">{{ error }}</div>
    </div>
  </div>
</template>

<style scoped>
.pdf-content { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.pdf-tools {
  flex: 0 0 auto; display: flex; align-items: center; justify-content: center;
  flex-wrap: wrap; gap: 8px; padding: 8px 14px; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted);
}
.tb {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 4px 10px; font-size: var(--reader-ui-fs, 13px); cursor: pointer;
}
.tb:hover { border-color: var(--accent); color: var(--accent); }
.tb.on { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.tb.icon { padding: 4px 8px; }
.sep { width: 1px; height: 14px; background: var(--border); }
.lbl { white-space: nowrap; }
input[type="range"] { width: 86px; accent-color: var(--accent); }
.pdf-stage {
  flex: 1; min-height: 0; overflow: auto; position: relative;
  padding: 8px 24px 20px;
}
.pdf-canvas { display: block; margin: 0 auto; background: #fff; box-shadow: 0 6px 26px var(--bg-paper-shadow); }
.pdf-state {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 13px; color: var(--text-muted);
}
.pdf-state.error { color: #c0392b; }
</style>
