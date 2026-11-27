<script setup>
import { ref, computed, onMounted } from 'vue';
import { useReaderStore } from '../stores/reader';
import SideNav from '../components/SideNav.vue';
import HomePane from '../components/HomePane.vue';
import TocSidebar from '../components/TocSidebar.vue';
import ReadingSurface from '../components/ReadingSurface.vue';
import PdfPagePane from '../components/PdfPagePane.vue';

const store = useReaderStore();
const book = computed(() => store.currentBook);
const isImage = computed(() => store.isImageBook);

const layoutOpen = ref(false);
const manageOpen = ref(false);
const chromeHidden = ref(false);
const pdfPages = ref(0);

const editTitle = ref('');
const editCatName = ref('');

const flow = computed(() => store.settings.flow || 'paginated');
const doublePage = computed(() => !!store.settings.doublePage);
const tocOpen = computed(() => store.settings.tocOpen !== false);

const chapterTotal = computed(() => store.chapters.length);
const pageTotal = computed(() => store.pageTotal);

// 图片型 PDF：一页即一节，页码直接对应源文件页
const pageLabel = computed(() => {
  if (isImage.value) {
    const total = pdfPages.value || book.value?.pageCount || 0;
    return `第 ${store.currentChapter + 1} / ${total || '—'} 页 · 源文件`;
  }
  if (flow.value === 'scrolled') return '连续滚动';
  return `第 ${store.currentPage + 1} / ${pageTotal.value} 页 · 本章`;
});

const footLeft = computed(() => {
  if (isImage.value) {
    const total = pdfPages.value || book.value?.pageCount || 0;
    return `原文页 · 共 ${total || '—'} 页`;
  }
  return chapterTotal.value ? `第 ${store.currentChapter + 1} / ${chapterTotal.value} 章` : '';
});
const footRight = computed(() => `全书 ${store.overallProgress}%`);

// 章节刻度：章节过多时抽样，避免进度条被刻度铺满
const ticks = computed(() => {
  const n = chapterTotal.value;
  if (!n || n < 2) return [];
  const step = Math.max(1, Math.ceil(n / 40));
  const out = [];
  for (let i = step; i < n; i += step) out.push(Math.round(i / n * 100));
  return out;
});

function pagePrev() {
  if (isImage.value) return store.prevChapter();
  if (flow.value !== 'paginated') return;
  return store.gotoPage(store.currentPage - (doublePage.value ? 2 : 1));
}
function pageNext() {
  if (isImage.value) return store.nextChapter();
  if (flow.value !== 'paginated') return;
  return store.gotoPage(store.currentPage + (doublePage.value ? 2 : 1));
}

function onMeasured() {
  if (store.restorePage != null) store.applyRestorePage();
}

// 沉浸模式：点正文空白处收起/展开工具条；有选中文字时不触发
function onStageClick(e) {
  if (e.target.closest('button, input, a, .no-immersive')) return;
  if (window.getSelection()?.toString()) return;
  chromeHidden.value = !chromeHidden.value;
}

function setFlow(f) { store.updateSetting('flow', f); }
function toggleDouble() { store.updateSetting('doublePage', !doublePage.value); }
function toggleToc() { store.updateSetting('tocOpen', !tocOpen.value); }

function openLayout() { layoutOpen.value = !layoutOpen.value; manageOpen.value = false; }
function openManage() {
  editTitle.value = book.value?.title || '';
  const cat = store.categories.find(c => c.id === store.activeCategoryId);
  editCatName.value = cat && cat.id !== 1 ? cat.name : '';
  manageOpen.value = !manageOpen.value;
  layoutOpen.value = false;
}

function moveCategory(index, delta) {
  const ids = store.categories.map(c => c.id);
  const target = index + delta;
  if (target < 0 || target >= ids.length) return;
  [ids[index], ids[target]] = [ids[target], ids[index]];
  return store.reorderCategories(ids);
}

async function doRenameBook() {
  if (!book.value || !editTitle.value.trim()) return;
  await store.renameBook(book.value.id, editTitle.value.trim());
}
async function doRemoveBook() {
  if (!book.value || !confirm(`确定删除《${book.value.title}》？`)) return;
  await store.removeBook(book.value.id);
  manageOpen.value = false;
}
async function doRenameCategory() {
  const id = store.activeCategoryId;
  if (id === 1 || !editCatName.value.trim()) return;
  await store.renameCategory(id, editCatName.value.trim());
}
async function doRemoveCategory() {
  const id = store.activeCategoryId;
  if (id === 1) return;
  if (!confirm('确定删除当前分类？该分类下的书籍会移到「全部书籍」。')) return;
  await store.removeCategory(id);
  manageOpen.value = false;
}

onMounted(async () => {
  await store.init();
  // 便于直接分享发现页：/?view=home；默认进入书架宫格
  if (new URLSearchParams(window.location.search).get('view') === 'home') store.goLibrary('discover');
});

async function onImport(file) {
  try {
    const categoryId = store.activeCategoryId === 1 || store.activeCategoryId === 'home'
      ? null : store.activeCategoryId;
    await store.importBook(file, { categoryId });
  } catch (e) {
    alert('导入失败：' + e.message);
    await store.init();
  }
}
</script>

<template>
  <div class="layout">
    <SideNav
      :categories="store.categories"
      :active-id="store.activeCategoryId"
      :collapsed="!!store.settings.sidebarCollapsed"
      :discover-active="store.libraryActive && store.libraryView === 'discover'"
      @select="store.browseCategory"
      @home="store.goLibrary('discover')"
      @toggle="store.updateSetting('sidebarCollapsed', !store.settings.sidebarCollapsed)"
      @add="store.addCategory"
      @reorder="store.reorderCategories"
    />

    <main class="main">
      <HomePane v-if="store.libraryActive" @import="onImport" @home="store.goLibrary('grid')" />

      <section v-else class="reader" :class="{ 'chrome-hidden': chromeHidden }">
        <header class="topbar">
          <button class="tb icon back" title="返回书架" aria-label="返回书架" @click="store.goLibrary('grid')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 4.5h6v6H4zM14 4.5h6v6h-6zM4 13.5h6v6H4zM14 13.5h6v6h-6z" />
            </svg>
          </button>
          <button class="tb icon toc-btn" :class="{ on: tocOpen }" title="目录" @click="toggleToc">☰</button>
          <div class="book-name" :title="book?.title">{{ book?.title }}</div>
          <span class="spacer" />
          <div v-if="!isImage" class="seg">
            <button :class="{ on: flow === 'paginated' }" @click="setFlow('paginated')">分页</button>
            <button :class="{ on: flow === 'scrolled' }" @click="setFlow('scrolled')">滚动</button>
            <button :class="{ on: doublePage }" :disabled="flow !== 'paginated'" @click="toggleDouble">双页</button>
          </div>
          <span class="sep" />
          <button class="tb icon" title="字体与版式" @click="openLayout">Aa</button>
          <button class="tb icon" title="内容管理" @click="openManage">⚙</button>
        </header>

        <div class="reader-body">
          <TocSidebar
            v-if="tocOpen"
            :toc="book?.toc || []"
            :active-index="store.currentChapter"
            :mode="isImage ? 'image' : 'text'"
            :book-id="book?.id || ''"
            :page-count="pdfPages || book?.pageCount || 0"
            @select="store.gotoChapter"
            @close="toggleToc"
          />

          <section class="stage" @click="onStageClick">
            <div v-if="!chromeHidden" class="page-head">
              <span>{{ book?.title }}</span>
              <span>{{ store.chapterTitle }}</span>
            </div>

            <PdfPagePane
              v-if="isImage"
              :key="book?.id"
              :book-id="book.id"
              :page="store.currentChapter"
              @page-count="pdfPages = $event"
            />
            <ReadingSurface
              v-else
              :section="store.chapter"
              :title="store.chapterTitle"
              :page="store.currentPage"
              :flow="flow"
              :double-page="doublePage"
              :settings="store.settings"
              @pages-change="store.setPageTotal"
              @measured="onMeasured"
            />

            <div v-if="!chromeHidden" class="page-foot">
              <span>{{ footLeft }}</span>
              <span>{{ footRight }}</span>
            </div>
          </section>
        </div>

        <footer class="bottombar">
          <div class="progress-row">
            <span class="lbl">全书</span>
            <div class="progress-track">
              <div class="progress-fill" :style="{ width: store.overallProgress + '%' }"></div>
              <span v-for="p in ticks" :key="p" class="tick" :style="{ left: p + '%' }"></span>
            </div>
            <span class="lbl value">{{ store.overallProgress }}%</span>
          </div>
          <div class="nav-row">
            <button class="nav-btn ghost" :disabled="store.currentChapter <= 0" @click="store.prevChapter">‹ 上一章</button>
            <button
              v-if="flow !== 'scrolled'"
              class="nav-btn" :disabled="isImage ? store.currentChapter <= 0 : store.currentPage <= 0"
              @click="pagePrev"
            >‹ 上一页</button>
            <span class="page-indicator">{{ pageLabel }}</span>
            <button
              v-if="flow !== 'scrolled'"
              class="nav-btn"
              :disabled="isImage
                ? store.currentChapter >= (pdfPages || book?.pageCount || 1) - 1
                : store.currentPage >= pageTotal - 1"
              @click="pageNext"
            >下一页 ›</button>
            <button class="nav-btn ghost" :disabled="store.currentChapter >= chapterTotal - 1" @click="store.nextChapter">下一章 ›</button>
          </div>
        </footer>
      </section>
    </main>

    <!-- 版式浮层 -->
    <div v-if="layoutOpen" class="pop layout-pop">
      <div class="pop-head"><strong>字体与版式</strong><button @click="layoutOpen = false">×</button></div>
      <div class="set-row"><span>字号</span>
        <input type="range" min="14" max="28" :value="store.settings.fontSize" @input="store.updateSetting('fontSize', Number($event.target.value))">
        <span class="val">{{ store.settings.fontSize }}px</span>
      </div>
      <div class="set-row"><span>行距</span>
        <input type="range" min="1.4" max="2.4" step="0.1" :value="store.settings.lineHeight" @input="store.updateSetting('lineHeight', Number($event.target.value))">
        <span class="val">{{ Number(store.settings.lineHeight).toFixed(1) }}</span>
      </div>
      <div class="set-row"><span>栏宽</span>
        <input type="range" min="520" max="960" step="20" :value="store.settings.measure" @input="store.updateSetting('measure', Number($event.target.value))">
        <span class="val">{{ store.settings.measure }}px</span>
      </div>
      <div class="set-row"><span>页边距</span>
        <input type="range" min="20" max="88" step="2" :value="store.settings.padX" @input="store.updateSetting('padX', Number($event.target.value))">
        <span class="val">{{ store.settings.padX }}px</span>
      </div>
      <div class="set-row"><span>段距</span>
        <input type="range" min="6" max="30" :value="store.settings.paraGap" @input="store.updateSetting('paraGap', Number($event.target.value))">
        <span class="val">{{ store.settings.paraGap }}</span>
      </div>
      <div class="set-row"><span>首行缩进</span>
        <div class="seg">
          <button :class="{ on: store.settings.indent === '0' }" @click="store.updateSetting('indent', '0')">无</button>
          <button :class="{ on: store.settings.indent !== '0' }" @click="store.updateSetting('indent', '2em')">2 字符</button>
        </div>
      </div>
      <div class="set-row"><span>对齐</span>
        <div class="seg">
          <button :class="{ on: store.settings.align === 'justify' }" @click="store.updateSetting('align', 'justify')">两端</button>
          <button :class="{ on: store.settings.align === 'left' }" @click="store.updateSetting('align', 'left')">左对齐</button>
        </div>
      </div>
      <div class="set-row"><span>主题</span>
        <div class="swatches">
          <span v-for="t in [['eyeCare','#e9f0e4'],['yabei','#202124'],['dark','#16181c'],['sepia','#e8dcc3']]" :key="t[0]"
            class="swatch" :class="{ on: store.settings.theme === t[0] }" :style="{ background: t[1] }"
            @click="store.updateSetting('theme', t[0])" />
        </div>
      </div>
      <p class="pop-note">栏宽限制每行约 35–45 字；设置全局生效并自动保存。</p>
    </div>

    <!-- 内容管理浮层 -->
    <div v-if="manageOpen" class="pop manage-pop">
      <div class="pop-head"><strong>内容管理</strong><button @click="manageOpen = false">×</button></div>
      <div class="pop-sec">
        <div class="pop-label">当前书籍</div>
        <div class="pop-row">
          <input v-model="editTitle" placeholder="书名">
          <button @click="doRenameBook">重命名</button>
          <button class="danger" @click="doRemoveBook">删除</button>
        </div>
      </div>
      <div class="pop-sec">
        <div class="pop-label">当前分类（可排序）</div>
        <div class="pop-row">
          <input v-model="editCatName" :disabled="store.activeCategoryId === 1" placeholder="分类名（全部书籍不可改）">
          <button :disabled="store.activeCategoryId === 1" @click="doRenameCategory">重命名</button>
          <button class="danger" :disabled="store.activeCategoryId === 1" @click="doRemoveCategory">删除</button>
        </div>
        <div class="cat-order">
          <span v-for="(c, i) in store.categories" :key="c.id" class="cat-tag">
            {{ c.name }}
            <button :disabled="i === 0" @click="moveCategory(i, -1)">↑</button>
            <button :disabled="i === store.categories.length - 1" @click="moveCategory(i, 1)">↓</button>
          </span>
        </div>
      </div>
      <p class="pop-note">删除书籍会同时移除已缓存的骨架与原文；进度自动保存。</p>
    </div>

    <div v-if="store.loading" class="loading">加载中…</div>

    <div v-if="store.importing" class="import-overlay">
      <div class="import-card">
        <div class="import-spinner"></div>
        <div class="import-hint">{{ store.importHint }}</div>
        <div class="import-sub">解析完成后将自动刷新页面</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.layout { display: flex; height: 100vh; overflow: hidden; }
.main { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.reader { flex: 1; min-height: 0; display: flex; flex-direction: column; background: var(--bg-page); position: relative; }

/* 顶栏 */
.topbar {
  flex: 0 0 auto; height: 44px; display: flex; align-items: center; gap: 8px;
  padding: 0 14px; border-bottom: 1px solid var(--border); background: var(--bg-panel);
  transition: margin-top 0.24s ease, opacity 0.2s;
}
.book-name {
  font-size: 13px; font-weight: 600; max-width: 260px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.spacer { flex: 1; }
.sep { width: 1px; height: 16px; background: var(--border); }
.tb {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 4px 9px; font-size: 12px; cursor: pointer;
}
.tb:hover { border-color: var(--accent); color: var(--accent); }
.tb.on { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.tb.icon { width: 30px; padding: 4px 0; text-align: center; }
.tb svg { width: 13px; height: 13px; fill: currentColor; vertical-align: -1px; }
.tb.back { margin-right: 2px; }
.seg { display: flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
.seg button {
  border: 0; background: transparent; color: var(--text-muted);
  padding: 4px 10px; font-size: 12px; cursor: pointer;
}
.seg button:hover:not(:disabled) { color: var(--accent); }
.seg button.on { background: var(--accent-soft); color: var(--accent); }
.seg button:disabled { opacity: 0.35; cursor: default; }

/* 主体 */
.reader-body { flex: 1; min-height: 0; display: flex; }
.stage { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.page-head, .page-foot {
  flex: 0 0 auto; height: 26px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 26px; font-size: 10.5px; color: var(--text-muted); letter-spacing: 0.4px;
}
.page-head { padding-top: 6px; }
.page-head span, .page-foot span {
  max-width: 46%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 底栏 */
.bottombar {
  flex: 0 0 auto; padding: 8px 20px 10px; background: var(--bg-panel);
  border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px;
  transition: margin-bottom 0.24s ease, opacity 0.2s;
}
.progress-row { display: flex; align-items: center; gap: 10px; font-size: 11px; color: var(--text-muted); }
.progress-row .value { color: var(--text-main); font-variant-numeric: tabular-nums; }
.progress-track { flex: 1; height: 5px; border-radius: 3px; background: var(--bg-paper-edge); position: relative; }
.progress-fill { height: 100%; background: var(--accent); border-radius: 3px; transition: width 0.2s; }
.tick { position: absolute; top: -2px; width: 1px; height: 9px; background: var(--text-muted); opacity: 0.45; }
.nav-row { display: flex; align-items: center; justify-content: center; gap: 10px; }
.nav-btn {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 5px 12px; font-size: 12px; cursor: pointer; white-space: nowrap;
}
.nav-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.nav-btn:disabled { opacity: 0.3; cursor: default; }
.nav-btn.ghost { border-color: transparent; }
.page-indicator { font-size: 12px; color: var(--text-muted); min-width: 126px; text-align: center; }

/* 沉浸：收起顶栏与底栏（保留正文） */
.chrome-hidden .topbar { margin-top: -44px; opacity: 0; pointer-events: none; }
.chrome-hidden .bottombar { margin-bottom: -64px; opacity: 0; pointer-events: none; }

/* 浮层 */
.pop {
  position: absolute; z-index: 12; width: 320px; padding: 14px 16px;
  background: var(--bg-paper); border: 1px solid var(--border); border-radius: 9px;
  box-shadow: 0 8px 28px var(--bg-paper-shadow);
}
.layout-pop { right: 56px; top: 52px; }
.manage-pop { right: 16px; top: 52px; width: 360px; }
.pop-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.pop-head strong { font-size: 13px; }
.pop-head button { border: 0; background: transparent; color: var(--text-muted); font-size: 17px; cursor: pointer; }
.set-row { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; font-size: 12px; color: var(--text-muted); }
.set-row > span:first-child { flex: 0 0 58px; }
.set-row input[type="range"] { flex: 1; accent-color: var(--accent); }
.set-row .val { flex: 0 0 48px; text-align: right; font-variant-numeric: tabular-nums; color: var(--text-main); }
.seg { display: flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
.seg button { border: 0; background: transparent; color: var(--text-muted); padding: 4px 10px; font-size: 12px; cursor: pointer; }
.seg button.on { background: var(--accent-soft); color: var(--accent); }
.swatches { display: flex; gap: 8px; }
.swatch { width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; }
.swatch.on { border-color: var(--accent); }
.pop-note { margin: 10px 0 0; font-size: 11px; color: var(--text-muted); line-height: 1.6; }
.pop-sec { margin-bottom: 12px; }
.pop-label { font-size: 11px; color: var(--text-muted); margin-bottom: 6px; letter-spacing: 0.5px; }
.pop-row { display: flex; gap: 6px; }
.pop-row input {
  min-width: 0; flex: 1; background: var(--bg-panel); border: 1px solid var(--border);
  border-radius: 5px; padding: 5px 8px; color: var(--text-main); font-size: 12px;
}
.pop-row input:disabled { opacity: 0.5; }
.pop button:not(.pop-head button) {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 5px 9px; cursor: pointer; font-size: 12px; white-space: nowrap;
}
.pop button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.pop button.danger:hover:not(:disabled) { border-color: #c0392b; color: #c0392b; }
.pop button:disabled { opacity: 0.4; cursor: default; }
.cat-order { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cat-tag {
  display: inline-flex; align-items: center; gap: 3px; font-size: 11px; color: var(--text-muted);
  border: 1px solid var(--border); border-radius: 999px; padding: 2px 4px 2px 9px;
}
.cat-tag button { padding: 0 3px !important; border: 0 !important; font-size: 11px !important; }

.loading { position: absolute; top: 56px; right: 16px; font-size: 12px; color: var(--text-muted); }
.import-overlay {
  position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--bg-paper) 78%, transparent);
}
.import-card {
  min-width: 280px; padding: 30px 36px; text-align: center;
  background: var(--bg-panel); border: 1px solid var(--border);
  border-radius: 12px; box-shadow: 0 8px 30px var(--bg-paper-shadow);
}
.import-spinner {
  width: 30px; height: 30px; margin: 0 auto 16px;
  border: 3px solid var(--border); border-top-color: var(--accent); border-radius: 50%;
  animation: import-spin 0.8s linear infinite;
}
@keyframes import-spin { to { transform: rotate(360deg); } }
.import-hint { font-size: 14px; color: var(--text-main); }
.import-sub { margin-top: 8px; font-size: 12px; color: var(--text-muted); }
</style>
