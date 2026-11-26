<script setup>
const props = defineProps({
  title: { type: String, default: '' },
});
const emit = defineEmits(['import']);

function onFile(e) {
  const file = e.target.files?.[0];
  if (file) emit('import', file);
  e.target.value = '';
}
</script>

<template>
  <section class="home-pane">
    <div class="home-card">
      <div class="home-mark">阅</div>
      <h1 class="home-title">开始阅读</h1>
      <p class="home-sub">导入 PDF / Markdown / TXT，自动生成目录、章节与正文排版</p>
      <label class="home-import" title="导入 PDF / MD / TXT">
        <span class="home-import-plus">＋</span>
        <span>导入文件</span>
        <input type="file" accept=".pdf,.md,.markdown,.txt" @change="onFile" />
      </label>
      <div class="home-tip">支持文本型 PDF 重排，也支持图片型 PDF 按原页阅读</div>
    </div>
  </section>
</template>

<style scoped>
.home-pane {
  flex: 1; min-width: 0; height: 100%;
  display: flex; align-items: center; justify-content: center;
  background: var(--bg-paper); overflow: auto;
}
.home-card {
  width: min(460px, 86%); padding: 44px 36px;
  border: 1px solid var(--border); border-radius: 14px;
  background: var(--bg-panel); text-align: center;
  box-shadow: 0 8px 30px var(--bg-paper-shadow);
}
.home-mark {
  width: 54px; height: 54px; margin: 0 auto 18px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 14px; background: var(--accent-soft); color: var(--accent);
  font-size: 24px; font-weight: 600;
}
.home-title { margin: 0 0 8px; font-size: 22px; color: var(--text-main); font-weight: 600; }
.home-sub { margin: 0 0 26px; font-size: 13px; line-height: 1.7; color: var(--text-muted); }
.home-import {
  position: relative; display: inline-flex; align-items: center; gap: 8px;
  padding: 12px 30px; border-radius: 999px; border: 1px solid var(--accent);
  background: var(--accent); color: var(--bg-paper);
  font-size: 15px; font-weight: 500; cursor: pointer;
  transition: filter 0.15s;
}
.home-import:hover { filter: brightness(1.08); }
.home-import-plus { font-size: 19px; line-height: 1; }
.home-import input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
.home-tip { margin-top: 20px; font-size: 12px; color: var(--text-summary); }
</style>
