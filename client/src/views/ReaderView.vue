<script setup>
import { ref, onMounted, computed } from 'vue';
import { useReaderStore } from '../stores/reader';
import SideNav from '../components/SideNav.vue';
import BookStrip from '../components/BookStrip.vue';
import SummaryPane from '../components/SummaryPane.vue';
import PaperStack from '../components/PaperStack.vue';
import ContentPane from '../components/ContentPane.vue';
import ControlBar from '../components/ControlBar.vue';

const store = useReaderStore();
const settingsOpen = ref(false);
const contentRef = ref(null);

const book = computed(() => store.currentBook);

onMounted(() => store.init());

async function onImport(file) {
  try {
    await store.importBook(file, { categoryId: store.activeCategoryId === 1 ? null : store.activeCategoryId });
  } catch (e) {
    alert('导入失败：' + e.message);
  }
}

async function onProgress(offset) {
  await store.saveProgress(Math.round(offset));
}
</script>

<template>
  <div class="layout">
    <SideNav
      :categories="store.categories"
      :active-id="store.activeCategoryId"
      :collapsed="!!store.settings.sidebarCollapsed"
      @select="store.setCategory"
      @toggle="store.updateSetting('sidebarCollapsed', !store.settings.sidebarCollapsed)"
      @add="store.addCategory"
      @reorder="store.reorderCategories"
    />

    <main class="main">
      <BookStrip :books="store.visibleBooks" :active-id="book?.id || ''" @select="store.openBook" @import="onImport" />

      <section class="core">
        <SummaryPane :summary="book?.summary || ''" :title="book?.title" />

        <PaperStack>
          <ContentPane
            ref="contentRef"
            :chapter="store.chapter"
            :book-title="book?.title || ''"
            :chapter-index="store.currentChapter"
            :chapter-total="book?.chapters?.length || 0"
            @scroll="onProgress"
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
          @setting="settingsOpen = !settingsOpen"
        />
      </section>
    </main>

    <div v-if="settingsOpen" class="setting-pop">
      <strong>阅读设置</strong>
      <p>字号 {{ store.settings.fontSize }}px · 行距 {{ Number(store.settings.lineHeight).toFixed(1) }}</p>
      <p>主题随右侧配色圆点一键切换，偏好自动保存到后端。</p>
      <p>阅读进度按章节自动记录，重开书籍会恢复。</p>
      <button @click="settingsOpen = false">关闭</button>
    </div>

    <div v-if="store.loading" class="loading">加载中…</div>
  </div>
</template>

<style scoped>
.layout { display: flex; height: 100vh; overflow: hidden; }
.main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.core { flex: 1; min-height: 0; display: flex; }
.setting-pop {
  position: absolute; right: 150px; bottom: 40px; width: 260px; z-index: 10;
  background: var(--bg-paper); border: 1px solid var(--border); border-radius: 8px;
  padding: 16px; box-shadow: 0 4px 20px var(--bg-paper-shadow);
}
.setting-pop strong { font-size: 14px; }
.setting-pop p { font-size: 12px; color: var(--text-muted); line-height: 1.6; }
.setting-pop button {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 6px 14px; cursor: pointer;
}
.loading { position: absolute; top: 12px; right: 16px; font-size: 12px; color: var(--text-muted); }
</style>
