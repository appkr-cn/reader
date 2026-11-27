<script setup>
import { ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { loadPdfDocument } from '../lib/pdf';

const props = defineProps({
  toc: { type: Array, default: () => [] },
  activeIndex: { type: Number, default: 0 },
  // text：文本型 PDF / TXT / MD 的章节目录；image：图片型 PDF 的页面缩略图目录
  mode: { type: String, default: 'text' },
  bookId: { type: String, default: '' },
  pageCount: { type: Number, default: 0 },
});
const emit = defineEmits(['select', 'close']);

const listRef = ref(null);
const gridRef = ref(null);
let doc = null;
let io = null;
const rendered = new Set();

const NOTE_PREFIX = /^(译文|注释|注解|赏析|释文|今译|讲评|评点|解读|说明|导读|简析)/;
function isSub(label) { return NOTE_PREFIX.test(String(label || '').trim()); }

// 用视口坐标差值滚动，避免 offsetParent 不同导致 offsetTop 计算错误
function scrollIntoCenter(container, el) {
  const cr = container.getBoundingClientRect();
  const er = el.getBoundingClientRect();
  const delta = er.top - cr.top;
  if (delta < 0 || delta + er.height > container.clientHeight) {
    container.scrollTop += delta - (container.clientHeight - er.height) / 2;
  }
}

async function scrollActiveIntoView() {
  await nextTick();
  if (props.mode === 'image') {
    const grid = gridRef.value;
    if (!grid) return;
    const el = grid.querySelector('.page-thumb.active');
    if (el) scrollIntoCenter(grid, el);
    return;
  }
  const list = listRef.value;
  if (!list) return;
  const el = list.querySelector('.toc-item.active');
  if (el) scrollIntoCenter(list, el);
}
watch(() => props.activeIndex, scrollActiveIntoView, { immediate: true });

async function loadThumbs() {
  if (props.mode !== 'image' || !props.bookId || doc) return;
  try {
    doc = await loadPdfDocument(props.bookId);
    observeThumbs();
    // 首屏缩略图绘制会改变高度，绘制后再对齐一次当前页
    setTimeout(scrollActiveIntoView, 400);
  } catch {
    // 缩略图失败不影响正文阅读，保持空白占位
  }
}

// 只为进入视口的页渲染缩略图，避免整本 PDF 一次性绘制
function observeThumbs() {
  const grid = gridRef.value;
  if (!grid) return;
  if (io) io.disconnect();
  io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const el = en.target;
      const idx = Number(el.dataset.page);
      if (!rendered.has(idx)) { rendered.add(idx); renderThumb(el, idx); }
      io.unobserve(el);
    }
  }, { root: grid, rootMargin: '240px' });
  grid.querySelectorAll('.page-thumb').forEach(el => io.observe(el));
}

async function renderThumb(el, idx) {
  if (!doc) return;
  const canvas = el.querySelector('canvas');
  if (!canvas) return;
  try {
    const page = await doc.getPage(idx + 1);
    const base = page.getViewport({ scale: 1 });
    const scale = 108 / base.width;
    const vp = page.getViewport({ scale });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(vp.width * dpr);
    canvas.height = Math.floor(vp.height * dpr);
    canvas.style.width = `${Math.floor(vp.width)}px`;
    canvas.style.height = `${Math.floor(vp.height)}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  } catch {
    // 单页渲染失败保持占位
  }
}

watch(() => [props.mode, props.bookId], async () => {
  rendered.clear();
  if (props.mode !== 'image') {
    doc?.destroy?.();
    doc = null;
    return;
  }
  await nextTick();
  loadThumbs();
  scrollActiveIntoView();
});

onMounted(() => {
  if (props.mode === 'image') {
    loadThumbs();
    scrollActiveIntoView();
  }
});
onBeforeUnmount(() => {
  if (io) io.disconnect();
  doc?.destroy?.();
  doc = null;
});
</script>

<template>
  <aside class="toc-sidebar">
    <div class="toc-head">
      <span>{{ mode === 'image' ? '目录 · 页面缩略图' : '目录 · 章节' }}</span>
      <button class="toc-close" title="收起目录" @click="emit('close')">×</button>
    </div>

    <div v-if="mode === 'text'" ref="listRef" class="toc-list">
      <button
        v-for="(t, i) in toc" :key="i"
        class="toc-item" :class="{ active: t.chapterIndex === activeIndex, sub: isSub(t.label) }"
        :title="t.label"
        @click="emit('select', t.chapterIndex)"
      >
        <span class="toc-num">{{ String(i + 1).padStart(2, '0') }}</span>
        <span class="toc-name">{{ t.label }}</span>
      </button>
      <div v-if="!toc.length" class="toc-empty">本书无可提取的目录结构</div>
    </div>

    <div v-else ref="gridRef" class="thumb-grid">
      <button
        v-for="i in pageCount" :key="i"
        class="page-thumb" :class="{ active: i - 1 === activeIndex }"
        :data-page="i - 1"
        @click="emit('select', i - 1)"
      >
        <canvas />
        <span class="cap">第 {{ i }} 页</span>
      </button>
      <div v-if="!pageCount" class="toc-empty">本书无页面信息</div>
    </div>

    <div class="toc-note">
      {{ mode === 'image'
        ? '该 PDF 无可提取的文字大纲，目录按源页生成缩略图；点击跳转对应页。'
        : '目录来自原书结构，点击跳转；当前章节高亮。' }}
    </div>
  </aside>
</template>

<style scoped>
.toc-sidebar {
  width: 256px; flex: 0 0 256px; min-height: 0;
  display: flex; flex-direction: column;
  background: var(--bg-panel); border-right: 1px solid var(--border);
}
.toc-head {
  flex: 0 0 46px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 14px; font-size: 11.5px; letter-spacing: 0.6px; color: var(--text-muted);
  border-bottom: 1px solid var(--border);
}
.toc-close {
  border: 0; background: transparent; color: var(--text-muted);
  font-size: 15px; line-height: 1; cursor: pointer; padding: 0 4px;
}
.toc-close:hover { color: var(--accent); }
.toc-list { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; }
.toc-item {
  display: flex; align-items: baseline; gap: 8px; width: 100%;
  border: 0; border-left: 2px solid transparent; background: transparent;
  color: var(--text-muted); border-radius: 4px; padding: 7px 8px;
  font-size: 13px; text-align: left; cursor: pointer; line-height: 1.45;
}
.toc-item:hover { background: var(--bg-paper-edge); color: var(--text-main); }
.toc-item.active { background: var(--accent-soft); color: var(--accent); border-left-color: var(--accent); font-weight: 500; }
.toc-item.sub { padding-left: 24px; font-size: 12.5px; }
.toc-num { flex: 0 0 19px; font-size: 10.5px; opacity: 0.65; font-variant-numeric: tabular-nums; }
.toc-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toc-empty { padding: 18px 8px; font-size: 12px; color: var(--text-muted); text-align: center; }
.toc-note {
  flex: 0 0 auto; padding: 9px 12px; font-size: 10.5px; line-height: 1.6;
  color: var(--text-muted); border-top: 1px solid var(--border); opacity: 0.85;
}
.thumb-grid {
  flex: 1; min-height: 0; overflow-y: auto;
  display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px 10px; padding: 12px 10px;
}
.page-thumb {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  border: 0; background: transparent; padding: 0; cursor: pointer;
}
.page-thumb canvas {
  width: 100%; height: auto; display: block;
  background: #fff; border: 1.5px solid var(--border); border-radius: 2px;
  box-shadow: 0 1px 5px var(--bg-paper-shadow); transition: border-color 0.15s;
}
.page-thumb:hover canvas { border-color: var(--accent); }
.page-thumb.active canvas { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
.page-thumb .cap { font-size: 10px; color: var(--text-muted); }
.page-thumb.active .cap { color: var(--accent); }
</style>
