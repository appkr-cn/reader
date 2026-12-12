<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useReaderStore } from '../stores/reader';
import { api } from '../api';
import BookShelf3D from './BookShelf3D.vue';
import BookCoverGrid from './BookCoverGrid.vue';
import ImportOrganize from './ImportOrganize.vue';
import BookEditor from './BookEditor.vue';

const emit = defineEmits(['import', 'home']);
const store = useReaderStore();

// 源码仓库：顶栏只有一个入口，URL 收在这里，改地址不用翻模板
const REPO_URL = 'https://github.com/appkr-cn/reader';

const fileInput = ref(null);
const searchInput = ref(null);
const index = ref(0);
// 陈列态不选中任何书；交互（点击书脊 / 箭头 / 键盘 / 拖动）后才与 index 同步，
// 让书脊标出「当前是哪本」并自动滚入视野
const activeIndex = ref(null);
const searchOpen = ref(false);
const query = ref('');
const searchIndex = ref(0);
const meOpen = ref(false);
const metaBusy = ref(false);
const metaMsg = ref('');
let metaTimer = null;

// 书架批量管理：进入管理态后可多选 / 全选，再删除或移动分类
const manage = ref(false);
const selected = ref([]);
const moveTarget = ref('');
const batchBusy = ref(false);
const confirmOpen = ref(false);

function flash(text) {
  metaMsg.value = text;
  clearTimeout(metaTimer);
  metaTimer = setTimeout(() => { metaMsg.value = ''; }, 3600);
}

// 重新识别书名 / 作者：按文件名规则 + 内嵌元数据可信度重算，跳过手动改过的书
async function reidentify() {
  if (metaBusy.value) return;
  metaBusy.value = true;
  metaMsg.value = '识别中…';
  try {
    const result = await store.reidentifyBooks();
    const skipped = result.skipped ? `，跳过 ${result.skipped} 本` : '';
    flash(result.changed ? `已更新 ${result.changed} 本${skipped}` : `没有需要更新的书${skipped}`);
  } catch (err) {
    flash('识别失败：' + err.message);
  } finally {
    metaBusy.value = false;
  }
}

// 书架页形态由 store 统一管理：grid 书封宫格 / discover 横排书脊，纯展示、不决定导航归属
const view = computed(() => store.libraryView);

function byNewest(list) {
  return [...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}
const allBooks = computed(() => byNewest(store.books));
const books = computed(() => byNewest(store.visibleBooks));
const current = computed(() => books.value[index.value] || null);

const activeCategory = computed(() => store.categories.find(c => c.id === store.activeCategoryId));
const categoryTitle = computed(() => {
  if (store.activeCategoryId === store.uncategorized.id) return store.uncategorized.name;
  if (store.activeCategoryId === 1 || !activeCategory.value) return '全部书籍';
  return activeCategory.value.name;
});

// 书目编辑台的范围：发现主页 = 全部书单；某个导航分类内 = 该目录下的书单
const editorScopeCategoryId = computed(() => {
  if (store.homeNav || store.activeCategoryId === 1) return null;
  return store.activeCategoryId === store.uncategorized.id ? store.uncategorized.id : store.activeCategoryId;
});
const editorScopeName = computed(() =>
  editorScopeCategoryId.value == null ? '全部书单' : categoryTitle.value
);

const categoryCount = computed(() =>
  store.categories.filter(c => c.name !== '全部书籍').length
);
const readingCount = computed(() => allBooks.value.filter(b => (b.progressChapter || 0) > 0).length);
const chapterTotal = computed(() => allBooks.value.reduce((n, b) => n + (b.chapterCount || 0), 0));

const currentProgress = computed(() => {
  const b = current.value;
  if (!b || !b.chapterCount) return 0;
  return Math.min(100, Math.round((b.progressChapter || 0) / b.chapterCount * 100));
});

// 搜索始终覆盖全库，不受当前分类限制
const results = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q) return allBooks.value;
  return allBooks.value.filter(b => {
    const c = store.categories.find(x => x.id === b.categoryId);
    return [b.title, b.author, c?.name, b.format]
      .filter(Boolean)
      .some(v => String(v).toLowerCase().includes(q));
  });
});

watch(() => store.activeCategoryId, () => {
  index.value = 0;
  activeIndex.value = null;
});
watch(books, (list) => {
  if (index.value > list.length - 1) index.value = Math.max(0, list.length - 1);
  if (activeIndex.value != null) activeIndex.value = index.value;
});
watch(query, () => { searchIndex.value = 0; });
watch(results, (list) => {
  if (searchIndex.value > list.length - 1) searchIndex.value = Math.max(0, list.length - 1);
});

function pad(n) { return String(n).padStart(2, '0'); }
function pad3(n) { return String(n).padStart(3, '0'); }
function step(delta) {
  const n = books.value.length;
  if (!n) return;
  index.value = (index.value + delta + n) % n;
  activeIndex.value = index.value;
}
function select(i) { index.value = i; activeIndex.value = i; }
async function openBook(book) {
  if (!book) return;
  searchOpen.value = false;
  meOpen.value = false;
  await store.openBook(book.id);
}
function pickFile() { fileInput.value?.click(); }
// 批量导入：一次可多选，选中后「先整理、不解析」——把 File 列表交给整理台，
// 用户在里面逐本填书名 / 作者 / 归属导航 / 推荐语，确认后才 emit 给父级批量入库。
const organizeFiles = ref([]);
const defaultCategoryId = computed(() => {
  if (store.homeNav || store.activeCategoryId === 1) return null;
  return store.activeCategoryId === store.uncategorized.id ? null : store.activeCategoryId;
});
function onFile(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (files.length) organizeFiles.value = files;
}
function closeOrganize() { organizeFiles.value = []; }
function confirmOrganize(items) {
  organizeFiles.value = [];
  emit('import', items);
}

// 书目编辑台：给已入库的书补上「推荐语 / 作者 / 书名 / 归属导航」编辑能力。
// 顶部「编辑书目」按钮打开全部书单；搜索结果行的行内编辑按钮带 id 直接定位。
const editorOpen = ref(false);
const editorInitialId = ref(null);
function openEditor(id = null) {
  searchOpen.value = false;
  meOpen.value = false;
  editorInitialId.value = id || null;
  editorOpen.value = true;
}
async function onEditorSaved(payload) {
  const ids = Array.isArray(payload?.ids) ? payload.ids : [];
  const count = payload?.count ?? ids.length;
  await store.refreshBooks();
  // 把书架选中定位到刚编辑的那本：推荐语 / 作者 / 书名立刻回传到信息区，
  // 不用用户自己再去书架上找（这就是「回传到相对应的书架文本位置」）
  if (ids.length) {
    const target = books.value.findIndex(b => b.id === ids[ids.length - 1]);
    if (target >= 0) select(target);
  }
  flash(`已保存 ${count} 本书的信息`);
}

function openSearch() {
  meOpen.value = false;
  searchOpen.value = true;
  query.value = '';
  searchIndex.value = 0;
  nextTick(() => searchInput.value?.focus());
}
function closeSearch() { searchOpen.value = false; }
function moveResult(d) {
  const n = results.value.length;
  if (!n) return;
  searchIndex.value = (searchIndex.value + d + n) % n;
}
function openResult() {
  const b = results.value[searchIndex.value];
  if (b) openBook(b);
}
// 形态切换只在当前导航页内部完成，不改变导航归属
function goDiscover() { store.setView('discover'); meOpen.value = false; }
function goShelf() { store.setView('grid'); meOpen.value = false; }
function goRoot() { store.browseCategory(1); meOpen.value = false; }

// ---------------------------------------------------------- 批量管理
// 管理态只在书架上生效；「全部书籍」是视图不是分类，不能作为移动目标
const moveOptions = computed(() => store.categories.filter(c => c.name !== '全部书籍'));
const allSelected = computed(() =>
  books.value.length > 0 && books.value.every(b => selected.value.includes(b.id))
);

function toggleManage() {
  manage.value = !manage.value;
  selected.value = [];
  confirmOpen.value = false;
  meOpen.value = false;
  searchOpen.value = false;
}
function toggleSelect(book) {
  if (!book) return;
  const i = selected.value.indexOf(book.id);
  if (i >= 0) selected.value.splice(i, 1);
  else selected.value.push(book.id);
}
function toggleAll() {
  selected.value = allSelected.value ? [] : books.value.map(b => b.id);
}
function askDelete() {
  if (!selected.value.length || batchBusy.value) return;
  confirmOpen.value = true;
}
// 全局判重清理入口：按内容哈希找出重复组，保留每组最早一本，其余在当前视图内选中，
// 交给既有的「删除 + 二次确认」流程处理，绝不自动删数据。
async function findDuplicates() {
  if (batchBusy.value) return;
  batchBusy.value = true;
  try {
    const { groups, redundant } = await api.books.duplicates();
    if (!redundant) { flash('没有发现重复文件'); return; }
    const ids = groups.flatMap(g => g.books.slice(1).map(b => b.id));
    const visible = new Set(books.value.map(b => b.id));
    selected.value = ids.filter(id => visible.has(id));
    if (!selected.value.length) {
      flash(`发现 ${groups.length} 组重复，但多余副本不在当前视图，请到「全部书籍」页再试`);
      return;
    }
    flash(`发现 ${groups.length} 组重复，已选中 ${selected.value.length} 本多余副本（保留每组最早一本），确认后点「删除」`);
  } catch (err) {
    flash('查找重复失败：' + err.message);
  } finally {
    batchBusy.value = false;
  }
}
async function doMove() {
  if (!selected.value.length || batchBusy.value) return;
  batchBusy.value = true;
  try {
    const target = moveTarget.value === '' ? null : Number(moveTarget.value);
    const name = target === null
      ? '暂未分类'
      : (store.categories.find(c => c.id === target)?.name || '目标分类');
    const result = await store.batchBooks('move', selected.value, target);
    flash(`已把 ${result.moved} 本移到「${name}」`);
    selected.value = [];
    // 当前分类被搬空时收起管理条，避免停在空书架的操作态
    if (!books.value.length) manage.value = false;
  } catch (err) {
    flash('移动失败：' + err.message);
  } finally {
    batchBusy.value = false;
  }
}
async function doDelete() {
  if (!selected.value.length || batchBusy.value) return;
  batchBusy.value = true;
  try {
    const result = await store.batchBooks('delete', selected.value);
    confirmOpen.value = false;
    selected.value = [];
    // 删空后管理态自动退出，避免停在无书可选的操作条上
    if (!books.value.length) manage.value = false;
    flash(`已删除 ${result.removed} 本`);
  } catch (err) {
    flash('删除失败：' + err.message);
  } finally {
    batchBusy.value = false;
  }
}

// 切分类 / 切导航归属 / 切视图 / 退出管理态时清空勾选，避免误删看不见的书
watch(() => `${store.activeCategoryId}|${store.homeNav}`, () => { selected.value = []; });
watch(view, () => { selected.value = []; manage.value = false; confirmOpen.value = false; });

function onKey(e) {
  // 整理台 / 编辑台打开时快捷键全部让给它们（各自处理 ESC 与输入框）
  if (organizeFiles.value.length || editorOpen.value) return;
  if (e.key === 'Escape') {
    if (confirmOpen.value) { confirmOpen.value = false; return; }
    if (searchOpen.value) { closeSearch(); return; }
    if (meOpen.value) { meOpen.value = false; return; }
    if (manage.value) { toggleManage(); }
    return;
  }
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
  if (searchOpen.value || meOpen.value || manage.value || confirmOpen.value) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); return; }
  if (view.value !== 'discover' || !books.value.length) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
}

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <section class="home">
    <div class="home-fx" aria-hidden="true"></div>

    <header class="home-top">
      <!-- 面包屑统一为纯文本位置标签：发现页 / 分类页都不可点、不触发回主页；
           回主页只保留左上角品牌图标与左侧 #0 发现两个明确入口 -->
      <div class="home-chip" aria-label="当前位置">
        <span class="chip-dot" aria-hidden="true"></span>
        <span class="chip-root">书斋</span>
        <span class="chip-sep" aria-hidden="true">/</span>
        <span class="chip-cur">{{ store.homeNav ? '发现' : categoryTitle }}</span>
      </div>
      <span class="app-label top-label">READING / ARCHIVE</span>
      <span class="top-spacer"></span>
      <button
        class="icon-btn meta-btn"
        :class="{ busy: metaBusy }"
        aria-label="重新识别书名与作者"
        title="重新识别书名与作者"
        :disabled="metaBusy"
        @click="reidentify"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 12a8 8 0 1 1-2.6-5.9" />
          <path d="M20 4v4.5h-4.5" />
        </svg>
      </button>
      <button class="icon-btn search-btn" aria-label="搜索书籍" title="搜索（/）" @click="openSearch">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M15.8 15.8 20 20" />
        </svg>
      </button>
      <button
        class="icon-btn edit-btn"
        aria-label="编辑书目信息"
        title="编辑书目信息：修改已有书籍的书名 / 作者 / 分类 / 推荐语"
        @click="openEditor()"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
        </svg>
      </button>
      <label class="home-import" title="批量导入：一次可选多本，先整理再入库">
        <span class="import-ico" aria-hidden="true">＋</span>
        <span>导入</span>
        <input
          ref="fileInput"
          type="file"
          multiple
          accept=".pdf,.txt,.md,.markdown,.docx,.epub,.pptx"
          aria-label="批量导入文件（可多选）"
          @change="onFile"
        />
      </label>
      <!-- 外链：源码仓库。新窗口打开，rel 切断 opener，避免被打开页反向操作本页 -->
      <a
        class="icon-btn repo-btn"
        :href="REPO_URL"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="开源仓库（GitHub，在新窗口打开）"
        title="GitHub 仓库：appkr-cn/reader"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
        </svg>
      </a>
      <span v-if="metaMsg" class="meta-toast" role="status">{{ metaMsg }}</span>
    </header>

    <div class="home-scroll">
      <div class="home-inner">
        <!-- 空书架 / 空分类 -->
        <div v-if="!books.length" class="empty">
          <div class="empty-mark" aria-hidden="true">
            <span></span><span></span><span></span><span></span><span></span>
          </div>
          <p class="app-label">{{ allBooks.length ? 'EMPTY SHELF / 空分类' : 'NO.000 / EMPTY ARCHIVE' }}</p>
          <h1 class="empty-title">{{ allBooks.length ? '这个分类还没有书' : '书架还是空的' }}</h1>
          <p v-if="allBooks.length" class="empty-desc">
            「{{ categoryTitle }}」里还没有内容。可以导入新书，或先回到全部书籍。
          </p>
          <p v-else class="empty-desc">
            导入 PDF、Markdown 或 TXT。文本型 PDF 会自动生成目录与章节，<br />
            图片型 PDF 按原页阅读并用缩略图做目录。
          </p>
          <button class="empty-cta app-cut" @click="pickFile">
            导入到「{{ categoryTitle }}」
            <span aria-hidden="true">↗</span>
          </button>
          <button v-if="allBooks.length" class="empty-link" @click="goRoot">查看全部书籍</button>
          <p v-else class="empty-note">支持 .pdf / .md / .markdown / .txt，单文件不超过 300 MB</p>
        </div>

        <!-- 目录 -->
        <div v-else class="catalog">
          <!-- 区块头只做栏目标识；版式切换统一收敛到底部 dock 一处，
               不再与左侧「发现 / 全部书籍」导航撞名，也不重复放第二组切换 -->
          <header class="sec-head">
            <span class="sec-idx">01</span>
            <span class="app-label">CATALOG</span>
            <span class="app-dots" aria-hidden="true"></span>
          </header>

          <div class="sec-title-row">
            <h2 class="sec-title">{{ store.homeNav ? '最近更新' : categoryTitle }}</h2>
            <span class="sec-count">{{ pad3(books.length) }} 本</span>
            <span v-if="view === 'grid' && !manage" class="sec-tip">点击封面进入阅读</span>
            <button
              v-if="view === 'grid'"
              class="manage-toggle"
              :class="{ on: manage }"
              :aria-pressed="manage"
              @click="toggleManage"
            >{{ manage ? '完成' : '管理' }}</button>
          </div>

          <BookCoverGrid
            v-if="view === 'grid'"
            :books="books"
            :selectable="manage"
            :selected="selected"
            @open="openBook"
            @toggle="toggleSelect"
          />

          <template v-else>
            <!-- 书脊默认陈列、不选中任何书；一旦交互就把 activeIndex 传下去，
                 让书脊标出当前书并自动滚到可见位置，与下方信息区始终对应 -->
            <BookShelf3D
              :books="books"
              :active-index="activeIndex"
              @select="select"
              @step="step"
            />

            <div v-if="current" class="book-info app-reveal">
              <div class="info-main">
                <p class="info-kicker app-label">NO.{{ pad3(index + 1) }}</p>
                <!-- 书名 + 推荐语同一行：书名在前、推荐语紧随其后（过长各自截断，悬停可看全文） -->
                <div class="info-head">
                  <h3 class="info-title">{{ current.title }}</h3>
                  <p
                    v-if="current.recommendation"
                    class="info-reco"
                    :title="current.recommendation"
                  >
                    <span class="reco-mark" aria-hidden="true">“</span>{{ current.recommendation }}
                  </p>
                </div>
                <p class="info-meta">{{ current.author || '未署名' }}</p>
              </div>
              <button class="open-btn app-cut" @click="openBook(current)">
                <span>{{ currentProgress > 0 ? '继续阅读' : '开始阅读' }}</span>
                <span class="open-arrow" aria-hidden="true">↗</span>
              </button>
            </div>

            <div class="carousel-ctrl">
              <button class="step-btn" aria-label="上一本" @click="step(-1)">‹</button>
              <span class="ctrl-count">
                <strong>{{ pad(index + 1) }}</strong>
                <em>/</em>
                <span>{{ pad(books.length) }}</span>
              </span>
              <button class="step-btn" aria-label="下一本" @click="step(1)">›</button>
              <span class="ctrl-hint">拖动 / ← → 换书 · 开卷用下方按钮</span>
            </div>

            <div class="end-mark" aria-hidden="true">
              <span></span><b>已经到底了</b><span></span>
            </div>
          </template>

          <footer class="home-stats">
            <div class="stat"><span class="stat-num">{{ pad3(allBooks.length) }}</span><span class="app-label">本藏书</span></div>
            <div class="stat"><span class="stat-num">{{ pad(categoryCount) }}</span><span class="app-label">个分类</span></div>
            <div class="stat"><span class="stat-num">{{ pad(readingCount) }}</span><span class="app-label">本在读</span></div>
            <div class="stat"><span class="stat-num">{{ pad3(chapterTotal) }}</span><span class="app-label">个章节</span></div>
            <span class="stats-note">ARCHIVE / LOCAL</span>
          </footer>
        </div>
      </div>
    </div>

    <!-- 批量管理操作条：进入管理态后替代底部入口，避免两条栏挤在一起 -->
    <div v-if="manage" class="manage-bar" role="toolbar" aria-label="批量管理">
      <button class="mb-check" :class="{ on: allSelected }" @click="toggleAll">
        <span class="mb-box" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 12.5 10 17.5 19 7.5" /></svg>
        </span>
        <span>{{ allSelected ? '取消全选' : '全选' }}</span>
      </button>
      <span class="mb-count"><strong>{{ pad(selected.length) }}</strong> / {{ pad(books.length) }}</span>
      <button class="mb-btn" :disabled="batchBusy" title="按文件内容找出重复副本，选中多余本（保留每组最早一本）" @click="findDuplicates">找出重复</button>
      <span class="mb-spacer"></span>
      <div class="mb-move">
        <select v-model="moveTarget" :disabled="!selected.length || batchBusy" aria-label="选择目标分类">
          <option value="">暂未分类</option>
          <option v-for="c in moveOptions" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
        <button class="mb-btn" :disabled="!selected.length || batchBusy" @click="doMove">移动到</button>
      </div>
      <button class="mb-btn danger" :disabled="!selected.length || batchBusy" @click="askDelete">删除</button>
      <button class="mb-btn ghost" @click="toggleManage">完成</button>
    </div>

    <!-- 唯一的版式切换入口：只说「这批书怎么摆」，版式名「宫格 / 书架」
         （书架 = 横排书脊陈列，不与左侧导航的「发现 / 全部书籍」重名）；
         竖线后是全局工具 -->
    <nav v-if="!manage" class="dock" aria-label="工具与版式切换">
      <button class="dock-view" :class="{ on: view === 'grid' && !meOpen }" title="切换为书封宫格版式（留在当前页）" @click="goShelf">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 4.5h4v15H4zM9.5 4.5h4v15h-4zM15 4.5h5v15h-5z" />
        </svg>
        <span>宫格</span>
      </button>
      <button class="dock-view" :class="{ on: view === 'discover' && !meOpen }" title="切换为书架（横排书脊）版式（留在当前页）" @click="goDiscover">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M15.5 8.5l-2 5-5 2 2-5z" />
        </svg>
        <span>书架</span>
      </button>
      <span class="dock-sep" aria-hidden="true"></span>
      <button class="dock-tool" @click="pickFile">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z" />
        </svg>
        <span>本地</span>
      </button>
      <button class="dock-tool" :class="{ on: meOpen }" @click="meOpen = !meOpen">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="8.5" r="3.6" />
          <path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />
        </svg>
        <span>我的</span>
      </button>
    </nav>

    <!-- 搜索 -->
    <Transition name="fade">
      <div v-if="searchOpen" class="search-layer" @click.self="closeSearch">
        <section class="search-panel" role="dialog" aria-modal="true" aria-label="搜索书籍">
          <header class="search-head">
            <span class="app-label">SEARCH / 检索</span>
            <button class="esc-btn" @click="closeSearch">ESC</button>
          </header>
          <div class="search-row">
            <svg class="search-ico" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M15.8 15.8 20 20" />
            </svg>
            <input
              ref="searchInput"
              v-model="query"
              type="text"
              placeholder="书名 / 作者 / 分类"
              aria-label="搜索书名、作者或分类"
              @keydown.down.prevent="moveResult(1)"
              @keydown.up.prevent="moveResult(-1)"
              @keydown.enter.prevent="openResult"
            />
            <span class="search-count">{{ pad(results.length) }}</span>
          </div>

          <div class="search-results">
            <div
              v-for="(b, i) in results"
              :key="b.id"
              class="result-item"
              :class="{ on: i === searchIndex }"
              @mouseenter="searchIndex = i"
            >
              <button class="result-row" @click="openBook(b)">
                <span class="result-no">{{ pad(i + 1) }}</span>
                <span class="result-main">
                  <strong>{{ b.title }}</strong>
                  <small>{{ b.author || '未署名' }}</small>
                </span>
                <span class="result-arrow" aria-hidden="true">↗</span>
              </button>
              <button
                class="result-edit"
                :aria-label="`编辑《${b.title}》信息`"
                title="编辑这本书的书名 / 作者 / 分类 / 推荐语"
                @click.stop="openEditor(b.id)"
              >✎</button>
            </div>
            <p v-if="!results.length" class="result-empty">没有匹配的书籍</p>
          </div>

          <footer class="search-foot">
            <span>↑↓ 选择</span>
            <span>ENTER 打开</span>
            <span>ESC 关闭</span>
          </footer>
        </section>
      </div>
    </Transition>

    <!-- 我的 / 概览 -->
    <Transition name="fade">
      <div v-if="meOpen" class="me-layer" @click.self="meOpen = false">
        <section class="me-panel" role="dialog" aria-modal="true" aria-label="书库概览">
          <header class="me-head">
            <span class="app-label">02 / PROFILE · 概览</span>
            <button class="esc-btn" @click="meOpen = false">关闭</button>
          </header>
          <h3 class="me-title">书斋 · 本地档案</h3>
          <div class="me-stats">
            <div><strong>{{ pad3(allBooks.length) }}</strong><span>藏书</span></div>
            <div><strong>{{ pad(categoryCount) }}</strong><span>分类</span></div>
            <div><strong>{{ pad(readingCount) }}</strong><span>在读</span></div>
            <div><strong>{{ pad3(chapterTotal) }}</strong><span>章节</span></div>
          </div>
          <div class="me-block">
            <p class="app-label">READING THEME / 阅读主题</p>
            <div class="theme-row">
              <button
                v-for="t in [['eyeCare','护眼','#e9f0e4'],['yabei','雅黑','#202124'],['dark','夜间','#16181c'],['sepia','羊皮纸','#e8dcc3']]"
                :key="t[0]"
                class="theme-cell"
                :class="{ on: store.settings.theme === t[0] }"
                @click="store.updateSetting('theme', t[0])"
              >
                <span class="theme-dot" :style="{ background: t[2] }"></span>
                <span>{{ t[1] }}</span>
              </button>
            </div>
            <p class="me-note">主题只影响阅读区；界面会跟随明暗自动切换。</p>
          </div>
          <div class="me-actions">
            <button class="me-btn" @click="pickFile">导入本地文件</button>
            <button class="me-btn ghost" @click="openSearch">搜索书库</button>
          </div>
        </section>
      </div>
    </Transition>
    <!-- 批量导入整理台：选完文件先整理，确认后才解析入库 -->
    <ImportOrganize
      v-if="organizeFiles.length"
      :files="organizeFiles"
      :categories="store.categories"
      :default-category-id="defaultCategoryId"
      @close="closeOrganize"
      @confirm="confirmOrganize"
    />

    <!-- 书目编辑台：已有书籍的书名 / 作者 / 分类 / 推荐语；Teleport 到 body 避免被 home 容器裁剪 -->
    <Teleport to="body">
      <BookEditor
        v-if="editorOpen"
        :books="store.books"
        :categories="store.categories"
        :initial-id="editorInitialId"
        :scope-category-id="editorScopeCategoryId"
        :scope-name="editorScopeName"
        @close="editorOpen = false"
        @saved="onEditorSaved"
      />
    </Teleport>

    <!-- 批量删除确认 -->
    <Transition name="fade">
      <div v-if="confirmOpen" class="confirm-layer" @click.self="confirmOpen = false">
        <section class="confirm-panel" role="dialog" aria-modal="true" aria-label="确认删除">
          <header class="confirm-head">
            <span class="app-label">DELETE / 确认删除</span>
            <button class="esc-btn" @click="confirmOpen = false">ESC</button>
          </header>
          <h3 class="confirm-title">删除 {{ selected.length }} 本书？</h3>
          <p class="confirm-desc">
            原文件、解析缓存与阅读进度会一起删除，此操作不可撤销。
          </p>
          <div class="confirm-actions">
            <button class="mb-btn ghost" @click="confirmOpen = false">取消</button>
            <button class="mb-btn danger solid" :disabled="batchBusy" @click="doDelete">
              {{ batchBusy ? '删除中…' : '确认删除' }}
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.home {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--app-bg);
  color: var(--app-ink);
  font-family: var(--app-sans);
  isolation: isolate;
}
.home-fx {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-image:
    linear-gradient(to right, var(--app-grid) 1px, transparent 1px),
    linear-gradient(to bottom, var(--app-grid) 1px, transparent 1px);
  background-size: 56px 56px;
  mask-image: radial-gradient(120% 70% at 50% 0%, #000 20%, transparent 78%);
}

/* ------------------------------------------------------------- 顶栏 */
.home-top {
  position: relative;
  z-index: 3;
  flex: 0 0 auto;
  height: 58px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 28px;
  border-bottom: 1px solid var(--app-line);
  background: color-mix(in srgb, var(--app-bg) 86%, transparent);
  backdrop-filter: blur(10px);
}
.home-top::after {
  content: "";
  position: absolute;
  left: 28px;
  bottom: -1px;
  width: 46px;
  height: 2px;
  background: var(--app-accent);
}
/* 位置面包屑：所有导航页统一为纯文本，不再是按钮、不挂跳转、无 hover 可点暗示 */
.home-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 9px 5px 7px;
  border: 1px solid transparent;
  border-radius: 2px;
  background: transparent;
  color: var(--app-ink);
  font-size: var(--app-fs-note);
  cursor: default;
  user-select: none;
}
.chip-dot { width: 6px; height: 6px; background: var(--app-accent); }
.chip-root { font-weight: 600; letter-spacing: 0.04em; }
.chip-sep { color: var(--app-dim); }
.chip-cur { color: var(--app-muted); }
.top-label { margin-left: 2px; }
.top-spacer { flex: 1; }

.icon-btn {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  cursor: pointer;
  transition: color 0.18s, border-color 0.18s, background 0.18s;
}
.icon-btn:hover { color: var(--app-ink); border-color: var(--app-line-strong); background: var(--app-panel); }
.icon-btn svg {
  width: 16px; height: 16px; fill: none; stroke: currentColor;
  stroke-width: 1.6; stroke-linecap: round;
}
.icon-btn:disabled { opacity: 0.6; cursor: progress; }
/* 仓库入口用的是实心 GitHub 标记：清掉线性图标的 stroke、只留 fill，
   尺寸收到 15px 与 16px 线性图标视觉等重；<a> 要显式去掉下划线 */
.repo-btn { text-decoration: none; }
.repo-btn svg { width: 15px; height: 15px; fill: currentColor; stroke: none; }
.meta-btn svg { transition: transform 0.2s var(--app-ease); }
.meta-btn:hover:not(:disabled) svg { transform: rotate(-90deg); }
.meta-btn.busy svg { animation: meta-spin 0.9s linear infinite; }
@keyframes meta-spin { to { transform: rotate(360deg); } }
.meta-toast {
  position: absolute;
  right: 28px;
  top: 64px;
  z-index: 40;
  padding: 7px 11px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-panel);
  color: var(--app-ink);
  box-shadow: var(--app-shadow);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.04em;
  white-space: nowrap;
  animation: meta-in 0.2s var(--app-ease);
}
@keyframes meta-in {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}

.home-import {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 16px;
  border: 1px solid var(--app-ink);
  background: var(--app-ink);
  color: var(--app-panel);
  font-size: var(--app-fs-note);
  font-weight: 500;
  letter-spacing: 0.04em;
  cursor: pointer;
  clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
  transition: opacity 0.18s;
}
.home-import:hover { opacity: 0.86; }
.home-import input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.import-ico { font-size: 14px; line-height: 1; }

/* ------------------------------------------------------------- 滚动区 */
.home-scroll {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}
.home-inner {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 30px 44px 28px;
}

/* ------------------------------------------------------------- 区块头 */
.sec-head { display: flex; align-items: center; gap: 12px; }
.sec-idx {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--app-accent);
  color: var(--app-accent-ink);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  font-weight: 700;
  letter-spacing: 0.02em;
}
.sec-head .app-label { color: var(--app-muted); font-size: var(--app-fs-micro); }

.sec-title-row {
  display: flex;
  align-items: baseline;
  gap: 14px;
  margin: 10px 0 18px;
}
.sec-title {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--app-ink);
}
.sec-count {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  color: var(--app-dim);
}
.sec-tip {
  margin-left: auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  color: var(--app-dim);
}
.manage-toggle {
  margin-left: auto;
  padding: 5px 12px;
  border: 1px solid var(--app-line-strong);
  background: transparent;
  color: var(--app-muted);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  cursor: pointer;
  transition: color 0.18s, border-color 0.18s, background 0.18s;
}
.sec-tip + .manage-toggle { margin-left: 12px; }
.manage-toggle:hover { color: var(--app-ink); border-color: var(--app-ink); }
.manage-toggle.on {
  background: var(--app-ink);
  border-color: var(--app-ink);
  color: var(--app-panel);
}

/* ------------------------------------------------------------- 批量管理条 */
.manage-bar {
  position: relative;
  z-index: 4;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(760px, calc(100% - 40px));
  margin: 0 auto 14px;
  padding: 8px 12px;
  border: 1px solid var(--app-line-strong);
  border-radius: 3px;
  background: color-mix(in srgb, var(--app-panel) 94%, transparent);
  backdrop-filter: blur(12px);
  box-shadow: var(--app-shadow);
  animation: meta-in 0.2s var(--app-ease);
}
.mb-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px 6px 6px;
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-muted);
  font-size: var(--app-fs-note);
  letter-spacing: 0.04em;
  cursor: pointer;
}
.mb-check:hover { border-color: var(--app-line-strong); color: var(--app-ink); }
.mb-box {
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--app-line-strong);
  color: transparent;
  transition: background 0.16s, border-color 0.16s, color 0.16s;
}
.mb-box svg { width: 11px; height: 11px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.mb-check.on { color: var(--app-ink); border-color: var(--app-ink); }
.mb-check.on .mb-box { background: var(--app-accent); border-color: var(--app-accent); color: var(--app-accent-ink); }
.mb-count {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  color: var(--app-dim);
  font-variant-numeric: tabular-nums;
}
.mb-count strong { color: var(--app-ink); font-weight: 600; }
.mb-spacer { flex: 1; }
.mb-move { display: flex; align-items: stretch; }
.mb-move select {
  max-width: 150px;
  padding: 6px 8px;
  border: 1px solid var(--app-line);
  border-right: 0;
  border-radius: 0;
  background: var(--app-panel);
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: var(--app-fs-note);
  cursor: pointer;
}
.mb-move select:disabled { color: var(--app-dim); cursor: not-allowed; }
.mb-btn {
  padding: 6px 12px;
  border: 1px solid var(--app-line-strong);
  background: transparent;
  color: var(--app-ink);
  font-size: var(--app-fs-note);
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: opacity 0.18s, background 0.18s, border-color 0.18s, color 0.18s;
}
.mb-btn:hover:not(:disabled) { border-color: var(--app-ink); }
.mb-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.mb-btn.ghost { color: var(--app-muted); }
.mb-btn.danger { color: #b4453a; border-color: color-mix(in srgb, #b4453a 45%, var(--app-line)); }
.mb-btn.danger:hover:not(:disabled) { border-color: #b4453a; }
.mb-btn.danger.solid {
  background: #b4453a;
  border-color: #b4453a;
  color: #fff;
}
.mb-btn.danger.solid:hover:not(:disabled) { opacity: 0.88; }

/* ------------------------------------------------------------- 删除确认 */
.confirm-layer {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--app-backdrop);
  backdrop-filter: blur(6px);
}
.confirm-panel {
  width: min(400px, 100%);
  padding-bottom: 18px;
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  background: var(--app-panel);
  box-shadow: var(--app-shadow);
  animation: panel-in 0.24s var(--app-ease-out);
}
.confirm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 16px;
  border-bottom: 1px solid var(--app-line);
}
.confirm-title { margin: 18px 16px 8px; font-size: 18px; font-weight: 700; color: var(--app-ink); }
.confirm-desc { margin: 0 16px 18px; font-size: var(--app-fs-desc); line-height: 1.8; color: var(--app-muted); }
.confirm-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 0 16px; }

/* ------------------------------------------------------------- 书籍信息 */
.book-info {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  margin-top: 4px;
  padding: 18px 20px;
  border: 1px solid var(--app-line);
  background: var(--app-panel);
  border-radius: var(--app-radius);
  position: relative;
}
.book-info::before {
  content: "";
  position: absolute;
  top: -1px;
  left: -1px;
  width: 12px;
  height: 12px;
  border-top: 1px solid var(--app-line-strong);
  border-left: 1px solid var(--app-line-strong);
}
.info-main { min-width: 0; flex: 1; }
.info-kicker { margin: 0 0 4px; color: var(--app-muted); }
.info-title {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.info-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 8px 0 0;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.06em;
  color: var(--app-muted);
}
/* 书名行：书名 + 紧随其后的推荐语，同一基线排布；两者都允许收缩截断，避免长书名挤掉推荐语 */
.info-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
}
.info-head .info-title { flex: 0 1 auto; min-width: 0; }
/* 推荐语：书名右侧的引文行，属于「开始阅读」信息区，不额外开卡片 */
.info-reco {
  flex: 0 1 auto;
  min-width: 0;
  max-width: min(52%, 420px);
  margin: 0;
  padding: 0;
  font-family: var(--app-serif);
  font-size: var(--app-fs-desc);
  line-height: 1.4;
  color: var(--app-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.reco-mark {
  margin-right: 2px;
  font-family: var(--app-serif);
  font-size: 15px;
  line-height: 1;
  color: var(--app-accent-strong);
  opacity: 0.7;
}

.open-btn {
  position: relative;
  isolation: isolate;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 14px;
  padding: 11px 16px;
  border: 1px solid var(--app-ink);
  background: var(--app-ink);
  color: var(--app-panel);
  font-size: var(--app-fs-note);
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: opacity 0.18s;
}
/* border-beam：一段荧光光弧沿按钮内缘循环流动。
   颜色只用 02 色彩系统的 --app-accent*（荧光黄绿），光弧仅 1.5px、面积 < 5%，
   遵循「荧光绿只做标记/激活线、不铺面、不用作正文」。切角由 .app-cut 的
   clip-path 一并裁出；reduced-motion 下光束静止并淡出，回到普通主按钮。 */
.open-btn::before {
  content: "";
  position: absolute;
  inset: -100%;
  z-index: 0;
  background: conic-gradient(
    from var(--app-beam-angle),
    transparent 0deg,
    transparent 246deg,
    var(--app-accent-soft) 288deg,
    var(--app-accent-strong) 322deg,
    var(--app-accent) 348deg,
    transparent 360deg
  );
  animation: app-beam-spin 3.6s linear infinite;
  pointer-events: none;
}
.open-btn::after {
  content: "";
  position: absolute;
  inset: 1.5px;
  z-index: 0;
  background: var(--app-ink);
  pointer-events: none;
}
.open-btn > span { position: relative; z-index: 1; }
.open-btn:hover { opacity: 0.86; }
.open-arrow { font-size: 14px; transition: transform 0.2s var(--app-ease); }
.open-btn:hover .open-arrow { transform: translate(2px, -2px); }

/* ------------------------------------------------------------- 轮播控制 */
.carousel-ctrl {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
  margin-top: 14px;
}
.step-btn {
  width: 30px;
  height: 30px;
  border: 1px solid var(--app-line);
  border-radius: 2px;
  background: transparent;
  color: var(--app-muted);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.18s, color 0.18s;
}
.step-btn:hover { border-color: var(--app-line-strong); color: var(--app-ink); }
.ctrl-count {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.16em;
  color: var(--app-dim);
  display: inline-flex;
  gap: 6px;
  align-items: baseline;
}
.ctrl-count strong { color: var(--app-ink); font-weight: 600; }
.ctrl-count em { font-style: normal; opacity: 0.5; }
.ctrl-hint {
  position: absolute;
  right: 0;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.08em;
  color: var(--app-dim);
}
.carousel-ctrl { position: relative; }

.end-mark {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 26px auto 0;
  max-width: 520px;
}
.end-mark span {
  flex: 1;
  height: 1px;
  background: linear-gradient(to right, transparent, var(--app-line-strong));
}
.end-mark span:last-child { background: linear-gradient(to left, transparent, var(--app-line-strong)); }
.end-mark b {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  font-weight: 500;
  letter-spacing: 0.18em;
  color: var(--app-dim);
}

/* ------------------------------------------------------------- 统计 */
.home-stats {
  display: flex;
  align-items: flex-end;
  gap: 34px;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--app-line);
}
.stat { display: flex; flex-direction: column; gap: 3px; }
.stat-num {
  font-family: var(--app-mono);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--app-ink);
  font-variant-numeric: tabular-nums;
}
.stat .app-label { font-size: var(--app-fs-micro); letter-spacing: 0.14em; }
.stats-note {
  margin-left: auto;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.2em;
  color: var(--app-dim);
}

/* ------------------------------------------------------------- 空态 */
.empty {
  min-height: calc(100vh - 250px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 40px 20px;
}
.empty-mark {
  display: flex;
  align-items: flex-end;
  gap: 5px;
  height: 96px;
  margin-bottom: 26px;
}
.empty-mark span {
  display: block;
  width: 11px;
  border: 1px solid var(--app-line-strong);
  background: var(--app-cover-paper);
}
.empty-mark span:nth-child(1) { height: 62px; }
.empty-mark span:nth-child(2) { height: 82px; background: var(--app-cover-ink); }
.empty-mark span:nth-child(3) { height: 72px; }
.empty-mark span:nth-child(4) { height: 90px; background: var(--app-cover-stone); }
.empty-mark span:nth-child(5) { height: 56px; }
.empty-title {
  margin: 10px 0 12px;
  font-size: 34px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--app-ink);
}
.empty-desc {
  margin: 0 0 26px;
  font-size: var(--app-fs-desc);
  line-height: 1.9;
  color: var(--app-muted);
}
.empty-cta {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  padding: 12px 22px;
  border: 1px solid var(--app-ink);
  background: var(--app-ink);
  color: var(--app-panel);
  font-size: 13px;
  letter-spacing: 0.06em;
  cursor: pointer;
}
.empty-cta:hover { opacity: 0.86; }
.empty-link {
  margin-top: 14px;
  border: 0;
  border-bottom: 1px solid var(--app-line-strong);
  background: transparent;
  color: var(--app-muted);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  padding: 2px 0;
  cursor: pointer;
}
.empty-link:hover { color: var(--app-ink); border-bottom-color: var(--app-ink); }
.empty-note {
  margin: 18px 0 0;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  color: var(--app-dim);
}

/* ------------------------------------------------------------- 底部入口 */
.dock {
  position: relative;
  z-index: 4;
  flex: 0 0 auto;
  display: flex;
  align-items: stretch;
  width: min(520px, calc(100% - 40px));
  margin: 0 auto 14px;
  border: 1px solid var(--app-line);
  border-radius: 3px;
  background: color-mix(in srgb, var(--app-panel) 92%, transparent);
  backdrop-filter: blur(12px);
  box-shadow: var(--app-shadow);
  overflow: hidden;
}
.dock button {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 9px 0 8px;
  border: 0;
  border-right: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-dim);
  cursor: pointer;
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  position: relative;
  transition: color 0.18s, background 0.18s;
}
.dock button:last-of-type { border-right: 0; }
/* 「版式」与「工具」分组：一条竖线，避免四个按钮看起来是同一类操作 */
.dock-sep {
  flex: 0 0 1px;
  align-self: stretch;
  margin: 11px 0;
  background: var(--app-line-strong);
}
.dock button svg {
  width: 17px; height: 17px; fill: none; stroke: currentColor;
  stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round;
}
.dock button:hover { color: var(--app-ink); background: var(--app-panel-soft); }
.dock button.on { color: var(--app-ink); }
.dock button.on::before {
  content: "";
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 18px;
  height: 2px;
  background: var(--app-accent);
}

/* ------------------------------------------------------------- 搜索 */
.search-layer,
.me-layer {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 9vh 20px 40px;
  background: var(--app-backdrop);
  backdrop-filter: blur(6px);
}
.search-panel {
  width: min(640px, 100%);
  background: var(--app-panel);
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  box-shadow: var(--app-shadow);
  animation: panel-in 0.28s var(--app-ease-out);
}
@keyframes panel-in {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}
.search-head,
.me-head {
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
.search-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 18px;
  border-bottom: 1px solid var(--app-line);
}
.search-ico {
  width: 18px; height: 18px; flex: 0 0 auto;
  fill: none; stroke: var(--app-dim);
  stroke-width: 1.6; stroke-linecap: round;
}
.search-row input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--app-ink);
  font-family: var(--app-sans);
  font-size: 18px;
  letter-spacing: 0.02em;
}
.search-row input::placeholder { color: var(--app-dim); }
.search-count {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
  letter-spacing: 0.1em;
}
.search-results {
  max-height: 48vh;
  overflow-y: auto;
  padding: 6px 0;
}
/* 搜索结果行：外层 .result-item 承载 hover / 选中态，内层仍是 <button class="result-row">，
   右侧并排一个行内「编辑」入口，找到书即可直接改信息（不进入阅读页） */
.result-item { position: relative; display: flex; align-items: stretch; }
.result-row {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 11px 18px;
  border: 0;
  border-left: 2px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.result-item:hover .result-row,
.result-item.on .result-row { background: var(--app-panel-soft); border-left-color: var(--app-accent); }
.result-edit {
  flex: 0 0 42px;
  border: 0;
  border-left: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-muted);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.result-item:hover .result-edit,
.result-item.on .result-edit { background: var(--app-panel-soft); }
.result-edit:hover,
.result-edit:focus-visible { color: var(--app-accent-strong); background: var(--app-panel) !important; }
.result-no {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  color: var(--app-dim);
  letter-spacing: 0.1em;
  width: 22px;
}
.result-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.result-main strong {
  font-size: 14px;
  font-weight: 600;
  color: var(--app-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.result-main small {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.04em;
  color: var(--app-muted);
}
.result-arrow { color: var(--app-dim); font-size: 13px; }
.result-item:hover .result-arrow,
.result-item.on .result-arrow { color: var(--app-accent-strong); }
.result-empty {
  margin: 0;
  padding: 34px 18px;
  text-align: center;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  color: var(--app-dim);
}
.search-foot {
  display: flex;
  gap: 18px;
  padding: 10px 18px;
  border-top: 1px solid var(--app-line);
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.12em;
  color: var(--app-dim);
}

/* ------------------------------------------------------------- 我的 */
.me-layer { align-items: center; padding-top: 40px; }
.me-panel {
  width: min(430px, 100%);
  background: var(--app-panel);
  border: 1px solid var(--app-line-strong);
  border-radius: 2px;
  box-shadow: var(--app-shadow);
  padding-bottom: 18px;
  animation: panel-in 0.28s var(--app-ease-out);
}
.me-title {
  margin: 16px 18px 12px;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.me-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin: 0 18px;
  border: 1px solid var(--app-line);
}
.me-stats div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-right: 1px solid var(--app-line);
}
.me-stats div:last-child { border-right: 0; }
.me-stats strong {
  font-family: var(--app-mono);
  font-size: 17px;
  font-weight: 500;
  color: var(--app-ink);
}
.me-stats span {
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.1em;
  color: var(--app-dim);
}
.me-block { margin: 18px 18px 0; }
.me-block .app-label { margin-bottom: 9px; }
.theme-row { display: flex; gap: 7px; }
.theme-cell {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 4px;
  border: 1px solid var(--app-line);
  background: transparent;
  color: var(--app-muted);
  font-size: var(--app-fs-micro);
  cursor: pointer;
  letter-spacing: 0.06em;
}
.theme-cell:hover { border-color: var(--app-line-strong); }
.theme-cell.on { border-color: var(--app-accent-strong); color: var(--app-ink); }
.theme-dot { width: 18px; height: 18px; border: 1px solid var(--app-line-strong); border-radius: 50%; }
.me-note {
  margin: 9px 0 0;
  font-size: var(--app-fs-note);
  line-height: 1.6;
  color: var(--app-dim);
}
.me-actions { display: flex; gap: 8px; margin: 18px 18px 0; }
.me-btn {
  flex: 1;
  padding: 9px 10px;
  border: 1px solid var(--app-ink);
  background: var(--app-ink);
  color: var(--app-panel);
  font-size: var(--app-fs-note);
  letter-spacing: 0.06em;
  cursor: pointer;
}
.me-btn.ghost {
  background: transparent;
  color: var(--app-ink);
  border-color: var(--app-line-strong);
}
.me-btn:hover { opacity: 0.86; }

/* ------------------------------------------------------------- 过渡 */
.fade-enter-active, .fade-leave-active { transition: opacity 0.22s var(--app-ease); }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* ------------------------------------------------------------- 响应式 */
@media (max-width: 1180px) {
  .home-inner { padding: 26px 28px; }
  .info-title { font-size: 24px; }
  .ctrl-hint { display: none; }
}
@media (max-width: 900px) {
  .home-top { padding: 0 16px; gap: 10px; }
  .top-label { display: none; }
  .home-inner { padding: 22px 18px; }
  .sec-title { font-size: 23px; }
  .sec-tip { display: none; }
  .book-info { flex-direction: column; align-items: stretch; gap: 16px; }
  /* 窄屏放不下同行时，推荐语换到书名下方，仍紧贴书名 */
  .info-head { flex-wrap: wrap; gap: 6px 12px; }
  .info-reco { max-width: 100%; }
  .open-btn { justify-content: center; }
  .home-stats { gap: 20px; flex-wrap: wrap; }
  .stats-note { display: none; }
  .dock { width: calc(100% - 24px); margin-bottom: 10px; }
  .manage-bar { width: calc(100% - 24px); margin-bottom: 10px; flex-wrap: wrap; row-gap: 8px; }
  .mb-spacer { display: none; }
  .mb-move { margin-left: auto; }
  .mb-move select { max-width: 116px; }
}
@media (prefers-reduced-motion: reduce) {
  .search-panel, .me-panel { animation: none; }
  /* 尊重减少动效：光束停止旋转并淡出，按钮回到普通墨底主按钮 */
  .open-btn::before { animation: none; opacity: 0; }
}
@media (max-width: 620px) {
  /* 极窄屏顶栏优先保住导入 / 搜索 / 编辑 / 识别：外链入口让位，地址在 README 里 */
  .repo-btn { display: none; }
}
</style>
