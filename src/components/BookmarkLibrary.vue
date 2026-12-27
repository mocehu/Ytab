<template>
  <a-modal open :width="880" centered :footer="null" wrap-class-name="ytab-modal library-modal"
    :keyboard="!busy" :mask-closable="!busy" :closable="!busy" @cancel="emit('close')">
    <template #title>
      <div class="modal-heading">
        <span class="modal-heading-icon" aria-hidden="true"><BookOutlined /></span>
        <span class="modal-heading-title">{{ review ? '本地分类建议' : '书签库' }}</span>
        <button v-if="!review && data.urls.length" type="button" class="import-button" :disabled="busy" @click="emit('import')">
          <ImportOutlined aria-hidden="true" /> 导入
        </button>
      </div>
    </template>
    <div ref="library" class="library" :class="{ 'is-empty': !data.urls.length }">
      <div v-if="!review && data.urls.length" class="filters">
        <label class="search">
          <SearchOutlined aria-hidden="true" />
          <input v-model="keyword" type="search" placeholder="搜索标题、网址、分类或原目录" aria-label="搜索书签库" />
        </label>
        <label class="filter" :class="{ active: scope !== 'all' }">
          <select v-model="scope" aria-label="书签范围">
            <option value="all">全部 · {{ data.urls.length }}</option>
            <option value="inbox">待整理 · {{ data.inboxCount }}</option>
            <option value="library">仅在库中</option>
            <option value="locked">已锁定</option>
            <option value="pinned">Dock 固定</option>
          </select>
          <DownOutlined aria-hidden="true" />
        </label>
        <label class="filter" :class="{ active: category }">
          <select v-model="category" aria-label="筛选分类" :title="category || '全部分类'">
            <option value="">全部分类</option>
            <option v-for="name in categories" :key="name">{{ name }}</option>
          </select>
          <DownOutlined aria-hidden="true" />
        </label>
        <label class="filter" :class="{ active: source }">
          <select v-model="source" aria-label="筛选原目录" :title="source || '全部来源'">
            <option value="">全部来源</option>
            <option v-for="path in sources" :key="path">{{ path }}</option>
          </select>
          <DownOutlined aria-hidden="true" />
        </label>
        <label class="filter" :class="{ active: order !== 'recent' }">
          <select v-model="order" aria-label="书签排序">
            <option value="recent">最近添加</option>
            <option value="opened">最近打开</option>
            <option value="title">按名称</option>
          </select>
          <DownOutlined aria-hidden="true" />
        </label>
      </div>
      <p v-if="!review && data.urls.length && order === 'opened' && !stats.enabled" class="hint">最近打开记录已关闭，可在设置的 Dock 快捷栏中开启。</p>

      <div v-if="!review && data.urls.length" class="selection">
        <label class="select-all">
          <input type="checkbox" :checked="allSelected" :indeterminate.prop="selected.size > 0 && !allSelected"
            aria-label="全选筛选结果" :disabled="!rows.length || busy" @change="toggleAll" />
          <span role="status">{{ selected.size ? '已选 ' + selected.size + ' 条' : '共 ' + rows.length + ' 条' }}</span>
        </label>
        <button v-if="rows.length && (keyword || scope !== 'all' || category || source)" type="button" class="text-button" @click="reset">清除筛选</button>
        <button v-if="undo" type="button" class="text-button" :disabled="busy" @click="apply('undo', undo.id)">撤销上次自动分类</button>
        <div v-if="selected.size" class="actions">
          <button type="button" :aria-pressed="editing" :disabled="busy" @click="editing = !editing">改分类</button>
          <button type="button" :disabled="busy" @click="preview">本地分类建议</button>
          <button v-if="chosen.some(item => item.classificationLocked)" type="button" :disabled="busy" @click="apply('unlock')">解除锁定</button>
          <button v-if="chosen.some(item => item.libraryOnly)" class="primary" type="button" :disabled="busy"
            :title="desktop.activePage.name" @click="apply('desktop', desktop.activeId)">加入当前桌面</button>
        </div>
      </div>
      <form v-if="editing && selected.size && !review" class="actions edit" @submit.prevent="saveCategory">
        <input v-model="draft" type="text" maxlength="40" list="library-categories" placeholder="选择或输入新分类" aria-label="新分类名称" />
        <datalist id="library-categories"><option v-for="name in categories" :key="name" :value="name" /></datalist>
        <button type="submit" class="primary" :disabled="busy || !draft.trim()">保存并锁定</button>
        <button type="button" :disabled="busy" @click="apply('manual', '')">留在待整理并锁定</button>
      </form>
      <template v-if="review">
        <div class="selection review-heading">
          <span>建议 {{ acceptable.length }} 条 · 已跳过 {{ selected.size - review.length }} 条锁定项</span>
          <button type="button" :disabled="busy" @click="review = null">返回</button>
          <button type="button" class="primary" :disabled="busy || !acceptable.length" @click="apply('automatic')">应用所选建议</button>
        </div>
        <div class="rows">
          <label v-for="item in review" :key="item.id" class="review-row">
            <input v-model="item.accept" type="checkbox" :disabled="!item.category" />
            <strong>{{ item.name }}</strong>
            <span>{{ item.category || '保留原分类' }}<small>{{ item.reason }}</small></span>
          </label>
        </div>
      </template>
      <template v-else>
        <div ref="list" class="rows">
          <article v-for="item in pageItems" :key="item.id" :class="{ selected: selected.has(item.id) }">
            <label class="select-row">
              <input v-model="selected" type="checkbox" :value="item.id" :aria-label="'选择 ' + item.name" />
            </label>
            <div class="record">
              <a :href="item.url" target="_blank" rel="noopener noreferrer" :title="item.name + ' · ' + item.url"
                @click="dock.recordOpen(item)" @auxclick.middle="dock.recordOpen(item)">
                <BookmarkGlyph :bookmark="localGlyph(item)" :size="36" />
                <span class="record-copy">
                  <strong>{{ item.name }}</strong>
                  <small>{{ item.url.replace(/^https?:\/\//i, '') }}</small>
                </span>
              </a>
              <details>
                <summary :title="label(item) || INBOX">
                  <span class="category" :class="{ inbox: !label(item) }">
                    <LockOutlined v-if="item.classificationLocked" aria-label="已锁定" />
                    <span>{{ label(item) || INBOX }}</span>
                  </span>
                  <span v-if="item.libraryOnly" class="location">仅在库中</span>
                  <DownOutlined class="disclosure" aria-hidden="true" />
                  <small v-if="order === 'opened' && stats.enabled">{{ stats.reason(item.id) }}</small>
                </summary>
                <div class="record-details">
                  <p><span>分类</span>{{ label(item) || INBOX }}{{ item.classificationLocked ? ' · 已锁定' : '' }}</p>
                  <p v-if="!item.libraryOnly"><span>位置</span>{{ desktop.locationFor(item) }}</p>
                  <p v-if="item.categoryReason"><span>分类依据</span>{{ item.categoryReason }}</p>
                  <p v-for="path in pathsOf(item)" :key="path"><span>原目录</span>{{ path }}</p>
                  <p><span>网址</span>{{ item.url }}</p>
                  <div v-if="stats.enabled" class="actions">
                    <button type="button" @click="toggleExclusion(item, false)">{{ stats.excluded.includes(item.id) ? '恢复网页' : '排除网页' }}</button>
                    <button type="button" @click="toggleExclusion(item, true)">{{ stats.hosts.includes(hostOf(item)) ? '恢复主机' : '排除主机' }}</button>
                  </div>
                </div>
              </details>
            </div>
            <button type="button" class="mini" :aria-pressed="dock.isPinned(item.id)" :aria-label="'固定到 Dock ' + item.name"
              :title="dock.isPinned(item.id) ? '取消固定' : '固定到 Dock'" @click="dock.togglePin(item.id)">
              <PushpinFilled v-if="dock.isPinned(item.id)" /><PushpinOutlined v-else />
            </button>
            <button type="button" class="mini" title="编辑" :aria-label="'编辑 ' + item.name" @click="emit('edit', item)"><EditOutlined /></button>
          </article>
          <div v-if="!rows.length" class="empty">
            <span class="empty-icon" aria-hidden="true"><SearchOutlined v-if="data.urls.length" /><FolderOutlined v-else /></span>
            <strong>{{ data.urls.length ? '没有符合条件的书签' : '书签库还是空的' }}</strong>
            <p>{{ data.urls.length ? '试试其他关键词，或清除当前筛选条件。' : '导入后可以搜索、分类，把常用书签放到桌面或 Dock。' }}</p>
            <button v-if="data.urls.length" type="button" @click="reset">清除筛选</button>
            <button v-else type="button" class="primary" @click="emit('import')"><ImportOutlined aria-hidden="true" /> 导入收藏夹或备份</button>
          </div>
        </div>
        <div v-if="pageCount > 1" class="pagination">
          <button type="button" :disabled="page <= 1" @click="page--">上一页</button>
          <span>{{ page }} / {{ pageCount }}</span>
          <button type="button" :disabled="page >= pageCount" @click="page++">下一页</button>
        </div>
      </template>
    </div>
  </a-modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import {
  BookOutlined, DownOutlined, EditOutlined, FolderOutlined, ImportOutlined, LockOutlined,
  PushpinFilled, PushpinOutlined, SearchOutlined,
} from '@/utils/kubaiIcons';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useDockStore from '@/stores/modules/dock';
import useUsageStore from '@/stores/modules/usage';
import { categoryOf, classifySelected, INBOX, LAST_CLASSIFICATION, pathsOf } from '@/utils/library';
import { byLastOpened } from '@/utils/usage';

const emit = defineEmits(['close', 'edit', 'import']);
const data = useDataStore();
const desktop = useDesktopStore();
const dock = useDockStore();
const stats = useUsageStore();
const keyword = ref('');
const scope = ref('all');
const order = ref('recent');
const category = ref('');
const source = ref('');
const editing = ref(false);
const busy = ref(false);
const draft = ref('');
const review = ref(null);
const library = ref(null);
const list = ref(null);
const selected = ref(new Set());
const page = ref(1);
const pageSize = 50;
const undo = computed(() => data.getSetting(LAST_CLASSIFICATION, null));
const label = item => categoryOf(item, data.groupById);
// 打开整页书签时只显示本地图标或文字，避免批量请求站点图标。
const localGlyph = item => item.icon_mode === 'custom' || item.icon_mode === 'text'
  ? item
  : { name: item.name, icon_mode: 'text', icon_text: item.icon_text };
const hostOf = item => new URL(item.url).hostname;
const unique = values => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
const categories = computed(() => unique(data.urls.map(label)));
const sources = computed(() => unique(data.urls.flatMap(pathsOf)));
const rows = computed(() => {
  const searching = keyword.value.trim();
  const items = searching ? data.searchBookmarks(searching, desktop.locationFor, stats.entries) : data.urls;
  const result = items.filter(item => {
    if (source.value && !pathsOf(item).includes(source.value)) return false;
    if (category.value && category.value !== label(item)) return false;
    if (scope.value === 'inbox') return !label(item);
    if (scope.value === 'library') return item.libraryOnly;
    if (scope.value === 'locked') return item.classificationLocked;
    if (scope.value === 'pinned') return dock.isPinned(item.id);
    return true;
  });
  if (order.value === 'title') return result.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  if (order.value === 'opened' && stats.enabled) return result.sort(byLastOpened(stats.entries));
  return searching ? result : result.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id);
});
const pageCount = computed(() => Math.ceil(rows.value.length / pageSize));
const pageItems = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize));
const chosen = computed(() => rows.value.filter(item => selected.value.has(item.id)));
const allSelected = computed(() => rows.value.length > 0 && chosen.value.length === rows.value.length);
const acceptable = computed(() => review.value?.filter(item => item.accept) || []);

function toggleAll(event) {
  selected.value = new Set(event.target.checked ? rows.value.map(item => item.id) : []);
}

function clearSelection() {
  selected.value = new Set();
  review.value = null;
  editing.value = false;
  draft.value = '';
}

function reset() {
  scope.value = 'all';
  keyword.value = category.value = source.value = '';
}

function scrollToStart() {
  if (library.value) library.value.scrollTop = 0;
  if (list.value) list.value.scrollTop = 0;
}

watch([scope, category, source, keyword, order], () => {
  clearSelection();
  page.value = 1;
  scrollToStart();
});
watch([page, review], scrollToStart);
watch(rows, items => {
  page.value = Math.min(page.value, pageCount.value || 1);
  const ids = new Set(items.map(item => item.id));
  for (const id of selected.value) if (!ids.has(id)) selected.value.delete(id);
});

function preview() {
  const choices = classifySelected(data.urls, selected.value, data.groupById);
  if (!choices.length) return message.info('选中的书签已锁定，可先解除锁定');
  review.value = choices.map(item => ({ ...item, accept: Boolean(item.category) }));
}

function saveCategory() {
  const value = draft.value.trim();
  if (value) return apply('manual', value === INBOX ? '' : value);
}

async function apply(action, value) {
  if (busy.value) return;
  busy.value = true;
  try {
    const items = action === 'automatic' ? acceptable.value : chosen.value;
    await desktop.flush();
    const count = await data.editLibrary(items, action, value);
    await desktop.init(true);
    clearSelection();
    if (category.value && !categories.value.includes(category.value)) category.value = '';
    message.success('已更新 ' + count + ' 条书签');
  } catch (error) {
    message.error(error.message || '修改失败，请重试');
  } finally { busy.value = false; }
}

async function toggleExclusion(item, byHost) {
  const arg = byHost ? { host: hostOf(item) } : { id: item.id };
  const excluded = byHost ? stats.hosts.includes(arg.host) : stats.excluded.includes(arg.id);
  try {
    await (excluded ? stats.restore(arg) : stats.exclude(arg));
    message.success(excluded ? '已恢复，下次打开时记录' : '已排除并清除打开记录');
  } catch (error) { message.error(error.message); }
}
</script>

<style scoped>
.library {
  --ink: color-mix(in srgb, var(--accent) 38%, var(--text));
  --tint: rgba(var(--accent-rgb), .09);
  --check-width: 40px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: min(62dvh, 580px);
  max-height: calc(100dvh - 144px);
  overflow: auto;
  overscroll-behavior: contain;
  container-type: inline-size;
  color: var(--text);
  font-size: .875rem;
  line-height: 1.5;
}

.library.is-empty { height: min(38dvh, 320px); }
.library > :not(.rows) { flex: none; }
button, input, select { font: inherit; color: inherit; border: 0; max-width: 100%; }
button, select, summary, .select-row, .select-all, .review-row, input[type=checkbox] { cursor: pointer; }
button, .search, select, .edit input {
  min-height: 36px;
  border-radius: var(--radius-chip);
  background: var(--soft-fill);
}
button {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font-size: .8125rem;
  font-weight: 550;
}
button:enabled:hover, select:hover { background: var(--soft-fill-hover); }
button[aria-pressed=true], .filter.active select { color: var(--ink); background: var(--tint); font-weight: 600; }
button.primary {
  color: white;
  background: #075cbd;
  background: oklch(from var(--accent) clamp(.38, l, .52) c h);
}
button.primary:enabled:hover { background: #064b9b; background: oklch(from var(--accent) clamp(.34, l, .46) c h); }
button:disabled, input:disabled { cursor: default; opacity: .5; }
:is(button, select, input, summary, a):focus-visible, .search:focus-within {
  outline: 2px solid var(--ink, var(--text));
  outline-offset: -2px;
}
.import-button {
  margin-left: auto;
  margin-right: 8px;
  color: var(--text-soft);
  font-size: .875rem;
}
.import-button :deep(.anticon) { font-size: 1rem; }
:global(.ytab-modal.library-modal .ant-modal-close) { top: 29px; right: 26px; }

.filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 8.25rem repeat(2, 7rem) 6.5rem;
  gap: 8px;
  align-items: stretch;
}
.filters > * { min-width: 0; }
.search { display: flex; align-items: center; padding-inline: 12px; gap: 8px; color: var(--muted); }
.search :deep(.anticon) { flex: none; font-size: 1rem; }
.search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  color: var(--text);
  background: transparent;
  outline: none;
}
.search input::placeholder, .edit input::placeholder { color: var(--muted); opacity: 1; }
.filter { position: relative; color: var(--text-soft); }
.filter :deep(.anticon) {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
}
select {
  appearance: none;
  width: 100%;
  min-height: 40px;
  padding: 6px 28px 6px 12px;
  font-size: .8125rem;
  text-overflow: ellipsis;
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--border-strong);
}
select option { color: var(--text); background: var(--surface-solid); }
.hint { margin-top: 8px; }
input[type=checkbox] { margin: 0; width: 16px; height: 16px; accent-color: var(--accent); }

.selection, .actions, .pagination, .select-all {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.selection {
  min-height: 54px;
  padding-block: 6px;
  color: var(--muted);
  font-size: .8125rem;
  font-variant-numeric: tabular-nums;
}
.review-heading > span, .select-all { margin-right: auto; }
.selection > .actions { color: var(--text); }
.select-all { min-height: 36px; padding-left: calc((var(--check-width) - 16px) / 2); gap: 12px; }
.select-all:has(:checked, :indeterminate) { color: var(--ink); font-weight: 600; }
.text-button { color: var(--ink); background: transparent; padding-inline: 6px; }
.edit { margin-bottom: 12px; }
.edit input { flex: 1 1 180px; min-width: 0; padding: 6px 12px; }

.rows {
  flex: 1;
  min-height: 140px;
  overflow: auto;
  overscroll-behavior: contain;
  border-top: 1px solid var(--border-strong);
}
.is-empty .rows { border-top: 0; }
article, .review-row {
  display: grid;
  align-items: start;
  grid-template-columns: var(--check-width) minmax(0, 1fr) 36px 36px;
  gap: 2px;
  padding: 9px 4px 9px 0;
  border-bottom: 1px solid var(--border);
}
article:hover, .review-row:hover { background: var(--soft-fill); }
article.selected, .review-row:has(:checked) { background: var(--tint); }
.select-row, .mini { display: grid; place-items: center; min-height: 44px; padding: 0; }
.mini { color: var(--muted); background: transparent; font-size: 1rem; }
.mini[aria-pressed=true] { color: var(--ink); background: var(--tint); }
.mini[aria-pressed=true] :deep(svg) { fill: currentColor; }

.record {
  --meta-width: 34%;
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--meta-width);
  align-items: start;
  min-width: 0;
  margin-right: 8px;
}
.record a {
  grid-area: 1 / 1;
  z-index: 1;
  display: flex;
  gap: 12px;
  align-items: center;
  min-height: 44px;
  padding-right: 12px;
  border-radius: 8px;
  color: var(--text);
}
.record-copy { min-width: 0; }
.record-copy strong, .record-copy small, .category span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.record-copy strong { font-size: .9375rem; font-weight: 600; }
.record a:hover strong { color: var(--ink); text-decoration: underline; }
small, p, .location { color: var(--muted); font-size: .8125rem; }
p { margin: 0; overflow-wrap: anywhere; }

/* 摘要和书签并排，展开时详情使用整行宽度。 */
details { grid-area: 1 / 1 / 2 / -1; min-width: 0; }
summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 1em;
  align-content: center;
  align-items: center;
  width: var(--meta-width);
  min-height: 44px;
  margin-left: auto;
  padding: 4px 8px;
  border-radius: var(--radius-chip);
  gap: 4px 8px;
  list-style: none;
}
summary::-webkit-details-marker { display: none; }
summary:hover { background: var(--soft-fill); }
.category {
  display: inline-flex;
  justify-self: start;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  padding: 3px 9px;
  color: var(--text-soft);
  background: var(--soft-fill);
  border-radius: 8px;
  font-size: .8125rem;
  font-weight: 550;
}
.category :deep(.anticon) { flex: none; }
.category.inbox { color: var(--ink); background: var(--tint); }
.disclosure { grid-column: 3; color: var(--muted); }
details[open] .disclosure { transform: rotate(180deg); }
summary small { grid-column: 1 / -1; overflow-wrap: anywhere; }
.record-details {
  display: grid;
  gap: 6px;
  margin-top: 8px;
  padding: 12px 14px;
  background: var(--soft-fill);
  border-radius: var(--radius-control);
}
.record-details p { display: grid; grid-template-columns: 4.5em minmax(0, 1fr); gap: 8px; color: var(--text-soft); }
.record-details p span { color: var(--muted); }
.review-row { grid-template-columns: var(--check-width) minmax(0, 1fr) 45%; align-items: center; padding-block: 12px; overflow-wrap: anywhere; }
.review-row input { justify-self: center; }
.review-row strong { font-weight: 600; margin-right: 10px; }
.review-row small { display: block; }
.pagination { justify-content: center; padding-top: 12px; gap: 16px; font-variant-numeric: tabular-nums; }
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  padding: 20px 12px;
  gap: 8px;
  text-align: center;
}
.empty-icon {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  border-radius: var(--radius-panel);
  color: var(--ink);
  background: var(--tint);
  font-size: 1.875rem;
  margin-bottom: 6px;
}
.empty strong { font-size: 1.0625rem; }
.empty button { margin-top: 10px; }

@container (max-width: 47rem) {
  .filters { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .search { grid-column: 1 / -1; min-height: 40px; }
  .record { --meta-width: 38%; }
}
@container (max-width: 36rem) {
  article {
    grid-template-columns: var(--check-width) minmax(0, 1fr) 44px 44px;
    grid-template-rows: 44px auto;
    padding-right: 0;
    gap: 0;
  }
  .select-row { grid-row: 1 / 3; }
  .record { grid-area: 1 / 2 / 3 / -1; grid-template-columns: minmax(0, 1fr); margin-right: 0; }
  .record a { padding-right: 0; margin-right: 88px; gap: 8px; }
  .mini { z-index: 1; }
  .mini:first-of-type { grid-area: 1 / 3; }
  .mini:last-of-type { grid-area: 1 / 4; }
  details { grid-area: auto; }
  summary { width: 100%; margin: 0; padding: 4px 0; gap: 4px; }
  .category { padding: 2px 6px; }
  .selection > .actions { flex-basis: 100%; }
  .review-heading > span { flex-basis: 100%; }
  .review-row { grid-template-columns: var(--check-width) minmax(0, 1fr); }
  .review-row > span { grid-column: 2; }
  .edit input, .search input { font-size: 1rem; }
  button, select, .search, .select-all, .edit input { min-height: 44px; }
}
@container (max-width: 28rem) {
  .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .record a :deep(.bookmark-glyph) { display: none; }
  .selection { gap: 4px; }
  .actions { gap: 6px; }
  .actions button { padding-inline: 8px; }
}
@media (max-width: 600px) {
  :global(.ytab-modal.library-modal .ant-modal-close) { top: 18px; right: 10px; }
  .import-button { min-height: 44px; margin-right: 4px; }
}
/* 小窗口展开批量编辑后，整块内容一起滚动，避免两个嵌套的滚动区域。 */
@media (max-width: 680px), (max-height: 650px) {
  .library:not(.is-empty) { height: min(680px, calc(100dvh - 144px)); }
  .rows { flex: 1 0 auto; min-height: 0; overflow: visible; }
}
</style>
