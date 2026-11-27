<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import ArticleBody from './ArticleBody.vue';

const props = defineProps({
  section: { type: Object, default: null },
  title: { type: String, default: '' },
  page: { type: Number, default: 0 },
  flow: { type: String, default: 'paginated' },
  doublePage: { type: Boolean, default: false },
  settings: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['pages-change', 'measured']);

const viewportRef = ref(null);
const columnsRef = ref(null);
const pageWidth = ref(0);
const totalPages = ref(1);
let debounceTimer = null;

const GAP = 40;

// 分页测量：列宽 = 单页可视宽度；双页时每列半宽，翻页按 2 页步进
async function measure() {
  await nextTick();
  const view = viewportRef.value;
  const cols = columnsRef.value;
  if (props.flow !== 'paginated') {
    totalPages.value = 1;
    emit('pages-change', 1);
    emit('measured', 1);
    return;
  }
  if (!view || !cols) return;
  const W = view.clientWidth;
  if (!W) return;
  const gap = props.doublePage ? GAP : 0;
  const colW = props.doublePage ? Math.max(140, (W - gap) / 2) : W;
  cols.style.columnWidth = `${colW}px`;
  cols.style.columnGap = `${gap}px`;
  pageWidth.value = W;
  await nextTick();
  const total = Math.max(1, Math.round((cols.scrollWidth + gap) / (colW + gap)));
  if (total !== totalPages.value) {
    totalPages.value = total;
    emit('pages-change', total);
  }
  applyOffset();
  emit('measured', total);
}

function applyOffset() {
  const cols = columnsRef.value;
  if (!cols || props.flow !== 'paginated') return;
  const step = props.doublePage ? 2 : 1;
  const screen = Math.floor(props.page / step);
  cols.style.transform = `translateX(-${screen * pageWidth.value}px)`;
}

function scheduleMeasure() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(measure, 60);
}

watch(() => props.section, () => { totalPages.value = 1; scheduleMeasure(); });
watch(() => props.page, applyOffset);
watch(() => [props.flow, props.doublePage], scheduleMeasure);
watch(() => props.settings, scheduleMeasure, { deep: true });
watch(() => props.title, scheduleMeasure);

let ro;
onMounted(() => {
  measure();
  if (typeof ResizeObserver !== 'undefined' && viewportRef.value) {
    ro = new ResizeObserver(scheduleMeasure);
    ro.observe(viewportRef.value);
  }
  window.addEventListener('resize', scheduleMeasure);
});
onBeforeUnmount(() => {
  clearTimeout(debounceTimer);
  if (ro) ro.disconnect();
  window.removeEventListener('resize', scheduleMeasure);
});

defineExpose({ measure });
</script>

<template>
  <div class="surface-scroll" :class="`flow-${flow}`">
    <div class="paper-root">
      <div v-if="flow === 'paginated'" ref="viewportRef" class="page-viewport" :class="{ double: doublePage }">
        <div ref="columnsRef" class="page-columns">
          <ArticleBody :section="section" :title="title" @content-resize="scheduleMeasure" />
        </div>
      </div>
      <div v-else class="scroll-body">
        <ArticleBody :section="section" :title="title" @content-resize="scheduleMeasure" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.surface-scroll {
  flex: 1; min-height: 0; overflow: auto;
  display: flex; justify-content: center;
  padding: 0;
}
/* 纸张由舞台整幅铺底，这里只负责正文栏：去掉卡片边、投影与圆角，
   栏宽与左右留白交给父级 .sheet + --pad-x 控制 */
.paper-root {
  width: 100%; max-width: none;
  background: transparent; border: 0; border-radius: 0; box-shadow: none;
  padding: 0 var(--pad-x, 46px);
}
/* 分页：纸张固定为可视高度，内部视口裁剪，列整体位移翻页 */
.flow-paginated { overflow: hidden; }
.flow-paginated .paper-root { height: 100%; min-height: 0; overflow: hidden; }
.page-viewport { height: 100%; overflow: hidden; }
.page-columns {
  height: 100%; column-fill: auto; column-gap: 0;
  transform: translateX(0); transition: transform 0.28s ease;
}
/* 滚动：纸张按内容撑开，交给外层滚动 */
.flow-scrolled { overflow: auto; }
.flow-scrolled .paper-root { height: auto; padding-bottom: 56px; }
.scroll-body { height: auto; }
</style>
