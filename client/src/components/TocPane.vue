<script setup>
import { ref, watch, nextTick } from 'vue';

const props = defineProps({
  toc: { type: Array, default: () => [] },
  activeIndex: { type: Number, default: 0 },
});
const emit = defineEmits(['select']);
const listRef = ref(null);
const open = ref(false);
let closeTimer = null;

function select(index) {
  emit('select', index);
  open.value = false;
}
function enter() {
  clearTimeout(closeTimer);
  open.value = true;
}
function leave() {
  closeTimer = setTimeout(() => { open.value = false; }, 180);
}

// 当前章变化时高亮对应目录项并滚到可视区
watch(() => props.activeIndex, async () => {
  await nextTick();
  const list = listRef.value;
  if (!list) return;
  // 找 chapterIndex 等于当前章的最后一项（目录项可能多对一）
  const items = Array.from(list.querySelectorAll('.toc-item'));
  let target = null;
  for (const el of items) {
    if (Number(el.dataset.chapter) === props.activeIndex) target = el;
  }
  if (!target) return;
  const top = target.offsetTop - list.offsetTop;
  if (top < list.scrollTop || top + target.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = Math.max(0, top - list.clientHeight / 2);
  }
}, { immediate: true });
</script>

<template>
  <aside class="toc-wrap" @mouseenter="enter" @mouseleave="leave">
    <div class="toc-rail" :class="{ open }">
      <span class="rail-word">目录</span>
      <span class="rail-progress">{{ activeIndex + 1 }}</span>
      <span class="rail-arrow">›</span>
    </div>
    <div class="toc-fly" :class="{ show: open }">
      <div class="toc-head">
        <span class="toc-title">目录</span>
        <span class="toc-meta">{{ toc.length }} 项 · 来自原书目录</span>
      </div>
      <div ref="listRef" class="toc-list">
        <button v-for="(t, i) in toc" :key="i"
          class="toc-item" :class="{ active: t.chapterIndex === activeIndex }"
          :data-chapter="t.chapterIndex" :title="t.label"
          @click="select(t.chapterIndex)">
          <span class="toc-num">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="toc-name">{{ t.label }}</span>
        </button>
        <div v-if="!toc.length" class="toc-empty">本书无可提取的目录结构</div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.toc-wrap {
  position: relative; width: 30px; flex: 0 0 30px; min-height: 0;
  z-index: 6;
}
.toc-rail {
  width: 100%; height: 100%; border-right: 1px solid var(--border);
  background: var(--bg-panel); color: var(--accent);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 12px; cursor: pointer; font-size: 12px;
}
.toc-rail.open { background: var(--accent-soft); }
.rail-word { writing-mode: vertical-rl; letter-spacing: 3px; font-size: 13px; }
.rail-progress { writing-mode: vertical-rl; font-size: 11px; color: var(--text-muted); }
.rail-arrow { font-size: 14px; color: var(--text-muted); }
.toc-fly {
  position: absolute; left: 29px; top: 0; bottom: 0; width: 248px;
  background: var(--bg-paper); border: 1px solid var(--border); border-radius: 0 8px 8px 0;
  box-shadow: 4px 4px 18px var(--bg-paper-shadow);
  display: flex; flex-direction: column; min-height: 0;
  opacity: 0; visibility: hidden; transform: translateX(-8px);
  transition: opacity 0.15s, transform 0.15s, visibility 0.15s;
}
.toc-fly.show { opacity: 1; visibility: visible; transform: translateX(0); }
.toc-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 12px 12px 10px; border-bottom: 1px solid var(--border); gap: 6px;
}
.toc-title { font-size: 13px; font-weight: 500; color: var(--text-main); }
.toc-meta { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.toc-list { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 6px 12px; }
.toc-item {
  display: flex; align-items: baseline; gap: 8px; width: 100%;
  border: 0; border-left: 2px solid transparent; background: transparent;
  color: var(--text-muted); border-radius: 4px; padding: 6px 7px;
  font-size: 12px; text-align: left; cursor: pointer; line-height: 1.5;
}
.toc-item:hover { background: var(--bg-paper-edge); color: var(--text-main); }
.toc-item.active {
  background: var(--accent-soft); color: var(--accent);
  border-left-color: var(--accent); font-weight: 500;
}
.toc-num { flex: 0 0 20px; font-size: 11px; opacity: 0.7; font-variant-numeric: tabular-nums; }
.toc-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toc-empty { padding: 16px 8px; font-size: 12px; color: var(--text-muted); text-align: center; }
</style>
