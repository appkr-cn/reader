<script setup>
import ThemeSwitch from './ThemeSwitch.vue';

defineProps({
  chapterIndex: { type: Number, default: 0 },
  chapterTotal: { type: Number, default: 0 },
  settings: { type: Object, required: true },
});
const emit = defineEmits(['prev', 'next', 'setting', 'font-size', 'line-height', 'theme']);
</script>

<template>
  <div class="controls">
    <div class="ctrl-group">
      <button @click="emit('prev')" :disabled="chapterIndex <= 0">← 上一章</button>
      <button class="primary" @click="emit('next')" :disabled="chapterIndex >= chapterTotal - 1">下一章 →</button>
    </div>
    <div class="divider" />
    <div class="ctrl-group col">
      <label class="lbl">字号 {{ settings.fontSize }}px</label>
      <input type="range" min="14" max="28" :value="settings.fontSize"
        @input="emit('font-size', Number($event.target.value))" />
      <label class="lbl">行距 {{ Number(settings.lineHeight).toFixed(1) }}</label>
      <input type="range" min="1.4" max="2.4" step="0.1" :value="settings.lineHeight"
        @input="emit('line-height', Number($event.target.value))" />
    </div>
    <div class="divider" />
    <ThemeSwitch :current="settings.theme" @change="emit('theme', $event)" />
    <div class="divider" />
    <button class="wide" @click="emit('setting')">阅读设置</button>
    <div class="progress-text">{{ chapterTotal ? Math.round((chapterIndex + 1) / chapterTotal * 100) : 0 }}%</div>
  </div>
</template>

<style scoped>
.controls {
  width: 132px; flex: 0 0 132px; border-left: 1px solid var(--border);
  background: var(--bg-panel); padding: 18px 12px; display: flex; flex-direction: column; gap: 12px;
}
.ctrl-group { display: flex; flex-direction: column; gap: 8px; }
.ctrl-group.col { gap: 4px; }
button {
  border: 1px solid var(--border); background: transparent; color: var(--text-muted);
  border-radius: 6px; padding: 8px 6px; font-size: 12px; cursor: pointer;
}
button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
button:disabled { opacity: 0.35; cursor: default; }
button.primary { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.wide { width: 100%; }
.divider { height: 1px; background: var(--border); }
.lbl { font-size: 11px; color: var(--text-muted); }
input[type="range"] { width: 100%; accent-color: var(--accent); }
.progress-text { text-align: center; font-size: 12px; color: var(--text-muted); margin-top: auto; }
</style>
