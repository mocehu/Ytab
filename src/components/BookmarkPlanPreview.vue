<template>
  <div class="plan" aria-label="分类预览">
    <section v-for="page in plan.desktops" :key="page.topic">
      <h4>
        <DesktopOutlined aria-hidden="true" />
        {{ page.name }}
        <small>{{ page.count }} 条 · {{ page.folders.length }} 个文件夹</small>
      </h4>
      <details v-for="folder in page.folders" :key="folder.name" @toggle="setVisible(destinationValue(page, folder), $event.target.open)">
        <summary>
          {{ folder.name }}
          <small>{{ folder.previous ? `已有 ${folder.previous}，新增 ` : '' }}{{ folder.entries.length }} 条</small>
        </summary>
        <ul v-if="visible.has(destinationValue(page, folder))">
          <li v-for="entry in folder.entries" :key="entry.id || entry.url" :class="{ 'is-excluded': entry.included === false }" :title="entry.url">
            <span v-if="plan.sourceGroupId != null">{{ entry.name }}</span>
            <label v-else class="plan-entry-toggle">
              <input type="checkbox" :checked="entry.included !== false" @change="toggleEntry(entry, $event.target.checked)" />
              <span>{{ entry.name }}</span>
            </label>
            <select v-if="plan.sourceGroupId == null" :value="entry.destination || destinationValue(page, folder)" aria-label="修改书签分类" @change="moveEntry(entry, $event.target.value)">
              <option v-for="option in destinationOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
            <small>{{ entry.reason }}</small>
          </li>
        </ul>
      </details>
    </section>
  </div>
</template>

<script setup>
import { computed, shallowReactive } from 'vue';
import { DesktopOutlined } from '@/utils/kubaiIcons';
const props = defineProps({ plan: { type: Object, required: true } });

const visible = shallowReactive(new Set());
function setVisible(folder, open) {
  if (open) visible.add(folder);
  else visible.delete(folder);
}

function destinationValue(page, folder) {
  return `${page.topic || page.name}::${folder.name}`;
}

const destinationOptions = computed(() => props.plan.desktops.flatMap((page) => page.folders.map((folder) => ({
  value: destinationValue(page, folder),
  label: `${page.name} / ${folder.name}`,
}))));

function toggleEntry(entry, included) {
  entry.included = included;
}

function moveEntry(entry, value) {
  entry.destination = value;
}
</script>

<style scoped>
.plan {
  container-type: inline-size;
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
li { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; align-items: center; gap: 7px; font-size: 12px; padding-block: 4px; }
li.is-excluded { opacity: .48; }
li small { flex: none; max-width: 80px; color: var(--muted); }
.plan-entry-toggle { display: flex; min-width: 0; align-items: center; gap: 6px; }
.plan-entry-toggle span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
li select { min-width: 0; padding: 4px 5px; border: 1px solid var(--border); border-radius: 6px; color: var(--text-soft); background: var(--surface-solid); font: inherit; }
@container (max-width: 360px) {
  li { grid-template-columns: minmax(0, 1fr) auto; }
  li select { grid-column: 1 / -1; grid-row: 2; min-height: 38px; }
  ul { margin-left: 2px; }
  .plan-entry-toggle { min-height: 38px; }
}
</style>
