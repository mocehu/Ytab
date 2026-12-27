<template>
  <div
    ref="rootRef"
    class="widget-item"
    :class="[
      `size-${widget.size}`,
      {
        'is-editing': desktop.editMode,
        'is-menu-open': menuOpen,
        'is-resizing': resizing,
        'is-resize-settling': resizeSettling,
        'is-drop-target': desktop.dropTargetId === widget.id,
        'is-group-drop': dropOverlayMode === 'hover',
        'is-receiving': receivePulse,
        'has-folder-count': showCount,
      },
    ]"
    :style="wrapperStyle"
    :data-resize-label="resizing && resizePreview ? sizeLabel(resizePreview) : ''"
    :data-widget-id="widget.id"
    data-widget-type="folder"
    @contextmenu.prevent.stop="openContextMenu"
  >
    <div class="widget-head">
      <input
        v-if="renaming"
        ref="renameInputRef"
        v-model="renameValue"
        class="widget-rename-input"
        type="text"
        :maxlength="40"
        :aria-label="`重命名文件夹 ${groupName}`"
        @keydown.enter.prevent="submitRename"
        @keydown.esc.stop.prevent="cancelRename"
        @blur="submitRename"
      />
        <button
          v-else
          type="button"
          class="widget-title desktop-copy"
        :title="`打开「${groupName}」文件夹`"
        @click="emit('openFolder', Number(widget.groupId))"
      >
        <span class="widget-title-dot" aria-hidden="true"></span>
        <span class="widget-title-text">{{ groupName }}</span>
      </button>
      <span v-if="showCount && !renaming" class="widget-count" :title="`${bookmarks.length} 个书签`">{{ bookmarks.length }}</span>
      <button
        ref="menuButtonRef"
        type="button"
        class="widget-menu-button"
        :class="{ 'is-open': menuOpen }"
        :aria-expanded="menuOpen"
        aria-haspopup="menu"
        :aria-label="`${groupName} 的组件设置`"
        title="组件设置"
        @click.stop="toggleMenu"
      >
        <EllipsisOutlined />
      </button>
    </div>

    <div
      ref="surfaceRef"
      class="widget-surface"
      :class="`layout-${effectiveSize}`"
      :style="[theme.iconCardStyle, surfaceGridStyle, resizeStyle]"
      @click="handleSurfaceClick"
    >
      <span
        class="widget-drag-handle folder-drag-handle"
        title="按住拖动调整位置；把桌面书签拖到卡片上可放进文件夹"
        aria-hidden="true"
      >
        <HolderOutlined />
      </span>
      <div v-for="slot in slots" :key="slot.key" class="slot-cell">
        <a
          v-if="slot.kind === 'bookmark'"
          class="slot slot-bookmark slot-has-cover"
          :href="slot.bookmark.url"
          target="_blank"
          rel="noopener noreferrer"
          draggable="false"
          :title="desktop.editMode ? `${slot.bookmark.name}\n点击编辑书签` : `直接打开 ${slot.bookmark.name}`"
          :aria-label="desktop.editMode ? `编辑 ${slot.bookmark.name}` : `打开 ${slot.bookmark.name}`"
          @click="handleBookmarkClick(slot.bookmark, $event)"
          @auxclick.middle="handleBookmarkClick(slot.bookmark, $event)"
        >
          <BookmarkGlyph :bookmark="slot.bookmark" :size="30" fill />
          <span v-if="showLabels" class="slot-name">{{ slot.bookmark.name }}</span>
        </a>

        <button
          v-else-if="slot.kind === 'add'"
          type="button"
          class="slot slot-placeholder slot-add"
          :aria-label="`向「${groupName}」添加书签`"
          :title="`向「${groupName}」添加书签`"
          @click="emit('add', Number(widget.groupId))"
        >
          <PlusOutlined />
          <span v-if="showLabels" class="slot-name">添加</span>
        </button>

        <button
          v-else
          type="button"
          class="slot slot-placeholder slot-more"
          :aria-label="`查看「${groupName}」的全部 ${bookmarks.length} 个书签`"
          :title="`还有 ${slot.count} 个书签未展示，点击查看全部`"
          @click="emit('openFolder', Number(widget.groupId))"
        >
          <span class="more-stack" aria-hidden="true">
            <span
              v-for="(bookmark, stackIndex) in slot.previews"
              :key="`${bookmark.id}-${stackIndex}`"
              class="more-stack-layer"
              :class="`more-layer-${stackIndex}`"
            >
              <BookmarkGlyph :bookmark="bookmark" :size="24" />
            </span>
            <span class="more-stack-badge">+{{ slot.count }}</span>
          </span>
          <span v-if="showLabels" class="slot-name">查看</span>
        </button>

        <button
          v-if="slot.kind === 'bookmark' && desktop.editMode"
          type="button"
          class="slot-remove"
          :aria-label="`把「${slot.bookmark.name}」移出文件夹`"
          :title="`移出「${slot.bookmark.name}」`"
          @click.stop="removeFromFolder(slot.bookmark)"
        >
          <CloseOutlined />
        </button>
      </div>
      <button
        type="button"
        class="widget-resize-handle"
        :aria-label="`调整「${groupName}」的卡片尺寸，当前 ${sizeLabel(effectiveSize)}，点击切换`"
        :title="`拖动调整卡片大小 · 当前 ${sizeLabel(effectiveSize)}（点击切换）`"
        @pointerdown="startResize"
        @click="handleResizeClick"
      >
        <span class="resize-grip" aria-hidden="true"></span>
      </button>
      <div
        class="group-drop-overlay"
        :class="[
          `is-${dropOverlayMode}`,
          { 'is-visible': dropOverlayMode !== 'idle', 'is-compact': compactDropOverlay },
        ]"
        aria-hidden="true"
      >
        <div class="group-drop-stack">
          <span
            v-for="(bookmark, stackIndex) in dropStackBookmarks"
            :key="`${bookmark.id}-${stackIndex}`"
            class="group-drop-glyph"
            :style="{ '--glyph-index': stackIndex }"
          >
            <BookmarkGlyph :bookmark="bookmark" :size="18" fill />
          </span>
        </div>
        <strong class="group-drop-title">
          <CheckOutlined v-if="dropOverlayMode === 'done'" class="group-drop-check" />
          <span>{{ dropOverlayTitle }}</span>
        </strong>
        <span class="group-drop-sub">{{ dropOverlaySubtitle }}</span>
      </div>
    </div>

    <Teleport to="body" :disabled="!menuPosition">
      <Transition name="menu-pop">
        <div
          v-if="menuOpen"
          ref="menuRef"
          class="widget-menu"
          :class="[`align-${menuAlign}`, { 'is-context': menuPosition }]"
          :style="menuPosition ? { position: 'fixed', left: `${menuPosition.left}px`, top: `${menuPosition.top}px`, right: 'auto' } : null"
          role="menu"
          :aria-label="`${groupName} 的组件设置`"
          @click.stop
          @keydown="onMenuKeydown"
        >
        <div class="widget-menu-caption">
          <span>组件尺寸</span>
          <span>{{ widget.autoSize ? '自动适配中' : '手动设置' }}</span>
        </div>

        <button
          type="button"
          role="menuitem"
          data-widget-action="auto"
          class="widget-menu-item auto-item"
          :class="{ 'is-selected': widget.autoSize }"
          @click="handleAuto"
        >
          <ThunderboltOutlined class="menu-leading" />
          <span class="menu-item-copy">
            <strong>自动适配</strong>
            <small>随书签数切换 1 / 3 / 9 / 15 / 25 格</small>
          </span>
          <CheckOutlined v-if="widget.autoSize" class="menu-check" />
        </button>

        <div class="widget-menu-grid" role="group" aria-label="手动尺寸">
          <button
            v-for="option in sizeOptions"
            :key="option.size"
            type="button"
            role="menuitemradio"
            :data-widget-action="`size-${option.size}`"
            class="widget-size-option"
            :class="{ 'is-selected': !widget.autoSize && widget.size === option.size }"
            :aria-checked="!widget.autoSize && widget.size === option.size"
            :title="`${option.name} ${option.cols} × ${option.rows} 子项`"
            @click="handleSize(option.size)"
          >
            <span class="size-shape" :class="`shape-${option.size}`" aria-hidden="true"></span>
            <span class="size-text">
              <strong>{{ option.name }}</strong>
              <small>{{ sizeLabel(option.size) }} · {{ option.capacity }}格</small>
            </span>
          </button>
        </div>

        <div class="widget-menu-divider"></div>

        <button type="button" role="menuitem" data-widget-action="add" class="widget-menu-item" @click="handleAdd">
          <PlusOutlined class="menu-leading" />
          <span>添加书签</span>
        </button>
        <button type="button" role="menuitem" data-widget-action="open" class="widget-menu-item" @click="handleOpenFolder">
          <FolderOutlined class="menu-leading" />
          <span>打开文件夹</span>
        </button>
        <button type="button" role="menuitem" data-widget-action="organize" class="widget-menu-item" @click="organize">
          <AppstoreOutlined class="menu-leading" />
          <span>移动或拆分到桌面</span>
        </button>
        <button type="button" role="menuitem" data-widget-action="rename" class="widget-menu-item" @click="startRename">
          <EditOutlined class="menu-leading" />
          <span>重命名文件夹</span>
        </button>
        <button type="button" role="menuitem" data-widget-action="dissolve" class="widget-menu-item is-danger" @click="handleDissolve">
          <DeleteOutlined class="menu-leading" />
          <span>解散文件夹</span>
        </button>
        <button type="button" role="menuitem" data-widget-action="hide" class="widget-menu-item is-danger" @click="handleHide">
          <CloseOutlined class="menu-leading" />
          <span>从桌面隐藏</span>
        </button>
        </div>
      </Transition>
    </Teleport>
    <span v-if="resizing && resizePreview" class="resize-snap-label" aria-hidden="true">
      松手吸附 · {{ sizeLabel(resizePreview) }}
    </span>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Modal, message } from 'ant-design-vue';
import {
  AppstoreOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  FolderOutlined,
  HolderOutlined,
  PlusOutlined,
  ThunderboltOutlined,
} from '@/utils/kubaiIcons';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useThemeStore from '@/stores/modules/theme';
import useGridStore from '@/stores/modules/grid';
import useDockStore from '@/stores/modules/dock';
import { GRID_SIZES, buildWidgetSlots, dimensionsForSize, getCapacity, getLayout } from '@/utils/gridHelper';

const props = defineProps({
  widget: { type: Object, required: true },
  index: { type: Number, default: 0 },
  groupDropBookmarks: { type: Array, default: () => [] },
  groupDropCount: { type: Number, default: 0 },
  receivingCount: { type: Number, default: 0 },
  receivedCount: { type: Number, default: 0 },
});
const emit = defineEmits(['add', 'openFolder', 'edit', 'organize']);

const data = useDataStore();
const desktop = useDesktopStore();
const theme = useThemeStore();
const grid = useGridStore();
const dock = useDockStore();

const rootRef = ref(null);
const surfaceRef = ref(null);
const menuButtonRef = ref(null);
const menuRef = ref(null);
const menuOpen = ref(false);
const menuAlign = ref('left');
const menuPosition = ref(null);
const renaming = ref(false);
const renameValue = ref('');
const renameInputRef = ref(null);
const resizePreview = ref('');
const resizing = ref(false);
const resizeSettling = ref(false);
const resizeGeometry = ref(null);
let resizeSession = null;
let suppressResizeClickUntil = 0;
let resizeFinishTimer = null;

const sizeOptions = GRID_SIZES.map((size) => ({
  size,
  ...getLayout(size),
  capacity: getCapacity(size),
}));
const wrapperStyle = computed(() => {
  const size = getLayout(props.widget.size);
  return {
    '--widget-index': props.index,
    gridColumn: `span ${size.spanCols}`,
    gridRow: `span ${size.spanRows}`,
  };
});

const group = computed(() => data.groupById.get(Number(props.widget.groupId)) || null);
const groupName = computed(() => group.value?.name || '未命名文件夹');
const bookmarks = computed(() => data.urlsByGroup[Number(props.widget.groupId)] || []);
const effectiveSize = computed(() => (resizing.value && resizePreview.value) || props.widget.size);
const resizeStyle = computed(() => {
  if (!resizing.value || !resizeGeometry.value) return null;
  const { left, top, width, height } = resizeGeometry.value;
  return {
    position: 'fixed',
    left: `${left}px`,
    top: `${top}px`,
    width: `${width}px`,
    height: `${height}px`,
    right: 'auto',
    bottom: 'auto',
    zIndex: 80,
  };
});
const layout = computed(() => getLayout(effectiveSize.value));
const surfaceGridStyle = computed(() => {
  const size = layout.value;
  const dimensions = dimensionsForSize(effectiveSize.value, grid.metrics);
  const widthSlot = (dimensions.width - 2 * grid.metrics.pad - (size.cols - 1) * grid.metrics.inner) / size.cols;
  const heightSlot = (dimensions.height - 2 * grid.metrics.pad - (size.rows - 1) * grid.metrics.inner) / size.rows;
  return {
    '--slot-cols': size.cols,
    '--slot-rows': size.rows,
    '--slot-size': `${Math.min(widthSlot, heightSlot)}px`,
  };
});
const slots = computed(() => buildWidgetSlots(bookmarks.value, effectiveSize.value));
// 文件夹内固定只展示图标，不再提供会挤压图标的名称开关。
const showLabels = computed(() => false);
// 只有长尺寸的标题行放得下计数；84px 窄组件要把空间留给分组名称。
const showCount = computed(() => layout.value.spanCols > 1);
const compactDropOverlay = computed(() => layout.value.spanCols === 1);
const dropOverlayMode = computed(() => {
  if (props.receivedCount > 0) return 'done';
  if (props.groupDropCount > 0) return 'hover';
  if (props.receivingCount > 0) return 'receiving';
  return 'idle';
});
const dropOverlayCount = computed(
  () => props.receivedCount || props.groupDropCount || props.receivingCount || 0,
);
const dropOverlayTitle = computed(() => {
  const count = dropOverlayCount.value;
  if (dropOverlayMode.value === 'done') return `已放入 ${count} 个`;
  if (dropOverlayMode.value === 'receiving') return `收进 ${count} 个`;
  if (dropOverlayMode.value === 'hover') return `放入 ${count} 个`;
  return '';
});
const dropOverlaySubtitle = computed(() => `到「${groupName.value}」`);
const dropStackBookmarks = computed(() => {
  const preview = Array.isArray(props.groupDropBookmarks) ? props.groupDropBookmarks : [];
  return preview.slice(0, compactDropOverlay.value ? 2 : 3);
});

const receivePulse = ref(false);
let receivePulseTimer = null;
let receivePulseFrame = null;

function stopReceivePulse() {
  if (receivePulseTimer !== null) {
    window.clearTimeout(receivePulseTimer);
    receivePulseTimer = null;
  }
  if (receivePulseFrame !== null) {
    window.cancelAnimationFrame(receivePulseFrame);
    receivePulseFrame = null;
  }
  receivePulse.value = false;
}

watch(
  () => props.receivedCount,
  (count) => {
    stopReceivePulse();
    if (!count) return;
    receivePulseFrame = window.requestAnimationFrame(() => {
      receivePulseFrame = null;
      receivePulse.value = true;
      receivePulseTimer = window.setTimeout(() => {
        receivePulseTimer = null;
        receivePulse.value = false;
      }, 620);
    });
  },
);

function sizeLabel(size) {
  return String(size).replace('x', ' × ');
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
      // 优先向左对齐展开；右侧放不下时改为右对齐，始终留在视口内。
      menuAlign.value = window.innerWidth - rect.left - gap >= 236 ? 'left' : 'right';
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

function overlapArea(first, second) {
  if (!first || !second) return 0;
  const width = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
  const height = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
  return width * height;
}

function contextMenuPosition(anchorX, anchorY, width, height) {
  const margin = 16;
  const gap = 10;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const candidates = [
    { left: anchorX + gap, top: anchorY + gap },
    { left: anchorX + gap, top: anchorY - height - gap },
    { left: anchorX - width - gap, top: anchorY + gap },
    { left: anchorX - width - gap, top: anchorY - height - gap },
  ].map((candidate) => ({
    left: clamp(candidate.left, margin, maxLeft),
    top: clamp(candidate.top, margin, maxTop),
  }));
  const dock = document.querySelector('.dock-root .dock-pill')?.getBoundingClientRect();
  if (!dock) return candidates[0];
  const dockSafe = {
    left: dock.left - 10,
    top: dock.top - 10,
    right: dock.right + 10,
    bottom: dock.bottom + 10,
  };
  const withOverlap = candidates.map((candidate) => ({
    ...candidate,
    overlap: overlapArea({ left: candidate.left, top: candidate.top, right: candidate.left + width, bottom: candidate.top + height }, dockSafe),
  }));
  return withOverlap.find((candidate) => candidate.overlap === 0) || withOverlap.sort((a, b) => a.overlap - b.overlap)[0];
}

function openContextMenu(event) {
  if (renaming.value) return;
  closeMenu();
  menuPosition.value = { left: event.clientX, top: event.clientY };
  menuOpen.value = true;
  nextTick(() => {
    const menu = menuRef.value;
    if (!menu) return;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const position = contextMenuPosition(event.clientX, event.clientY, width, height);
    menuPosition.value = { left: position.left, top: position.top };
    menuRef.value?.querySelector('button')?.focus({ preventScroll: true });
  });
}

function onDocumentPointerDown(event) {
  if (menuOpen.value && !rootRef.value?.contains(event.target) && !menuRef.value?.contains(event.target)) closeMenu();
}

function onDocumentKeydown(event) {
  if (event.key === 'Escape' && menuOpen.value) {
    closeMenu();
    menuButtonRef.value?.focus({ preventScroll: true });
  }
  if (event.key === 'Escape' && resizing.value) stopResize();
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
  stopResize();
  stopReceivePulse();
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function nextSize(size) {
  const index = GRID_SIZES.indexOf(size);
  return GRID_SIZES[(index + 1) % GRID_SIZES.length];
}

function clearResizeFinishTimer() {
  if (resizeFinishTimer !== null) {
    window.clearTimeout(resizeFinishTimer);
    resizeFinishTimer = null;
  }
}

function resetResizeState() {
  resizeSession = null;
  resizing.value = false;
  resizeSettling.value = false;
  resizePreview.value = '';
  resizeGeometry.value = null;
}

function stopResize() {
  clearResizeFinishTimer();
  window.removeEventListener('pointermove', onResizeMove);
  window.removeEventListener('pointerup', onResizeEnd);
  window.removeEventListener('pointercancel', onResizeCancel);
  resetResizeState();
}

function startResize(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (resizing.value) return;
  event.preventDefault();
  event.stopPropagation();
  closeMenu();
  clearResizeFinishTimer();
  const rect = surfaceRef.value?.getBoundingClientRect();
  const stage = rootRef.value?.closest('.widget-stage');
  if (!rect) return;
  resizeSession = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    maxCols: stage
      ? clamp(Math.floor((stage.clientWidth + grid.metrics.outer) / (grid.metrics.short + grid.metrics.outer)), 1, 3)
      : 1,
    moved: false,
  };
  window.addEventListener('pointermove', onResizeMove, { passive: false });
  window.addEventListener('pointerup', onResizeEnd);
  window.addEventListener('pointercancel', onResizeCancel);
}

function onResizeMove(event) {
  if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
  const dx = event.clientX - resizeSession.x;
  const dy = event.clientY - resizeSession.y;
  if (!resizeSession.moved && Math.hypot(dx, dy) < 3) return;
  if (!resizeSession.moved) {
    resizeSession.moved = true;
    resizing.value = true;
    resizeGeometry.value = {
      left: resizeSession.left,
      top: resizeSession.top,
      width: resizeSession.width,
      height: resizeSession.height,
    };
  }
  event.preventDefault();
  const { short, outer } = grid.metrics;
  const rowGap = Math.max(outer, 18);
  const maxWidth = resizeSession.maxCols * short + (resizeSession.maxCols - 1) * outer;
  const maxHeight = 3 * short + 2 * rowGap;
  const width = clamp(resizeSession.width + dx, short, maxWidth);
  const height = clamp(resizeSession.height + dy, short, maxHeight);
  const cols = clamp(Math.round((width + outer) / (short + outer)), 1, resizeSession.maxCols);
  const rows = clamp(Math.round((height + rowGap) / (short + rowGap)), 1, 3);
  // 拖动时卡片本体连续跟手；布局只在越过吸附中点时切换，松手后再平滑吸附。
  resizeGeometry.value = {
    left: resizeSession.left,
    top: resizeSession.top,
    width,
    height,
  };
  resizePreview.value = `${cols}x${rows}`;
}

async function settleResize(from) {
  if (!from) {
    stopResize();
    return;
  }
  resizeSettling.value = false;
  resizeGeometry.value = from;
  await nextTick();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const rect = rootRef.value?.getBoundingClientRect();
  if (!rect) {
    stopResize();
    return;
  }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    stopResize();
    return;
  }
  resizeSettling.value = true;
  await nextTick();
  resizeGeometry.value = {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
  resizeFinishTimer = window.setTimeout(() => {
    resizeFinishTimer = null;
    resetResizeState();
  }, 380);
}

async function onResizeEnd(event) {
  if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
  const moved = resizeSession.moved;
  const next = resizePreview.value;
  const from = resizeGeometry.value ? { ...resizeGeometry.value } : null;
  window.removeEventListener('pointermove', onResizeMove);
  window.removeEventListener('pointerup', onResizeEnd);
  window.removeEventListener('pointercancel', onResizeCancel);
  resizeSession = null;
  if (!moved) {
    stopResize();
    return;
  }
  suppressResizeClickUntil = performance.now() + 520;
  try {
    const target = next || props.widget.size;
    const request = target === props.widget.size
      ? Promise.resolve()
      : desktop.updateSize(props.widget.id, target);
    await nextTick();
    await settleResize(from);
    await request;
  } catch (error) {
    stopResize();
    message.error(error?.message || '更新尺寸失败');
  }
}

function onResizeCancel() {
  stopResize();
}

function handleResizeClick() {
  if (resizing.value || performance.now() < suppressResizeClickUntil) return;
  handleSize(nextSize(props.widget.size));
}

async function removeFromFolder(bookmark) {
  try {
    await desktop.moveBookmarkToFolder(bookmark.id, null);
    message.success(`已将「${bookmark.name}」移出文件夹`);
  } catch (error) {
    message.error(error?.message || '移出文件夹失败');
  }
}

function handleBookmarkClick(bookmark, event) {
  event.stopPropagation();
  if (desktop.editMode) {
    event.preventDefault();
    emit('edit', bookmark);
    return;
  }
  if (resizing.value || resizeSettling.value) event.preventDefault();
  if (!event.defaultPrevented) dock.recordOpen(bookmark);
}

// 非整理状态下，书签直接打开网址；只有空白区域和「查看」堆叠按钮展开文件夹。
function handleSurfaceClick(event) {
  if (desktop.editMode || resizing.value || resizeSettling.value) return;
  if (event.target.closest('.slot-bookmark, button, .widget-drag-handle')) return;
  closeMenu();
  emit('openFolder', Number(props.widget.groupId));
}

async function handleAuto() {
  closeMenu();
  try {
    await desktop.setAutoSize(props.widget.id);
    message.success(`已切换为自动适配 · ${sizeLabel(desktop.findItem(props.widget.id)?.size || props.widget.size)}`);
  } catch (error) {
    message.error(error?.message || '更新尺寸失败');
  }
}

async function handleSize(size) {
  closeMenu();
  try {
    await desktop.updateSize(props.widget.id, size);
    message.success(`已切换为「${getLayout(size).name}」${sizeLabel(size)}`);
  } catch (error) {
    message.error(error?.message || '更新尺寸失败');
  }
}

function organize() {
  closeMenu();
  emit('organize', Number(props.widget.groupId));
}

function handleAdd() {
  closeMenu();
  emit('add', Number(props.widget.groupId));
}

function handleOpenFolder() {
  closeMenu();
  emit('openFolder', Number(props.widget.groupId));
}

async function handleHide() {
  closeMenu();
  try {
    await desktop.removeItem(props.widget.id);
    message.success(`已从桌面隐藏「${groupName.value}」，可在下方重新放回`);
  } catch (error) {
    message.error(error?.message || '隐藏文件夹失败');
  }
}

function startRename() {
  closeMenu();
  renameValue.value = groupName.value;
  renaming.value = true;
  nextTick(() => {
    renameInputRef.value?.focus();
    renameInputRef.value?.select();
  });
}

function cancelRename() {
  renaming.value = false;
  renameValue.value = '';
}

async function submitRename() {
  if (!renaming.value) return;
  const name = renameValue.value.trim();
  if (!name || name === groupName.value) {
    cancelRename();
    return;
  }
  try {
    await desktop.renameFolder(props.widget.groupId, name);
    message.success('文件夹已重命名');
  } catch (error) {
    message.error(error?.message || '重命名失败');
  } finally {
    cancelRename();
  }
}

function handleDissolve() {
  closeMenu();
  Modal.confirm({
    title: `解散「${groupName.value}」？`,
    content: bookmarks.value.length
      ? `里面的 ${bookmarks.value.length} 个书签会回到桌面，文件夹本身会被删除。`
      : '这是一个空文件夹，解散后不会影响任何书签。',
    okText: '解散',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      try {
        const moved = await desktop.dissolveFolder(props.widget.groupId);
        message.success(moved ? `文件夹已解散，${moved} 个书签回到桌面` : '空文件夹已解散');
      } catch (error) {
        message.error(error?.message || '解散失败');
      }
    },
  });
}
</script>

<style scoped>
.widget-item {
  --slot-size: calc((var(--grid-long) - 2 * var(--grid-pad) - 2 * var(--grid-inner)) / 3);
  position: relative;
  width: 100%;
  height: 100%;
  animation: widget-in 0.26s cubic-bezier(0.25, 0.8, 0.3, 1) backwards;
  animation-delay: calc(min(var(--widget-index, 0), 8) * 24ms);
}

@keyframes widget-in {
  from {
    opacity: 0;
    transform: scale(0.975);
  }
}

.widget-item.is-menu-open {
  z-index: 70;
}

/* ---------- 名称：与桌面书签的基线、字号保持一致 ---------- */
.widget-head {
  position: absolute;
  top: calc(100% + 4px);
  right: 2px;
  left: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 18px;
  pointer-events: none;
}

.widget-head > * {
  pointer-events: auto;
}

.widget-title {
  position: absolute;
  top: 0;
  left: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: calc(100% - 8px);
  height: 18px;
  padding: 0 3px;
  border: 0;
  border-radius: 5px;
  color: var(--text-soft);
  background: transparent;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 530;
  line-height: 17px;
  letter-spacing: -0.005em;
  text-align: center;
  white-space: nowrap;
  cursor: pointer;
  transform: translateX(-50%);
  transition: color 0.16s ease, max-width 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.widget-item.has-folder-count:hover .widget-title,
.widget-item.has-folder-count:focus-within .widget-title,
.widget-item.has-folder-count.is-menu-open .widget-title {
  max-width: calc(100% - 58px);
}

.widget-item:not(.has-folder-count):hover .widget-title,
.widget-item:not(.has-folder-count):focus-within .widget-title,
.widget-item:not(.has-folder-count).is-menu-open .widget-title {
  max-width: calc(100% - 30px);
}

.widget-title:hover {
  color: var(--text);
}

.widget-title-dot {
  display: none;
}

.widget-title-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.widget-rename-input {
  position: absolute;
  top: -2px;
  left: 50%;
  width: calc(100% - 30px);
  height: 21px;
  padding: 0 6px;
  border: 1px solid rgba(var(--accent-rgb), 0.55);
  border-radius: var(--radius-control);
  color: var(--text);
  background: var(--surface-solid);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.12);
  font-family: inherit;
  font-size: 12px;
  font-weight: 530;
  outline: none;
  transform: translateX(-50%);
}

.widget-count {
  position: absolute;
  top: 1px;
  right: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 99px;
  color: var(--faint);
  background: var(--soft-fill);
  font-size: 10px;
  font-weight: 550;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  opacity: 0;
  transition: opacity 0.16s ease;
}

.widget-menu-button {
  position: absolute;
  top: -2px;
  right: 0;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--muted);
  background: transparent;
  font-size: 15px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.16s ease, color 0.16s ease, background-color 0.16s ease;
}

.widget-menu-button:hover,
.widget-menu-button.is-open {
  color: var(--text);
  background: var(--soft-fill-hover);
}

.widget-item:hover .widget-menu-button,
.widget-item.is-editing .widget-menu-button,
.widget-item.is-menu-open .widget-menu-button,
.widget-menu-button:focus-visible {
  opacity: 1;
}

.widget-item:hover .widget-count,
.widget-item.is-editing .widget-count {
  opacity: 1;
}

/* ---------- 组件本体 ---------- */
.widget-surface {
  --slot-ring: rgba(0, 0, 0, 0.06);
  position: relative;
  display: grid;
  gap: var(--grid-inner);
  width: 100%;
  height: 100%;
  padding: var(--grid-pad);
  place-content: center;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-widget);
  background: var(--widget-bg);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.2s ease, background-color 0.2s ease;
}

:global(html.dark .widget-surface) {
  --slot-ring: rgba(255, 255, 255, 0.1);
}

.widget-item:not(.is-editing):not(.is-resizing) .widget-surface:hover {
  background: var(--widget-bg-hover);
  box-shadow: var(--shadow-md);
}

.widget-item:not(.is-editing):not(.is-resizing) .widget-surface {
  cursor: pointer;
}

.widget-surface {
  grid-template-columns: repeat(var(--slot-cols), var(--slot-size));
  grid-template-rows: repeat(var(--slot-rows), var(--slot-size));
}

.widget-item.is-editing .widget-surface {
  outline: 1.5px dashed rgba(var(--accent-rgb), 0.4);
  outline-offset: 4px;
}

/* ---------- 拖拽、调整尺寸 ---------- */
.widget-drag-handle {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.13);
  font-size: 11px;
  cursor: grab;
  touch-action: none;
  transition: background-color 0.16s ease;
}

.widget-drag-handle:hover {
  background: rgba(var(--accent-rgb), 0.22);
}

.widget-drag-handle:active {
  cursor: grabbing;
}

.folder-drag-handle {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 6;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  font-size: 12px;
  opacity: 0;
  pointer-events: none;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.widget-item:hover .folder-drag-handle,
.widget-item.is-editing .folder-drag-handle,
.folder-drag-handle:hover {
  opacity: 1;
  pointer-events: auto;
}

.widget-resize-handle {
  position: absolute;
  right: 4px;
  bottom: 4px;
  z-index: 7;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  color: var(--accent);
  background: color-mix(in srgb, var(--modal-bg) 80%, transparent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
  cursor: nwse-resize;
  opacity: 0;
  pointer-events: none;
  touch-action: none;
  backdrop-filter: blur(10px) saturate(140%);
  -webkit-backdrop-filter: blur(10px) saturate(140%);
  transition: opacity 0.16s ease, background-color 0.16s ease, transform 0.16s ease;
}

.widget-item:hover .widget-resize-handle,
.widget-item.is-editing .widget-resize-handle,
.widget-item.is-resizing .widget-resize-handle,
.widget-resize-handle:focus-visible {
  opacity: 1;
  pointer-events: auto;
}

.widget-resize-handle:hover {
  background: var(--surface-solid);
  transform: scale(1.06);
}

.widget-resize-handle:active {
  cursor: grabbing;
  transform: scale(0.96);
}

.resize-grip {
  width: 8px;
  height: 8px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  border-radius: 0 0 2px 0;
  opacity: 0.9;
}

.widget-item.is-resizing {
  z-index: 80;
}

.widget-item.is-resizing::before {
  position: absolute;
  inset: 0;
  border: 1.5px dashed rgba(var(--accent-rgb), 0.38);
  border-radius: var(--radius-widget);
  background: rgba(var(--accent-rgb), 0.045);
  content: '';
  pointer-events: none;
  corner-shape: var(--ui-corner-shape);
}

.widget-item.is-resizing .widget-surface {
  overflow: hidden;
  box-shadow: inset 0 0 0 1.5px rgba(var(--accent-rgb), 0.45), 0 18px 42px rgba(0, 0, 0, 0.18);
  transition: none;
  will-change: left, top, width, height;
}

.widget-item.is-resizing.is-resize-settling .widget-surface {
  transition:
    left 0.34s cubic-bezier(0.22, 1, 0.36, 1),
    top 0.34s cubic-bezier(0.22, 1, 0.36, 1),
    width 0.34s cubic-bezier(0.22, 1, 0.36, 1),
    height 0.34s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.24s ease;
}

.widget-item.is-resizing .widget-head {
  opacity: 0.35;
}

.widget-item.is-drop-target .widget-surface {
  border-color: rgba(var(--accent-rgb), 0.5);
  box-shadow: inset 0 0 0 1.5px rgba(var(--accent-rgb), 0.55), 0 12px 28px rgba(var(--accent-rgb), 0.2);
  transform: translateY(-1px) scale(1.02);
}

.widget-item.is-group-drop .widget-surface {
  border-color: rgba(var(--accent-rgb), 0.5);
  box-shadow: inset 0 0 0 1.5px rgba(var(--accent-rgb), 0.55), 0 14px 32px rgba(var(--accent-rgb), 0.24);
  transform: translateY(-1px) scale(1.02);
}

.widget-item .widget-surface::after {
  position: absolute;
  inset: 5px;
  z-index: 20;
  display: grid;
  place-items: center;
  border-radius: calc(var(--radius-widget) - 5px);
  color: #fff;
  background: rgba(var(--accent-rgb), 0.94);
  content: '松手加入';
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

.widget-item.is-drop-target:not(.is-group-drop) .widget-surface::after {
  opacity: 1;
  transform: scale(1);
}

/* ---------- 多选收纳：文件夹接收反馈 ---------- */
.group-drop-overlay {
  position: absolute;
  inset: 5px;
  z-index: 24;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 5px;
  overflow: hidden;
  border-radius: calc(var(--radius-widget) - 5px);
  color: #fff;
  /* 在主题色里压一层深色底，任何主题色下白字都保持足够对比度，也避免底下的图标透出来干扰阅读 */
  background: linear-gradient(
    155deg,
    color-mix(in srgb, var(--accent) 42%, #06152e),
    color-mix(in srgb, var(--accent) 28%, #04101f)
  );
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.18),
    inset 0 0 0 1px rgba(255, 255, 255, 0.06);
  font-family: inherit;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transform: scale(0.92);
  transition: opacity 0.16s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  corner-shape: var(--ui-corner-shape);
}

.group-drop-overlay.is-visible {
  opacity: 1;
  transform: scale(1);
}

.group-drop-stack {
  display: flex;
  align-items: center;
  justify-content: center;
  transform: rotate(-3deg);
}

.group-drop-glyph {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  margin-left: -9px;
  border-radius: 8px;
  background: var(--surface-solid);
  box-shadow: 0 3px 9px rgba(0, 0, 0, 0.18), inset 0 0 0 1px rgba(0, 0, 0, 0.05);
  transform: rotate(calc((var(--glyph-index, 0) - 1) * 6deg));
  corner-shape: var(--ui-corner-shape);
}

.group-drop-glyph:first-child {
  margin-left: 0;
}

.group-drop-title {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  max-width: 100%;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.3;
  letter-spacing: 0.005em;
  text-wrap: balance;
}

.group-drop-check {
  font-size: 12px;
}

.group-drop-sub {
  max-width: 100%;
  overflow: hidden;
  color: rgba(255, 255, 255, 0.86);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-drop-overlay.is-compact {
  gap: 4px;
  padding: 4px;
}

.group-drop-overlay.is-compact .group-drop-title {
  font-size: 11px;
  line-height: 1.25;
}

.group-drop-overlay.is-compact .group-drop-sub {
  display: none;
}

.group-drop-overlay.is-done .group-drop-stack {
  animation: group-drop-stack-settle 0.46s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.group-drop-overlay.is-done .group-drop-check {
  animation: group-drop-check-pop 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.widget-item.is-receiving .widget-surface {
  animation: folder-receive 0.58s cubic-bezier(0.22, 1, 0.36, 1);
}

.widget-item.is-receiving .widget-count {
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.14);
  animation: folder-count-pop 0.58s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes group-drop-stack-settle {
  0% {
    transform: rotate(-3deg) scale(0.9);
  }

  55% {
    transform: rotate(2deg) scale(1.06);
  }

  100% {
    transform: rotate(0deg) scale(1);
  }
}

@keyframes group-drop-check-pop {
  0% {
    opacity: 0;
    transform: scale(0.2);
  }

  60% {
    opacity: 1;
    transform: scale(1.25);
  }

  100% {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes folder-receive {
  0% {
    transform: scale(1);
  }

  32% {
    transform: scale(1.05);
  }

  62% {
    transform: scale(0.988);
  }

  100% {
    transform: scale(1);
  }
}

@keyframes folder-count-pop {
  0% {
    transform: scale(0.72);
  }

  45% {
    transform: scale(1.24);
  }

  100% {
    transform: scale(1);
  }
}

/* ---------- 等大的子项 ---------- */
.slot-cell {
  position: relative;
  width: var(--slot-size);
  height: var(--slot-size);
}

.slot {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  padding: 3px 2px;
  overflow: hidden;
  border: 0;
  border-radius: clamp(0px, calc(var(--radius-widget) - var(--grid-pad) - 1px), 50%);
  color: var(--text-soft);
  background: transparent;
  font-family: inherit;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  corner-shape: var(--ui-corner-shape);
  transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1), color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
  -webkit-tap-highlight-color: transparent;
}

.slot:focus-visible {
  z-index: 3;
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.slot-bookmark:hover {
  color: var(--text);
  background: var(--soft-fill);
}

.slot-bookmark:active {
  transform: scale(0.93);
}

.slot :deep(.bookmark-glyph) {
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.06));
}

.slot-bookmark.slot-has-cover {
  padding: 0;
}

.slot-bookmark.slot-has-cover:hover {
  background: transparent;
}

.slot-bookmark.slot-has-cover :deep(.bookmark-glyph) {
  filter: none;
}

.slot-name {
  display: -webkit-box;
  max-width: 100%;
  overflow: hidden;
  color: inherit;
  font-size: 9.5px;
  font-weight: 540;
  line-height: 1.16;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.slot-placeholder {
  border: 1px solid var(--border);
  color: var(--muted);
  background: var(--soft-fill);
  box-shadow: none;
}

.slot-placeholder :deep(.anticon) {
  color: currentColor;
  font-size: 15px;
}

.slot-add:hover {
  border-color: rgba(var(--accent-rgb), 0.24);
  color: var(--accent);
  background: var(--soft-fill-hover);
}

.slot-add:active {
  transform: scale(0.93);
}

.slot-add :deep(.anticon) {
  font-size: 18px;
}

.slot-placeholder .slot-name {
  display: block;
  font-size: 9.5px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
}

.slot-more {
  overflow: visible;
  color: var(--text-soft);
  background: transparent;
  box-shadow: none;
}

.slot-more:hover {
  color: var(--text);
  background: var(--soft-fill);
  box-shadow: none;
}

.slot-more:active {
  transform: scale(0.95);
}

.more-stack {
  position: relative;
  display: block;
  flex: 0 0 auto;
  width: 44px;
  height: 36px;
}

.more-stack-layer {
  position: absolute;
  top: 50%;
  left: 50%;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  overflow: hidden;
  border-radius: 9px;
  background: var(--surface-solid);
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.14), inset 0 0 0 1px rgba(15, 23, 42, 0.05);
  corner-shape: var(--ui-corner-shape);
  transform-origin: 50% 90%;
  transition: transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.2s ease;
}

:global(html.dark .more-stack-layer) {
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.32), inset 0 0 0 1px rgba(255, 255, 255, 0.11);
}

.more-layer-0 {
  z-index: 1;
  opacity: 0.84;
  transform: translate(-50%, -50%) translate(-8px, 0) rotate(-10deg) scale(0.88);
}

.more-layer-1 {
  z-index: 2;
  opacity: 0.94;
  transform: translate(-50%, -50%) translate(0, -3px) rotate(-1deg) scale(0.94);
}

.more-layer-2 {
  z-index: 3;
  transform: translate(-50%, -50%) translate(8px, 1px) rotate(9deg);
}

.slot-more:hover .more-layer-0 {
  transform: translate(-50%, -50%) translate(-10px, -1px) rotate(-13deg) scale(0.9);
}

.slot-more:hover .more-layer-1 {
  transform: translate(-50%, -50%) translate(0, -5px) rotate(-1deg) scale(0.95);
}

.slot-more:hover .more-layer-2 {
  transform: translate(-50%, -50%) translate(10px, 0) rotate(12deg);
}

.more-stack-badge {
  position: absolute;
  right: -5px;
  bottom: -3px;
  z-index: 4;
  display: grid;
  place-items: center;
  min-width: 23px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  color: #fff;
  background: var(--accent);
  box-shadow: 0 2px 6px rgba(var(--accent-rgb), 0.28), 0 0 0 1.5px var(--surface-solid);
  font-family: var(--font-system);
  font-size: 9.5px;
  font-weight: 660;
  line-height: 1;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.slot-more .slot-name {
  color: inherit;
  font-weight: 520;
  opacity: 0.78;
}

.slot-remove {
  position: absolute;
  top: -4px;
  right: -4px;
  z-index: 8;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 2px solid var(--surface-solid);
  border-radius: 50%;
  color: #fff;
  background: var(--danger);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.24);
  font-size: 9px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1), filter 0.16s ease;
}

.slot-remove:hover {
  filter: brightness(1.08);
  transform: scale(1.1);
}

.slot-remove:active {
  transform: scale(0.94);
}

.slot-remove:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.widget-item.is-editing .slot-bookmark {
  animation: slot-wiggle 1.6s ease-in-out infinite alternate;
}

.widget-item.is-editing .slot-cell:nth-child(even) .slot-bookmark {
  animation-direction: alternate-reverse;
  animation-delay: -0.75s;
}

:global(html:not([data-text-effect='auto'])) .widget-item.is-editing .slot-bookmark {
  animation: none;
}

@keyframes slot-wiggle {
  from {
    transform: rotate(-0.5deg) translateY(-0.25px);
  }

  to {
    transform: rotate(0.5deg) translateY(0.25px);
  }
}

/* ---------- 组件设置菜单 ---------- */
.widget-menu {
  position: absolute;
  top: calc(100% + 24px);
  z-index: 6;
  width: 224px;
  max-height: min(430px, calc(100dvh - 70px));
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

/* 右键菜单脱离卡片的堆叠上下文，避免被底部或侧边 Dock 覆盖。 */
.widget-menu.is-context {
  z-index: 320;
  width: min(224px, calc(100vw - 32px));
  max-height: min(380px, calc(100dvh - 32px));
  transform-origin: top left;
}

.widget-menu.align-left {
  left: 0;
  right: auto;
}

.widget-menu.align-right {
  right: 0;
  left: auto;
  transform-origin: top right;
}

.menu-pop-enter-active,
.menu-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.menu-pop-enter-from,
.menu-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(-3px);
}

.widget-menu-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 8px 5px;
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 500;
}

.widget-menu-caption span:last-child {
  color: var(--faint);
  font-size: 11px;
}

.widget-menu-item {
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
  font-family: inherit;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition: color 0.12s ease, background-color 0.12s ease;
}

.widget-menu-item:hover,
.widget-menu-item:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.widget-menu-item.auto-item {
  min-height: 42px;
  margin-bottom: 3px;
}

.widget-menu-item.auto-item.is-selected {
  color: #fff;
  background: var(--accent);
}

.menu-leading {
  flex: 0 0 auto;
  width: 16px;
  color: var(--muted);
  font-size: 15px;
}

.widget-menu-item:hover .menu-leading,
.widget-menu-item.is-selected .menu-leading {
  color: currentColor;
}

.widget-menu-item.is-selected .menu-leading {
  color: #fff;
}

.widget-menu-item.is-selected .menu-item-copy small,
.widget-menu-item.is-selected .menu-check {
  color: rgba(255, 255, 255, 0.78);
}

.menu-item-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.menu-item-copy strong {
  font-size: 13.5px;
  font-weight: 590;
  line-height: 1.35;
}

.menu-item-copy small {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 400;
  line-height: 1.35;
}

.menu-check {
  flex: 0 0 auto;
  margin-left: auto;
  color: var(--accent);
  font-size: 12px;
}

.widget-menu-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  margin: 2px 0 3px;
}

.widget-size-option {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 7px 6px;
  border: 0;
  border-radius: var(--radius-control);
  color: var(--text-soft);
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: color 0.12s ease, background-color 0.12s ease;
}

.widget-size-option:hover,
.widget-size-option:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.widget-size-option.is-selected {
  color: #fff;
  background: var(--accent);
}

.size-shape {
  display: block;
  flex: 0 0 auto;
  border: 1.5px solid currentColor;
  border-radius: 3px;
  opacity: 0.85;
}

.shape-1x1 {
  width: 9px;
  height: 9px;
}

.shape-1x2 {
  width: 9px;
  height: 15px;
}

.shape-2x1 {
  width: 15px;
  height: 9px;
}

.shape-2x2 {
  width: 15px;
  height: 15px;
}

.shape-1x3 {
  width: 9px;
  height: 21px;
}

.shape-3x1 {
  width: 21px;
  height: 9px;
}

.shape-2x3 {
  width: 15px;
  height: 21px;
}

.shape-3x2 {
  width: 21px;
  height: 15px;
}

.shape-3x3 {
  width: 21px;
  height: 21px;
}

.size-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.22;
}

.size-text strong {
  font-size: 12px;
  font-weight: 560;
  white-space: nowrap;
}

.size-text small {
  color: var(--faint);
  font-size: 10px;
  white-space: nowrap;
}

.widget-size-option.is-selected .size-text small {
  color: rgba(255, 255, 255, 0.78);
}

.widget-menu-divider {
  height: 1px;
  margin: 5px 6px;
  background: var(--border);
}

.widget-menu-item.is-danger:hover {
  color: var(--danger);
  background: rgba(255, 59, 48, 0.1);
}

.widget-menu-item.is-danger:hover .menu-leading {
  color: var(--danger);
}

.widget-menu.is-context .widget-menu-item {
  min-height: 31px;
}

.widget-menu.is-context .widget-menu-item.auto-item {
  min-height: 38px;
}

.widget-menu.is-context .widget-size-option {
  min-height: 32px;
  padding: 4px 3px;
  gap: 3px;
  justify-content: center;
  text-align: center;
}

.widget-menu.is-context .size-text {
  align-items: center;
}

.widget-menu.is-context .size-text strong {
  font-size: 11px;
}

.widget-menu.is-context .size-text small {
  display: none;
}

.widget-menu.is-context .size-shape {
  transform: scale(.82);
}

/* ---------- 统一浮层控制：同一尺寸、材质与按压反馈 ---------- */
.widget-menu-button,
.folder-drag-handle,
.widget-resize-handle {
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  color: var(--muted);
  background: color-mix(in srgb, var(--surface-solid) 72%, transparent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1), inset 0 0 0 0.5px rgba(0, 0, 0, 0.05);
  backdrop-filter: blur(14px) saturate(150%);
  -webkit-backdrop-filter: blur(14px) saturate(150%);
  transition: opacity 0.18s ease, color 0.18s ease, background-color 0.18s ease, transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}

.widget-menu-button {
  top: -3px;
  right: 0;
  font-size: 16px;
}

.folder-drag-handle {
  top: 6px;
  left: 6px;
  font-size: 12px;
}

.widget-resize-handle {
  right: 5px;
  bottom: 5px;
  color: var(--accent);
}

.widget-menu-button:hover,
.widget-menu-button.is-open,
.folder-drag-handle:hover,
.widget-resize-handle:hover {
  color: var(--accent);
  background: var(--surface-solid);
  transform: scale(1.06);
}

.widget-menu-button:active,
.folder-drag-handle:active,
.widget-resize-handle:active {
  transform: scale(0.94);
}

.resize-grip {
  width: 9px;
  height: 9px;
  border-right-width: 1.7px;
  border-bottom-width: 1.7px;
}

.slot-add {
  gap: 0;
  border: 1px solid color-mix(in srgb, var(--accent) 16%, var(--border));
  color: color-mix(in srgb, var(--accent) 78%, var(--muted));
  background: color-mix(in srgb, var(--accent) 5%, var(--soft-fill));
}

.slot-add:hover {
  border-color: color-mix(in srgb, var(--accent) 30%, var(--border));
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, var(--surface-solid));
}

.slot-add :deep(.anticon) {
  font-size: 23px;
}

.more-stack-badge {
  right: -6px;
  bottom: -4px;
  min-width: 24px;
  height: 18px;
  padding: 0 5px;
  box-shadow: 0 2px 7px rgba(var(--accent-rgb), 0.3), 0 0 0 2px var(--surface-solid);
  font-size: 10px;
  font-weight: 650;
}

.slot-remove {
  top: -5px;
  right: -5px;
  width: 22px;
  height: 22px;
  border: 2px solid var(--surface-solid);
  font-size: 10px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
}

.resize-snap-label {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 90;
  padding: 6px 12px;
  border: 0.5px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  color: #fff;
  background: rgba(28, 28, 30, 0.8);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  font-family: var(--font-system);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
  white-space: nowrap;
  pointer-events: none;
  backdrop-filter: blur(16px) saturate(160%);
  -webkit-backdrop-filter: blur(16px) saturate(160%);
  transform: translate(-50%, -50%);
}

@media (hover: none) {
  .widget-menu-button,
  .folder-drag-handle,
  .widget-resize-handle {
    opacity: 1;
  }

  .folder-drag-handle,
  .widget-resize-handle {
    pointer-events: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .widget-item,
  .widget-item.is-editing .slot-bookmark {
    animation: none;
  }

  .widget-surface,
  .widget-item.is-resizing.is-resize-settling .widget-surface,
  .group-drop-overlay,
  .slot,
  .widget-resize-handle {
    transition: none;
  }

  .group-drop-overlay.is-done .group-drop-stack,
  .group-drop-overlay.is-done .group-drop-check,
  .widget-item.is-receiving .widget-surface,
  .widget-item.is-receiving .widget-count {
    animation: none;
  }
}
</style>
