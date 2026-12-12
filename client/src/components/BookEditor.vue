<script setup>
// 书目信息编辑台：给「已在书架里的书」补上可编辑能力。
// 由顶部搜索区的「编辑书目」按钮或搜索结果行的行内编辑入口打开，
// 左侧书单可搜索、右侧逐本编辑 书名 / 作者 / 归属导航 / 推荐语。
// 每本保留独立草稿，可连续改多本后一次保存；改动统一走 api.books.update。
import { ref, computed, reactive, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { api } from '../api';

const props = defineProps({
  books: { type: Array, required: true },
  categories: { type: Array, required: true },
  // 从搜索结果行进入时，直接定位到那本书
  initialId: { type: String, default: null },
  // 打开时所在的导航范围：null = 主页（全部书单），数字 = 该分类下的书单
  scopeCategoryId: { type: Number, default: null },
  scopeName: { type: String, default: '' },
});
const emit = defineEmits(['close', 'saved']);

const navOptions = computed(() => props.categories.filter(c => c.name !== '全部书籍'));
function newestFirst(list) {
  return [...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}
/* 范围筛选：主页打开 = 全部书单；某个导航内打开 = 该分类下的书单。
   打开时对范围内的 id 做一次快照，编辑台里改了「归属导航」也不会让行突然消失，
   关闭重开才按新分类重新计算。从搜索结果行进来时，把目标书补进快照，
   保证「点哪本编辑哪本」不会被范围过滤掉。 */
const UNCATEGORIZED_ID = -1;
const scopeIds = (() => {
  if (props.scopeCategoryId == null) return null;
  const match = (b) => props.scopeCategoryId === UNCATEGORIZED_ID
    ? b.categoryId == null
    : b.categoryId === props.scopeCategoryId;
  const set = new Set(
    props.books.filter(match).map(b => b.id)
  );
  if (props.initialId) set.add(props.initialId);
  return set;
})();
const scopeBooks = computed(() =>
  scopeIds ? props.books.filter(b => scopeIds.has(b.id)) : props.books
);
const scopeName = computed(() => props.scopeName || '全部书单');

const query = ref('');
const searchInput = ref(null);
// 默认定位到范围内最新导入的一本，与左侧书单的默认排序一致
const activeId = ref(
  (props.initialId && scopeBooks.value.some(b => b.id === props.initialId) ? props.initialId : null)
  || newestFirst(scopeBooks.value)[0]?.id || null
);
const busy = ref(false);
const note = ref('');
const confirmClose = ref(false);

// 原始值用于 dirty 比较；草稿按 id 分开存，切书不丢改动
const originals = reactive({});
const drafts = reactive({});
function snapshot(b) {
  return {
    title: b.title || '',
    author: b.author || '',
    categoryId: b.categoryId == null ? '' : String(b.categoryId),
    recommendation: b.recommendation || '',
  };
}
for (const b of props.books) {
  originals[b.id] = snapshot(b);
  drafts[b.id] = { ...originals[b.id] };
}
// 保存后父级刷新书库：只补新书，不覆盖已有草稿
watch(() => props.books, (list) => {
  for (const b of list) {
    if (!originals[b.id]) {
      originals[b.id] = snapshot(b);
      drafts[b.id] = { ...originals[b.id] };
    }
  }
});

const FIELDS = ['title', 'author', 'categoryId', 'recommendation'];
function isDirty(id) {
  const o = originals[id];
  const d = drafts[id];
  if (!o || !d) return false;
  return FIELDS.some(k => (o[k] || '') !== (d[k] || ''));
}
const dirtyIds = computed(() => Object.keys(drafts).filter(isDirty));
const dirtyCount = computed(() => dirtyIds.value.length);

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  const list = newestFirst(scopeBooks.value);
  if (!q) return list;
  return list.filter(b => [b.title, b.author, b.fileName]
    .some(v => String(v || '').toLowerCase().includes(q)));
});
const active = computed(() => scopeBooks.value.find(b => b.id === activeId.value) || null);
// computed 返回的是 reactive 草稿对象，v-model 写它的属性即可（不是给 computed 本身赋值）
const form = computed(() => drafts[activeId.value] || null);

function pad(n) { return String(n).padStart(2, '0'); }
function catName(id) {
  if (id == null || id === '') return '暂未分类';
  return props.categories.find(c => String(c.id) === String(id))?.name || '暂未分类';
}
function flash(text) {
  note.value = text;
  clearTimeout(flash._t);
  flash._t = setTimeout(() => { note.value = ''; }, 3200);
}
function selectBook(id) {
  activeId.value = id;
  confirmClose.value = false;
}
function resetActive() {
  const id = activeId.value;
  if (!id || !originals[id]) return;
  drafts[id] = { ...originals[id] };
  confirmClose.value = false;
  flash('已还原这本的修改');
}
async function save() {
  if (busy.value || !dirtyCount.value) return;
  busy.value = true;
  try {
    // 只保存仍在书库里的书，避免编辑期间被删的条目打到 404
    const valid = new Set(props.books.map(b => b.id));
    const ids = dirtyIds.value.filter(id => valid.has(id));
    let saved = 0;
    for (const id of ids) {
      const d = drafts[id];
      const patch = {
        title: (d.title || '').trim() || originals[id].title,
        author: (d.author || '').trim(),
        categoryId: d.categoryId === '' ? null : Number(d.categoryId),
        recommendation: (d.recommendation || '').trim(),
      };
      await api.books.update(id, patch);
      // 用实际落库值回写草稿与基线，避免 trim 后仍被判为 dirty
      drafts[id] = { ...patch, categoryId: patch.categoryId == null ? '' : String(patch.categoryId) };
      originals[id] = { ...drafts[id] };
      saved++;
    }
    // 带上被保存的 id：父级据此把书架选中定位到刚改的那本，
    // 让推荐语等信息立刻回传到书架对应位置的信息区
    emit('saved', { count: saved, ids });
    flash(saved ? `已保存 ${saved} 本书的信息` : '没有需要保存的修改');
  } catch (err) {
    flash('保存失败：' + err.message);
  } finally {
    busy.value = false;
  }
}
// 未保存直接关闭时，确认条上的主操作：先保存、成功后再关闭
async function saveAndClose() {
  if (busy.value) return;
  await save();
  if (!busy.value && dirtyCount.value === 0) {
    confirmClose.value = false;
    emit('close');
  }
}
function askClose() {
  if (busy.value) return;
  if (dirtyCount.value) { confirmClose.value = true; return; }
  emit('close');
}
function onKey(e) {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  if (confirmClose.value) { confirmClose.value = false; return; }
  askClose();
}
onMounted(() => {
  window.addEventListener('keydown', onKey, true);
  nextTick(() => searchInput.value?.focus());
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true));
</script>

<template>
  <div class="be-layer" @click.self="askClose">
    <section class="be-panel" role="dialog" aria-modal="true" aria-label="编辑书目信息">
      <header class="be-head">
        <span class="app-label">EDIT / 书目信息 · 已有藏书</span>
        <button class="esc-btn" @click="askClose">ESC</button>
      </header>

      <div class="be-body">
        <aside class="be-list-wrap">
          <!-- 打开时所在的导航范围：主页 = 全部书单，分类页 = 该目录下的书单 -->
          <p class="be-scope">
            <span class="app-label">范围</span>
            <strong>{{ scopeName }}</strong>
            <span class="be-scope-count">{{ pad(scopeBooks.length) }} 本</span>
          </p>
          <div class="be-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M15.8 15.8 20 20" />
            </svg>
            <input
              ref="searchInput"
              v-model="query"
              type="text"
              placeholder="在书单中搜索：书名 / 作者 / 文件名"
              aria-label="在书单中搜索"
            />
            <span class="be-search-count">{{ pad(filtered.length) }}</span>
          </div>
          <div class="be-list">
            <button
              v-for="(b, i) in filtered"
              :key="b.id"
              class="be-row"
              :class="{ on: b.id === activeId, dirty: isDirty(b.id) }"
              :aria-label="`编辑《${b.title}》`"
              @click="selectBook(b.id)"
            >
              <span class="be-row-no">{{ pad(i + 1) }}</span>
              <span class="be-row-main">
                <strong>{{ b.title }}</strong>
                <small>{{ b.author || '未署名' }} · {{ catName(b.categoryId) }}</small>
              </span>
              <span v-if="isDirty(b.id)" class="be-row-dot" title="有未保存修改" aria-hidden="true">●</span>
              <span v-else-if="b.recommendation" class="be-row-reco" title="已有推荐语" aria-hidden="true">“</span>
            </button>
            <p v-if="!filtered.length" class="be-empty">没有匹配的书籍</p>
          </div>
        </aside>

        <div v-if="active && form" class="be-form">
          <p class="be-file app-label">{{ active.fileName }} · {{ String(active.format || '').toUpperCase() }}</p>
          <label class="be-field">
            <span class="app-label">书名 / 精简重命名</span>
            <input v-model="form.title" type="text" maxlength="120" :disabled="busy" aria-label="书名" />
          </label>
          <label class="be-field">
            <span class="app-label">作者 <em>（留空显示「未署名」）</em></span>
            <input v-model="form.author" type="text" maxlength="80" :disabled="busy" placeholder="未署名" aria-label="作者" />
          </label>
          <label class="be-field">
            <span class="app-label">归属导航 / 哪类书</span>
            <select v-model="form.categoryId" :disabled="busy" aria-label="归属导航分类">
              <option value="">暂未分类</option>
              <option v-for="c in navOptions" :key="c.id" :value="String(c.id)">{{ c.name }}</option>
            </select>
          </label>
          <label class="be-field be-field-reco">
            <span class="app-label">推荐语 / 备注 <em>（展示在书架选中书的信息区）</em></span>
            <textarea v-model="form.recommendation" rows="4" maxlength="300" :disabled="busy"
                      placeholder="为什么选这本书、适合什么时候读…" aria-label="推荐语"></textarea>
          </label>
          <p class="be-hint">推荐语显示在书架模式下选中书的信息区，紧跟书名与作者；留空则不显示。</p>
          <div class="be-form-actions">
            <button class="be-reset" :disabled="busy || !isDirty(activeId)" @click="resetActive">还原这本的修改</button>
          </div>
        </div>
        <div v-else class="be-form be-form-empty">书库里还没有书，先导入几本再回来编辑。</div>
      </div>

      <div v-if="confirmClose" class="be-confirm" role="alertdialog" aria-label="未保存修改">
        <span>有 <strong>{{ dirtyCount }}</strong> 本书的修改还没保存。</span>
        <span class="be-confirm-spacer"></span>
        <button class="be-btn ghost" @click="confirmClose = false">继续编辑</button>
        <button class="be-btn ghost" @click="emit('close')">放弃修改</button>
        <!-- 主操作改为「保存并关闭」：避免把保存误点成放弃，推荐语等改动丢失 -->
        <button class="be-btn primary" :disabled="busy" @click="saveAndClose">保存并关闭</button>
      </div>

      <footer class="be-foot">
        <span v-if="note" class="be-note" role="status">{{ note }}</span>
        <span v-else class="be-foot-hint">可连续编辑多本，最后统一保存；书名留空会保留原名。</span>
        <span class="be-foot-spacer"></span>
        <button class="be-btn ghost" :disabled="busy" @click="askClose">关闭</button>
        <button class="be-btn primary app-cut" :disabled="busy || !dirtyCount" @click="save">
          {{ busy ? '正在保存…' : `保存修改（${dirtyCount}）` }}
          <span aria-hidden="true">↗</span>
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.be-layer {
  position: fixed;
  inset: 0;
  z-index: 95;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--app-backdrop);
  backdrop-filter: blur(6px);
}
.be-panel {
  width: min(940px, 100%);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: var(--app-panel);
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  box-shadow: var(--app-shadow);
  animation: be-in 0.28s var(--app-ease-out);
}
@keyframes be-in {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}
.be-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  border-bottom: 1px solid var(--app-line);
}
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

.be-body {
  display: grid;
  grid-template-columns: minmax(230px, 0.8fr) minmax(0, 1.2fr);
  min-height: 0;
  flex: 1;
}
.be-list-wrap {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--app-line);
}
/* 打开时的导航范围：主页 = 全部书单，分类页 = 该目录下的书单 */
.be-scope {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 9px 14px;
  border-bottom: 1px solid var(--app-line);
  background: color-mix(in srgb, var(--app-ink) 3%, transparent);
}
.be-scope strong {
  font-family: var(--app-sans);
  font-size: var(--app-fs-desc);
  font-weight: 500;
  color: var(--app-ink);
  letter-spacing: 0.02em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.be-scope-count {
  margin-left: auto;
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
  letter-spacing: 0.08em;
}
.be-search {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--app-line);
}
.be-search svg {
  width: 16px; height: 16px; flex: 0 0 auto;
  fill: none; stroke: var(--app-dim);
  stroke-width: 1.6; stroke-linecap: round;
}
.be-search input {
  flex: 1; min-width: 0;
  border: 0; outline: none; background: transparent;
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-desc);
}
.be-search input::placeholder { color: var(--app-dim); }
.be-search-count {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
}
.be-list { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 0; }
.be-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 0;
  border-left: 2px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.be-row:hover { background: var(--app-panel-soft); }
.be-row.on { background: var(--app-panel-soft); border-left-color: var(--app-accent); }
.be-row-no {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
  width: 20px;
}
.be-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.be-row-main strong {
  font-size: 13px; font-weight: 600; color: var(--app-ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.be-row-main small {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-muted);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.be-row-dot { color: var(--app-accent-strong); font-size: 9px; flex: 0 0 auto; }
.be-row-reco { font-family: var(--app-serif); font-size: 17px; color: var(--app-dim); flex: 0 0 auto; }
.be-empty {
  margin: 0; padding: 30px 14px; text-align: center;
  font-family: var(--app-mono); font-size: var(--app-fs-micro);
  letter-spacing: 0.1em; color: var(--app-dim);
}

.be-form {
  min-width: 0;
  padding: 18px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.be-form-empty {
  align-items: center; justify-content: center;
  font-family: var(--app-mono); font-size: var(--app-fs-micro);
  color: var(--app-dim); letter-spacing: 0.08em;
}
.be-file {
  margin: 0 0 2px;
  color: var(--app-dim);
  overflow-wrap: anywhere;
}
.be-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.be-field em { font-style: normal; text-transform: none; letter-spacing: 0; color: var(--app-dim); }
.be-field input, .be-field select, .be-field textarea {
  width: 100%; box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-bg);
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-desc);
  outline: none;
  resize: vertical;
}
.be-field input:focus, .be-field select:focus, .be-field textarea:focus {
  border-color: var(--app-accent-strong);
}
.be-field input:disabled, .be-field select:disabled, .be-field textarea:disabled { opacity: 0.6; }
.be-field-reco textarea { font-family: var(--app-serif); line-height: 1.7; }
.be-hint { margin: 0; font-size: var(--app-fs-note); color: var(--app-dim); line-height: 1.6; }
.be-form-actions { display: flex; }
.be-reset {
  border: 0; background: transparent; padding: 2px 0;
  color: var(--app-muted); font-family: var(--app-mono);
  font-size: var(--app-fs-micro); letter-spacing: 0.08em; cursor: pointer;
}
.be-reset:hover:not(:disabled) { color: var(--app-ink); }
.be-reset:disabled { opacity: 0.4; cursor: not-allowed; }

.be-confirm {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 18px;
  border-top: 1px solid var(--app-line-strong);
  background: var(--app-panel-soft);
  font-size: var(--app-fs-desc); color: var(--app-ink);
}
.be-confirm strong { color: var(--app-accent-strong); }
.be-confirm-spacer, .be-foot-spacer { flex: 1; }
.be-foot {
  display: flex; align-items: center; gap: 10px;
  padding: 12px 18px;
  border-top: 1px solid var(--app-line);
}
.be-foot-hint, .be-note { font-size: var(--app-fs-note); color: var(--app-dim); }
.be-note { color: var(--app-accent-strong); }
.be-btn {
  border: 1px solid var(--app-line-strong);
  background: transparent;
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-desc);
  padding: 7px 14px;
  border-radius: 2px;
  cursor: pointer;
}
.be-btn.ghost { color: var(--app-muted); }
.be-btn.primary {
  background: var(--app-accent-strong);
  border-color: var(--app-accent-strong);
  color: var(--app-accent-ink, #fff);
  display: inline-flex; align-items: center; gap: 8px;
}
.be-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.be-btn:not(:disabled):hover { opacity: 0.86; }

@media (max-width: 760px) {
  .be-body { grid-template-columns: 1fr; }
  .be-list-wrap { border-right: 0; border-bottom: 1px solid var(--app-line); max-height: 34vh; }
  .be-form { max-height: 46vh; }
}
</style>
