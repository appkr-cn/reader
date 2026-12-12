<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { useReaderStore } from '../stores/reader';
import SideNav from '../components/SideNav.vue';
import HomePane from '../components/HomePane.vue';
import TocSidebar from '../components/TocSidebar.vue';
import ReadingSurface from '../components/ReadingSurface.vue';
import PdfPagePane from '../components/PdfPagePane.vue';
import SlidePane from '../components/SlidePane.vue';

const store = useReaderStore();
// 版本号由 vite.config.js 从根 package.json 注入，右下角角标复用同一数据源
const APP_VERSION = __APP_VERSION__;
const book = computed(() => store.currentBook);
const isFixed = computed(() => store.isImageBook);
const isSlides = computed(() => store.isSlides);

const layoutOpen = ref(false);
const manageOpen = ref(false);
/* 沉浸：只让工具条淡出，占位全部保留，正文尺寸与分页完全不动。
   edgePeek 是指针贴到窗口上 / 下边缘时临时唤出工具条，不改变尺寸。 */
const chromeHidden = ref(false);
const edgePeek = ref(false);
const chromeDim = computed(() => chromeHidden.value && !edgePeek.value);
const pdfPages = ref(0);

const editTitle = ref('');

const flow = computed(() => store.settings.flow || 'paginated');
const doublePage = computed(() => !!store.settings.doublePage);
const tocOpen = computed(() => store.settings.tocOpen !== false);

const chapterTotal = computed(() => store.chapters.length);
const pageTotal = computed(() => store.pageTotal);

// 图片型 PDF：一页即一节，页码直接对应源文件页
const pageLabel = computed(() => {
  if (isFixed.value) {
    const total = pdfPages.value || book.value?.pageCount || 0;
    return `第 ${store.currentChapter + 1} / ${total || '—'} 页 · 源文件`;
  }
  if (isSlides.value) {
    const total = book.value?.pageCount || chapterTotal.value || 0;
    return `第 ${store.currentChapter + 1} / ${total || '—'} 页 · 幻灯片`;
  }
  if (flow.value === 'scrolled') return '连续滚动';
  return `第 ${store.currentPage + 1} / ${pageTotal.value} 页 · 本章`;
});

const footLeft = computed(() => {
  if (isFixed.value) {
    const total = pdfPages.value || book.value?.pageCount || 0;
    return `原文页 · 共 ${total || '—'} 页`;
  }
  if (isSlides.value) {
    const total = book.value?.pageCount || chapterTotal.value || 0;
    return `幻灯片 · 共 ${total || '—'} 页`;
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
  if (isFixed.value || isSlides.value) return store.prevChapter();
  if (flow.value !== 'paginated') return;
  return store.gotoPage(store.currentPage - (doublePage.value ? 2 : 1));
}
function pageNext() {
  if (isFixed.value || isSlides.value) return store.nextChapter();
  if (flow.value !== 'paginated') return;
  return store.gotoPage(store.currentPage + (doublePage.value ? 2 : 1));
}

function onMeasured() {
  if (store.restorePage != null) store.applyRestorePage();
}

// 沉浸模式：点正文空白处收起/展开工具条；有选中文字时不触发
let peekLockUntil = 0;
function onStageClick(e) {
  if (e.target.closest('button, input, a, .no-immersive')) return;
  if (window.getSelection()?.toString()) return;
  chromeHidden.value = !chromeHidden.value;
  edgePeek.value = false;
  // 刚点完的那一小会儿别让边缘热区又把工具条弹回来
  peekLockUntil = Date.now() + 320;
}

/* 边缘唤出：沉浸状态下指针贴到窗口最上 / 最下沿就把工具条淡入。
   热区高度按顶栏(44) / 底栏(约 70) 留一点余量，指针离开即收起。 */
const HOT_TOP = 48;
const HOT_BOTTOM = 80;
function onWindowPointerMove(e) {
  if (!chromeHidden.value) {
    if (edgePeek.value) edgePeek.value = false;
    return;
  }
  if (Date.now() < peekLockUntil) return;
  const peek = e.clientY <= HOT_TOP || e.clientY >= window.innerHeight - HOT_BOTTOM;
  if (peek !== edgePeek.value) edgePeek.value = peek;
}
function onWindowPointerLeave() {
  edgePeek.value = false;
}

function setFlow(f) { store.updateSetting('flow', f); }
function toggleDouble() { store.updateSetting('doublePage', !doublePage.value); }
function toggleToc() { store.updateSetting('tocOpen', !tocOpen.value); }

function openLayout() { layoutOpen.value = !layoutOpen.value; manageOpen.value = false; }
function openManage() {
  editTitle.value = book.value?.title || '';
  manageOpen.value = !manageOpen.value;
  layoutOpen.value = false;
}

/* 浮层外点关闭：点正文 / 底栏 / 目录等任意空白处都要收起，
   但点浮层内部（滑杆、输入框、按钮）或它自己的触发按钮不能误关。
   用 pointerdown 而不是 click —— 拖完滑杆松手不会产生一次「外部点击」。 */
function onDocPointerDown(e) {
  const t = e.target;
  if (layoutOpen.value && !t.closest('.layout-pop') && !t.closest('.tb-layout')) {
    layoutOpen.value = false;
  }
  if (manageOpen.value && !t.closest('.manage-pop') && !t.closest('.tb-manage')) {
    manageOpen.value = false;
  }
}

// 侧栏分类操作
function onRenameCategory({ id, name }) {
  return store.renameCategory(id, name);
}
// 二次确认由「导航管理」浮层就地完成（文案里带该分类藏书数），这里直接执行
function onRemoveCategory(cat) {
  return store.removeCategory(cat.id);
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

onMounted(async () => {
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  document.addEventListener('pointerleave', onWindowPointerLeave);
  document.addEventListener('pointerdown', onDocPointerDown);
  await store.init();
  // 便于直接分享发现页：/?view=home；主页默认就是发现版面
  if (new URLSearchParams(window.location.search).get('view') === 'home') store.goHome();
});

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onWindowPointerMove);
  document.removeEventListener('pointerleave', onWindowPointerLeave);
  document.removeEventListener('pointerdown', onDocPointerDown);
});

// HomePane 的整理台已让用户在入库前逐本核对书名 / 作者 / 归属导航 / 推荐语，
// 这里只负责按整理结果批量解析，并把「成功 N 本 / 失败清单」如实反馈。
async function onImport(items) {
  try {
    const result = await store.importBooks(items);
    const skipped = result.skipped || [];
    const failed = result.failed || [];
    if (!skipped.length && !failed.length) return;
    const head = [`已加入 ${result.imported} / ${result.total} 本`];
    if (skipped.length) head.push(`已跳过 ${skipped.length} 本重复`);
    if (failed.length) head.push(`失败 ${failed.length} 本`);
    const lines = [];
    if (skipped.length) {
      lines.push('已在书架、已跳过：');
      lines.push(...skipped.map(s => `· ${s.name}${s.existing ? `（已有《${s.existing}》）` : ''}`));
    }
    if (failed.length) {
      lines.push('以下未成功：');
      lines.push(...failed.map(f => `· ${f.name}：${f.error}`));
    }
    alert(head.join(' · ') + '\n\n' + lines.join('\n'));
  } catch (e) {
    alert('导入失败：' + e.message);
    // 不再整页刷新：导入失败也保留当前分类与视图
  }
}
</script>

<template>
  <div class="layout">
    <SideNav
      :categories="store.categories"
      :books="store.books"
      :active-id="store.activeCategoryId"
      :collapsed="!!store.settings.sidebarCollapsed"
      :discover-active="store.libraryActive && store.homeNav"
      :site-name="store.settings.siteName"
      :site-icon="store.settings.siteIcon"
      @select="store.browseCategory"
      @home="store.goHome()"
      @toggle="store.updateSetting('sidebarCollapsed', !store.settings.sidebarCollapsed)"
      @add="store.addCategory"
      @reorder="store.reorderCategories"
      @rename="onRenameCategory"
      @remove="onRemoveCategory"
      @site="store.saveSite($event)"
    />

    <main class="main">
      <HomePane v-if="store.libraryActive" @import="onImport" @home="store.goHome()" />

      <section v-else class="reader" :class="{ 'chrome-hidden': chromeDim }">
        <TocSidebar
          v-if="tocOpen"
          :toc="book?.toc || []"
          :active-index="store.currentChapter"
          :mode="isFixed ? 'pdf' : 'text'"
          :book-id="book?.id || ''"
          :page-count="pdfPages || book?.pageCount || 0"
          @select="store.gotoChapter"
          @close="toggleToc"
        />

        <div class="reader-main">
          <header class="topbar">
            <button class="tb icon back" title="返回发现主页" aria-label="返回发现主页" @click="store.goHome()">
              <svg class="iso" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 12H6M12 6l-6 6 6 6" />
              </svg>
            </button>
            <span class="sep" aria-hidden="true" />
            <button class="tb icon toc-btn" :class="{ on: tocOpen }" title="目录" aria-label="目录" @click="toggleToc">
              <svg class="iso" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
              <span class="toc-txt">目录</span>
            </button>
            <div class="book-name" :title="book?.title">{{ book?.title }}</div>
            <span class="spacer" />
            <div v-if="!isFixed && !isSlides" class="seg">
              <button :class="{ on: flow === 'paginated' }" @click="setFlow('paginated')">分页</button>
              <button :class="{ on: flow === 'scrolled' }" @click="setFlow('scrolled')">滚动</button>
              <button :class="{ on: doublePage }" :disabled="flow !== 'paginated'" @click="toggleDouble">双页</button>
            </div>
            <span class="sep" />
            <button class="tb icon tb-layout" title="字体与版式" :aria-expanded="layoutOpen" @click="openLayout">Aa</button>
            <button class="tb icon tb-manage" title="内容管理" :aria-expanded="manageOpen" @click="openManage">⚙</button>
          </header>

          <section class="stage" :class="{ 'stage-image': isFixed, 'stage-slides': isSlides }" @click="onStageClick">
            <!-- sheet：整幅书页。纸张铺满舞台，正文栏按 --measure 居中限宽，
                 页眉页脚跟随正文栏宽，不再贴到窗口两端。 -->
            <div class="sheet">
              <div class="page-head">
                <span>{{ book?.title }}</span>
                <span>{{ store.chapterTitle }}</span>
              </div>

              <SlidePane
                v-if="isSlides"
                :key="book?.id"
                :book-id="book.id"
                :page="store.currentChapter"
                :slides-url="book?.meta?.slides || ''"
              />
              <PdfPagePane
                v-else-if="isFixed"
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

              <div class="page-foot">
                <span>{{ footLeft }}</span>
                <span>{{ footRight }}</span>
              </div>
            </div>
          </section>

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
                class="nav-btn" :disabled="isFixed ? store.currentChapter <= 0 : store.currentPage <= 0"
                @click="pagePrev"
              >‹ 上一页</button>
              <span class="page-indicator">{{ pageLabel }}</span>
              <button
                v-if="flow !== 'scrolled'"
                class="nav-btn"
                :disabled="isFixed
                  ? store.currentChapter >= (pdfPages || book?.pageCount || 1) - 1
                  : isSlides
                    ? store.currentChapter >= (chapterTotal || 1) - 1
                    : store.currentPage >= pageTotal - 1"
                @click="pageNext"
              >下一页 ›</button>
              <button class="nav-btn ghost" :disabled="store.currentChapter >= chapterTotal - 1" @click="store.nextChapter">下一章 ›</button>
            </div>
          </footer>
        </div>
      </section>
    </main>

    <!-- 版式浮层 -->
    <div v-if="layoutOpen" class="pop layout-pop">
      <div class="pop-head"><strong>字体与版式</strong><button @click="layoutOpen = false">×</button></div>
      <div class="set-row"><span>字体</span>
        <div class="seg font-seg">
          <button v-for="f in [['serif','宋体'],['sans','黑体'],['kai','楷体']]" :key="f[0]"
            :class="{ on: store.settings.fontFamily === f[0] }"
            @click="store.updateSetting('fontFamily', f[0])">{{ f[1] }}</button>
        </div>
      </div>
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
          <span v-for="t in [['eyeCare','#C7EDCC'],['yabei','#232527'],['dark','#12151b'],['sepia','#e8dcc3']]" :key="t[0]"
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
      <p class="pop-note">分类的重命名、排序与删除在左侧导航左下角的「管理」里。删除书籍会同时移除已缓存的骨架与原文；进度自动保存。</p>
    </div>

    <div v-if="store.loading" class="loading">加载中…</div>

    <div v-if="store.importing" class="import-overlay">
      <div class="import-card">
        <div class="import-spinner"></div>
        <div class="import-hint">{{ store.importHint }}</div>
        <div class="import-sub">完成后会留在当前页</div>
      </div>
    </div>

    <span class="version-badge" :title="'书斋 v' + APP_VERSION">v{{ APP_VERSION }}</span>
  </div>
</template>

<style scoped>
.layout { display: flex; height: 100vh; overflow: hidden; }
.main { flex: 1; min-width: 0; display: flex; flex-direction: column; }

.reader { flex: 1; min-height: 0; display: flex; background: var(--bg-page); position: relative; }
/* 右侧阅读区：顶栏 / 正文 / 底栏三段式，目录作为独立整列占满高度 */
.reader-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }

/* 顶栏：独立横带，固定高度，只负责工具；高度让给中间的正文 */
.topbar {
  flex: 0 0 46px; height: 46px; display: flex; align-items: center; gap: 8px;
  padding: 0 14px; border-bottom: 1px solid var(--border); background-color: var(--bg-panel);
  transition: opacity 0.18s ease, background-color 0.18s ease, border-bottom-color 0.18s ease;
}
.book-name {
  font-size: 13px; font-weight: 600; max-width: 260px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.spacer { flex: 1; }
.sep { flex: 0 0 auto; width: 1px; height: 16px; background: var(--border); }
.tb {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 4px 9px; font-size: var(--reader-ui-fs, 13px); cursor: pointer;
}
.tb:hover { border-color: var(--accent); color: var(--accent); }
.tb.on { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.tb.icon { width: 30px; padding: 4px 0; text-align: center; }
.tb svg { width: 13px; height: 13px; fill: currentColor; vertical-align: -1px; }
/* 线性图标：返回箭头与目录三横线统一描边风格 */
.tb svg.iso {
  fill: none; stroke: currentColor; stroke-width: 2;
  stroke-linecap: round; stroke-linejoin: round;
}
.back svg.iso { width: 15px; height: 15px; }
/* 目录按钮：宽屏带文字，窄屏只留图标 */
.tb.icon.toc-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  width: auto; padding: 4px 9px;
}
.toc-txt { font-size: var(--reader-ui-fs, 13px); line-height: 1; }
.seg { display: flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
.seg button {
  border: 0; background: transparent; color: var(--text-muted);
  padding: 4px 10px; font-size: var(--reader-ui-fs, 13px); cursor: pointer;
}
.seg button:hover:not(:disabled) { color: var(--accent); }
.seg button.on { background: var(--accent-soft); color: var(--accent); }
.seg button:disabled { opacity: 0.35; cursor: default; }

/* 舞台即书页：纸张整幅铺满，去掉卡片边与投影 */
.stage {
  flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column;
  background: var(--bg-paper);
}
.sheet {
  flex: 1; min-height: 0; width: 100%;
  /* 栏宽 = 正文实际行宽，页边距在两侧另加，所以整页比栏宽多两个 pad-x */
  max-width: calc(var(--measure, 720px) + var(--pad-x, 46px) * 2);
  margin: 0 auto;
  display: flex; flex-direction: column;
}
/* 图片型 PDF 是整幅原页，不做栏宽限制 */
.stage-image .sheet,
.stage-slides .sheet { max-width: none; }
.page-head, .page-foot {
  flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between;
  padding: 0 var(--pad-x, 46px);
  font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); letter-spacing: 0.4px;
  transition: opacity 0.18s ease;
}
.page-head { height: 40px; padding-top: 8px; }
.page-foot { height: 34px; padding-bottom: 6px; }
.stage-image .page-head, .stage-image .page-foot { padding: 0 26px; }
.page-head span, .page-foot span {
  max-width: 46%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* 底栏：固定 60px 横带，与顶栏一起把版面框住 */
.bottombar {
  flex: 0 0 60px; height: 60px; padding: 7px 20px 8px; background-color: var(--bg-panel);
  border-top: 1px solid var(--border); display: flex; flex-direction: column; justify-content: center; gap: 5px;
  transition: opacity 0.18s ease, background-color 0.18s ease, border-top-color 0.18s ease;
}
.progress-row { display: flex; align-items: center; gap: 10px; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); }
.progress-row .value { color: var(--text-main); font-variant-numeric: tabular-nums; }
.progress-track { flex: 1; height: 5px; border-radius: 3px; background: var(--bg-paper-edge); position: relative; }
.progress-fill { height: 100%; background: var(--accent); border-radius: 3px; transition: width 0.2s; }
.tick { position: absolute; top: -2px; width: 1px; height: 9px; background: var(--text-muted); opacity: 0.45; }
.nav-row { display: flex; align-items: center; justify-content: center; gap: 10px; }
.nav-btn {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 5px 12px; font-size: var(--reader-ui-fs, 13px); cursor: pointer; white-space: nowrap;
}
.nav-btn:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.nav-btn:disabled { opacity: 0.3; cursor: default; }
.nav-btn.ghost { border-color: transparent; }
.page-indicator { font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); min-width: 126px; text-align: center; }

/* 沉浸：工具条只淡出，占位与边框宽度全部保留 —— 正文尺寸恒定，不触发重新分页。
   注意别用 margin / v-if / display:none 收起，那会让 stage 高度变化、正文重排跳页。 */
.chrome-hidden .topbar {
  opacity: 0; pointer-events: none;
  background-color: transparent; border-bottom-color: transparent;
}
.chrome-hidden .bottombar {
  opacity: 0; pointer-events: none;
  background-color: transparent; border-top-color: transparent;
}
/* 工具条淡出后不留一条「桌面」色带：让纸面延伸到窗口上下沿。
   只改背景色，不改任何尺寸与占位。 */
.chrome-hidden .reader-main { background: var(--bg-paper); }
.chrome-hidden .page-head,
.chrome-hidden .page-foot { opacity: 0; }

/* 浮层 */
.pop {
  position: absolute; z-index: 12; width: 320px; padding: 14px 16px;
  background: var(--bg-paper); border: 1px solid var(--border); border-radius: 9px;
  box-shadow: 0 8px 28px var(--bg-paper-shadow);
}
.layout-pop { right: 56px; top: 54px; }
.manage-pop { right: 16px; top: 54px; width: 360px; }
.pop-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.pop-head strong { font-size: 13px; }
.pop-head button { border: 0; background: transparent; color: var(--text-muted); font-size: 17px; cursor: pointer; }
.set-row { display: flex; align-items: center; gap: 9px; margin-bottom: 10px; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); }
.set-row > span:first-child { flex: 0 0 58px; }
.set-row input[type="range"] { flex: 1; accent-color: var(--accent); }
.set-row .val { flex: 0 0 48px; text-align: right; font-variant-numeric: tabular-nums; color: var(--text-main); }
.seg { display: flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
.seg button { border: 0; background: transparent; color: var(--text-muted); padding: 4px 10px; font-size: var(--reader-ui-fs, 13px); cursor: pointer; }
.seg button.on { background: var(--accent-soft); color: var(--accent); }
.font-seg { flex: 1; }
.font-seg button { flex: 1; }
.font-seg button:nth-child(1) { font-family: var(--font-serif, serif); }
.font-seg button:nth-child(2) { font-family: var(--font-sans, sans-serif); }
.font-seg button:nth-child(3) { font-family: var(--font-kai, serif); }
.swatches { display: flex; gap: 8px; }
.swatch { width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; }
.swatch.on { border-color: var(--accent); }
.pop-note { margin: 10px 0 0; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); line-height: 1.6; }
.pop-sec { margin-bottom: 12px; }
.pop-label { font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); margin-bottom: 6px; letter-spacing: 0.5px; }
.pop-row { display: flex; gap: 6px; }
.pop-row input {
  min-width: 0; flex: 1; background: var(--bg-panel); border: 1px solid var(--border);
  border-radius: 5px; padding: 5px 8px; color: var(--text-main); font-size: var(--reader-ui-fs, 13px);
}
.pop-row input:disabled { opacity: 0.5; }
.pop button:not(.pop-head button) {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 5px 9px; cursor: pointer; font-size: var(--reader-ui-fs, 13px); white-space: nowrap;
}
.pop button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.pop button.danger:hover:not(:disabled) { border-color: #c0392b; color: #c0392b; }
.pop button:disabled { opacity: 0.4; cursor: default; }
.loading { position: absolute; top: 56px; right: 16px; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); }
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
.import-sub { margin-top: 8px; font-size: var(--reader-ui-fs, 13px); color: var(--text-muted); }

/* 窄屏顶栏挤：目录只留图标，给书名让出宽度 */
@media (max-width: 1024px) {
  .tb.icon.toc-btn { width: 30px; padding: 4px 0; }
  .toc-txt { display: none; }
}

/* 全局右下角版本角标：纯文字、等宽、低调灰字，不遮挡交互 */
.version-badge {
  position: fixed;
  right: 14px;
  bottom: 10px;
  z-index: 5;
  font-family: var(--app-mono);
  font-size: var(--app-fs-micro);
  letter-spacing: 0.04em;
  color: var(--app-dim);
  opacity: 0.75;
  pointer-events: none;
  user-select: none;
}
</style>
