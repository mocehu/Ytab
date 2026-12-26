<template>
  <a-modal
    v-model:open="visible"
    :width="720"
    centered
    wrap-class-name="ytab-modal folder-modal"
    :footer="null"
  >
    <div class="folder-window" :style="theme.iconCardStyle">
      <header class="folder-heading">
        <span class="folder-heading-icon"><FolderOutlined /></span>
        <span class="folder-heading-copy">
          <span class="folder-heading-title">{{ group?.name || '文件夹' }}</span>
          <span class="folder-heading-desc">{{
            group ? `${bookmarks.length} 个书签 · 全部保存在本机` : '这个文件夹可能已被删除'
          }}</span>
        </span>
      </header>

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
            <span>{{
              query.trim()
                ? '筛选时暂不能排序，清除筛选后可拖动图标整理'
                : '拖动左上角手柄排序 · 右键书签可编辑、固定到 Dock 或删除 · 右上角 − 移回桌面'
            }}</span>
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
              <div
                v-for="bookmark in gridBookmarks"
                :key="bookmark.id"
                class="folder-card"
                :class="{ 'is-menu-open': menuOpen && menuBookmarkId === bookmark.id }"
                @contextmenu.prevent.stop="openBookmarkContextMenu(bookmark, $event)"
              >
                <button
                  type="button"
                  class="card-drag"
                  title="按住拖动排序"
                  :aria-label="`拖动 ${bookmark.name} 调整顺序`"
                  @click.stop
                >
                  <HolderOutlined />
                </button>
                <button
                  type="button"
                  class="card-open"
                  :title="`打开 ${bookmark.name}`"
                  :aria-label="`打开 ${bookmark.name}`"
                  @click="openBookmark(bookmark)"
                >
                  <span class="card-icon"><BookmarkGlyph :bookmark="bookmark" :size="56" fill /></span>
                  <span class="card-name">{{ bookmark.name }}</span>
                </button>
                <div class="card-quick-actions">
                  <button
                    type="button"
                    class="card-menu"
                    :class="{ 'is-open': menuOpen && menuBookmarkId === bookmark.id }"
                    :aria-expanded="menuOpen && menuBookmarkId === bookmark.id"
                    aria-haspopup="menu"
                    :aria-label="`${bookmark.name} 的书签设置`"
                    title="书签设置"
                    @click.stop="toggleBookmarkMenu(bookmark, $event)"
                  >
                    <EllipsisOutlined />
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
    </div>

    <BookmarkActionMenu
      ref="actionMenuRef"
      :open="menuOpen"
      :bookmark="menuBookmark"
      :position="menuPosition"
      :align="menuAlign"
      show-move-out
      @update:open="handleMenuOpenChange"
      @edit="handleMenuEdit"
      @move-out="moveToDesktop"
      @changed="emit('changed')"
    />
  </a-modal>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { VueDraggable } from 'vue-draggable-plus';
import {
  EllipsisOutlined,
  FolderOutlined,
  HolderOutlined,
  LockOutlined,
  MinusOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons-vue';
import BookmarkActionMenu from '@/components/BookmarkActionMenu.vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useDockStore from '@/stores/modules/dock';
import useThemeStore from '@/stores/modules/theme';
import { openUrl } from '@/utils/link';

const props = defineProps({
  open: { type: Boolean, default: false },
  groupId: { type: [Number, String], default: null },
});

const emit = defineEmits(['update:open', 'add', 'edit', 'changed']);
const data = useDataStore();
const desktop = useDesktopStore();
const dock = useDockStore();
const theme = useThemeStore();

const query = ref('');
const gridBookmarks = ref([]);
const actionMenuRef = ref(null);
const menuOpen = ref(false);
const menuBookmark = ref(null);
const menuBookmarkId = ref(null);
const menuPosition = ref(null);
const menuAlign = ref('left');
let menuTriggerEl = null;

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

function closeBookmarkMenu() {
  menuOpen.value = false;
  menuBookmarkId.value = null;
}

watch(
  filtered,
  (list) => {
    gridBookmarks.value = [...list];
    if (
      menuOpen.value &&
      !list.some((bookmark) => Number(bookmark.id) === Number(menuBookmarkId.value))
    ) {
      closeBookmarkMenu();
    }
  },
  { immediate: true },
);

watch(
  () => props.open,
  (open) => {
    if (open) {
      query.value = '';
    } else {
      closeBookmarkMenu();
    }
  },
);

async function handleGridUpdate(next) {
  gridBookmarks.value = next;
  if (query.value.trim()) return;
  try {
    await data.reorderGroupBookmarks(
      props.groupId,
      next.map((bookmark) => bookmark.id),
    );
    await desktop.syncWithData();
    emit('changed');
  } catch (error) {
    message.error(error?.message || '保存排序失败');
    gridBookmarks.value = [...filtered.value];
  }
}

function openBookmark(bookmark) {
  closeBookmarkMenu();
  openUrl(bookmark.url);
  dock.recordOpen(bookmark);
  visible.value = false;
}

function openAdd() {
  closeBookmarkMenu();
  emit('add', Number(props.groupId));
}

function toggleBookmarkMenu(bookmark, event) {
  if (menuOpen.value && menuBookmarkId.value === bookmark.id) {
    closeBookmarkMenu();
    return;
  }
  const trigger = event.currentTarget || null;
  const rect = trigger?.closest?.('.folder-card')?.getBoundingClientRect();
  menuBookmark.value = bookmark;
  menuBookmarkId.value = bookmark.id;
  menuTriggerEl = trigger;
  menuAlign.value = rect && window.innerWidth - rect.left - 12 >= 220 ? 'left' : 'right';
  menuPosition.value = rect
    ? {
        left: menuAlign.value === 'left' ? rect.left : rect.right - 220,
        top: rect.bottom + 8,
      }
    : { left: event.clientX, top: event.clientY };
  menuOpen.value = true;
}

function openBookmarkContextMenu(bookmark, event) {
  menuBookmark.value = bookmark;
  menuBookmarkId.value = bookmark.id;
  menuTriggerEl = event.currentTarget?.querySelector?.('.card-open') || null;
  menuAlign.value = window.innerWidth - event.clientX >= 228 ? 'left' : 'right';
  menuPosition.value = { left: event.clientX, top: event.clientY };
  menuOpen.value = true;
}

function handleMenuOpenChange(open) {
  if (open) {
    menuOpen.value = true;
    return;
  }
  closeBookmarkMenu();
}

function handleMenuEdit(bookmark) {
  closeBookmarkMenu();
  emit('edit', bookmark);
}

function onDocumentPointerDown(event) {
  if (!menuOpen.value) return;
  if (actionMenuRef.value?.contains?.(event.target)) return;
  if (event.target?.closest?.('.card-menu')) return;
  closeBookmarkMenu();
}

function onDocumentKeydown(event) {
  if (event.key !== 'Escape' || !menuOpen.value) return;
  event.preventDefault();
  event.stopPropagation();
  const target = menuTriggerEl;
  closeBookmarkMenu();
  nextTick(() => {
    if (target?.isConnected) target.focus({ preventScroll: true });
  });
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeydown, true);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
  document.removeEventListener('keydown', onDocumentKeydown, true);
});

async function moveToDesktop(bookmark) {
  closeBookmarkMenu();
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
/* 外层只负责定位，玻璃窗口本身与桌面文件夹共用同一组主题变量。 */
:global(.ytab-modal.folder-modal .ant-modal-content) {
  padding: 0;
  overflow: visible;
  border: 0;
  border-radius: 0;
  background: transparent !important;
  box-shadow: none;
  corner-shape: round;
}

:global(.ytab-modal.folder-modal .ant-modal-body) {
  padding: 0;
}

.folder-window {
  position: relative;
  width: 100%;
  padding: 24px 24px 20px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-widget);
  color: var(--text);
  background: var(--widget-bg);
  box-shadow: var(--shadow-modal);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
}

.folder-heading {
  display: flex;
  align-items: center;
  gap: 13px;
  min-width: 0;
  padding-right: 44px;
}

.folder-heading-icon {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: clamp(10px, calc(var(--radius-widget) * 0.62), 16px);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.12);
  font-size: 20px;
  corner-shape: var(--ui-corner-shape);
}

.folder-heading-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}

.folder-heading-title {
  overflow: hidden;
  color: var(--text);
  font-size: 20px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: -0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.folder-heading-desc {
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.45;
}

.folder-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
  margin-bottom: 12px;
}

.toolbar-search-icon {
  color: var(--faint);
}

.folder-toolbar :deep(.ant-input-affix-wrapper) {
  background: color-mix(in srgb, var(--surface-solid) 44%, transparent);
  box-shadow: none;
}

.folder-toolbar :deep(.ant-input-affix-wrapper:hover),
.folder-toolbar :deep(.ant-input-affix-wrapper-focused) {
  background: color-mix(in srgb, var(--surface-solid) 68%, transparent);
  border-color: var(--accent);
}

.folder-order-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 1px 8px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.5;
}

.folder-order-hint :deep(.anticon) {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--faint);
  font-size: 12px;
}

.folder-scroll {
  max-height: min(48vh, 420px);
  margin: 0 -8px;
  padding: 2px 8px 8px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.folder-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 6px;
  min-height: 8px;
}

/* 图标格沿用 FolderWidget 的槽位：无边框、透明底，悬停只铺一层柔和色。 */
.folder-card {
  position: relative;
  display: flex;
  min-width: 0;
  border-radius: clamp(0px, calc(var(--radius-widget) - var(--grid-pad, 12px) - 1px), 50%);
  corner-shape: var(--ui-corner-shape);
  transition: background-color 0.18s ease;
}

.folder-card:hover,
.folder-card:focus-within,
.folder-card.is-menu-open {
  background: var(--soft-fill);
}

.folder-card.is-menu-open {
  z-index: 5;
}

.card-open {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 13px 6px 9px;
  border: 0;
  border-radius: inherit;
  color: inherit;
  background: transparent;
  font-family: inherit;
  text-align: center;
  cursor: pointer;
  corner-shape: inherit;
  transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.card-open:active {
  transform: scale(0.96);
}

.card-open:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.card-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  overflow: hidden;
  border-radius: clamp(0px, calc(var(--radius-widget) - var(--grid-pad, 12px) - 1px), 50%);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.08));
  corner-shape: var(--ui-corner-shape);
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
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
  color: var(--text-soft);
  font-size: 12.5px;
  font-weight: 530;
  line-height: 17px;
  letter-spacing: -0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.16s ease;
}

.folder-card:hover .card-name,
.folder-card:focus-within .card-name,
.folder-card.is-menu-open .card-name {
  color: var(--text);
}

.card-drag,
.card-menu,
.card-remove {
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  font-family: inherit;
  cursor: pointer;
}

.card-drag {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 2;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: var(--muted);
  background: color-mix(in srgb, var(--surface-solid) 72%, transparent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1), inset 0 0 0 0.5px rgba(0, 0, 0, 0.05);
  font-size: 12px;
  cursor: grab;
  opacity: 0;
  pointer-events: none;
  touch-action: none;
  backdrop-filter: blur(14px) saturate(150%);
  -webkit-backdrop-filter: blur(14px) saturate(150%);
  transition: opacity 0.18s ease, color 0.18s ease, background-color 0.18s ease,
    transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.folder-card:hover .card-drag,
.folder-card:focus-within .card-drag,
.card-drag:hover {
  opacity: 1;
  pointer-events: auto;
}

.card-drag:hover,
.card-drag:focus-visible {
  color: var(--accent);
  background: var(--surface-solid);
  transform: scale(1.06);
}

.card-drag:active {
  cursor: grabbing;
  transform: scale(0.94);
}

.card-quick-actions {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 3px;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-2px);
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.folder-card:hover .card-quick-actions,
.folder-card:focus-within .card-quick-actions,
.folder-card.is-menu-open .card-quick-actions {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.card-menu {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: var(--text-soft);
  background: color-mix(in srgb, var(--modal-bg) 76%, transparent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  font-size: 16px;
  backdrop-filter: blur(10px) saturate(140%);
  -webkit-backdrop-filter: blur(10px) saturate(140%);
  transition: color 0.18s ease, background-color 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.card-menu:hover,
.card-menu:focus-visible,
.card-menu.is-open {
  color: var(--accent);
  background: var(--surface-solid);
  transform: scale(1.06);
}

.card-menu:active {
  transform: scale(0.94);
}

.card-remove {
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

.card-drag:focus-visible,
.card-menu:focus-visible,
.card-remove:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.card-ghost,
.card-ghost:hover {
  outline: 1.5px dashed rgba(var(--accent-rgb), 0.4);
  outline-offset: -1px;
  background: rgba(var(--accent-rgb), 0.06);
  opacity: 0.36;
}

.card-ghost .card-drag,
.card-ghost .card-quick-actions {
  opacity: 0 !important;
}

.card-chosen {
  z-index: 4;
  background: color-mix(in srgb, var(--surface-solid) 42%, transparent);
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.16);
}

.card-dragging {
  cursor: grabbing;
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
  border-radius: calc(var(--radius-widget) * 0.9);
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.1);
  font-size: 26px;
  corner-shape: var(--ui-corner-shape);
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

@media (max-width: 600px) {
  .folder-window {
    padding: 16px 16px 14px;
  }

  .folder-heading {
    gap: 10px;
    padding-right: 46px;
  }

  .folder-heading-icon {
    width: 38px;
    height: 38px;
    font-size: 18px;
  }

  .folder-heading-title {
    font-size: 18px;
  }

  .folder-toolbar {
    margin-top: 15px;
    margin-bottom: 10px;
  }

  .folder-footnote {
    margin-top: 10px;
    padding-top: 11px;
    text-align: center;
  }
}

@media (max-width: 560px) {
  .folder-toolbar {
    flex-wrap: wrap;
  }

  .folder-toolbar :deep(.ant-input-affix-wrapper) {
    flex: 1 1 190px;
  }

  .folder-toolbar :deep(.ant-btn) {
    flex: 0 0 auto;
  }
}

@media (hover: none) {
  .card-drag,
  .card-quick-actions {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .folder-card,
  .card-open,
  .card-icon,
  .card-drag,
  .card-quick-actions,
  .card-menu,
  .card-remove {
    transition: none;
  }
}
</style>
