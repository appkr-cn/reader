<script setup>
// 导航管理：由侧栏左下角「新建分类」旁的「管理」入口打开，集中一览并管理
// 已有导航分类（重命名 / 删除 / 上下移排序 / 新增），并显示各类藏书数；
// 另含「站点标识」区块（名称 + 图标），是站点品牌唯一的编辑入口。
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
  categories: { type: Array, required: true },
  books: { type: Array, default: () => [] },
  siteName: { type: String, default: '书斋' },
  siteIcon: { type: String, default: '' },
});
const emit = defineEmits(['close', 'add', 'rename', 'remove', 'reorder', 'site']);

const newName = ref('');
const addInput = ref(null);
const editingId = ref(null);
const editName = ref('');
const editInput = ref(null);
const confirmId = ref(null);

/* 站点标识：本地草稿，点「保存」才写回。
   逐字 PUT 会让每个按键都打一次接口，且侧栏笔画中途跳变。 */
const siteNameDraft = ref(props.siteName || '书斋');
const siteIconDraft = ref(props.siteIcon || '');
const iconInput = ref(null);
const iconError = ref('');
const siteToast = ref(false);   // 保存后的动态提示，2.4s 自动收起
let savedTimer = null;

const siteInitial = computed(() => (siteNameDraft.value.trim() || '书斋').slice(0, 1));
const siteDirty = computed(() =>
  (siteNameDraft.value.trim() || '书斋') !== (props.siteName || '书斋')
  || siteIconDraft.value !== (props.siteIcon || ''));

function pickIcon() {
  iconError.value = '';
  iconInput.value?.click();
}

// 压成 128×128 的方形 PNG（居中裁切），DataURL 随 settings 一起存，不额外开文件路由
function shrinkIcon(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const SIZE = 128;
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const side = Math.min(img.width, img.height) || 1;
        canvas.getContext('2d').drawImage(
          img,
          (img.width - side) / 2, (img.height - side) / 2, side, side,
          0, 0, SIZE, SIZE,
        );
        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片读取失败'));
    };
    img.src = url;
  });
}

async function onIconFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    iconError.value = '只支持图片文件';
    return;
  }
  if (file.size > 4 * 1024 * 1024) {
    iconError.value = '图片请小于 4 MB';
    return;
  }
  try {
    siteIconDraft.value = await shrinkIcon(file);
    iconError.value = '';
  } catch (err) {
    iconError.value = err.message || '图标处理失败';
  }
}

function clearIcon() {
  siteIconDraft.value = '';
  iconError.value = '';
}

function saveSite() {
  const name = siteNameDraft.value.trim() || '书斋';
  siteNameDraft.value = name;
  emit('site', { siteName: name, siteIcon: siteIconDraft.value });
  siteToast.value = true;
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { siteToast.value = false; }, 2400);
}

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
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  clearTimeout(savedTimer);
});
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

      <!-- 站点标识：左侧导航顶部品牌 + 浏览器标题 / 图标，改完点「保存」 -->
      <section class="nm-site">
        <div class="nm-site-head">
          <span class="app-label">SITE / 站点标识</span>
          <span class="nm-site-tip">显示在导航顶部与浏览器标签</span>
        </div>
        <!-- 站点标识：单行对齐 —— 图标 36 / 名称框 34 / 操作与保存 34，全部同一基线 -->
        <div class="nm-site-row">
          <button
            class="nm-icon-pick"
            type="button"
            title="上传站点图标"
            aria-label="上传站点图标"
            @click="pickIcon"
          >
            <img v-if="siteIconDraft" :src="siteIconDraft" alt="站点图标预览" />
            <span v-else>{{ siteInitial }}</span>
          </button>
          <input
            v-model="siteNameDraft"
            class="nm-site-name"
            maxlength="12"
            placeholder="站点名称"
            aria-label="站点名称"
          />
          <div class="nm-site-ops">
            <button class="nm-btn ghost" type="button" @click="pickIcon">上传图标</button>
            <button class="nm-btn ghost" type="button" :disabled="!siteIconDraft" @click="clearIcon">清除图标</button>
          </div>
          <button class="nm-btn nm-site-save" type="button" :disabled="!siteDirty" @click="saveSite">
            保存
          </button>
        </div>
        <p class="nm-site-note">
          <span class="nm-site-hint">图标裁成方形（128×128）；不设图标时用名称首字。</span>
          <span v-if="iconError" class="nm-site-err">{{ iconError }}</span>
          <Transition name="nm-toast">
            <span v-if="siteToast" class="nm-toast" role="status">
              <i class="nm-toast-dot"></i>已保存 · 侧栏与标签页同步
            </span>
          </Transition>
        </p>
        <input
          ref="iconInput"
          class="nm-file"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          @change="onIconFile"
        />
      </section>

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

/* 站点标识 */
.nm-site {
  flex: 0 0 auto;
  padding: 12px 18px 14px;
  border-top: 1px solid var(--app-line);
}
.nm-site-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 9px;
}
.nm-site-head .app-label { color: var(--app-accent-strong); }
.nm-site-tip {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
}
/* 站点标识：单行四段一次对齐 —— 36 / 34 / 34 / 34，同一条中线 */
.nm-site-row { display: flex; align-items: center; gap: 8px; }
/* 图标预览块：与侧栏品牌同构（深底 + 白字），有图时铺满裁切 */
.nm-icon-pick {
  position: relative;
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-ink);
  color: var(--app-panel);
  font-family: var(--app-serif);
  font-size: 16px;
  font-weight: 600;
  line-height: 1;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.16s;
}
.nm-icon-pick img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.nm-icon-pick:hover { border-color: var(--app-accent-strong); }
.nm-site-name {
  flex: 1 1 180px;
  min-width: 0;
  height: 34px;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: var(--app-bg);
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: 13px;
  padding: 0 9px;
  outline: none;
  transition: border-color 0.16s;
}
.nm-site-name:focus { border-color: var(--app-accent-strong); }
.nm-site-ops { display: flex; flex: 0 0 auto; gap: 6px; }
/* 站点区的按钮统一 34 高，文字走 flex 居中，不靠 padding 凑高度 */
.nm-site-ops .nm-btn, .nm-site-save {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 10px;
}
.nm-site-save { flex: 0 0 auto; min-width: 56px; }
.nm-site-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 9px 0 0;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
}
.nm-site-hint { flex: 0 1 auto; }
.nm-site-err { color: #c0392b; }
html[data-ui="dark"] .nm-site-err { color: #ff7a68; }

/* 保存提示：从基线下浮 4px 淡入，绿点脉冲两下，2.4s 后淡出，不改变行高 */
.nm-toast {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  letter-spacing: 0.08em;
  color: var(--app-accent-strong);
  white-space: nowrap;
}
.nm-toast-dot {
  width: 5px;
  height: 5px;
  background: currentColor;
  animation: nm-toast-pulse 0.9s var(--app-ease) 2;
}
@keyframes nm-toast-pulse { 50% { opacity: 0.2; } }
.nm-toast-enter-active { transition: opacity 0.18s var(--app-ease-out), transform 0.18s var(--app-ease-out); }
.nm-toast-leave-active { transition: opacity 0.34s ease, transform 0.34s ease; }
.nm-toast-enter-from, .nm-toast-leave-to { opacity: 0; transform: translateY(4px); }
.nm-file { display: none; }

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
  .nm-site-row { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .nm-panel { animation: none; }
  .nm-toast-dot { animation: none; }
  .nm-toast-enter-active, .nm-toast-leave-active { transition: none; }
}
</style>
