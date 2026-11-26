<script setup>
defineProps({ current: { type: String, default: 'eyeCare' } });
const emit = defineEmits(['change']);

const themes = [
  { key: 'eyeCare', label: '护眼' },
  { key: 'yabei', label: '雅黑' },
  { key: 'sepia', label: '羊皮' },
  { key: 'dark', label: '夜间' },
];
</script>

<template>
  <div class="themes">
    <label class="lbl">配色</label>
    <div class="swatches">
      <button
        v-for="t in themes"
        :key="t.key"
        :title="t.label"
        :class="['swatch', t.key, { active: current === t.key }]"
        @click="emit('change', t.key)"
      />
    </div>
    <div class="theme-name">{{ themes.find(t => t.key === current)?.label }}</div>
  </div>
</template>

<style scoped>
.themes { display: flex; flex-direction: column; gap: 6px; align-items: center; }
.lbl { font-size: 11px; color: var(--text-muted); }
.swatches { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
.swatch { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--border); cursor: pointer; padding: 0; }
.swatch.active { outline: 2px solid var(--accent); outline-offset: 1px; }
.swatch.eyeCare { background: #e9f0e4; }
.swatch.yabei { background: #292b2f; }
.swatch.sepia { background: #e8dcc3; }
.swatch.dark { background: #16181c; }
.theme-name { font-size: 11px; color: var(--text-muted); }
</style>
