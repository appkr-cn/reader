<script setup>
// 批量导入「整理台」：选中多个文件后不立即解析入库，先逐本核对
// 书名精简 / 作者 / 归属导航分类 / 推荐语，确认后才交给父组件批量导入。
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { api } from '../api';

// 大文件不在浏览器里读进内存算哈希，交给后端 /import 兜底判重
const MAX_PRECHECK = 100 * 1024 * 1024;

async function sha256File(file) {
  if (!globalThis.crypto?.subtle || file.size > MAX_PRECHECK) return '';
  try {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

const props = defineProps({
  files: { type: Array, required: true },
  categories: { type: Array, required: true },
  defaultCategoryId: { type: [Number, String, null], default: null },
});
const emit = defineEmits(['close', 'confirm']);

// 归属导航：排除「全部书籍」（它是视图不是容器），另给「暂未分类」
const navOptions = computed(() => props.categories.filter(c => c.name !== '全部书籍'));
const bulkCategory = ref(props.defaultCategoryId == null ? '' : String(props.defaultCategoryId));

let seq = 0;
// 文件名 → 建议书名：只做「有证据才切」的保守清理（去扩展名 / 括号注释 /
// 开头编号 / 版本噪声），不改下划线、连字符与中文书名，避免误伤已识别的书名。
// 真正的「精简重命名」由用户在整理台里手动完成，这里只给一个可改的起点。
function refineTitle(name) {
  let s = String(name || '').replace(/\.[^.]+$/, '');
  s = s.replace(/[（(【\[][^）)】\]]*[）)】\]]/g, '');   // 去括号注释
  s = s.replace(/^\s*\d+[\s._、]+/, '');                 // 去开头编号
  s = s.replace(/\s*(完结|全\s*\d+\s*册|高清|扫描版|修订版|珍藏版|第\s*\d+\s*版)\s*/g, ' ');
  return s.replace(/\s+/g, ' ').trim() || String(name || '').replace(/\.[^.]+$/, '');
}
function makeDraft(file) {
  return {
    key: `d${++seq}`,
    file,
    fileName: file.name,
    title: refineTitle(file.name),
    author: '',
    // 追加的文件也沿用「统一归类」当前的选择，而不是退回初始默认分类
    categoryId: bulkCategory.value === '' ? '' : String(bulkCategory.value),
    recommendation: '',
    hash: '',
    force: false,
  };
}

const drafts = ref(props.files.map(makeDraft));
const appendInput = ref(null);
const busy = ref(false);
const note = ref('');
const checking = ref(false);
const dupeMap = ref({});          // hash -> 库内已有书

// 选完文件只做「提示级」预检：后端 /check-duplicates 精确匹配内容哈希。
// 预检失败或未完成都不阻塞确认，后端 /import 的 409 仍会兜底。
async function runPrecheck() {
  checking.value = true;
  try {
    const pending = drafts.value.filter(d => d.hash === '');
    for (const d of pending) d.hash = await sha256File(d.file);
    const hashes = [...new Set(drafts.value.map(d => d.hash).filter(Boolean))];
    if (!hashes.length) return;
    const { matches } = await api.books.checkDuplicates(hashes);
    const next = { ...dupeMap.value };
    for (const h of hashes) if (matches[h]) next[h] = matches[h];
    dupeMap.value = next;
  } catch {
    // 接口不可用时静默降级，不影响导入
  } finally {
    checking.value = false;
  }
}

const dupeCount = computed(() => drafts.value.filter(d => dupeMap.value[d.hash] && !d.force).length);
const effectiveCount = computed(() => drafts.value.length - dupeCount.value);

function pad(n) { return String(n).padStart(2, '0'); }
function fmtSize(bytes) {
  if (!bytes) return '0 KB';
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function extOf(name) {
  const m = String(name).match(/\.([^.]+)$/);
  return m ? m[1].toUpperCase() : 'FILE';
}
function removeAt(i) { drafts.value.splice(i, 1); }
function onAppend(e) {
  const picked = Array.from(e.target.files || []);
  if (picked.length) drafts.value.push(...picked.map(makeDraft));
  e.target.value = '';
  if (picked.length) runPrecheck();
}
function applyBulk() {
  if (!drafts.value.length) return;
  drafts.value.forEach(d => { d.categoryId = bulkCategory.value; });
  flash('已把全部待导入书籍归到同一导航');
}
function flash(text) {
  note.value = text;
  clearTimeout(flash._t);
  flash._t = setTimeout(() => { note.value = ''; }, 2600);
}
function confirm() {
  if (busy.value || !effectiveCount.value) return;
  // 书名留空时回退到文件名精简结果；预检命中的重复默认排除，
  // 勾选「仍要导入」的带 force 交给后端显式放行。
  const items = drafts.value
    .filter(d => !(dupeMap.value[d.hash] && !d.force))
    .map(d => ({
      file: d.file,
      fileName: d.fileName,
      title: (d.title || '').trim() || refineTitle(d.fileName),
      author: (d.author || '').trim(),
      categoryId: d.categoryId === '' ? null : Number(d.categoryId),
      recommendation: (d.recommendation || '').trim(),
      ...(d.force && dupeMap.value[d.hash] ? { force: true } : {}),
    }));
  busy.value = true;
  emit('confirm', items);
}

function onKey(e) {
  if (e.key === 'Escape' && !busy.value) { e.preventDefault(); emit('close'); }
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  runPrecheck();
});
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); clearTimeout(flash._t); });
</script>

<template>
  <div class="org-layer" @click.self="!busy && emit('close')">
    <section class="org-panel" role="dialog" aria-modal="true" aria-label="批量导入整理">
      <header class="org-head">
        <span class="app-label">IMPORT / 入库整理</span>
        <span class="org-head-mid">选中 {{ drafts.length }} 个文件 · 确认后才会解析加入书架<span v-if="dupeCount"> · 检测到 {{ dupeCount }} 本已存在</span><span v-if="checking"> · 正在核对…</span></span>
        <button class="esc-btn" :disabled="busy" @click="emit('close')">ESC</button>
      </header>

      <div class="org-bulk">
        <span class="app-label">统一归类</span>
        <select v-model="bulkCategory" aria-label="统一设置归属导航">
          <option value="">暂未分类</option>
          <option v-for="c in navOptions" :key="c.id" :value="String(c.id)">{{ c.name }}</option>
        </select>
        <button class="org-bulk-apply" :disabled="!drafts.length || busy" @click="applyBulk">应用到全部</button>
        <span class="org-bulk-spacer"></span>
        <button class="org-append" :disabled="busy" @click="appendInput?.click()">＋ 追加文件</button>
        <input ref="appendInput" class="org-hidden-file" type="file"
               accept=".pdf,.txt,.md,.markdown,.docx,.epub,.pptx" multiple @change="onAppend" />
        <span v-if="note" class="org-note" role="status">{{ note }}</span>
      </div>

      <div class="org-list">
        <article v-for="(d, i) in drafts" :key="d.key" class="org-row">
          <div class="org-row-head">
            <span class="org-no">{{ pad(i + 1) }}</span>
            <span class="org-file" :title="d.fileName">{{ d.fileName }}</span>
            <span class="org-file-meta">{{ extOf(d.fileName) }} · {{ fmtSize(d.file.size) }}</span>
            <button class="org-remove" :disabled="busy" :aria-label="`移除 ${d.fileName}`" @click="removeAt(i)">×</button>
          </div>
          <div v-if="dupeMap[d.hash]" class="org-dup">
            <span class="org-dup-tag">已存在</span>
            <span class="org-dup-text">书架中已有《{{ dupeMap[d.hash].title }}》（{{ dupeMap[d.hash].fileName }}），默认跳过</span>
            <label class="org-dup-force">
              <input v-model="d.force" type="checkbox" :disabled="busy" aria-label="仍要导入" />
              仍要导入
            </label>
          </div>
          <div class="org-fields">
            <label class="org-field f-title">
              <span class="app-label">书名 / 精简重命名</span>
              <input v-model="d.title" type="text" maxlength="120" :disabled="busy" aria-label="书名" />
            </label>
            <label class="org-field f-author">
              <span class="app-label">作者 <em>（留空自动识别）</em></span>
              <input v-model="d.author" type="text" maxlength="80" :disabled="busy" placeholder="未署名" aria-label="作者" />
            </label>
            <label class="org-field f-cat">
              <span class="app-label">归属导航 / 哪类书</span>
              <select v-model="d.categoryId" :disabled="busy" aria-label="归属导航分类">
                <option value="">暂未分类</option>
                <option v-for="c in navOptions" :key="c.id" :value="String(c.id)">{{ c.name }}</option>
              </select>
            </label>
            <label class="org-field f-reco">
              <span class="app-label">推荐语 / 备注 <em>（展示在书架选中书的信息区）</em></span>
              <textarea v-model="d.recommendation" rows="2" maxlength="300" :disabled="busy"
                        placeholder="为什么推荐这本书…" aria-label="推荐语"></textarea>
            </label>
          </div>
        </article>
        <p v-if="!drafts.length" class="org-empty">没有待导入的文件，点「追加文件」或关闭整理台。</p>
      </div>

      <footer class="org-foot">
        <span class="org-foot-hint">书名已按文件名精简，可继续修改；作者留空则由解析结果自动识别。</span>
        <span class="org-foot-spacer"></span>
        <button class="org-btn ghost" :disabled="busy" @click="emit('close')">取消</button>
        <button class="org-btn primary app-cut" :disabled="busy || !drafts.length" @click="confirm">
          {{ busy ? '正在导入…' : `确认加入书架（${effectiveCount} 本）` }}
          <span aria-hidden="true">↗</span>
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.org-layer {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--app-backdrop);
  backdrop-filter: blur(6px);
}
.org-panel {
  width: min(900px, 100%);
  max-height: min(86vh, 820px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-panel);
  box-shadow: var(--app-shadow);
  animation: org-in 0.24s var(--app-ease-out);
}
@keyframes org-in { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }

.org-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--app-line);
}
.org-head .app-label { color: var(--app-accent-strong); }
.org-head-mid {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.06em;
  color: var(--app-muted);
}
.esc-btn {
  margin-left: auto;
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-dim);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  padding: 3px 7px;
  cursor: pointer;
}
.esc-btn:hover:not(:disabled) { color: var(--app-ink); border-color: var(--app-line-strong); }
.esc-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.org-bulk {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--app-line);
  background: var(--app-panel-soft);
}
.org-bulk select {
  min-width: 140px;
  padding: 5px 8px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-panel);
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-note);
  cursor: pointer;
}
.org-bulk-apply, .org-append {
  padding: 5px 10px;
  border: 1px solid var(--app-line-strong);
  background: transparent;
  color: var(--app-muted);
  font-size: var(--app-fs-note);
  letter-spacing: 0.04em;
  cursor: pointer;
}
.org-bulk-apply:hover:not(:disabled), .org-append:hover:not(:disabled) {
  color: var(--app-ink); border-color: var(--app-ink);
}
.org-bulk-apply:disabled, .org-append:disabled { opacity: 0.45; cursor: not-allowed; }
.org-bulk-spacer { flex: 1; }
.org-hidden-file { display: none; }
.org-note {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-accent-strong);
  white-space: nowrap;
}

.org-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 18px 10px;
}
.org-row {
  padding: 12px 0 14px;
  border-bottom: 1px solid var(--app-line);
}
.org-row:last-child { border-bottom: 0; }
.org-row-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 9px;
}
.org-no {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-accent-strong);
  letter-spacing: 0.1em;
}
.org-file {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--app-fs-desc);
  font-weight: 600;
  color: var(--app-ink);
}
.org-file-meta {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.06em;
  color: var(--app-dim);
}
.org-remove {
  margin-left: auto;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-dim);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.org-remove:hover:not(:disabled) { color: #c0392b; border-color: currentColor; }
html[data-ui="dark"] .org-remove:hover:not(:disabled) { color: #ff7a68; }
.org-remove:disabled { opacity: 0.4; cursor: not-allowed; }

.org-dup {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0 0 9px;
  padding: 7px 10px;
  border: 1px solid var(--app-line-strong);
  border-left: 2px solid var(--app-accent-strong);
  background: var(--app-panel-soft);
  font-size: var(--app-fs-note);
  color: var(--app-muted);
}
.org-dup-tag {
  flex: 0 0 auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.08em;
  color: var(--app-accent-strong);
}
.org-dup-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.org-dup-force {
  margin-left: auto;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  color: var(--app-ink);
  cursor: pointer;
}
.org-dup-force input { accent-color: var(--app-accent-strong); }

.org-fields {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.9fr) minmax(0, 0.9fr);
  gap: 9px 12px;
}
.org-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.org-field .app-label { font-size: var(--app-fs-micro); letter-spacing: 0.08em; }
.org-field em { font-style: normal; text-transform: none; letter-spacing: 0; color: var(--app-dim); }
.org-field input, .org-field select, .org-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 9px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-bg);
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-desc);
  outline: none;
  resize: vertical;
}
.org-field input:focus, .org-field select:focus, .org-field textarea:focus {
  border-color: var(--app-accent-strong);
}
.org-field input:disabled, .org-field select:disabled, .org-field textarea:disabled { opacity: 0.6; }
.f-reco { grid-column: 1 / -1; }
.org-empty {
  padding: 34px 0;
  text-align: center;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  color: var(--app-dim);
}

.org-foot {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 18px;
  border-top: 1px solid var(--app-line);
}
.org-foot-hint { font-size: var(--app-fs-note); color: var(--app-dim); }
.org-foot-spacer { flex: 1; }
.org-btn {
  padding: 9px 14px;
  border: 1px solid var(--app-line-strong);
  background: transparent;
  color: var(--app-ink);
  font-size: var(--app-fs-note);
  letter-spacing: 0.04em;
  cursor: pointer;
}
.org-btn.ghost { color: var(--app-muted); }
.org-btn.primary {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  border-color: var(--app-ink);
  background: var(--app-ink);
  color: var(--app-panel);
}
.org-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.org-btn:not(:disabled):hover { opacity: 0.86; }

@media (max-width: 820px) {
  .org-fields { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .org-head-mid, .org-foot-hint { display: none; }
  .org-bulk { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .org-panel { animation: none; }
}
</style>
