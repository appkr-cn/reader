<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue';
import NavManager from './NavManager.vue';

// 版本号与阶段由 vite.config.js 从根 package.json 注入，避免多处硬编码
const APP_VERSION = __APP_VERSION__;
const APP_STAGE = __APP_STAGE__;

const props = defineProps({
  categories: { type: Array, required: true },
  books: { type: Array, default: () => [] },
  activeId: { type: [Number, String], default: 1 },
  collapsed: { type: Boolean, default: false },
  discoverActive: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'home', 'toggle', 'add', 'reorder', 'rename', 'remove']);

// 导航管理：左下角「新建分类」旁打开集中管理浮层，复用分类行的同一批事件
const managerOpen = ref(false);

const newName = ref('');
const showAdd = ref(false);
const addInput = ref(null);

// 分类行内操作：⋯ 展开操作条，重命名走行内输入
const openOpsId = ref(null);
const editingId = ref(null);
const editName = ref('');
const editInput = ref(null);

// 折叠态提示：挂到 body，避免被侧栏 overflow 裁剪
const tip = ref(null);
const tipStyle = computed(() => (tip.value ? { left: `${tip.value.x}px`, top: `${tip.value.y}px` } : null));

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

function showTip(event, label) {
  if (!props.collapsed) return;
  const rect = event.currentTarget.getBoundingClientRect();
  const side = event.currentTarget.closest('.side')?.getBoundingClientRect();
  tip.value = { label, x: (side ? side.right : rect.right) + 12, y: rect.top + rect.height / 2 };
}
function hideTip() { tip.value = null; }

function toggleOps(id) {
  editingId.value = null;
  openOpsId.value = openOpsId.value === id ? null : id;
}
function closeOps() { openOpsId.value = null; }

function startRename(cat) {
  openOpsId.value = null;
  editingId.value = cat.id;
  editName.value = cat.name;
  nextTick(() => {
    editInput.value?.focus();
    editInput.value?.select();
  });
}
function bindEdit(el) { if (el) editInput.value = el; }

function commitRename() {
  const id = editingId.value;
  if (id == null) return;
  const next = editName.value.trim();
  const old = props.categories.find(c => c.id === id)?.name;
  editingId.value = null;
  if (!next || next === old) return;
  emit('rename', { id, name: next });
}
function cancelRename() { editingId.value = null; }

function askRemove(cat) {
  openOpsId.value = null;
  emit('remove', cat);
}

// 折叠态点「＋」：展开侧栏并直接进入新建输入
function addFromCollapsed() {
  hideTip();
  emit('toggle');
  showAdd.value = true;
  nextTick(() => addInput.value?.focus());
}

onMounted(() => document.addEventListener('click', closeOps));
onBeforeUnmount(() => document.removeEventListener('click', closeOps));
</script>

<template>
  <aside class="side" :class="{ collapsed }">
    <div class="side-head">
      <button
        class="brand-home"
        type="button"
        title="回到发现主页"
        aria-label="回到发现主页"
        @click="emit('home')"
      >
        <span class="brand-mark" aria-hidden="true">阅<i></i></span>
        <span v-if="!collapsed" class="brand-text">
          <strong>书斋</strong>
          <small>READING / ARCHIVE</small>
        </span>
      </button>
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
        :title="collapsed ? undefined : '发现（3D 书架）'"
        @click="openOpsId = null; emit('home')"
        @mouseenter="showTip($event, '发现')"
        @mouseleave="hideTip"
      >
        <span v-if="!collapsed" class="cat-no">00</span>
        <span v-if="!collapsed" class="cat-name">发现</span>
        <span v-else class="cat-icon-wrap">
          <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" />
            <path d="M15.5 8.5l-2 5-5 2 2-5z" />
          </svg>
        </span>
      </button>

      <template v-for="(cat, i) in categories" :key="cat.id">
        <!-- 重命名：整行换成输入框，避免嵌套交互元素 -->
        <div v-if="editingId === cat.id" class="cat-edit">
          <input
            :ref="bindEdit"
            v-model="editName"
            maxlength="24"
            aria-label="分类名称"
            @keyup.enter="commitRename"
            @keyup.esc="cancelRename"
            @blur="commitRename"
          />
          <button class="cat-edit-save" @mousedown.prevent="commitRename">保存</button>
        </div>

        <button
          v-else
          class="cat-item"
          :class="{ active: cat.id === activeId && !discoverActive, 'icon-mode': collapsed, 'ops-open': openOpsId === cat.id }"
          :title="collapsed ? undefined : cat.name"
          @click="openOpsId = null; emit('select', cat.id)"
          @mouseenter="showTip($event, cat.name)"
          @mouseleave="hideTip"
        >
          <span v-if="!collapsed" class="cat-no">{{ pad(i + 1) }}</span>
          <span v-if="!collapsed" class="cat-name">{{ cat.name }}</span>
          <span v-else class="cat-icon-wrap">
            <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path :d="iconPath(i)" />
            </svg>
          </span>
          <span
            v-if="!collapsed && cat.id !== 1"
            class="cat-more"
            role="button"
            tabindex="-1"
            :aria-expanded="openOpsId === cat.id"
            title="分类操作"
            @click.stop="toggleOps(cat.id)"
          >⋯</span>
        </button>

        <!-- 操作条：列表内展开，不走浮层，避免被滚动容器裁剪 -->
        <div v-if="!collapsed && openOpsId === cat.id" class="cat-ops" @click.stop>
          <button class="wide" @click="startRename(cat)">重命名</button>
          <button class="wide danger" @click="askRemove(cat)">删除</button>
          <span class="ops-sep" aria-hidden="true"></span>
          <button class="sq" :disabled="i === 0" title="上移" aria-label="上移" @click="move(i, -1)">↑</button>
          <button class="sq" :disabled="i === categories.length - 1" title="下移" aria-label="下移" @click="move(i, 1)">↓</button>
        </div>
      </template>

      <!-- 折叠态的新建 / 管理入口：与图标同排，无分隔线 -->
      <button
        v-if="collapsed"
        class="cat-item icon-mode add-icon"
        aria-label="新建分类"
        @click="addFromCollapsed"
        @mouseenter="showTip($event, '新建分类')"
        @mouseleave="hideTip"
      >
        <span class="cat-icon-wrap">
          <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </span>
      </button>
      <button
        v-if="collapsed"
        class="cat-item icon-mode add-icon"
        aria-label="导航管理"
        @click="managerOpen = true"
        @mouseenter="showTip($event, '导航管理')"
        @mouseleave="hideTip"
      >
        <span class="cat-icon-wrap">
          <svg class="cat-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
            <circle cx="9" cy="6" r="2" />
            <circle cx="15" cy="12" r="2" />
            <circle cx="8" cy="18" r="2" />
          </svg>
        </span>
      </button>
    </nav>

    <div v-if="!collapsed" class="side-add">
      <template v-if="showAdd">
        <input
          ref="addInput"
          v-model="newName"
          maxlength="24"
          placeholder="分类名"
          aria-label="新分类名称"
          @keyup.enter="add"
          @keyup.esc="showAdd = false"
        />
        <button @click="add">确定</button>
      </template>
      <template v-else>
        <button class="add-btn" @click="showAdd = true">
          <span aria-hidden="true">＋</span> 新建分类
        </button>
        <button
          class="manage-btn"
          :class="{ on: managerOpen }"
          aria-label="导航管理"
          title="导航管理：集中重命名 / 排序 / 删除已有分类"
          @click="managerOpen = true"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
            <circle cx="9" cy="6" r="2" />
            <circle cx="15" cy="12" r="2" />
            <circle cx="8" cy="18" r="2" />
          </svg>
          <span>管理</span>
        </button>
      </template>
    </div>

    <div v-if="!collapsed" class="side-version" :title="'书斋 ' + APP_VERSION">
      <span class="ver-stage">{{ APP_STAGE }}</span>
      <span class="ver-num">v{{ APP_VERSION }}</span>
    </div>
  </aside>

  <!-- 导航管理浮层：Teleport 到 body，避免被侧栏 overflow 裁剪（折叠态同理） -->
  <Teleport to="body">
    <NavManager
      v-if="managerOpen"
      :categories="categories"
      :books="books"
      @close="managerOpen = false"
      @add="(name) => emit('add', name)"
      @rename="(payload) => emit('rename', payload)"
      @remove="(cat) => emit('remove', cat)"
      @reorder="(ids) => emit('reorder', ids)"
    />
  </Teleport>

  <!-- 折叠态提示：teleport 到 body，z-index 独立，不被侧栏裁剪 -->
  <Teleport to="body">
    <div v-if="tip" class="nav-tip" :style="tipStyle">{{ tip.label }}</div>
  </Teleport>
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
/* 左上角品牌：点击回到发现主页 */
.brand-home {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.side.collapsed .brand-home { gap: 0; }
.brand-home:hover .brand-mark { box-shadow: inset 0 0 0 2px var(--app-accent); }
.brand-home:focus-visible { outline: 2px solid var(--app-accent-strong); outline-offset: 3px; }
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
  font-size: var(--app-fs-micro);
  letter-spacing: 0.02em;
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
  font-size: var(--app-fs-note);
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
.side-meta .app-label { font-size: var(--app-fs-micro); }
.meta-num {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
  letter-spacing: 0.08em;
}

/* 分类列表 */
.cat-list {
  flex: 1;
  padding: 6px 10px;
  overflow-y: auto;
  overflow-x: hidden;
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
.cat-item.ops-open { background: var(--app-panel); border-color: var(--app-line-strong); color: var(--app-ink); }
.cat-no {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.06em;
  color: var(--app-dim);
  flex: 0 0 20px;
}
.cat-item.active .cat-no { color: var(--app-accent-strong); }
.cat-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.discover-item {
  margin-bottom: 7px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--app-line);
  border-radius: 2px 2px 0 0;
  font-weight: 600;
}
.discover-item.active { border-bottom-color: var(--app-line); }

/* 行内「⋯」：hover 或展开时才显形 */
.cat-more {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 2px;
  color: var(--app-dim);
  font-size: 13px;
  line-height: 1;
  opacity: 0;
  transition: opacity 0.16s, color 0.16s, background 0.16s;
}
.cat-item:hover .cat-more,
.cat-item.ops-open .cat-more,
.cat-more:focus-visible { opacity: 1; }
.cat-more:hover { color: var(--app-ink); background: var(--app-bg-2); }

/* 操作条 */
.cat-ops {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: -1px 0 4px;
  padding: 5px 4px 5px 16px;
  animation: ops-in 0.16s var(--app-ease);
}
.ops-sep {
  flex: 0 0 auto;
  width: 1px;
  height: 14px;
  background: var(--app-line);
  margin: 0 2px;
}
@keyframes ops-in {
  from { opacity: 0; transform: translateY(-3px); }
  to { opacity: 1; transform: translateY(0); }
}
.cat-ops button {
  padding: 5px 6px;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.04em;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.16s, border-color 0.16s, background 0.16s;
}
.cat-ops button.wide { flex: 1 1 auto; }
.cat-ops button.sq { flex: 0 0 22px; padding: 5px 0; font-size: var(--app-fs-micro); }
.cat-ops button:hover:not(:disabled) {
  color: var(--app-ink);
  border-color: var(--app-line-strong);
  background: var(--app-panel);
}
.cat-ops button:disabled { opacity: 0.34; cursor: not-allowed; }
.cat-ops button.danger:hover:not(:disabled) { color: #c0392b; border-color: currentColor; }
html[data-ui="dark"] .cat-ops button.danger:hover:not(:disabled) { color: #ff7a68; }

/* 重命名输入行 */
.cat-edit {
  display: flex;
  gap: 4px;
  align-items: center;
  margin-bottom: 4px;
  padding: 3px 3px 3px 4px;
  border: 1px solid var(--app-accent-line);
  border-radius: 2px;
  background: var(--app-panel);
}
.cat-edit input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: 13px;
  padding: 4px 2px;
  outline: none;
}
.cat-edit-save {
  flex: 0 0 auto;
  padding: 4px 7px;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  cursor: pointer;
}
.cat-edit-save:hover { color: var(--app-ink); border-color: var(--app-line-strong); }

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
  font-size: var(--app-fs-note);
  outline: none;
}
.side-add input:focus { border-color: var(--app-accent-strong); }
.side-add button {
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-muted);
  border-radius: 2px;
  padding: 5px 8px;
  font-size: var(--app-fs-note);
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
  font-size: var(--app-fs-micro) !important;
  letter-spacing: 0.1em;
  border-style: dashed !important;
}
/* 导航管理：与「新建分类」并排，同高同视觉重量，实线边框区分于虚线新增 */
.manage-btn {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 8px 9px !important;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro) !important;
  letter-spacing: 0.08em;
  color: var(--app-muted);
  white-space: nowrap;
}
.manage-btn svg {
  width: 13px;
  height: 13px;
  fill: var(--app-panel);
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
}
.manage-btn:hover,
.manage-btn.on {
  color: var(--app-ink);
  border-color: var(--app-ink) !important;
}

/* 版本徽标：阶段 + 语义化版本号，折叠态隐藏 */
.side-version {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 14px 12px;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.04em;
  color: var(--app-dim);
  white-space: nowrap;
}
.ver-stage {
  padding: 2px 5px;
  background: var(--app-accent-soft);
  color: var(--app-accent-strong);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
}
.ver-num { overflow: hidden; text-overflow: ellipsis; }

/* 折叠态：纯图标，无分隔线 */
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
.add-icon { color: var(--app-dim); }
.add-icon:hover { color: var(--app-ink); }

/* 折叠态浮层：fixed 定位在 body 下，超出侧栏也不裁剪 */
.nav-tip {
  position: fixed;
  z-index: 9999;
  transform: translateY(-50%);
  padding: 6px 10px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-panel);
  color: var(--app-ink);
  box-shadow: var(--app-shadow);
  font-family: var(--app-mono);
  font-size: var(--app-fs-note);
  letter-spacing: 0.04em;
  white-space: nowrap;
  pointer-events: none;
  animation: tip-in 0.12s var(--app-ease);
}
@keyframes tip-in {
  from { opacity: 0; transform: translateY(-50%) translateX(-4px); }
  to { opacity: 1; transform: translateY(-50%) translateX(0); }
}
</style>
