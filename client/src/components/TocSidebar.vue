<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { loadPdfDocument } from '../lib/pdf';

const props = defineProps({
  toc: { type: Array, default: () => [] },
  activeIndex: { type: Number, default: 0 },
  // text：重排书章节目录；pdf：固定版式 PDF（大纲 / 页面双视图）；image：旧版纯缩略图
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
const PAGE_GROUP_RE = /^第\s*\d+\s*[–-]\s*\d+\s*页$/;
function isSub(label) { return NOTE_PREFIX.test(String(label || '').trim()); }

// 有真实书签时默认看大纲，只有页段目录时默认看缩略图
const hasOutline = computed(() =>
  props.toc.length >= 3 && !props.toc.every(t => PAGE_GROUP_RE.test(String(t.label || '')))
);
const tab = ref(hasOutline.value ? 'outline' : 'pages');
const showOutline = computed(() => props.mode === 'text' || (props.mode === 'pdf' && tab.value === 'outline'));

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
  if (!showOutline.value) {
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
  if ((props.mode !== 'image' && props.mode !== 'pdf') || !props.bookId || doc) return;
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
    // 文档还在加载时先不消费交叉事件，否则会被标记成「已渲染」而永远空白
    if (!doc) return;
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
  tab.value = hasOutline.value ? 'outline' : 'pages';
  if (props.mode !== 'image' && props.mode !== 'pdf') {
    doc?.destroy?.();
    doc = null;
    return;
  }
  await nextTick();
  // loadThumbs 内部会在文档就绪后调用 observeThumbs，这里不能提前观察
  loadThumbs();
  scrollActiveIntoView();
});

// 大纲 / 页面切换：网格此时才挂载，文档已就绪时补一次懒渲染观察
watch(tab, async () => {
  await nextTick();
  if (!showOutline.value && doc) observeThumbs();
  scrollActiveIntoView();
});

onMounted(() => {
  if (props.mode === 'image' || props.mode === 'pdf') {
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
      <span>{{ mode === 'pdf' ? '目录 · PDF' : mode === 'image' ? '目录 · 页面缩略图' : '目录 · 章节' }}</span>
      <button class="toc-close" title="收起目录" @click="emit('close')">×</button>
    </div>

    <div v-if="mode === 'pdf'" class="toc-tabs" role="tablist" aria-label="PDF 目录视图">
      <button role="tab" :aria-selected="tab === 'outline'" :class="{ on: tab === 'outline' }" @click="tab = 'outline'">大纲</button>
      <button role="tab" :aria-selected="tab === 'pages'" :class="{ on: tab === 'pages' }" @click="tab = 'pages'">页面</button>
    </div>

    <div v-if="showOutline" ref="listRef" class="toc-list">
      <button
        v-for="(t, i) in toc" :key="i"
        class="toc-item" :class="{ active: t.chapterIndex === activeIndex, sub: isSub(t.label) }"
        :title="t.label"
        @click="emit('select', t.chapterIndex)"
      >
        <span class="toc-num">{{ String(i + 1).padStart(2, '0') }}</span>
        <span class="toc-name">{{ t.label }}</span>
        <span v-if="mode === 'pdf'" class="toc-page">P{{ t.page || t.chapterIndex + 1 }}</span>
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
      {{ mode === 'pdf'
        ? (tab === 'outline'
            ? '大纲来自 PDF 自带书签；点击跳到对应源页，可切到「页面」看缩略图。'
            : '原页渲染，点击缩略图跳到对应源页。')
        : mode === 'image'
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
  padding: 0 14px; font-size: var(--reader-ui-fs, 13px); letter-spacing: 0.6px; color: var(--text-muted);
  border-bottom: 1px solid var(--border);
}
.toc-close {
  border: 0; background: transparent; color: var(--text-muted);
  font-size: 15px; line-height: 1; cursor: pointer; padding: 0 4px;
}
.toc-close:hover { color: var(--accent); }
.toc-tabs {
  flex: 0 0 auto; display: flex; gap: 2px; padding: 8px 10px 4px;
  border-bottom: 1px solid var(--border);
}
.toc-tabs button {
  flex: 1; border: 0; border-bottom: 1px solid transparent; background: transparent;
  padding: 5px 6px; color: var(--text-muted); font-size: var(--reader-ui-fs, 13px); letter-spacing: 0.08em;
  cursor: pointer;
}
.toc-tabs button:hover { color: var(--text-main); }
.toc-tabs button.on { color: var(--accent); border-bottom-color: var(--accent); }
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
.toc-num { flex: 0 0 19px; font-size: var(--reader-ui-fs, 13px); opacity: 0.65; font-variant-numeric: tabular-nums; }
.toc-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toc-page {
  flex: 0 0 auto; font-family: var(--app-mono); font-size: var(--reader-ui-fs, 13px);
  color: var(--text-muted); font-variant-numeric: tabular-nums; opacity: 0.8;
}
.toc-item.active .toc-page { color: var(--accent); }
.toc-empty { padding: 18px 8px; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); text-align: center; }
.toc-note {
  flex: 0 0 auto; padding: 9px 12px; font-size: var(--reader-ui-fs, 13px); line-height: 1.6;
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
.page-thumb .cap { font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); }
.page-thumb.active .cap { color: var(--accent); }
</style>
