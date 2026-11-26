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
.stack { position: relative; flex: 1; min-width: 0; padding: 20px; }
.paper {
  position: absolute; border: 1px solid var(--border); border-radius: 4px;
  background: var(--bg-paper-edge);
}
.paper-back { top: 0; left: 0; right: 26px; bottom: 26px; background: var(--bg-paper-shadow); }
.paper-mid { top: 9px; left: 9px; right: 17px; bottom: 17px; }
.paper-front {
  top: 18px; left: 18px; right: 0; bottom: 0;
  background: var(--bg-paper); border-color: var(--border);
  box-shadow: 2px 3px 10px var(--bg-paper-shadow);
  overflow: hidden; display: flex; flex-direction: column;
}
</style>
