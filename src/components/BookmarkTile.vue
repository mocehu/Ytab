<template>
  <div
    v-if="bookmark"
    ref="rootRef"
    class="tile-item"
    :class="{
      'is-editing': desktop.editMode,
      'is-selected': selected,
      'is-menu-open': menuOpen,
      'is-drop-target': desktop.dropTargetId === widget.id,
    }"
    :style="{ '--widget-index': index }"
    :data-bookmark-id="bookmark?.id"
    :data-widget-id="widget.id"
    data-widget-type="bookmark"
    @contextmenu.prevent.stop="openContextMenu"
  >
    <div class="tile-surface" :style="theme.iconCardStyle">
      <a
        class="tile-link has-cover-icon"
        :href="desktop.editMode ? undefined : bookmark.url"
        :role="desktop.editMode ? 'checkbox' : undefined"
        :aria-checked="desktop.editMode ? selected : undefined"
        tabindex="0"
        @keydown.space="onSelectKey"
        @keydown.enter="onSelectKey"
        target="_blank"
        rel="noopener noreferrer"
        draggable="false"
        :title="`${bookmark.name}\n${bookmark.url}`"
        :aria-label="(desktop.editMode ? '选择 ' : '打开 ') + bookmark.name"
        @click="onLinkClick"
      >
        <BookmarkGlyph :bookmark="bookmark" :size="84" fill />
        <span v-if="desktop.editMode" class="tile-check" aria-hidden="true">{{ selected ? '✓' : '' }}</span>
      </a>

      <span
        class="widget-drag-handle tile-drag-handle"
        title="按住拖动排序；拖到文件夹可加入，拖到另一枚书签可新建文件夹"
        aria-hidden="true"
      >
        <HolderOutlined />
      </span>

      <button
        ref="menuButtonRef"
        type="button"
        class="tile-menu-button"
        :class="{ 'is-open': menuOpen }"
        :aria-expanded="menuOpen"
        aria-haspopup="menu"
        :aria-label="`${bookmark.name} 的书签设置`"
        title="书签设置"
        @click.stop="toggleMenu"
      >
        <EllipsisOutlined />
      </button>
    </div>

    <a
      class="tile-name desktop-copy"
      :href="bookmark.url"
      target="_blank"
      rel="noopener noreferrer"
      draggable="false"
      tabindex="-1"
      aria-hidden="true"
      :title="`${bookmark.name}\n${bookmark.url}`"
      @click="onLinkClick"
    >
      {{ bookmark.name }}
    </a>

    <Transition name="tile-menu-pop">
      <div
        v-if="menuOpen"
        ref="menuRef"
        class="tile-menu"
        :class="[`align-${menuAlign}`, { 'is-context': menuPosition }]"
        :style="menuPosition ? { position: 'fixed', left: `${menuPosition.left}px`, top: `${menuPosition.top}px`, right: 'auto' } : null"
        role="menu"
        :aria-label="`${bookmark.name} 的书签设置`"
        @click.stop
        @keydown="onMenuKeydown"
      >
        <div class="tile-menu-caption">
          <span>{{ bookmark.name }}</span>
        </div>

        <button type="button" role="menuitem" class="tile-menu-item" @click="handleEdit">
          <EditOutlined class="menu-leading" />
          <span>编辑书签</span>
        </button>

        <div class="tile-menu-divider"></div>
        <div class="tile-menu-label">移入文件夹</div>
        <div class="tile-folder-list">
          <button
            v-for="folder in data.groups"
            :key="folder.id"
            type="button"
            role="menuitem"
            class="tile-folder-option"
            :title="`把「${bookmark.name}」放进「${folder.name}」`"
            @click="moveToFolder(folder.id)"
          >
            <FolderOutlined class="menu-leading" />
            <span class="tile-folder-name">{{ folder.name }}</span>
            <small>{{ countFor(folder.id) }}</small>
          </button>
          <p v-if="!data.groups.length" class="tile-folder-empty">还没有文件夹，先在桌面新建一个。</p>
        </div>

        <div class="tile-menu-divider"></div>
        <button type="button" role="menuitem" class="tile-menu-item is-danger" @click="handleDelete">
          <DeleteOutlined class="menu-leading" />
          <span>删除书签</span>
        </button>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Modal, message } from 'ant-design-vue';
import {
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  FolderOutlined,
  HolderOutlined,
} from '@ant-design/icons-vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useThemeStore from '@/stores/modules/theme';

const props = defineProps({
  widget: { type: Object, required: true },
  selected: Boolean,
  index: { type: Number, default: 0 },
});
const emit = defineEmits(['edit', 'select']);

const data = useDataStore();
const desktop = useDesktopStore();
const theme = useThemeStore();

const rootRef = ref(null);
const menuButtonRef = ref(null);
const menuRef = ref(null);
const menuOpen = ref(false);
const menuAlign = ref('left');
const menuPosition = ref(null);

const bookmark = computed(
  () => data.urls.find((entry) => Number(entry.id) === Number(props.widget.urlId)) || null,
);
function countFor(groupId) {
  return (data.urlsByGroup[Number(groupId)] || []).length;
}

function onSelectKey(event) {
  if (desktop.editMode && !event.repeat) onLinkClick(event);
}

function onLinkClick(event) {
  if (desktop.editMode) {
    event.preventDefault();
    emit('select', props.widget.urlId);
  }
}

function toggleMenu() {
  if (menuOpen.value) {
    closeMenu();
    return;
  }
  menuPosition.value = null;
  {
    const rect = rootRef.value?.getBoundingClientRect();
    if (rect) {
      const gap = 14;
      menuAlign.value = window.innerWidth - rect.left - gap >= 220 ? 'left' : 'right';
    }
  }
  menuOpen.value = true;
  if (menuOpen.value) {
    nextTick(() => menuRef.value?.querySelector('button')?.focus({ preventScroll: true }));
  }
}

function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  menuPosition.value = null;
}

function openContextMenu(event) {
  closeMenu();
  menuPosition.value = { left: event.clientX, top: event.clientY };
  menuOpen.value = true;
  nextTick(() => {
    const rect = menuRef.value?.getBoundingClientRect();
    if (!rect) return;
    const margin = 8;
    menuPosition.value = {
      left: Math.max(margin, Math.min(event.clientX, window.innerWidth - rect.width - margin)),
      top: Math.max(margin, Math.min(event.clientY, window.innerHeight - rect.height - margin)),
    };
    menuRef.value?.querySelector('button')?.focus({ preventScroll: true });
  });
}

function onDocumentPointerDown(event) {
  if (menuOpen.value && !rootRef.value?.contains(event.target)) closeMenu();
}

function onDocumentKeydown(event) {
  if (event.key !== 'Escape' || !menuOpen.value) return;
  closeMenu();
  menuButtonRef.value?.focus({ preventScroll: true });
}

function onMenuKeydown(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(menuRef.value?.querySelectorAll('button') || []);
  if (!items.length) return;
  const current = items.indexOf(document.activeElement);
  let next = 0;
  if (event.key === 'End') next = items.length - 1;
  else if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
  else if (event.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
  document.removeEventListener('keydown', onDocumentKeydown);
});

function handleEdit() {
  closeMenu();
  if (bookmark.value) emit('edit', bookmark.value);
}

async function moveToFolder(groupId) {
  closeMenu();
  try {
    await desktop.moveBookmarkToFolder(props.widget.urlId, groupId);
    const folder = data.groupById.get(Number(groupId));
    message.success(`已把「${bookmark.value?.name || '书签'}」放进「${folder?.name || '文件夹'}」`);
  } catch (error) {
    message.error(error?.message || '移动书签失败');
  }
}

function handleDelete() {
  closeMenu();
  Modal.confirm({
    title: `删除「${bookmark.value?.name || '这个书签'}」？`,
    content: '书签会从桌面和文件夹中一起移除，此操作无法撤销。',
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      try {
        await data.deleteBookmark(props.widget.urlId);
        await desktop.syncWithData();
        message.success('书签已删除');
      } catch (error) {
        message.error(error?.message || '删除书签失败');
      }
    },
  });
}
</script>

<style scoped>
.tile-item {
  position: relative;
  width: 100%;
  height: 100%;
  grid-column: span 1;
  grid-row: span 1;
  animation: tile-in 0.26s cubic-bezier(0.25, 0.8, 0.3, 1) backwards;
  animation-delay: calc(min(var(--widget-index, 0), 8) * 24ms);
}

@keyframes tile-in {
  from {
    opacity: 0;
    transform: scale(0.975);
  }
}

.tile-item.is-menu-open {
  z-index: 70;
}

.tile-surface {
  position: relative;
  display: flex;
  align-items: stretch;
  width: 100%;
  height: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-widget);
  background: var(--widget-bg);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease, background-color 0.2s ease;
}

.tile-check {
  position: absolute;
  bottom: 5px;
  right: 5px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid white;
  background: rgba(0, 0, 0, 0.32);
  box-shadow: 0 1px 4px #0004;
  color: white;
  font: 700 14px var(--font-system);
}

.is-selected .tile-check {
  background: var(--accent);
}

.is-selected .tile-surface {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
  transform: scale(0.94);
}

.tile-item:not(.is-editing) .tile-surface:hover {
  background: var(--widget-bg-hover);
  box-shadow: var(--shadow-md);
}

.tile-item.is-drop-target .tile-surface {
  border-color: rgba(var(--accent-rgb), 0.5);
  box-shadow: inset 0 0 0 1.5px rgba(var(--accent-rgb), 0.55), 0 12px 28px rgba(var(--accent-rgb), 0.2);
  transform: translateY(-1px) scale(1.025);
}

.tile-item .tile-surface::before {
  position: absolute;
  inset: 5px;
  z-index: 30;
  display: grid;
  place-items: center;
  border-radius: calc(var(--radius-widget) - 5px);
  color: #fff;
  background: rgba(var(--accent-rgb), 0.94);
  content: '松手新建文件夹';
  font-family: var(--font-system);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transform: scale(0.92);
  transition: opacity 0.16s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  corner-shape: var(--ui-corner-shape);
}

.tile-item.is-drop-target .tile-surface::before {
  opacity: 1;
  transform: scale(1);
}

.tile-surface:has(.tile-link:active) {
  transform: scale(0.97);
  transition-duration: 0.1s;
}

.tile-item.is-editing .tile-surface::after {
  position: absolute;
  inset: -4px;
  border: 1.5px dashed rgba(var(--accent-rgb), 0.42);
  border-radius: calc(var(--radius-widget) + 3px);
  pointer-events: none;
  content: '';
  corner-shape: var(--ui-corner-shape);
}

.tile-link {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  padding: 6px 4px;
  overflow: hidden;
  border-radius: inherit;
  color: var(--text-soft);
  text-align: center;
  text-decoration: none;
  corner-shape: inherit;
}

.tile-link.has-cover-icon {
  border-radius: max(0px, calc(var(--radius-widget) - 1px));
  padding: 0;
}

.tile-link.has-cover-icon :deep(.bookmark-glyph) {
  filter: none;
}

.tile-link :deep(.bookmark-glyph) {
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.08));
}

.tile-name {
  position: absolute;
  top: calc(100% + 4px);
  right: 2px;
  left: 2px;
  z-index: 1;
  display: block;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 12.5px;
  font-weight: 530;
  line-height: 17px;
  letter-spacing: -0.005em;
  text-align: center;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.16s ease;
}

.tile-item:hover .tile-name,
.tile-item:focus-within .tile-name {
  color: var(--text);
}

.tile-drag-handle {
  touch-action: none;
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 2;
  display: grid;
  place-items: center;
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
  backdrop-filter: blur(14px) saturate(150%);
  -webkit-backdrop-filter: blur(14px) saturate(150%);
  transition: opacity 0.18s ease, color 0.18s ease, background-color 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.tile-item:hover .tile-drag-handle,
.tile-item.is-editing .tile-drag-handle,
.tile-drag-handle:hover {
  opacity: 1;
  pointer-events: auto;
}

.tile-drag-handle:hover {
  color: var(--accent);
  background: var(--surface-solid);
  transform: scale(1.06);
}

.tile-drag-handle:active {
  cursor: grabbing;
  transform: scale(0.94);
}

.tile-menu-button {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--text-soft);
  background: color-mix(in srgb, var(--modal-bg) 76%, transparent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  font-size: 16px;
  opacity: 0;
  cursor: pointer;
  backdrop-filter: blur(10px) saturate(140%);
  -webkit-backdrop-filter: blur(10px) saturate(140%);
  transition: opacity 0.18s ease, color 0.18s ease, background-color 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.tile-item:hover .tile-menu-button,
.tile-item.is-editing .tile-menu-button,
.tile-menu-button:focus-visible,
.tile-menu-button.is-open {
  opacity: 1;
}

.tile-menu-button:hover,
.tile-menu-button.is-open {
  color: var(--accent);
  background: var(--surface-solid);
  transform: scale(1.06);
}

.tile-menu-button:active {
  transform: scale(0.94);
}

/* ---------- 书签菜单 ---------- */
.tile-menu {
  position: absolute;
  top: calc(100% + 22px);
  z-index: 6;
  width: 220px;
  max-height: min(420px, calc(100vh - 80px));
  padding: 6px;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-menu);
  color: var(--text);
  background: var(--menu-glass);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.08);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  transform-origin: top left;
}

.tile-menu.align-left {
  left: 0;
}

.tile-menu.align-right {
  right: 0;
  transform-origin: top right;
}

.tile-menu-pop-enter-active,
.tile-menu-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.tile-menu-pop-enter-from,
.tile-menu-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(-3px);
}

.tile-menu-caption {
  padding: 7px 8px 4px;
  overflow: hidden;
  color: var(--faint);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tile-menu-label {
  padding: 6px 8px 3px;
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 500;
}

.tile-menu-divider {
  height: 1px;
  margin: 5px 6px;
  background: var(--border);
}

.tile-menu-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 34px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-menu-item);
  color: var(--text);
  background: transparent;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.tile-menu-item:hover,
.tile-menu-item:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.tile-menu-item.is-danger {
  color: var(--danger);
}

.tile-menu-item.is-danger:hover,
.tile-menu-item.is-danger:focus-visible {
  color: var(--danger);
  background: rgba(255, 59, 48, 0.1);
}

.menu-leading {
  flex: 0 0 auto;
  width: 16px;
  color: var(--muted);
  font-size: 15px;
}

.tile-menu-item:hover .menu-leading,
.tile-folder-option:hover .menu-leading {
  color: currentColor;
}

.tile-folder-list {
  display: flex;
  flex-direction: column;
  max-height: 196px;
  overflow-y: auto;
  padding: 1px 0;
}

.tile-folder-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  color: var(--text);
  background: transparent;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease;
}

.tile-folder-option:hover,
.tile-folder-option:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.tile-folder-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tile-folder-option small {
  flex: 0 0 auto;
  color: var(--faint);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.tile-folder-empty {
  margin: 4px 8px 6px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.6;
}

@media (hover: none) {
  .tile-menu-button {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile-item {
    animation: none;
  }

  .tile-surface {
    transition: none;
  }
}
</style>
