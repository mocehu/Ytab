<template>
  <div
    v-if="bookmark"
    ref="rootRef"
    class="tile-item"
    :class="{
      'is-editing': editing,
      'is-selected': selected,
      'is-group-source': groupSource,
      'is-menu-open': menuOpen,
      'is-drop-target': widget && desktop.dropTargetId === widget.id,
    }"
    :style="{ '--widget-index': index }"
    :data-bookmark-id="bookmark?.id"
    :data-widget-id="widget?.id"
    :data-widget-type="widget ? 'bookmark' : undefined"
    @contextmenu.prevent.stop="openContextMenu"
  >
    <div class="tile-surface" :style="theme.iconCardStyle">
      <a
        class="tile-link has-cover-icon"
        :href="editing ? undefined : bookmark.url"
        :role="editing ? 'checkbox' : undefined"
        :aria-checked="editing ? selected : undefined"
        tabindex="0"
        @keydown.space="onSelectKey"
        @keydown.enter="onSelectKey"
        target="_blank"
        rel="noopener noreferrer"
        draggable="false"
        :title="tileTitle"
        :aria-label="(editing ? '选择 ' : '打开 ') + bookmark.name"
        @click="onLinkClick"
        @auxclick.middle="onLinkClick"
      >
        <BookmarkGlyph
          :bookmark="bookmark"
          :local-favicon="shortcut?.icon"
          :size="iconSize"
          :fill="coverIcon"
        />
        <slot name="badge" />
        <span v-if="editing" class="tile-check" aria-hidden="true">{{ selected ? '✓' : '' }}</span>
      </a>

      <span
        v-if="widget"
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
        :aria-label="menuLabel"
        :title="shortcut ? '管理常用网站' : '书签设置'"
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
      @auxclick.middle="onLinkClick"
    >
      {{ bookmark.name }}
    </a>

    <BookmarkActionMenu
      ref="menuComponentRef"
      :open="menuOpen"
      :bookmark="bookmark"
      :actions="actions"
      :label="menuLabel"
      :position="menuPosition"
      :align="menuAlign"
      @update:open="setMenuOpen"
      @edit="emit('edit', $event)"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { EllipsisOutlined, HolderOutlined } from '@/utils/kubaiIcons';
import BookmarkActionMenu from '@/components/BookmarkActionMenu.vue';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useThemeStore from '@/stores/modules/theme';
import useDockStore from '@/stores/modules/dock';

const props = defineProps({
  widget: { type: Object, default: null },
  // 浏览器推荐只复用卡片外观和菜单，不参与桌面排序、选择或 Dock 最近打开记录。
  shortcut: { type: Object, default: null },
  actions: { type: Array, default: null },
  // 文件夹内的快捷入口使用小图标，桌面书签默认仍铺满卡片。
  iconSize: { type: Number, default: 84 },
  coverIcon: { type: Boolean, default: true },
  selected: Boolean,
  selectedCount: { type: Number, default: 0 },
  groupSource: Boolean,
  index: { type: Number, default: 0 },
});
const emit = defineEmits(['edit', 'select']);

const data = useDataStore();
const desktop = useDesktopStore();
const theme = useThemeStore();
const dock = useDockStore();

const rootRef = ref(null);
const menuButtonRef = ref(null);
const menuComponentRef = ref(null);
const menuOpen = ref(false);
const menuAlign = ref('left');
const menuPosition = ref(null);

const editing = computed(() => Boolean(props.widget) && desktop.editMode);
const bookmark = computed(() => props.shortcut
  || data.urls.find((entry) => Number(entry.id) === Number(props.widget?.urlId)));
const menuLabel = computed(() => props.shortcut
  ? `管理常用网站「${bookmark.value.name}」`
  : `${bookmark.value?.name} 的书签设置`);
const tileTitle = computed(() => {
  if (props.groupSource) {
    return `按住拖动，将已选的 ${props.selectedCount} 个书签一起移入文件夹\n${bookmark.value?.url || ''}`;
  }
  return `${bookmark.value?.name || ''}\n${bookmark.value?.url || ''}`;
});
function onSelectKey(event) {
  if (editing.value && !event.repeat) onLinkClick(event);
}

function onLinkClick(event) {
  if (editing.value) {
    event.preventDefault();
    emit('select', props.widget.urlId);
  } else if (props.widget) {
    dock.recordOpen(bookmark.value);
  }
}

function toggleMenu() {
  if (menuOpen.value) {
    closeMenu();
    return;
  }
  const rect = rootRef.value?.getBoundingClientRect();
  if (rect) {
    menuAlign.value = window.innerWidth - rect.left - 14 >= 220 ? 'left' : 'right';
    menuPosition.value = {
      left: menuAlign.value === 'left' ? rect.left : rect.right - 220,
      top: rect.bottom + 22,
    };
  }
  menuOpen.value = true;
}

function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
}

function openContextMenu(event) {
  closeMenu();
  menuAlign.value = window.innerWidth - event.clientX >= 228 ? 'left' : 'right';
  menuPosition.value = { left: event.clientX, top: event.clientY };
  menuOpen.value = true;
}

function setMenuOpen(open) {
  if (open) {
    menuOpen.value = true;
    return;
  }
  closeMenu();
}

function onDocumentPointerDown(event) {
  if (!menuOpen.value) return;
  if (rootRef.value?.contains(event.target) || menuComponentRef.value?.contains?.(event.target)) return;
  closeMenu();
}

function onDocumentKeydown(event) {
  if (event.key !== 'Escape' || !menuOpen.value) return;
  closeMenu();
  menuButtonRef.value?.focus({ preventScroll: true });
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
  document.removeEventListener('keydown', onDocumentKeydown);
});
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
  z-index: 2;
}

.is-selected .tile-check {
  background: var(--accent);
}

.is-selected .tile-surface {
  background: var(--accent);
  box-shadow: var(--shadow-md);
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

.tile-item.is-selected .tile-surface::after {
  border: 0;
}

.tile-link {
  position: relative;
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

.tile-item.is-selected .tile-link::after {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  background: color-mix(in srgb, var(--accent) 72%, transparent);
  content: '';
  pointer-events: none;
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
