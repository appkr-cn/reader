<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';

/**
 * 幻灯片舞台（PPTX）
 * ---------------------------------------------------------------------------
 * 导入时已经把每页渲染成 HTML（含 SVG）。这里只做三件事：
 *   1. 取 slides.json（宽度/高度/CSS/每页 HTML）；
 *   2. 把 CSS 注入一次（库的定位规则要求 .pptxjs 根容器，不能省）；
 *   3. 按可用区域等比缩放，永远不变形，一屏一页。
 *
 * 注意：v-html 的内容由服务端预渲染且经过库自身转义，前端不再二次处理。
 */
const props = defineProps({
  bookId: { type: String, required: true },
  page: { type: Number, default: 0 },
  slidesUrl: { type: String, default: '' },
});
const emit = defineEmits(['pages-change', 'loaded']);

const boxRef = ref(null);
const data = ref(null);
const error = ref('');
const scale = ref(1);
const STYLE_ID = 'pptxjs-runtime-css';

// 最多放大到 1.35 倍：小屏能看清，大屏不会把一页撑成两屏
const MAX_SCALE = 1.35;
const PAD = 26;

const current = computed(() => data.value?.slides?.[props.page] || null);

function injectCss(css) {
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = css || '';
}

function fit() {
  const el = boxRef.value;
  if (!el || !data.value) return;
  const w = el.clientWidth - PAD * 2;
  const h = el.clientHeight - PAD * 2;
  if (w <= 0 || h <= 0) return;
  const next = Math.min(w / data.value.width, h / data.value.height, MAX_SCALE);
  scale.value = Math.max(0.1, next);
}

async function load() {
  if (!props.bookId) return;
  error.value = '';
  try {
    const url = props.slidesUrl || `/api/books/${props.bookId}/asset/slides.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`幻灯片加载失败（${res.status}）`);
    const payload = await res.json();
    data.value = payload;
    emit('pages-change', payload.slides?.length || 1);
    injectCss(payload.css);
    emit('loaded');
    await nextTick();
    fit();
  } catch (e) {
    error.value = e.message || '幻灯片加载失败';
  }
}

watch(() => props.bookId, () => { data.value = null; load(); });
watch(() => props.page, () => nextTick(fit));

let ro = null;
onMounted(() => {
  load();
  if (typeof ResizeObserver !== 'undefined' && boxRef.value) {
    ro = new ResizeObserver(fit);
    ro.observe(boxRef.value);
  }
  window.addEventListener('resize', fit);
});
onBeforeUnmount(() => {
  if (ro) ro.disconnect();
  window.removeEventListener('resize', fit);
});

defineExpose({ fit });
</script>

<template>
  <div ref="boxRef" class="slide-pane">
    <p v-if="error" class="slide-error">{{ error }}</p>
    <div v-else-if="!data" class="slide-loading">正在加载幻灯片…</div>
    <div
      v-else
      class="slide-stage"
      :style="{ width: `${data.width * scale}px`, height: `${data.height * scale}px` }"
    >
      <div
        class="slide-inner"
        :style="{
          width: `${data.width}px`,
          height: `${data.height}px`,
          transform: `scale(${scale})`,
        }"
      >
        <div class="pptxjs" v-html="current?.html || ''"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.slide-pane {
  flex: 1; min-height: 0; min-width: 0;
  display: flex; align-items: center; justify-content: center;
  padding: 26px; overflow: hidden;
}
.slide-stage {
  position: relative;
  background: #fff;
  box-shadow: 0 10px 34px var(--bg-paper-shadow);
  border-radius: 2px;
  overflow: hidden;
}
.slide-inner {
  transform-origin: top left;
  overflow: hidden;
}
/* 幻灯片自带配色，不套阅读主题；只保证外层留白与容器一致 */
.slide-pane :deep(.pptxjs) { width: 100%; height: 100%; }
.slide-loading, .slide-error {
  font-size: 13px; color: var(--text-muted);
}
.slide-error { color: #c0392b; }
</style>
