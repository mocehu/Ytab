<template>
  <a-modal
    :open="open" centered :width="listing ? 540 : 424" wrap-class-name="ytab-modal desktop-manager"
    :closable="!locked" :mask-closable="!locked" :keyboard="!locked" :destroy-on-close="true"
    @cancel="cancel"
  >
    <template #title>
      <div class="modal-heading">
        <span class="modal-heading-icon"><AppstoreOutlined /></span>
        <span class="modal-heading-title">{{ titles[mode] }}</span>
      </div>
    </template>

    <template v-if="listing">
      <a-input
        v-if="searchable" ref="search" v-model:value="query" class="page-search" allow-clear
        aria-label="搜索桌面" :placeholder="`搜索 ${desktop.pages.length} 个桌面`"
        :disabled="locked" @keydown.esc="clearSearch"
      >
        <template #prefix><SearchOutlined /></template>
      </a-input>
      <p v-else-if="multiple" class="list-hint">点击名称切换桌面，拖动左侧手柄调整顺序。</p>
      <div ref="scrollArea" class="page-scroll" :class="{ 'is-searchable': searchable }">
        <p v-if="!visiblePages.length" role="status" class="no-results">没有匹配的桌面</p>
        <VueDraggable
          tag="ul" class="manager-list" aria-label="桌面列表"
          :model-value="pageIds" :disabled="busy || !sortable"
          handle=".page-grip" :animation="reducedMotion ? 0 : 160"
          :force-fallback="true" :fallback-on-body="true" :fallback-tolerance="5"
          fallback-class="page-preview" ghost-class="page-ghost"
          @start="draggedId = pageIds[$event.oldIndex]" @end="endDrag" @update:model-value="reorder($event, draggedId)"
        >
          <li
            v-for="(page, index) in visiblePages" :key="page.id"
            class="manager-row" :class="{ 'is-current': page.id === desktop.activeId }"
          >
            <span v-if="sortable" class="page-grip" aria-hidden="true" title="拖动排序"><HolderOutlined /></span>
            <button
              type="button" class="page-info" :title="page.name"
              :aria-current="page.id === desktop.activeId ? 'page' : undefined"
              :disabled="locked" @click="choose(page)"
            >
              <span class="page-heading">
                <strong>{{ page.name }}</strong>
                <span v-if="page.id === desktop.activeId" class="current-label">当前</span>
              </span>
              <span class="page-summary">{{ summary(page) }}</span>
            </button>
            <div class="row-actions">
              <template v-if="sortable">
                <button type="button" class="move-up" title="上移" :aria-label="`上移「${page.name}」`"
                  :disabled="locked || !index" @click="move(index, -1)"><UpOutlined /></button>
                <button type="button" class="move-down" title="下移" :aria-label="`下移「${page.name}」`"
                  :disabled="locked || index === desktop.pages.length - 1" @click="move(index, 1)"><DownOutlined /></button>
              </template>
              <button type="button" title="重命名" :aria-label="`重命名「${page.name}」`"
                :disabled="locked" @click="edit('rename', page)"><EditOutlined /></button>
              <button v-if="multiple && isPageEmpty(page)" type="button" class="row-text remove"
                :aria-label="`移除空桌面「${page.name}」`" :disabled="locked" @click="edit('remove', page)">移除</button>
              <button v-else-if="multiple" type="button" class="row-text"
                :aria-label="`合并「${page.name}」到其他桌面`" :disabled="locked" @click="edit('merge', page)">合并</button>
            </div>
          </li>
        </VueDraggable>
      </div>
    </template>
    <template v-else-if="mode === 'create' || mode === 'rename'">
      <label for="desktop-name" class="modal-field-label">
        桌面名称 <span class="modal-field-hint">最多 20 个字符</span>
      </label>
      <a-input
        id="desktop-name" ref="input" v-model:value="name" :disabled="busy" size="large"
        aria-label="桌面名称" placeholder="例如「开发」或「旅行」" :status="error ? 'error' : undefined"
        @input="error = ''" @press-enter="submit"
      />
    </template>
    <template v-else-if="mode === 'merge'">
      <p>将「{{ source.name }}」的全部内容移到目标桌面末尾，并移除原桌面。文件夹大小和隐藏状态保持不变。</p>
      <label for="merge-target" class="modal-field-label">合并到</label>
      <select id="merge-target" ref="input" v-model="targetId" :disabled="busy" @change="error = ''">
        <option disabled value="">选择目标桌面</option>
        <option v-for="page in targets" :key="page.id" :value="page.id">{{ page.name }}</option>
      </select>
    </template>
    <p v-else>确定移除空桌面「{{ source.name }}」吗？</p>
    <div v-if="error" role="alert" class="modal-field-error">{{ error }}</div>

    <template #footer>
      <div v-if="listing" class="manager-actions">
        <a-button :disabled="locked" @click="edit('create')"><PlusOutlined />新建桌面</a-button>
        <a-button type="primary" :disabled="locked" @click="cancel">完成</a-button>
      </div>
      <template v-else>
        <a-button ref="cancelButton" :disabled="busy" @click="cancel">取消</a-button>
        <a-button type="primary" :danger="mode === 'remove'" :loading="busy" :disabled="!canSubmit" @click="submit">
          {{ actions[mode] }}
        </a-button>
      </template>
    </template>
  </a-modal>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
import { AppstoreOutlined, DownOutlined, EditOutlined, HolderOutlined, PlusOutlined, SearchOutlined, UpOutlined } from '@ant-design/icons-vue';
import { VueDraggable } from 'vue-draggable-plus';
import useDesktopStore, { isPageEmpty } from '@/stores/modules/desktop';

const desktop = useDesktopStore();
const titles = { list: '桌面管理', create: '新建桌面', rename: '重命名桌面', remove: '移除空桌面', merge: '合并桌面' };
const actions = { create: '创建', rename: '保存', remove: '移除', merge: '确认合并' };
const open = ref(false);
const mode = ref('list');
const quickCreate = ref(false);
const source = ref(null);
const name = ref('');
const targetId = ref('');
const query = ref('');
const search = ref(null);
const input = ref(null);
const cancelButton = ref(null);
const scrollArea = ref(null);
const busy = ref(false);
const draggedId = ref(null);
const error = ref('');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const listing = computed(() => mode.value === 'list');
const locked = computed(() => busy.value || draggedId.value !== null);
const multiple = computed(() => desktop.pages.length > 1);
const searchable = computed(() => desktop.pages.length >= 8);
const filter = computed(() => query.value.trim().toLowerCase());
const visiblePages = computed(() => filter.value
  ? desktop.pages.filter((page) => page.name.toLowerCase().includes(filter.value))
  : desktop.pages);
const sortable = computed(() => multiple.value && !filter.value);
const pageIds = computed(() => visiblePages.value.map((page) => page.id));
const targets = computed(() => desktop.pages.filter((page) => page.id !== source.value?.id));
const canSubmit = computed(() => {
  if (mode.value === 'merge') return Boolean(targetId.value);
  if (mode.value === 'remove') return true;
  return Boolean(name.value.trim()) && name.value.trim() !== source.value?.name;
});

function summary(page) {
  if (isPageEmpty(page)) return '空桌面';
  const folders = page.items.filter((item) => item.type === 'folder').length + page.hiddenIds.length;
  return [
    `${desktop.countPage(page)} 个书签`,
    folders && `${folders} 个文件夹`,
    page.hiddenIds.length && `已隐藏 ${page.hiddenIds.length} 个`,
  ].filter(Boolean).join(' · ');
}

function focusRow(id, control = '.page-info') {
  const row = scrollArea.value?.querySelectorAll('.manager-row')[pageIds.value.indexOf(id)];
  if (!row) {
    search.value?.focus();
    return;
  }
  const button = row.querySelector(control);
  (button && !button.disabled ? button : row.querySelector('.page-info')).focus({ preventScroll: true });
  row.scrollIntoView({ block: 'nearest' });
}

function focusForm() {
  if (input.value) input.value.focus({ cursor: 'all' });
  else cancelButton.value?.$el.focus();
}

function edit(next, page = null) {
  mode.value = next;
  source.value = page;
  name.value = page?.name || '';
  targetId.value = '';
  error.value = '';
  nextTick(() => {
    if (listing.value) focusRow(page?.id ?? desktop.activeId);
    else focusForm();
  });
}

function show(initial) {
  query.value = '';
  quickCreate.value = initial === 'create';
  open.value = true;
  edit(initial);
}
defineExpose({ show });

function clearSearch(event) {
  if (!query.value || event.isComposing) return;
  event.stopPropagation();
  query.value = '';
}

function cancel() {
  if (locked.value) return;
  if (quickCreate.value || listing.value) open.value = false;
  else edit('list', source.value);
}

async function run(action) {
  if (busy.value) return false;
  busy.value = true;
  error.value = '';
  try {
    await action();
    return true;
  } catch (reason) {
    error.value = reason.message || '保存桌面失败，请重试';
    return false;
  } finally {
    busy.value = false;
  }
}

async function choose(page) {
  if (page.id === desktop.activeId || await run(() => desktop.switchPage(page.id))) open.value = false;
  else focusRow(page.id);
}

async function reorder(ids, id, control) {
  await run(() => desktop.reorderPages(ids));
  focusRow(id, control);
}

function endDrag() {
  const id = draggedId.value;
  draggedId.value = null;
  if (!busy.value) nextTick(() => focusRow(id));
}

function move(index, delta) {
  const ids = [...pageIds.value];
  const [id] = ids.splice(index, 1);
  ids.splice(index + delta, 0, id);
  reorder(ids, id, delta < 0 ? '.move-up' : '.move-down');
}

async function submit(event) {
  if (busy.value || !canSubmit.value || event?.isComposing) return;
  const id = source.value?.id;
  const saved = await run(() => {
    if (mode.value === 'create') return desktop.addPage(name.value);
    if (mode.value === 'rename') return desktop.renamePage(name.value, id);
    if (mode.value === 'merge') return desktop.mergePage(id, targetId.value);
    if (mode.value === 'remove') return desktop.removeEmptyPage(id);
  });
  if (!saved) focusForm();
  else if (quickCreate.value) open.value = false;
  else {
    query.value = '';
    edit('list', desktop.pages.find((page) => page.id === (targetId.value || id)));
  }
}
</script>

<style scoped>
p {
  margin: 0 0 16px;
  font-size: 14px;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}
.list-hint {
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 12px;
}
.page-search { margin-bottom: 12px; }
.no-results { text-align: center; padding: 24px 0; }
.page-scroll {
  --list-height: clamp(112px, 100dvh - 252px, 440px);
  max-height: var(--list-height);
  overflow: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 4px;
}
.page-scroll.is-searchable { height: var(--list-height); }
.manager-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.manager-row, .page-heading, .row-actions, .manager-actions {
  display: flex;
  align-items: center;
}
.manager-row {
  gap: 4px;
  min-height: 68px;
  padding: 4px 6px;
  border-radius: var(--radius-control);
  color: var(--text);
  font: 14px/1.45 var(--font-system);
}
.manager-row.is-current { background: rgba(var(--accent-rgb), .09); }
.page-grip {
  display: grid;
  place-items: center;
  width: 28px;
  height: 44px;
  color: var(--faint);
  font-size: 18px;
  touch-action: none;
  cursor: grab;
}
.page-preview {
  background: var(--modal-bg) !important;
  box-shadow: var(--shadow-md);
  list-style: none;
}
.page-ghost { opacity: .32; }
.manager-row button {
  border: 0;
  background: transparent;
  cursor: pointer;
  border-radius: var(--radius-chip);
}
.manager-row button:disabled { cursor: default; }
.manager-row:first-child .move-up, .manager-row:last-child .move-down { opacity: .35; }
.manager-row button:focus-visible { outline-offset: -2px; }
.manager-row button:not(:disabled):active { background: var(--soft-fill-hover); }
.page-info {
  flex: 1;
  min-width: 0;
  padding: 7px 6px;
  text-align: left;
  color: inherit;
}
.page-heading { gap: 8px; }
.page-heading strong {
  font-size: 15px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.current-label {
  flex: none;
  color: var(--accent-ink, var(--accent));
  font-size: 12px;
  font-weight: 600;
}
.page-summary {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.row-actions button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  color: var(--text-soft);
}
.row-actions .row-text {
  width: 46px;
  font-size: 13px;
  font-weight: 500;
}
.row-actions .remove, .modal-field-error { color: light-dark(#ba2820, #ff867e); }
.manager-actions { justify-content: space-between; }
select {
  width: 100%;
  padding: 9px 12px;
  border-radius: var(--radius-control);
  border: 1px solid var(--border-strong);
  color: var(--text);
  background: var(--surface-solid);
}
@media (hover: hover) {
  .page-info:hover strong { text-decoration: underline; text-underline-offset: 3px; }
  .row-actions button:not(:disabled):hover { background: var(--soft-fill-hover); }
}
@media (max-width: 500px) {
  .manager-row { padding: 6px; gap: 2px; }
  .page-grip { width: 24px; }
  .page-info { padding: 5px 3px; }
  .row-actions button { width: 32px; height: 40px; }
  .row-actions .row-text { width: 38px; }
}
@media (max-width: 410px) {
  .manager-row:has(.page-grip) { display: grid; grid-template-columns: 32px minmax(0, 1fr); }
  .page-grip { width: 100%; grid-row: 1 / 3; height: 100%; }
  .page-info { grid-column: 2; }
  .row-actions { grid-column: 2; justify-content: space-between; }
  .row-actions button, .row-actions .row-text { width: 44px; }
}
</style>
