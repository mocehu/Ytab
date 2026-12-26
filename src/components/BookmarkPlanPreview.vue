<template>
  <div class="plan" aria-label="分类预览">
    <section v-for="page in plan.desktops" :key="page.topic">
      <h4>
        <DesktopOutlined aria-hidden="true" />
        {{ page.name }}
        <small>{{ page.count }} 条 · {{ page.folders.length }} 个文件夹</small>
      </h4>
      <details v-for="folder in page.folders" :key="folder.name">
        <summary>
          {{ folder.name }}
          <small>{{ folder.previous ? `已有 ${folder.previous}，新增 ` : '' }}{{ folder.entries.length }} 条</small>
        </summary>
        <ul>
          <li v-for="entry in folder.entries" :key="entry.id || entry.url" :title="entry.url">
            <span>{{ entry.name }}</span>
            <small>{{ entry.reason }}</small>
          </li>
        </ul>
      </details>
    </section>
  </div>
</template>

<script setup>
import { DesktopOutlined } from '@ant-design/icons-vue';
defineProps({ plan: { type: Object, required: true } });
</script>

<style scoped>
.plan {
  max-height: min(38vh, 360px);
  overflow: auto;
  overscroll-behavior: contain;
  margin: 14px 0;
  font-size: 13px;
  color: var(--text);
}
section + section { margin-top: 12px; }
h4, summary, li { padding: 6px 10px; overflow-wrap: anywhere; }
h4 {
  margin: 0;
  border-radius: var(--radius-chip);
  background: var(--soft-fill);
  color: var(--text);
  font-size: 13px;
}
h4 .anticon { color: var(--accent); margin-right: 4px; }
small { margin-left: 5px; color: var(--muted); font-size: 11px; font-weight: 400; }
summary { cursor: pointer; color: var(--text-soft); }
summary:hover, details[open] summary { color: var(--accent); }
ul { margin: 0 0 6px 16px; padding: 0 0 0 6px; border-left: 2px solid var(--border); }
li { display: flex; justify-content: space-between; font-size: 12px; padding-block: 4px; }
li small { flex: none; max-width: 42%; }
</style>
