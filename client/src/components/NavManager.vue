<script setup>
// 导航管理：由侧栏左下角「新建分类」旁的「管理」入口打开，集中一览并管理
// 已有导航分类（重命名 / 删除 / 上下移排序 / 新增），并显示各类藏书数。
// 与分类行的「⋯」行内操作条复用同一批事件，不重复实现业务逻辑。
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
  categories: { type: Array, required: true },
  books: { type: Array, default: () => [] },
});
const emit = defineEmits(['close', 'add', 'rename', 'remove', 'reorder']);

const newName = ref('');
const addInput = ref(null);
const editingId = ref(null);
const editName = ref('');
const editInput = ref(null);
const confirmId = ref(null);

function pad(n) { return String(n).padStart(2, '0'); }
function isDefault(cat) { return cat.id === 1 || cat.name === '全部书籍'; }
function countOf(cat) {
  if (isDefault(cat)) return props.books.length;
  return props.books.filter(b => b.categoryId === cat.id).length;
}
function add() {
  const name = newName.value.trim();
  if (!name) return;
  emit('add', name);
  newName.value = '';
  nextTick(() => addInput.value?.focus());
}
function startRename(cat) {
  if (isDefault(cat)) return;
  confirmId.value = null;
  editingId.value = cat.id;
  editName.value = cat.name;
  nextTick(() => { editInput.value?.focus(); editInput.value?.select(); });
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
  if (isDefault(cat)) return;
  editingId.value = null;
  confirmId.value = cat.id;
}
function doRemove(cat) {
  confirmId.value = null;
  emit('remove', cat);
}
function move(index, delta) {
  const target = index + delta;
  if (target < 1 || target >= props.categories.length) return;   // 默认分类固定在首位
  const ids = props.categories.map(c => c.id);
  [ids[index], ids[target]] = [ids[target], ids[index]];
  emit('reorder', ids);
}
function onKey(e) {
  if (e.key === 'Escape') {
    if (editingId.value != null) { cancelRename(); return; }
    if (confirmId.value != null) { confirmId.value = null; return; }
    emit('close');
  }
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="nm-layer" @click.self="emit('close')">
    <section class="nm-panel" role="dialog" aria-modal="true" aria-label="导航分类管理">
      <header class="nm-head">
        <span class="app-label">NAVIGATION / 导航管理</span>
        <button class="esc-btn" @click="emit('close')">ESC</button>
      </header>

      <p class="nm-intro">集中管理左侧导航里的分类：重命名、调整顺序、删除，或新建一个。默认分类「全部书籍」不可改动。</p>

      <div class="nm-list">
        <div
          v-for="(cat, i) in categories"
          :key="cat.id"
          class="nm-row"
          :class="{ editing: editingId === cat.id, confirming: confirmId === cat.id }"
        >
          <span class="nm-no">{{ pad(i) }}</span>

          <template v-if="editingId === cat.id">
            <input
              :ref="bindEdit"
              v-model="editName"
              class="nm-edit-input"
              maxlength="24"
              aria-label="分类名称"
              @keyup.enter="commitRename"
              @keyup.esc="cancelRename"
              @blur="commitRename"
            />
            <button class="nm-btn" @mousedown.prevent="commitRename">保存</button>
            <button class="nm-btn ghost" @mousedown.prevent="cancelRename">取消</button>
          </template>

          <template v-else-if="confirmId === cat.id">
            <span class="nm-confirm-text">删除「{{ cat.name }}」？该分类 {{ countOf(cat) }} 本书会移到「全部书籍」。</span>
            <span class="nm-spacer"></span>
            <button class="nm-btn ghost" @click="confirmId = null">取消</button>
            <button class="nm-btn danger" @click="doRemove(cat)">确认删除</button>
          </template>

          <template v-else>
            <span class="nm-name">{{ cat.name }}</span>
            <span v-if="isDefault(cat)" class="nm-tag">默认</span>
            <span class="nm-count">{{ countOf(cat) }} 本</span>
            <span class="nm-spacer"></span>
            <template v-if="!isDefault(cat)">
              <button class="nm-btn" @click="startRename(cat)">重命名</button>
              <button class="nm-btn ghost sq" :disabled="i <= 1" title="上移" aria-label="上移" @click="move(i, -1)">↑</button>
              <button class="nm-btn ghost sq" :disabled="i === categories.length - 1" title="下移" aria-label="下移" @click="move(i, 1)">↓</button>
              <button class="nm-btn ghost danger" @click="askRemove(cat)">删除</button>
            </template>
          </template>
        </div>
      </div>

      <footer class="nm-foot">
        <span class="app-label">新建分类</span>
        <input
          ref="addInput"
          v-model="newName"
          class="nm-add-input"
          maxlength="24"
          placeholder="分类名"
          aria-label="新分类名称"
          @keyup.enter="add"
        />
        <button class="nm-btn" :disabled="!newName.trim()" @click="add">＋ 新建</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.nm-layer {
  position: fixed;
  inset: 0;
  z-index: 88;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--app-backdrop);
  backdrop-filter: blur(6px);
}
.nm-panel {
  width: min(620px, 100%);
  max-height: min(84vh, 760px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-panel);
  box-shadow: var(--app-shadow);
  animation: nm-in 0.24s var(--app-ease-out);
}
@keyframes nm-in { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }

.nm-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  border-bottom: 1px solid var(--app-line);
}
.nm-head .app-label { color: var(--app-accent-strong); }
.esc-btn {
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-dim);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  padding: 3px 7px;
  cursor: pointer;
}
.esc-btn:hover { color: var(--app-ink); border-color: var(--app-line-strong); }

.nm-intro {
  flex: 0 0 auto;
  margin: 0;
  padding: 12px 18px;
  border-bottom: 1px solid var(--app-line);
  font-size: var(--app-fs-desc);
  line-height: 1.7;
  color: var(--app-muted);
}
.nm-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 6px 18px 10px; }
.nm-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 7px 0;
  border-bottom: 1px solid var(--app-line);
}
.nm-row:last-child { border-bottom: 0; }
.nm-no {
  flex: 0 0 24px;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.08em;
  color: var(--app-dim);
}
.nm-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--app-fs-desc);
  font-weight: 600;
  color: var(--app-ink);
}
.nm-tag {
  flex: 0 0 auto;
  padding: 2px 6px;
  background: var(--app-accent-soft);
  color: var(--app-accent-strong);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.08em;
}
.nm-count {
  flex: 0 0 auto;
  min-width: 46px;
  text-align: right;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
  font-variant-numeric: tabular-nums;
}
.nm-spacer { flex: 1 1 auto; }
.nm-confirm-text { flex: 1 1 auto; font-size: var(--app-fs-note); color: var(--app-ink); }
.nm-edit-input, .nm-add-input {
  min-width: 0;
  padding: 6px 9px;
  border: 1px solid var(--app-accent-line);
  border-radius: 2px;
  background: var(--app-bg);
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-desc);
  outline: none;
}
.nm-edit-input { flex: 1 1 auto; }
.nm-add-input { flex: 1 1 auto; border-color: var(--app-line-strong); }
.nm-add-input:focus { border-color: var(--app-accent-strong); }

.nm-btn {
  flex: 0 0 auto;
  padding: 5px 9px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  font-size: var(--app-fs-note);
  letter-spacing: 0.04em;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.16s, border-color 0.16s;
}
.nm-btn:hover:not(:disabled) { color: var(--app-ink); border-color: var(--app-ink); }
.nm-btn:disabled { opacity: 0.34; cursor: not-allowed; }
.nm-btn.ghost { border-color: var(--app-line); }
.nm-btn.sq { width: 28px; padding: 5px 0; text-align: center; }
.nm-btn.danger { color: #b4453a; border-color: color-mix(in srgb, #b4453a 42%, var(--app-line)); }
.nm-btn.danger:hover:not(:disabled) { color: #b4453a; border-color: #b4453a; }
html[data-ui="dark"] .nm-btn.danger { color: #ff7a68; }

.nm-foot {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 18px;
  border-top: 1px solid var(--app-line);
}
.nm-foot .app-label { flex: 0 0 auto; }

@media (max-width: 620px) {
  .nm-row { flex-wrap: wrap; }
  .nm-count, .nm-tag { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .nm-panel { animation: none; }
}
</style>
