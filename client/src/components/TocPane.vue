<script setup>
import { ref, watch, nextTick } from 'vue';

const props = defineProps({
  chapters: { type: Array, default: () => [] },
  activeIndex: { type: Number, default: 0 },
  collapsed: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'toggle']);
const listRef = ref(null);

function select(index) {
  emit('select', index);
}

// 当前章变化时把目录项滚到可视区
watch(() => props.activeIndex, async () => {
  await nextTick();
  const el = listRef.value?.querySelector('.toc-item.active');
  if (el && listRef.value) {
    const top = el.offsetTop - listRef.value.offsetTop;
    if (top < listRef.value.scrollTop || top + el.offsetHeight > listRef.value.scrollTop + listRef.value.clientHeight) {
      listRef.value.scrollTop = Math.max(0, top - listRef.value.clientHeight / 2);
    }
  }
}, { immediate: true });
</script>

<template>
  <aside class="toc" :class="{ collapsed }">
    <template v-if="!collapsed">
      <div class="toc-head">
        <span class="toc-title">目录</span>
        <span class="toc-meta">{{ chapters.length }} 节 · <button class="fold" @click="emit('toggle')" title="收起目录">‹</button></span>
      </div>
      <div ref="listRef" class="toc-list">
        <button v-for="(c, i) in chapters" :key="i"
          class="toc-item" :class="{ active: i === activeIndex }"
          :title="c.title" @click="select(i)">
          <span class="toc-num">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="toc-name">{{ c.title }}</span>
        </button>
        <div v-if="!chapters.length" class="toc-empty">导入书籍后生成目录</div>
      </div>
    </template>
    <button v-else class="toc-rail" @click="emit('toggle')" title="展开目录">
      <span class="rail-word">目录</span>
      <span class="rail-progress">{{ activeIndex + 1 }}/{{ chapters.length }}</span>
      <span class="rail-arrow">›</span>
    </button>
  </aside>
</template>

<style scoped>
.toc {
  width: 196px; flex: 0 0 196px; border-right: 1px solid var(--border);
  background: var(--bg-panel); display: flex; flex-direction: column; min-height: 0;
  transition: width 0.2s, flex-basis 0.2s;
}
.toc.collapsed { width: 34px; flex-basis: 34px; }
.toc-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 14px 12px 10px; border-bottom: 1px solid var(--border); gap: 6px;
}
.toc-title { font-size: 13px; font-weight: 500; color: var(--text-main); }
.toc-meta { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
.fold {
  border: 0; background: transparent; color: var(--text-muted);
  cursor: pointer; font-size: 15px; padding: 0 2px; line-height: 1;
}
.fold:hover { color: var(--accent); }
.toc-list { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 6px 12px; }
.toc-item {
  display: flex; align-items: center; gap: 8px; width: 100%;
  border: 0; border-left: 2px solid transparent; background: transparent;
  color: var(--text-muted); border-radius: 4px; padding: 6px 7px;
  font-size: 12px; text-align: left; cursor: pointer; line-height: 1.4;
}
.toc-item:hover { background: var(--bg-paper-edge); color: var(--text-main); }
.toc-item.active {
  background: var(--accent-soft); color: var(--accent);
  border-left-color: var(--accent); font-weight: 500;
}
.toc-num { flex: 0 0 20px; font-size: 11px; opacity: 0.75; font-variant-numeric: tabular-nums; }
.toc-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toc-empty { padding: 16px 8px; font-size: 12px; color: var(--text-muted); text-align: center; }
.toc-rail {
  flex: 1; width: 100%; border: 0; background: transparent; color: var(--accent);
  cursor: pointer; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 12px; padding: 0; font-size: 12px;
}
.toc-rail:hover { background: var(--accent-soft); }
.rail-word { writing-mode: vertical-rl; letter-spacing: 3px; font-size: 13px; }
.rail-progress { writing-mode: vertical-rl; font-size: 11px; color: var(--text-muted); }
.rail-arrow { font-size: 14px; color: var(--text-muted); }
</style>
