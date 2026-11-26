<script setup>
import { ref } from 'vue';

const props = defineProps({
  categories: { type: Array, required: true },
  activeId: { type: [Number, String], default: 1 },
  collapsed: { type: Boolean, default: false },
});
const emit = defineEmits(['select', 'toggle', 'add', 'reorder']);

const newName = ref('');
const showAdd = ref(false);

function add() {
  const name = newName.value.trim();
  if (!name) return;
  emit('add', name);
  newName.value = '';
  showAdd.value = false;
}

function move(index, delta) {
  const ids = props.categories.map(c => c.id);
  const target = index + delta;
  if (target < 0 || target >= ids.length) return;
  [ids[index], ids[target]] = [ids[target], ids[index]];
  emit('reorder', ids);
}
</script>

<template>
  <aside class="side" :class="{ collapsed }">
    <div class="side-head">
      <span v-if="!collapsed" class="side-title">书单分类</span>
      <button class="collapse-btn" :title="collapsed ? '展开' : '收缩'" @click="emit('toggle')">
        {{ collapsed ? '»' : '«' }}
      </button>
    </div>

    <nav class="cat-list">
      <button
        v-for="(cat, i) in categories"
        :key="cat.id"
        class="cat-item"
        :class="{ active: cat.id === activeId }"
        :title="cat.name"
        @click="emit('select', cat.id)"
      >
        <span v-if="!collapsed" class="cat-name">{{ cat.name }}</span>
        <span v-else class="cat-dot" />
        <span v-if="!collapsed" class="cat-move">
          <i @click.stop="move(i, -1)" title="上移">↑</i>
          <i @click.stop="move(i, 1)" title="下移">↓</i>
        </span>
      </button>
    </nav>

    <div v-if="!collapsed" class="side-add">
      <input v-if="showAdd" v-model="newName" placeholder="分类名" @keyup.enter="add" />
      <button v-if="showAdd" @click="add">确定</button>
      <button v-else @click="showAdd = true">+ 新建分类</button>
    </div>
  </aside>
</template>

<style scoped>
.side {
  width: 210px;
  flex: 0 0 210px;
  background: var(--bg-panel);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  transition: width 0.2s, flex-basis 0.2s;
  overflow: hidden;
}
.side.collapsed { width: 56px; flex-basis: 56px; }
.side-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 18px 14px 12px; border-bottom: 1px solid var(--border);
}
.side-title { font-size: 14px; color: var(--text-muted); letter-spacing: 1px; }
.collapse-btn, .cat-move i, .side-add button {
  background: transparent; border: 1px solid var(--border); color: var(--text-muted);
  border-radius: 4px; cursor: pointer; font-size: 12px; padding: 2px 7px;
}
.collapse-btn:hover, .cat-move i:hover, .side-add button:hover { color: var(--accent); border-color: var(--accent); }
.cat-list { flex: 1; padding: 10px 8px; overflow-y: auto; }
.cat-item {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  gap: 6px; padding: 10px 10px; margin-bottom: 4px; border: 0; border-radius: 6px;
  background: transparent; color: var(--text-muted); cursor: pointer; font-size: 14px; text-align: left;
}
.cat-item:hover { background: var(--bg-paper-edge); }
.cat-item.active { background: var(--accent-soft); color: var(--accent); }
.cat-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cat-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; margin: 0 auto; }
.cat-move { display: flex; gap: 4px; }
.cat-move i { font-style: normal; padding: 0 4px; }
.side-add { padding: 12px; border-top: 1px solid var(--border); display: flex; gap: 6px; }
.side-add input {
  min-width: 0; flex: 1; background: var(--bg-paper); border: 1px solid var(--border);
  border-radius: 4px; padding: 5px 7px; color: var(--text-main); font-size: 13px;
}
</style>
