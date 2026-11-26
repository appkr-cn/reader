<script setup>
import { ref, onMounted, computed } from 'vue';
import { useReaderStore } from '../stores/reader';
import SideNav from '../components/SideNav.vue';
import BookStrip from '../components/BookStrip.vue';
import SummaryPane from '../components/SummaryPane.vue';
import TocPane from '../components/TocPane.vue';
import PaperStack from '../components/PaperStack.vue';
import ContentPane from '../components/ContentPane.vue';
import PdfPagePane from '../components/PdfPagePane.vue';
import ControlBar from '../components/ControlBar.vue';
import HomePane from '../components/HomePane.vue';

const store = useReaderStore();
const settingsOpen = ref(false);
const contentRef = ref(null);
const editTitle = ref('');
const editCatName = ref('');

function openSettings() {
  editTitle.value = book.value?.title || '';
  const cat = store.categories.find(c => c.id === store.activeCategoryId);
  editCatName.value = cat && cat.id !== 1 ? cat.name : '';
  settingsOpen.value = !settingsOpen.value;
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
  settingsOpen.value = false;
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
  settingsOpen.value = false;
}

const book = computed(() => store.currentBook);

onMounted(() => store.init());

async function onImport(file) {
  try {
    // 在初始页导入时归入「全部书籍」，在分类内导入则归入该分类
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
      :home-active="store.homeActive"
      @select="store.setCategory"
      @home="store.goHome"
      @toggle="store.updateSetting('sidebarCollapsed', !store.settings.sidebarCollapsed)"
      @add="store.addCategory"
      @reorder="store.reorderCategories"
    />

    <main class="main">
      <BookStrip
        :books="store.visibleBooks"
        :active-id="book?.id || ''"
        :home-active="store.homeActive"
        @select="store.openBook"
        @home="store.goHome"
        @import="onImport"
      />

      <HomePane v-if="store.homeActive" @import="onImport" />

      <section v-else class="core">
        <SummaryPane :summary="book?.summary || ''" :title="book?.title" :source-type="book?.sourceType || ''" />

        <TocPane
          :toc="book?.toc || []"
          :active-index="store.currentChapter"
          @select="store.gotoChapter"
        />

        <PaperStack>
          <PdfPagePane
            v-if="book?.sourceType === 'pdf-image'"
            :book-id="book.id"
            :page="store.currentChapter"
            :page-count="book.pageCount"
            @page-change="store.gotoChapter"
            @pages-change="store.setPageTotal"
          />
          <ContentPane
            v-else
            ref="contentRef"
            :chapter="store.chapter"
            :book-title="book?.title || ''"
            :chapter-index="store.currentChapter"
            :chapter-total="book?.chapters?.length || 0"
            :page="store.currentPage"
            :overall-progress="store.overallProgress"
            :chapter-progress="store.chapterProgress"
            @page-change="store.gotoPage"
            @pages-change="store.setPageTotal"
          />
        </PaperStack>

        <ControlBar
          :chapter-index="store.currentChapter"
          :chapter-total="book?.chapters?.length || 0"
          :settings="store.settings"
          @prev="store.prevChapter"
          @next="store.nextChapter"
          @font-size="store.updateSetting('fontSize', $event)"
          @line-height="store.updateSetting('lineHeight', $event)"
          @theme="store.updateSetting('theme', $event)"
          @setting="openSettings"
        />
      </section>
    </main>

    <div v-if="settingsOpen" class="setting-pop">
      <div class="pop-head"><strong>阅读与内容管理</strong><button @click="settingsOpen = false">×</button></div>

      <div class="pop-sec">
        <div class="pop-label">当前书籍</div>
        <div class="pop-row">
          <input v-model="editTitle" placeholder="书名" />
          <button @click="doRenameBook">重命名</button>
          <button class="danger" @click="doRemoveBook">删除</button>
        </div>
      </div>

      <div class="pop-sec">
        <div class="pop-label">当前分类</div>
        <div class="pop-row">
          <input v-model="editCatName" :disabled="store.activeCategoryId === 1" placeholder="分类名（全部书籍不可改）" />
          <button :disabled="store.activeCategoryId === 1" @click="doRenameCategory">重命名</button>
          <button class="danger" :disabled="store.activeCategoryId === 1" @click="doRemoveCategory">删除</button>
        </div>
      </div>

      <p class="pop-note">字号 {{ store.settings.fontSize }}px · 行距 {{ Number(store.settings.lineHeight).toFixed(1) }}；配色由右侧圆点切换，进度自动保存。</p>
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
.core { flex: 1; min-height: 0; display: flex; }
.setting-pop {
  position: absolute; right: 150px; bottom: 40px; width: 330px; z-index: 10;
  background: var(--bg-paper); border: 1px solid var(--border); border-radius: 8px;
  padding: 16px; box-shadow: 0 4px 20px var(--bg-paper-shadow);
}
.pop-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.pop-head strong { font-size: 14px; }
.pop-head button { border: 0 !important; padding: 0 6px !important; font-size: 18px !important; }
.pop-sec { margin-bottom: 12px; }
.pop-label { font-size: 11px; color: var(--text-muted); margin-bottom: 6px; letter-spacing: 1px; }
.pop-row { display: flex; gap: 6px; }
.pop-row input {
  min-width: 0; flex: 1; background: var(--bg-panel); border: 1px solid var(--border);
  border-radius: 5px; padding: 5px 8px; color: var(--text-main); font-size: 12px;
}
.pop-row input:disabled { opacity: 0.5; }
.pop-note { font-size: 12px; color: var(--text-muted); line-height: 1.6; margin: 8px 0 0; }
.setting-pop button {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 6px 10px; cursor: pointer; font-size: 12px; white-space: nowrap;
}
.setting-pop button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.setting-pop button.danger:hover:not(:disabled) { border-color: #c0392b; color: #c0392b; }
.setting-pop button:disabled { opacity: 0.4; cursor: default; }
.loading { position: absolute; top: 12px; right: 16px; font-size: 12px; color: var(--text-muted); }
.import-overlay {
  position: fixed; inset: 0; z-index: 50;
  display: flex; align-items: center; justify-content: center;
  background: color-mix(in srgb, var(--bg-paper) 78%, transparent);
}
.import-card {
  min-width: 280px; padding: 30px 36px; text-align: center;
  background: var(--bg-panel); border: 1px solid var(--border);
  border-radius: 12px; box-shadow: 0 8px 30px var(--bg-paper-shadow);
}
.import-spinner {
  width: 30px; height: 30px; margin: 0 auto 16px;
  border: 3px solid var(--border); border-top-color: var(--accent);
  border-radius: 50%; animation: import-spin 0.8s linear infinite;
}
@keyframes import-spin { to { transform: rotate(360deg); } }
.import-hint { font-size: 14px; color: var(--text-main); }
.import-sub { margin-top: 8px; font-size: 12px; color: var(--text-muted); }
</style>
