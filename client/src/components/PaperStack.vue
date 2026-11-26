<script setup>
defineProps({ shadowed: { type: Boolean, default: true } });
</script>

<template>
  <div class="stack">
    <div v-if="shadowed" class="paper paper-back" />
    <div v-if="shadowed" class="paper paper-mid" />
    <div class="paper paper-front"><slot /></div>
  </div>
</template>

<style scoped>
.stack { position: relative; flex: 1; min-width: 0; padding: 18px 14px 26px; perspective: none; }
.paper {
  position: absolute; border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg-paper-edge);
}
.paper-back { top: 26px; left: 32px; right: 8px; bottom: 6px; background: var(--bg-paper-shadow); }
.paper-mid { top: 20px; left: 20px; right: 20px; bottom: 12px; }
.paper-front {
  position: relative; top: 0; left: 0; right: 0; bottom: 0; height: 100%;
  background: var(--bg-paper); border-color: var(--border);
  box-shadow: 2px 3px 10px var(--bg-paper-shadow);
  overflow: hidden; display: flex; flex-direction: column;
}
</style>
