<script setup>
import { ref } from 'vue';

const props = defineProps({
  categories: { type: Array, required: true },
  activeId: { type: [Number, String], default: 1 },
  collapsed: { type: Boolean, default: false },
  discoverActive: { type: Boolean, default: false },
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
function pad(n) { return String(n).padStart(2, '0'); }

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
      <span class="brand-mark" aria-hidden="true">阅<i></i></span>
      <span v-if="!collapsed" class="brand-text">
        <strong>书斋</strong>
        <small>READING / ARCHIVE</small>
      </span>
      <button
        class="collapse-btn"
        :title="collapsed ? '展开导航' : '收缩导航'"
        :aria-label="collapsed ? '展开导航' : '收缩导航'"
        @click="emit('toggle')"
      >{{ collapsed ? '»' : '«' }}</button>
    </div>

    <div v-if="!collapsed" class="side-meta" aria-hidden="true">
      <span class="app-label">00 / INDEX</span>
      <span class="app-dots"></span>
      <span class="meta-num">{{ pad(categories.length) }}</span>
    </div>

    <nav class="cat-list">
      <button
        class="cat-item discover-item"
        :class="{ active: discoverActive, 'icon-mode': collapsed }"
        title="发现（3D 书架）"
        @click="emit('home')"
      >
        <span v-if="!collapsed" class="cat-no">00</span>
        <span v-if="!collapsed" class="cat-name">发现</span>
        <span v-else class="cat-icon-wrap">
          <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" />
            <path d="M15.5 8.5l-2 5-5 2 2-5z" />
          </svg>
          <span class="cat-popover">发现</span>
        </span>
      </button>
      <button
        v-for="(cat, i) in categories"
        :key="cat.id"
        class="cat-item"
        :class="{ active: cat.id === activeId && !discoverActive, 'icon-mode': collapsed }"
        :title="cat.name"
        @click="emit('select', cat.id)"
      >
        <span v-if="!collapsed" class="cat-no">{{ pad(i + 1) }}</span>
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
      <template v-if="showAdd">
        <input v-model="newName" placeholder="分类名" aria-label="新分类名称" @keyup.enter="add" />
        <button @click="add">确定</button>
      </template>
      <button v-else class="add-btn" @click="showAdd = true">
        <span aria-hidden="true">＋</span> 新建分类
      </button>
    </div>

    <div v-else class="collapsed-foot" title="展开后可新建分类">+</div>
  </aside>
</template>

<style scoped>
.side {
  width: var(--app-nav-w, 232px);
  flex: 0 0 var(--app-nav-w, 232px);
  background: var(--app-bg);
  border-right: 1px solid var(--app-line);
  display: flex;
  flex-direction: column;
  transition: width 0.24s var(--app-ease), flex-basis 0.24s var(--app-ease);
  overflow: hidden;
  color: var(--app-ink);
  font-family: var(--app-sans);
}
.side.collapsed {
  width: var(--app-nav-w-collapsed, 68px);
  flex-basis: var(--app-nav-w-collapsed, 68px);
}

/* 品牌 */
.side-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 14px 14px;
  min-height: 66px;
  border-bottom: 1px solid var(--app-line);
}
.side.collapsed .side-head {
  flex-direction: column;
  gap: 9px;
  padding: 14px 8px 10px;
}
.brand-mark {
  position: relative;
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--app-ink);
  color: var(--app-panel);
  font-family: var(--app-serif);
  font-size: 16px;
  font-weight: 600;
  line-height: 1;
  border-radius: 1px;
}
.brand-mark i {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 8px;
  height: 8px;
  background: var(--app-accent);
}
.brand-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.brand-text strong {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--app-ink);
  white-space: nowrap;
}
.brand-text small {
  font-family: var(--app-mono);
  font-size: 7.5px;
  letter-spacing: 0.16em;
  color: var(--app-dim);
  white-space: nowrap;
}
.collapse-btn {
  margin-left: auto;
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: transparent;
  color: var(--app-dim);
  font-size: 11px;
  cursor: pointer;
  transition: color 0.18s, border-color 0.18s;
}
.side.collapsed .collapse-btn { margin-left: 0; }
.collapse-btn:hover { color: var(--app-ink); border-color: var(--app-line-strong); }

.side-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px 8px;
}
.side-meta .app-label { font-size: 8.5px; }
.meta-num {
  font-family: var(--app-mono);
  font-size: 8.5px;
  color: var(--app-dim);
  letter-spacing: 0.08em;
}

/* 分类列表 */
.cat-list {
  flex: 1;
  padding: 6px 10px;
  overflow-y: auto;
  overflow-x: visible;
}
.cat-item {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 9px;
  margin-bottom: 2px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  cursor: pointer;
  font-size: 13px;
  text-align: left;
  transition: background 0.16s, color 0.16s, border-color 0.16s;
}
.cat-item:hover { background: var(--app-panel); border-color: var(--app-line); color: var(--app-ink); }
.cat-item.active {
  background: var(--app-panel);
  border-color: var(--app-line-strong);
  color: var(--app-ink);
}
.cat-item.active::before {
  content: "";
  position: absolute;
  left: -1px;
  top: 6px;
  bottom: 6px;
  width: 2px;
  background: var(--app-accent);
}
.cat-no {
  font-family: var(--app-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--app-dim);
  flex: 0 0 16px;
}
.cat-item.active .cat-no { color: var(--app-accent-strong); }
.cat-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.discover-item {
  margin-bottom: 7px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--app-line);
  border-radius: 2px 2px 0 0;
  font-weight: 600;
}
.discover-item.active { border-bottom-color: var(--app-line); }
.cat-move {
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.16s;
}
.cat-item:hover .cat-move { opacity: 1; }
.cat-move i {
  font-style: normal;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  color: var(--app-dim);
  font-size: 9px;
}
.cat-move i:hover { color: var(--app-ink); border-color: var(--app-line-strong); }

/* 新建分类 */
.side-add {
  padding: 10px 12px 12px;
  border-top: 1px solid var(--app-line);
  display: flex;
  gap: 6px;
}
.side-add input {
  min-width: 0;
  flex: 1;
  background: var(--app-panel);
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  padding: 6px 8px;
  color: var(--app-ink);
  font-size: 12px;
  outline: none;
}
.side-add input:focus { border-color: var(--app-accent-strong); }
.side-add button {
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-muted);
  border-radius: 2px;
  padding: 5px 8px;
  font-size: 11px;
  cursor: pointer;
}
.side-add button:hover { color: var(--app-ink); border-color: var(--app-line-strong); }
.add-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px !important;
  font-family: var(--app-mono);
  font-size: 9.5px !important;
  letter-spacing: 0.1em;
  border-style: dashed !important;
}

/* 折叠态 */
.cat-item.icon-mode { justify-content: center; padding: 10px 0; gap: 0; }
.cat-item.icon-mode.active::before { top: 4px; bottom: 4px; }
.cat-icon-wrap { position: relative; display: flex; align-items: center; justify-content: center; }
.cat-icon {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 0.18s var(--app-ease);
}
.cat-item:hover .cat-icon { transform: scale(1.12); }
.cat-popover {
  position: absolute;
  left: 40px;
  top: 50%;
  transform: translateY(-50%) translateX(-4px);
  background: var(--app-panel);
  color: var(--app-ink);
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  padding: 6px 11px;
  font-size: 11px;
  white-space: nowrap;
  box-shadow: var(--app-shadow);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s, transform 0.15s;
  z-index: 30;
}
.cat-item:hover .cat-popover { opacity: 1; transform: translateY(-50%) translateX(0); }
.collapsed-foot {
  text-align: center;
  padding: 10px;
  border-top: 1px solid var(--app-line);
  color: var(--app-dim);
  font-size: 16px;
  cursor: default;
}
</style>
