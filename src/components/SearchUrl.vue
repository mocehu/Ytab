<template>
  <a-modal
    v-model:open="visible"
    :width="664"
    :footer="null"
    :closable="false"
    centered
    wrap-class-name="ytab-modal search-palette"
    @keydown="onModalKeydown"
  >
    <div class="palette">
      <div class="palette-search">
        <SearchOutlined class="palette-search-icon" />
        <input
          ref="inputRef"
          v-model="query"
          class="palette-input"
          type="text"
          role="combobox"
          aria-label="搜索本地书签"
          aria-autocomplete="list"
          :aria-expanded="results.length > 0"
          aria-controls="local-search-results"
          :aria-activedescendant="results.length ? `local-search-option-${activeIndex}` : undefined"
          placeholder="搜索书签、网址或文件夹…"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          @keydown="onInputKeydown"
        />
        <button v-if="query" type="button" class="palette-clear" aria-label="清除搜索" @click="clearQuery">
          <CloseCircleFilled />
        </button>
        <button type="button" class="palette-esc" aria-label="关闭搜索" @click="visible = false">ESC</button>
      </div>

      <div class="palette-meta">
        <span>{{ query.trim() ? `找到 ${results.length} 个匹配` : '最近添加' }}</span>
        <span v-if="query.trim()" class="palette-meta-local"><ThunderboltOutlined /> 即时本地匹配</span>
        <span v-else class="palette-meta-local">按添加时间排序</span>
      </div>

      <div
        v-if="results.length"
        id="local-search-results"
        ref="listRef"
        class="palette-results"
        role="listbox"
        aria-label="本地书签搜索结果"
      >
        <div
          v-for="(bookmark, index) in results"
          :id="`local-search-option-${index}`"
          :key="bookmark.id"
          class="result-item"
          :class="{ 'is-active': index === activeIndex }"
          role="option"
          :aria-selected="index === activeIndex"
          @mouseenter="activeIndex = index"
          @click="openBookmark(bookmark)"
        >
          <BookmarkGlyph :bookmark="bookmark" :size="36" />
          <span class="result-copy">
            <span class="result-name">{{ bookmark.name }}</span>
            <span class="result-url">{{ prettyUrl(bookmark.url) }}</span>
          </span>
          <span class="result-group">{{ groupName(bookmark) }}</span>
          <span class="result-actions">
            <button
              type="button"
              class="result-icon-button"
              title="编辑书签"
              aria-label="编辑书签"
              @click.stop="requestEdit(bookmark)"
            >
              <EditOutlined />
            </button>
            <a-popconfirm
              title="删除这个书签？"
              ok-text="删除"
              cancel-text="取消"
              :ok-button-props="{ danger: true }"
              placement="topRight"
              @confirm="removeBookmark(bookmark)"
            >
              <button
                type="button"
                class="result-icon-button result-icon-danger"
                title="删除书签"
                aria-label="删除书签"
                @click.stop
              >
                <DeleteOutlined />
              </button>
            </a-popconfirm>
          </span>
        </div>
      </div>

      <div v-else class="palette-empty">
        <div class="palette-empty-art">
          <SearchOutlined />
        </div>
        <template v-if="query.trim()">
          <strong>没有找到“{{ query.trim() }}”</strong>
          <p>试试书签名称、域名或文件夹名中的其他关键词。</p>
          <button type="button" class="palette-text-button" @click="clearQuery">清除关键词</button>
        </template>
        <template v-else>
          <strong>还没有本地书签</strong>
          <p>回到桌面，点「添加书签」或文件夹右上角的「+」添加第一个书签吧。</p>
        </template>
      </div>

      <div class="palette-footer">
        <span class="palette-shortcut"><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
        <span class="palette-shortcut"><kbd>Enter</kbd> 打开</span>
        <span class="palette-shortcut"><kbd>Esc</kbd> 关闭</span>
        <span class="palette-private"><LockOutlined /> 只搜索保存在此设备的书签</span>
      </div>
    </div>
  </a-modal>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  CloseCircleFilled,
  DeleteOutlined,
  EditOutlined,
  LockOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons-vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useDockStore from '@/stores/modules/dock';
import { openUrl } from '@/utils/link';

const props = defineProps({
  open: { type: Boolean, default: false },
});

const emit = defineEmits(['update:open', 'edit']);
const data = useDataStore();
const desktop = useDesktopStore();
const dock = useDockStore();

const query = ref('');
const activeIndex = ref(0);
const inputRef = ref(null);
const listRef = ref(null);

const visible = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value),
});

const results = computed(() => {
  const keyword = query.value.trim();
  if (keyword) return data.searchBookmarks(keyword);
  return [...data.urls]
    .sort((a, b) => {
      const byTime = String(b.created_at || '').localeCompare(String(a.created_at || ''));
      return byTime || Number(b.id) - Number(a.id);
    })
    .slice(0, 7);
});

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    query.value = '';
    activeIndex.value = 0;
    await nextTick();
    window.requestAnimationFrame(() => inputRef.value?.focus());
  },
);

watch(query, () => {
  activeIndex.value = 0;
});

watch(
  () => results.value.length,
  (length) => {
    if (!length) activeIndex.value = 0;
    else if (activeIndex.value >= length) activeIndex.value = 0;
  },
);

watch(activeIndex, async () => {
  await nextTick();
  const active = listRef.value?.querySelector('.result-item.is-active');
  if (active) active.scrollIntoView({ block: 'nearest' });
});

function prettyUrl(value) {
  return String(value || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
}

function groupName(bookmark) {
  if (bookmark.group_id == null) return '桌面';
  return data.groupById.get(Number(bookmark.group_id))?.name || '桌面';
}

function focusInput() {
  nextTick(() => inputRef.value?.focus());
}

function clearQuery() {
  query.value = '';
  focusInput();
}

function openBookmark(bookmark) {
  openUrl(bookmark.url);
  dock.recordOpen(bookmark);
  visible.value = false;
}

function requestEdit(bookmark) {
  emit('edit', bookmark);
  visible.value = false;
}

async function removeBookmark(bookmark) {
  try {
    await data.deleteBookmark(bookmark.id);
    await desktop.syncWithData();
    message.success('书签已删除');
    focusInput();
  } catch (error) {
    message.error(error?.message || '删除书签失败');
  }
}

function onInputKeydown(event) {
  if (event.isComposing) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (results.value.length) activeIndex.value = (activeIndex.value + 1) % results.value.length;
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    if (results.value.length) activeIndex.value = (activeIndex.value - 1 + results.value.length) % results.value.length;
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const selected = results.value[activeIndex.value];
    if (selected) openBookmark(selected);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    visible.value = false;
  }
}

function onModalKeydown(event) {
  if (event.key === 'Escape' && !event.defaultPrevented) visible.value = false;
}
</script>

<style scoped>
.palette {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.palette-search {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 19px 20px 17px 24px;
  border-bottom: 1px solid var(--border);
}

.palette-search-icon {
  flex: 0 0 auto;
  color: var(--accent);
  font-size: 20px;
}

.palette-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0;
  border: 0;
  outline: 0;
  color: var(--text);
  background: transparent;
  font-size: 17px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.palette-input::placeholder {
  color: var(--faint);
  font-weight: 400;
}

.palette-clear {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--faint);
  background: transparent;
  font-size: 17px;
  cursor: pointer;
  transition: color 0.16s ease;
}

.palette-clear:hover {
  color: var(--text);
}

.palette-esc {
  flex: 0 0 auto;
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 7px;
  color: var(--muted);
  background: var(--soft-fill);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition: color 0.16s ease, border-color 0.16s ease;
}

.palette-esc:hover {
  color: var(--text);
  border-color: var(--border-strong);
}

.palette-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 15px 24px 8px;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.035em;
}

.palette-meta-local {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--faint);
  font-weight: 400;
  letter-spacing: 0;
}

.palette-meta-local :deep(.anticon) {
  color: var(--accent);
}

.palette-results {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: min(47vh, 386px);
  padding: 1px 12px 10px;
  overflow-y: auto;
}

.result-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  border-radius: var(--radius-control);
  cursor: pointer;
  transition: background 0.12s ease;
}

.result-item.is-active {
  background: rgba(var(--accent-rgb), 0.085);
}

.result-copy {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  gap: 1px;
}

.result-name {
  overflow: hidden;
  color: var(--text);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-url {
  overflow: hidden;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-group {
  flex: 0 1 auto;
  max-width: 112px;
  overflow: hidden;
  padding: 3px 9px;
  border-radius: 99px;
  color: var(--muted);
  background: var(--soft-fill);
  font-size: 10.5px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-actions {
  display: flex;
  align-items: center;
  gap: 1px;
  flex: 0 0 auto;
  width: 61px;
  opacity: 0.25;
  transition: opacity 0.15s ease;
}

.result-item.is-active .result-actions,
.result-item:hover .result-actions,
.result-item:focus-within .result-actions {
  opacity: 1;
}

.result-icon-button {
  display: inline-grid;
  place-items: center;
  width: 29px;
  height: 29px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  color: var(--muted);
  background: transparent;
  font-size: 13px;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.result-icon-button:hover {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
}

.result-icon-button.result-icon-danger:hover {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 11%, transparent);
}

.palette-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 248px;
  padding: 24px 24px 34px;
  text-align: center;
}

.palette-empty-art {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  margin-bottom: 13px;
  border-radius: var(--radius-panel);
  color: var(--faint);
  background: var(--soft-fill);
  font-size: 22px;
}

.palette-empty strong {
  max-width: 100%;
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 14px;
  font-weight: 650;
}

.palette-empty p {
  margin: 5px 0 12px;
  color: var(--muted);
  font-size: 12.5px;
}

.palette-text-button {
  padding: 6px 12px;
  border: 0;
  border-radius: 9px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.08);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.palette-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 17px;
  padding: 12px 21px;
  border-top: 1px solid var(--border);
  background: var(--soft-fill);
  color: var(--muted);
  font-size: 11px;
}

.palette-shortcut {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

:deep(kbd) {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 6px;
  color: var(--text-soft);
  background: var(--surface-solid);
  font-family: inherit;
  font-size: 10px;
  line-height: 1;
}

.palette-private {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  color: var(--faint);
  white-space: nowrap;
}

.palette-private :deep(.anticon) {
  color: var(--success);
}

@media (pointer: coarse), (max-width: 600px) {
  .result-actions {
    width: auto;
    opacity: 1;
  }

  .result-icon-button,
  .palette-esc,
  .palette-clear {
    min-width: 44px;
    min-height: 44px;
  }

  .result-item {
    gap: 8px;
    padding: 6px;
  }
}

@media (max-width: 600px) {
  .result-group {
    display: none;
  }

  .palette-search {
    padding-left: 17px;
    padding-right: 14px;
  }

  .palette-input {
    font-size: 16px;
  }

  .palette-meta {
    padding-left: 18px;
    padding-right: 18px;
  }

  .palette-private {
    width: 100%;
    margin-left: 0;
    padding-top: 3px;
  }
}
</style>

<style>
.ytab-modal.search-palette .ant-modal-body {
  padding: 0;
}
</style>
