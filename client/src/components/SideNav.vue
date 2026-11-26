<script setup>
import { ref } from 'vue';

const props = defineProps({
  categories: { type: Array, required: true },
  activeId: { type: [Number, String], default: 1 },
  collapsed: { type: Boolean, default: false },
  homeActive: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'home', 'toggle', 'add', 'reorder']);

const newName = ref('');
const showAdd = ref(false);

const ICONS = [
  'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z M13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13z',
  'M12 3l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.1l5.8-.8z',
  'M5 6h14M5 12h14M5 18h9',
  'M4 5h13a3 3 0 0 1 3 3v11H7a3 3 0 0 1-3-3z M8 9h7M8 13h5',
  'M12 3l3 6 6 .9-4.5 4.3 1.1 6-5.6-3-5.6 3 1.1-6L3 9.9l6-.9z',
];

function iconPath(i) { return ICONS[i % ICONS.length]; }

function add() {
  const name = newName.value.trim();
  if (!name) return;
  emit('add', name);
  newName.value = '';
  showAdd.value = false;
}

function move(index, delta) {
  const ids = props.categories.map(c => c.id);
  const target = index + delta;
  if (target < 0 || target >= ids.length) return;
  [ids[index], ids[target]] = [ids[target], ids[index]];
  emit('reorder', ids);
}
</script>

<template>
  <aside class="side" :class="{ collapsed }">
    <div class="side-head">
      <span v-if="!collapsed" class="side-title">书单分类</span>
      <button
        class="collapse-btn"
        :title="collapsed ? '展开导航' : '收缩导航'"
        @click="emit('toggle')"
      >{{ collapsed ? '»' : '«' }}</button>
    </div>

    <nav class="cat-list">
      <button
        class="cat-item home-item"
        :class="{ active: homeActive, 'icon-mode': collapsed }"
        title="初始页"
        @click="emit('home')"
      >
        <span v-if="!collapsed" class="cat-name">⌂ 初始页</span>
        <span v-else class="cat-icon-wrap">
          <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />
          </svg>
          <span class="cat-popover">初始页</span>
        </span>
      </button>
      <button
        v-for="(cat, i) in categories"
        :key="cat.id"
        class="cat-item"
        :class="{ active: cat.id === activeId, 'icon-mode': collapsed }"
        :title="cat.name"
        @click="emit('select', cat.id)"
      >
        <span v-if="!collapsed" class="cat-name">{{ cat.name }}</span>
        <span v-else class="cat-icon-wrap">
          <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path :d="iconPath(i)" />
          </svg>
          <span class="cat-popover">{{ cat.name }}</span>
        </span>
        <span v-if="!collapsed" class="cat-move">
          <i @click.stop="move(i, -1)" title="上移">↑</i>
          <i @click.stop="move(i, 1)" title="下移">↓</i>
        </span>
      </button>
    </nav>

    <div v-if="!collapsed" class="side-add">
      <input v-if="showAdd" v-model="newName" placeholder="分类名" @keyup.enter="add" />
      <button v-if="showAdd" @click="add">确定</button>
      <button v-else @click="showAdd = true">+ 新建分类</button>
    </div>

    <div v-else class="collapsed-foot" title="展开后可新建分类">+</div>
  </aside>
</template>

<style scoped>
.side {
  width: 210px;
  flex: 0 0 210px;
  background: var(--bg-panel);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  transition: width 0.2s, flex-basis 0.2s;
  overflow: hidden;
}
.side.collapsed { width: 64px; flex-basis: 64px; }
.side-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 18px 14px 12px; border-bottom: 1px solid var(--border); min-height: 58px;
}
.side.collapsed .side-head { justify-content: center; padding: 18px 8px 12px; }
.side-title { font-size: 14px; color: var(--text-muted); letter-spacing: 1px; }
.collapse-btn, .cat-move i, .side-add button {
  background: transparent; border: 1px solid var(--border); color: var(--text-muted);
  border-radius: 4px; cursor: pointer; font-size: 12px; padding: 2px 7px;
}
.collapse-btn:hover, .cat-move i:hover, .side-add button:hover { color: var(--accent); border-color: var(--accent); }
.cat-list { flex: 1; padding: 10px 8px; overflow-y: auto; overflow-x: visible; }
.cat-item {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  gap: 6px; padding: 10px 10px; margin-bottom: 4px; border: 0; border-radius: 6px;
  background: transparent; color: var(--text-muted); cursor: pointer; font-size: 14px; text-align: left;
  position: relative;
}
.cat-item:hover { background: var(--bg-paper-edge); }
.cat-item.active { background: var(--accent-soft); color: var(--accent); }
.home-item { border-bottom: 1px solid var(--border); border-radius: 6px 6px 0 0; margin-bottom: 8px; font-weight: 500; }
.cat-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cat-move { display: flex; gap: 4px; }
.cat-move i { font-style: normal; padding: 0 4px; }
.side-add { padding: 12px; border-top: 1px solid var(--border); display: flex; gap: 6px; }
.side-add input {
  min-width: 0; flex: 1; background: var(--bg-paper); border: 1px solid var(--border);
  border-radius: 4px; padding: 5px 7px; color: var(--text-main); font-size: 13px;
}

.cat-item.icon-mode { justify-content: center; padding: 10px 0; }
.cat-icon-wrap { position: relative; display: flex; align-items: center; justify-content: center; }
.cat-icon {
  width: 26px; height: 26px; fill: none; stroke: currentColor; stroke-width: 1.6;
  stroke-linecap: round; stroke-linejoin: round; transition: transform 0.18s;
}
.cat-item:hover .cat-icon { transform: scale(1.28); }
.cat-popover {
  position: absolute; left: 44px; top: 50%; transform: translateY(-50%) scale(0.96);
  background: var(--bg-paper); color: var(--text-main); border: 1px solid var(--border);
  border-radius: 6px; padding: 6px 12px; font-size: 12px; white-space: nowrap;
  box-shadow: 0 4px 14px var(--bg-paper-shadow);
  opacity: 0; pointer-events: none; transition: opacity 0.15s, transform 0.15s; z-index: 30;
}
.cat-item:hover .cat-popover { opacity: 1; transform: translateY(-50%) scale(1); }
.collapsed-foot {
  text-align: center; padding: 10px; border-top: 1px solid var(--border);
  color: var(--text-summary); font-size: 18px; cursor: default;
}
</style>
