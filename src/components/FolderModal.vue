<template>
  <a-modal
    v-model:open="visible"
    :width="680"
    centered
    wrap-class-name="ytab-modal folder-modal"
    :footer="null"
  >
    <template #title>
      <div class="modal-heading">
        <span class="modal-heading-icon"><FolderOutlined /></span>
        <span>
          <span class="modal-heading-title">{{ group?.name || '文件夹' }}</span>
          <span class="modal-heading-desc">{{ group ? `${bookmarks.length} 个书签 · 全部保存在本机` : '这个文件夹可能已被删除' }}</span>
        </span>
      </div>
    </template>

    <template v-if="group">
      <div class="folder-toolbar">
        <a-input v-model:value="query" size="large" allow-clear placeholder="在当前文件夹中筛选…">
          <template #prefix><SearchOutlined class="toolbar-search-icon" /></template>
        </a-input>
        <a-button type="primary" size="large" @click="openAdd"><PlusOutlined /> 添加书签</a-button>
      </div>

      <template v-if="filtered.length">
        <div class="folder-order-hint">
          <HolderOutlined />
          <span>{{ query.trim() ? '筛选时暂不能排序，清除筛选后可拖动卡片整理' : '拖动卡片左上角手柄排序 · 右上角 − 可将任意书签移回桌面' }}</span>
        </div>
        <div class="folder-scroll">
          <VueDraggable
            :model-value="gridBookmarks"
            class="folder-grid"
            item-key="id"
            :animation="240"
            :disabled="Boolean(query.trim())"
            handle=".card-drag"
            :force-fallback="true"
            :fallback-on-body="true"
            :fallback-tolerance="5"
            fallback-class="ytab-drag-preview"
            ghost-class="card-ghost"
            chosen-class="card-chosen"
            drag-class="card-dragging"
            @update:model-value="handleGridUpdate"
          >
            <div v-for="bookmark in gridBookmarks" :key="bookmark.id" class="folder-card">
              <button
                type="button"
                class="card-drag"
                title="按住拖动排序"
                :aria-label="`拖动 ${bookmark.name} 调整顺序`"
                @click.stop
              >
                <HolderOutlined />
              </button>
              <button type="button" class="card-open" :title="`打开 ${bookmark.name}`" @click="openBookmark(bookmark)">
                <span class="card-icon"><BookmarkGlyph :bookmark="bookmark" :size="52" /></span>
                <span class="card-name">{{ bookmark.name }}</span>
                <span class="card-host">{{ bookmarkHost(bookmark.url) }}</span>
              </button>
              <button
                type="button"
                class="card-remove"
                title="移出文件夹，放回桌面"
                :aria-label="`把「${bookmark.name}」移出文件夹，放回桌面`"
                @click.stop="moveToDesktop(bookmark)"
              >
                <MinusOutlined />
              </button>
              <div class="card-tools">
                <button type="button" title="编辑书签" aria-label="编辑书签" @click.stop="emit('edit', bookmark)">
                  <EditOutlined />
                </button>
                <a-popconfirm
                  title="删除这个书签？"
                  ok-text="删除"
                  cancel-text="取消"
                  :ok-button-props="{ danger: true }"
                  @confirm="removeBookmark(bookmark)"
                >
                  <button type="button" class="is-danger" title="删除书签" aria-label="删除书签" @click.stop>
                    <DeleteOutlined />
                  </button>
                </a-popconfirm>
              </div>
            </div>
          </VueDraggable>
        </div>
      </template>

      <div v-else class="folder-empty">
        <div class="folder-empty-art"><FolderOutlined /></div>
        <template v-if="query.trim()">
          <strong>没有匹配“{{ query.trim() }}”的书签</strong>
          <p>试试名称、网址中的其他关键词。</p>
          <a-button type="text" @click="query = ''">清除筛选</a-button>
        </template>
        <template v-else>
          <strong>这个文件夹还是空的</strong>
          <p>添加第一个书签，它就会成为这个文件夹里的快捷入口。</p>
          <a-button type="primary" @click="openAdd"><PlusOutlined /> 添加第一个书签</a-button>
        </template>
      </div>
    </template>

    <div v-else class="folder-empty">
      <div class="folder-empty-art"><FolderOutlined /></div>
      <strong>找不到这个文件夹</strong>
      <p>它可能已在设置中被删除。</p>
    </div>

    <div v-if="group && bookmarks.length" class="folder-footnote">
      <LockOutlined /> 点击书签将在新标签页打开 · 所有操作只在本地生效
    </div>
  </a-modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { VueDraggable } from 'vue-draggable-plus';
import {
  DeleteOutlined,
  EditOutlined,
  FolderOutlined,
  HolderOutlined,
  LockOutlined,
  MinusOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons-vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import { openUrl } from '@/utils/link';

const props = defineProps({
  open: { type: Boolean, default: false },
  groupId: { type: [Number, String], default: null },
});

const emit = defineEmits(['update:open', 'add', 'edit', 'changed']);
const data = useDataStore();
const desktop = useDesktopStore();

const query = ref('');
const gridBookmarks = ref([]);

const visible = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value),
});

const group = computed(() => data.groupById.get(Number(props.groupId)) || null);
const bookmarks = computed(() => data.urlsByGroup[Number(props.groupId)] || []);
const filtered = computed(() => {
  const needle = query.value.trim().toLowerCase();
  if (!needle) return bookmarks.value;
  return bookmarks.value.filter((bookmark) =>
    [bookmark.name, bookmark.url].some((text) => String(text || '').toLowerCase().includes(needle)),
  );
});

watch(
  filtered,
  (list) => {
    gridBookmarks.value = [...list];
  },
  { immediate: true },
);

watch(
  () => props.open,
  (open) => {
    if (open) query.value = '';
  },
);

function prettyUrl(value) {
  return String(value || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
}

function bookmarkHost(value) {
  try {
    return new URL(value).hostname.replace(/^www\./i, '');
  } catch {
    return prettyUrl(value);
  }
}

async function handleGridUpdate(next) {
  gridBookmarks.value = next;
  if (query.value.trim()) return;
  try {
    await data.reorderGroupBookmarks(props.groupId, next.map((bookmark) => bookmark.id));
    await desktop.syncWithData();
    emit('changed');
  } catch (error) {
    message.error(error?.message || '保存排序失败');
    gridBookmarks.value = [...filtered.value];
  }
}

function openBookmark(bookmark) {
  openUrl(bookmark.url);
  visible.value = false;
}

function openAdd() {
  emit('add', Number(props.groupId));
}

async function removeBookmark(bookmark) {
  try {
    await data.deleteBookmark(bookmark.id);
    await desktop.syncWithData();
    emit('changed');
    message.success('书签已删除');
  } catch (error) {
    message.error(error?.message || '删除书签失败');
  }
}

async function moveToDesktop(bookmark) {
  try {
    await data.moveBookmark(bookmark.id, null);
    await desktop.syncWithData();
    emit('changed');
    message.success(`已把「${bookmark.name}」放到桌面`);
  } catch (error) {
    message.error(error?.message || '移到桌面失败');
  }
}
</script>

<style scoped>
.folder-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.toolbar-search-icon {
  color: var(--faint);
}

.folder-list {
  display: flex;
  flex-direction: column;
  max-height: min(51vh, 430px);
  margin: 0 -8px;
  padding: 2px 8px 2px;
  overflow-y: auto;
}

.folder-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-radius: var(--radius-control);
  transition: background 0.17s ease, transform 0.17s ease;
}

.folder-item:hover {
  background: var(--soft-fill);
}

.item-main {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 12px;
  padding: 7px 4px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.item-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 1px;
}

.item-name {
  overflow: hidden;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-url {
  overflow: hidden;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-open-mark {
  flex: 0 0 auto;
  margin-right: 2px;
  color: var(--faint);
  font-size: 11px;
  opacity: 0;
  transform: rotate(45deg) translate(-2px, 2px);
  transition: opacity 0.17s ease, transform 0.17s ease, color 0.17s ease;
}

.folder-item:hover .item-open-mark {
  color: var(--accent);
  opacity: 1;
  transform: rotate(45deg) translate(0, 0);
}

.item-actions {
  display: flex;
  align-items: center;
  gap: 1px;
  flex: 0 0 auto;
}

.icon-button {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 9px;
  color: var(--muted);
  background: transparent;
  font-size: 14px;
  cursor: pointer;
  transition: color 0.16s ease, background 0.16s ease;
}

.icon-button:hover {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
}

.labeled-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: auto;
  padding: 0 9px;
  border-radius: 8px;
  color: var(--accent);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 520;
  white-space: nowrap;
}

.labeled-action:hover {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
}

.icon-button.item-danger:hover {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 11%, transparent);
}

.folder-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  padding: 26px 18px 32px;
  text-align: center;
}

.folder-empty-art {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  margin-bottom: 14px;
  border-radius: var(--radius-panel);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
  font-size: 26px;
  transform: rotate(-3deg);
}

.folder-empty strong {
  color: var(--text);
  font-size: 14.5px;
  font-weight: 650;
}

.folder-empty p {
  max-width: 330px;
  margin: 5px 0 14px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.6;
}

.folder-footnote {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 13px;
  padding-top: 13px;
  border-top: 1px solid var(--border);
  color: var(--muted);
  font-size: 11.5px;
}

.folder-footnote :deep(.anticon) {
  color: var(--success);
}

@media (max-width: 560px) {
  .folder-toolbar {
    flex-wrap: wrap;
  }

  .folder-toolbar :deep(.ant-input-affix-wrapper) {
    flex: 1 1 190px;
  }
}

/* ---------- 图标网格：与桌面文件夹使用同一套圆角与浮层语言 ---------- */
.folder-order-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: -2px 1px 10px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.45;
}

.folder-order-hint :deep(.anticon) {
  flex: 0 0 auto;
  color: var(--faint);
  font-size: 12px;
}

.folder-scroll {
  max-height: min(54vh, 464px);
  margin: 0 -8px;
  padding: 3px 8px 8px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.folder-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  min-height: 8px;
}

.folder-card {
  position: relative;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-panel);
  background: color-mix(in srgb, var(--surface-solid) 48%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28);
  corner-shape: var(--ui-corner-shape);
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease, background-color 0.22s ease;
}

.folder-card:hover,
.folder-card:focus-within {
  z-index: 1;
  background: color-mix(in srgb, var(--surface-solid) 82%, transparent);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.32);
  transform: translateY(-2px);
}

.card-open {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 100%;
  min-width: 0;
  padding: 25px 12px 17px;
  border: 0;
  border-radius: inherit;
  color: inherit;
  background: transparent;
  font-family: inherit;
  text-align: center;
  cursor: pointer;
}

.card-open:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.card-icon {
  display: grid;
  place-items: center;
  width: 62px;
  height: 62px;
  margin-bottom: 5px;
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
}

.folder-card:hover .card-icon {
  transform: translateY(-2px) scale(1.04);
}

.card-open:active .card-icon {
  transform: scale(0.95);
}

.card-name {
  display: block;
  max-width: 100%;
  overflow: hidden;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-host {
  display: block;
  max-width: 100%;
  overflow: hidden;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-drag,
.card-remove,
.card-tools button {
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 0;
  font-family: inherit;
  cursor: pointer;
}

.card-drag {
  position: absolute;
  top: 9px;
  left: 9px;
  z-index: 2;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: var(--faint);
  background: transparent;
  font-size: 12px;
  cursor: grab;
  opacity: 0.72;
  touch-action: none;
  transition: opacity 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}

.card-drag:hover {
  color: var(--text);
  background: var(--soft-fill-hover);
  opacity: 1;
}

.card-drag:active {
  cursor: grabbing;
}

.card-remove {
  position: absolute;
  top: 9px;
  right: 9px;
  z-index: 3;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: #fff;
  background: var(--accent);
  box-shadow: 0 2px 7px rgba(var(--accent-rgb), 0.26);
  font-size: 10px;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.18s ease;
}

.card-remove:hover {
  filter: brightness(1.07);
  transform: scale(1.09);
}

.card-remove:active {
  transform: scale(0.93);
}

.card-tools {
  position: absolute;
  bottom: 6px;
  left: 50%;
  z-index: 2;
  display: flex;
  gap: 1px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-solid);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, 3px);
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.folder-card:hover .card-tools,
.folder-card:focus-within .card-tools,
.card-chosen .card-tools {
  opacity: 1;
  pointer-events: auto;
  transform: translate(-50%, 0);
}

.card-tools button {
  width: 27px;
  height: 27px;
  border-radius: 50%;
  color: var(--muted);
  background: transparent;
  font-size: 12.5px;
  transition: color 0.16s ease, background-color 0.16s ease;
}

.card-tools button:hover {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
}

.card-tools button.is-danger:hover {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 10%, transparent);
}

.card-drag:focus-visible,
.card-remove:focus-visible,
.card-tools button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.card-ghost {
  border-style: dashed;
  border-color: rgba(var(--accent-rgb), 0.4);
  background: rgba(var(--accent-rgb), 0.06);
  opacity: 0.36;
}

.card-ghost .card-remove,
.card-ghost .card-drag {
  opacity: 0;
}

.card-chosen {
  z-index: 4;
  border-color: rgba(var(--accent-rgb), 0.28);
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.16);
}

.card-dragging {
  cursor: grabbing;
}

@media (max-width: 620px) {
  .folder-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
}

@media (hover: none) {
  .card-tools {
    opacity: 1;
    pointer-events: auto;
    transform: translate(-50%, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .folder-card,
  .card-icon,
  .card-tools,
  .card-remove {
    transition: none;
  }
}
</style>
