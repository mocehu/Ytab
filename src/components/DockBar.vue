<template>
  <Teleport to="body">
    <div
      v-if="dock.enabled"
      class="dock-root"
      :class="{
        'is-settings-open': settingsOpen,
        'is-vertical': isVertical,
        'is-position-bottom': dock.position === 'bottom',
        'is-position-left': dock.position === 'left',
        'is-position-right': dock.position === 'right',
      }"
      :style="dockThemeVars"
      role="complementary"
      aria-label="Dock 快捷栏"
    >
      <div
        ref="pillRef"
        class="dock-pill"
        :class="{
          'is-external-over': externalDragOver,
          'is-internal-drag': Boolean(dragState),
        }"
        :style="pillStyle"
        @pointermove="onPillPointerMove"
        @pointerleave="onPillPointerLeave"
        @contextmenu.prevent.stop="openContextMenu($event, null)"
      >
        <div ref="bgRef" class="dock-bg" aria-hidden="true"></div>

        <Transition name="dock-fade">
          <div
            v-if="tooltipItem"
            ref="tooltipRef"
            class="dock-tooltip"
            :class="{ 'is-positioned': tooltipPositioned }"
            role="tooltip"
          >
            <span class="dock-tooltip-name">{{ tooltipItem.bookmark.name }}</span>
            <span v-if="!tooltipItem.pinned" class="dock-tooltip-tag">最近打开</span>
          </div>
        </Transition>

        <div
          v-show="indicatorStyle !== null"
          class="dock-insert-indicator"
          :style="indicatorStyle || undefined"
          aria-hidden="true"
        ></div>

        <div
          v-show="displaySlots.length"
          ref="rowRef"
          class="dock-row"
          :class="{ 'is-vertical': isVertical }"
        >
          <div
            v-for="(slot, slotIndex) in displaySlots"
            :key="slot.key"
            class="dock-slot"
            :class="{ 'dock-divider-slot': slot.kind === 'divider' }"
          >
            <template v-if="slot.kind === 'divider'">
              <span class="dock-divider-line" aria-hidden="true"></span>
            </template>
            <button
              v-else
              type="button"
              class="dock-item"
              :class="{
                'is-dimmed': dimmedKey === slot.key,
                'is-launch-source': launchingKey === slot.key,
              }"
              :aria-label="slot.pinned ? `${slot.bookmark.name}（已固定到 Dock）` : `${slot.bookmark.name}（最近打开）`"
              draggable="false"
              @pointerdown="onItemPointerDown($event, slot)"
              @click="onItemClick($event, slot)"
              @contextmenu.prevent.stop="openContextMenu($event, slot)"
              @focus="onItemFocus(slotIndex)"
              @blur="onItemBlur(slotIndex)"
            >
              <span class="dock-item-inner" :class="{ 'is-launching': launchingKey === slot.key }">
                <span class="dock-icon">
                  <BookmarkGlyph :bookmark="slot.bookmark" :size="effectiveBaseSize" fill />
                </span>
              </span>
            </button>
          </div>
        </div>

        <div v-if="!displaySlots.length" class="dock-empty" aria-live="polite">
          <span>{{ isVertical ? '把桌面书签拖到此处固定' : '把桌面书签拖到此处固定，或在书签菜单中选择「固定到 Dock」' }}</span>
        </div>
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <div
      v-if="dragGhost"
      class="dock-drag-ghost"
      :style="[dockThemeVars, dragGhost.style]"
      aria-hidden="true"
    >
      <div class="dock-icon">
        <BookmarkGlyph :bookmark="dragGhost.bookmark" :size="dragGhost.size" fill />
      </div>
    </div>
  </Teleport>

  <Teleport to="body">
    <Transition name="dock-menu-pop">
      <div
        v-if="contextMenu"
        ref="contextMenuRef"
        class="dock-menu"
        :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
        role="menu"
        :aria-label="contextMenu.kind === 'dock' ? 'Dock 菜单' : 'Dock 图标菜单'"
        @contextmenu.prevent
        @keydown="onMenuKeydown"
      >
        <template v-if="contextMenu.kind === 'icon' && contextMenu.slot">
          <div class="dock-menu-caption">{{ contextMenu.slot.bookmark.name }}</div>
          <button type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('open')">
            <ExportOutlined class="dock-menu-leading" />
            <span>打开书签</span>
          </button>
          <button type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('edit')">
            <EditOutlined class="dock-menu-leading" />
            <span>编辑书签</span>
          </button>
          <button type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('pin')">
            <component :is="dock.isPinned(contextMenu.slot.bookmark.id) ? PushpinFilled : PushpinOutlined" class="dock-menu-leading" />
            <span>{{ dock.isPinned(contextMenu.slot.bookmark.id) ? '从 Dock 移除' : '固定到 Dock' }}</span>
          </button>
          <div v-if="!contextMenu.slot.pinned" class="dock-menu-caption">{{ stats.reason(contextMenu.slot.bookmark.id) }}</div>
          <button v-if="!contextMenu.slot.pinned" type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('exclude-host')">
            <CloseOutlined class="dock-menu-leading" />
            <span>排除此主机</span>
          </button>
          <button
            v-if="!contextMenu.slot.pinned"
            type="button"
            role="menuitem"
            class="dock-menu-item"
            @click="runMenuAction('dismiss-suggestion')"
          >
            <CloseOutlined class="dock-menu-leading" />
            <span>排除此网页</span>
          </button>
          <template v-if="contextMenu.slot.bookmark.group_id != null">
            <div class="dock-menu-divider"></div>
            <button type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('folder')">
              <FolderOutlined class="dock-menu-leading" />
              <span>打开所在文件夹</span>
            </button>
          </template>
          <div class="dock-menu-divider"></div>
          <button type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('close')">
            <CloseOutlined class="dock-menu-leading" />
            <span>关闭 Dock</span>
          </button>
        </template>
        <template v-else>
          <div class="dock-menu-caption">Dock 快捷菜单</div>
          <button
            v-for="option in dockPositionMenuOptions"
            :key="option.value"
            type="button"
            role="menuitemradio"
            class="dock-menu-item"
            :class="{ 'is-checked': dock.position === option.value }"
            :aria-checked="dock.position === option.value"
            :data-position-option="option.value"
            @click="runMenuAction(`position-${option.value}`)"
          >
            <span class="dock-menu-leading"><CheckOutlined v-if="dock.position === option.value" /></span>
            <span>{{ option.label }}</span>
          </button>
          <div class="dock-menu-divider"></div>
          <button type="button" role="menuitem" class="dock-menu-item" @click="runMenuAction('settings')">
            <SettingOutlined class="dock-menu-leading" />
            <span>Dock 设置</span>
          </button>
          <button type="button" role="menuitem" class="dock-menu-item dock-menu-item-danger" @click="runMenuAction('close')">
            <CloseOutlined class="dock-menu-leading" />
            <span>关闭 Dock</span>
          </button>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  ExportOutlined,
  FolderOutlined,
  PushpinFilled,
  PushpinOutlined,
  SettingOutlined,
} from '@/utils/kubaiIcons';
import BookmarkGlyph from '@/components/BookmarkGlyph.vue';
import useUsageStore from '@/stores/modules/usage';
import useDockStore from '@/stores/modules/dock';
import useGridStore from '@/stores/modules/grid';
import useThemeStore from '@/stores/modules/theme';
import { openUrl } from '@/utils/link';

const props = defineProps({
  settingsOpen: { type: Boolean, default: false },
  externalDragOver: { type: Boolean, default: false },
  externalDropIndex: { type: Number, default: 0 },
});

const emit = defineEmits(['open-folder', 'edit', 'open-settings']);

const dock = useDockStore();
const stats = useUsageStore();
const theme = useThemeStore();
const grid = useGridStore();

const pillRef = ref(null);
const rowRef = ref(null);
const bgRef = ref(null);
const tooltipRef = ref(null);
const contextMenuRef = ref(null);

const hoveredSlotIndex = ref(-1);
const keyboardFocusIndex = ref(-1);
const launchingKey = ref('');
const dragState = ref(null);
const dragGhostPos = ref(null);
const contextMenu = ref(null);
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1440);
const windowHeight = ref(typeof window !== 'undefined' ? window.innerHeight : 900);
const reducedMotion = ref(false);

let motionMedia = null;
let resizeObserver = null;
let launchTimer = null;
let rafId = 0;
let lastFrameTime = 0;
let pointerInside = false;
let pointerClientX = 0;
let pointerClientY = 0;
// 缩放目标跟随经过低通平滑的指针；布局只由平滑后的宽度推导，不再直接响应每个原始指针事件。
let trackedPointerInRow = null;

// DOM 布局缓存（纯数值，不放入响应式系统，避免每帧触发 Vue 渲染）。
let slotEls = [];
let itemEls = [];
let unitIsDivider = [];
let restCenters = [];
let restWidths = [];
let scales = [];
let shifts = [];
let lifts = [];
let visualCenters = [];
let lastAppliedTransforms = 'rest';

let pressInfo = null;
let suppressClickUntil = 0;

const PIN_LIMIT = 3.8;

const displaySlots = computed(() => {
  const slots = [];
  const used = new Set();
  for (const bookmark of dock.pinnedItems) {
    const id = Number(bookmark.id);
    used.add(id);
    slots.push({
      kind: 'icon',
      key: `bm-${id}`,
      bookmark,
      pinned: true,
      pinnedIndex: slots.length,
    });
  }
  const suggested = dock.suggestedItems.filter((bookmark) => !used.has(Number(bookmark.id)));
  if (suggested.length && slots.length) slots.push({ kind: 'divider', key: 'dock-divider' });
  for (const bookmark of suggested) {
    slots.push({
      kind: 'icon',
      key: `bm-${Number(bookmark.id)}`,
      bookmark,
      pinned: false,
      pinnedIndex: -1,
    });
  }
  return slots;
});

const isVertical = computed(() => dock.position === 'left' || dock.position === 'right');
const compactRow = computed(() => !isVertical.value && windowWidth.value <= 360);
const slotGap = computed(() => compactRow.value ? 3 : 6);
const dividerSize = computed(() => compactRow.value ? 11 : 21);

const effectiveBaseSize = computed(() => {
  const count = displaySlots.value.filter((slot) => slot.kind === 'icon').length;
  if (!count) return dock.iconSize;
  // 固定区和最近区之间还要给分隔线留出位置。窄屏优先收紧间距。
  const divider = displaySlots.value.length > count ? dividerSize.value : 0;
  const gaps = (displaySlots.value.length - 1) * slotGap.value;
  const available = isVertical.value ? windowHeight.value - 190 : windowWidth.value - (compactRow.value ? 40 : 72);
  const fit = Math.floor((available - gaps - divider) / count);
  return Math.min(dock.iconSize, Math.max(isVertical.value ? 30 : 24, fit));
});

const dockPositionMenuOptions = [
  { value: 'bottom', label: '底部显示' },
  { value: 'left', label: '左侧显示' },
  { value: 'right', label: '右侧显示' },
];

const pillStyle = computed(() => ({
  '--dock-base-size': `${effectiveBaseSize.value}px`,
  '--dock-gap': `${slotGap.value}px`,
  '--dock-divider-size': `${dividerSize.value}px`,
}));

// 将桌面卡片的外观 token（圆角、毛玻璃、玻璃通透度、平滑曲率）同步给 Teleport 到 body 的 Dock，
// 并按桌面「封面图标 / 卡片」比例换算出 Dock 图标与外框圆角。
const dockThemeVars = computed(() => {
  const shortSide = Math.max(1, Number(grid.metrics?.short) || 84);
  const shortInner = Math.max(1, shortSide - 2);
  const dockInner = Math.max(1, effectiveBaseSize.value - 2);
  const innerRadius = Math.max(0, theme.radius - 1) * (dockInner / shortInner);
  const iconOuterRadius = innerRadius > 0 ? innerRadius + 1 : 0;
  const pillThickness = effectiveBaseSize.value + (isVertical.value ? 20 : 22);
  return {
    ...theme.iconCardStyle,
    '--dock-icon-radius': `${iconOuterRadius.toFixed(2)}px`,
    '--dock-pill-radius': `${(theme.radius * (pillThickness / shortSide)).toFixed(2)}px`,
  };
});

const tooltipItem = computed(() => {
  const index = hoveredSlotIndex.value >= 0 ? hoveredSlotIndex.value : keyboardFocusIndex.value;
  const slot = displaySlots.value[index];
  return slot && slot.kind === 'icon' ? slot : null;
});

const tooltipPositioned = ref(false);

const dimmedKey = computed(() => (dragState.value ? dragState.value.key : ''));

const dragGhost = computed(() => {
  if (!dragState.value || !dragGhostPos.value) return null;
  const slot = displaySlots.value.find((entry) => entry.key === dragState.value.key);
  if (!slot) return null;
  const size = Math.round(effectiveBaseSize.value * 1.06);
  const shortSide = Math.max(1, Number(grid.metrics?.short) || 84);
  const ghostInnerRadius = Math.max(0, theme.radius - 1) * ((Math.max(1, size - 2)) / Math.max(1, shortSide - 2));
  return {
    bookmark: slot.bookmark,
    size,
    style: {
      left: `${dragGhostPos.value.x}px`,
      top: `${dragGhostPos.value.y - 14}px`,
      width: `${size}px`,
      height: `${size}px`,
      '--dock-icon-radius': `${(ghostInnerRadius > 0 ? ghostInnerRadius + 1 : 0).toFixed(2)}px`,
    },
  };
});

const indicatorStyle = computed(() => {
  const external = props.externalDragOver;
  const internal = Boolean(dragState.value && !dragState.value.outside);
  if (!external && !internal) return null;
  const vertical = isVertical.value;
  const targetIndex = external ? props.externalDropIndex : dragState.value.insertIndex;
  const pinnedCount = dock.pinnedItems.length;
  const row = rowRef.value;
  const prop = vertical ? 'top' : 'left';
  const make = (value) => ({ [prop]: `${Number(value).toFixed(2)}px` });
  const rowStart = row ? (vertical ? row.offsetTop : row.offsetLeft) : 14;
  if (!row || !slotEls.length || !pinnedCount) {
    return make(row ? rowStart : 14);
  }
  const k = Math.max(0, Math.min(pinnedCount, Math.round(Number(targetIndex) || 0)));
  if (k < pinnedCount) {
    const before = slotEls[k];
    if (!before) return null;
    return make(rowStart + (vertical ? before.offsetTop : before.offsetLeft) - 3 - 1.5);
  }
  const lastPinned = slotEls[pinnedCount - 1];
  if (!lastPinned) return null;
  const end = vertical
    ? lastPinned.offsetTop + lastPinned.offsetHeight
    : lastPinned.offsetLeft + lastPinned.offsetWidth;
  return make(rowStart + end + 3 - 1.5);
});

function syncDomRefs() {
  const row = rowRef.value;
  if (!row) {
    slotEls = [];
    itemEls = [];
    unitIsDivider = [];
    restCenters = [];
    restWidths = [];
    scales = [];
    shifts = [];
    lifts = [];
    visualCenters = [];
    return;
  }
  const prevScaleByIndex = new Map();
  displaySlots.value.forEach((slot, index) => {
    prevScaleByIndex.set(slot.key, scales[index] || 1);
  });
  slotEls = Array.from(row.children);
  itemEls = displaySlots.value.map((slot, index) => (slot.kind === 'icon' ? slotEls[index]?.querySelector('.dock-item') || null : null));
  unitIsDivider = displaySlots.value.map((slot) => slot.kind === 'divider');
  restCenters = slotEls.map((el) => (isVertical.value
    ? el.offsetTop + el.offsetHeight / 2
    : el.offsetLeft + el.offsetWidth / 2));
  restWidths = slotEls.map((el) => (isVertical.value ? el.offsetHeight : el.offsetWidth));
  scales = displaySlots.value.map((slot) => prevScaleByIndex.get(slot.key) ?? 1);
  shifts = new Array(slotEls.length).fill(0);
  lifts = new Array(slotEls.length).fill(0);
  visualCenters = restCenters.slice();
  lastAppliedTransforms = '';
  if (!isWaveActive()) applyVisualTransforms();
}

function clearBgInlineStyle() {
  const bg = bgRef.value;
  if (!bg) return;
  bg.style.left = '';
  bg.style.width = '';
  bg.style.top = '';
  bg.style.height = '';
  bg.style.right = '';
  bg.style.bottom = '';
}

function applyVisualTransforms() {
  const row = rowRef.value;
  if (!row || !slotEls.length) return;
  const base = effectiveBaseSize.value;
  const atRest = scales.every((s, i) => unitIsDivider[i] || (Math.abs(s - 1) < 0.0005 && Math.abs(shifts[i]) < 0.05 && Math.abs(lifts[i]) < 0.05));
  if (atRest) {
    if (lastAppliedTransforms !== 'rest') resetWaveNow();
    return;
  }
  const signature = scales.map((s, i) => `${s.toFixed(4)}:${shifts[i].toFixed(2)}:${lifts[i].toFixed(2)}`).join('|');
  if (signature === lastAppliedTransforms) return;
  lastAppliedTransforms = signature;

  const bg = bgRef.value;
  let firstIconIndex = -1;
  let lastIconIndex = -1;
  for (let i = 0; i < slotEls.length; i += 1) {
    const item = itemEls[i];
    if (unitIsDivider[i]) {
      const dividerSlot = slotEls[i]?.firstElementChild;
      if (dividerSlot) {
        const offset = isVertical.value
          ? `translate3d(0, ${shifts[i].toFixed(2)}px, 0)`
          : `translate3d(${shifts[i].toFixed(2)}px, 0, 0)`;
        dividerSlot.style.transform = shifts[i] ? offset : '';
      }
      continue;
    }
    if (firstIconIndex === -1) firstIconIndex = i;
    lastIconIndex = i;
    if (item) {
      const tx = isVertical.value ? lifts[i] : shifts[i];
      const ty = isVertical.value ? shifts[i] : lifts[i];
      item.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scales[i].toFixed(4)})`;
    }
  }

  if (bg && firstIconIndex !== -1) {
    const visualStart = visualCenters[firstIconIndex] - (restWidths[firstIconIndex] * scales[firstIconIndex]) / 2;
    const visualEnd = visualCenters[lastIconIndex] + (restWidths[lastIconIndex] * scales[lastIconIndex]) / 2;
    if (isVertical.value) {
      const padY = 12;
      const bgTop = row.offsetTop + visualStart - padY;
      const bgHeight = Math.max(base, visualEnd - visualStart) + padY * 2;
      bg.style.left = '';
      bg.style.width = '';
      bg.style.bottom = 'auto';
      bg.style.top = `${bgTop.toFixed(2)}px`;
      bg.style.height = `${bgHeight.toFixed(2)}px`;
    } else {
      const padX = 14;
      const bgLeft = row.offsetLeft + visualStart - padX;
      const bgWidth = Math.max(base, visualEnd - visualStart) + padX * 2;
      bg.style.top = '';
      bg.style.height = '';
      bg.style.bottom = '';
      bg.style.left = `${bgLeft.toFixed(2)}px`;
      bg.style.width = `${bgWidth.toFixed(2)}px`;
    }
  }
  positionTooltip();
}

function resetWaveNow() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  trackedPointerInRow = null;
  for (let i = 0; i < scales.length; i += 1) {
    scales[i] = 1;
    shifts[i] = 0;
    lifts[i] = 0;
    visualCenters[i] = restCenters[i] || 0;
  }
  for (const el of itemEls) {
    if (el) el.style.transform = '';
  }
  for (let i = 0; i < slotEls.length; i += 1) {
    if (unitIsDivider[i] && slotEls[i]?.firstElementChild) {
      slotEls[i].firstElementChild.style.transform = '';
    }
  }
  lastAppliedTransforms = 'rest';
  clearBgInlineStyle();
  positionTooltip();
}

function canMagnify() {
  return dock.magnifyEnabled
    && !reducedMotion.value
    && !props.externalDragOver
    && !dragState.value
    && !pressInfo?.started
    && pointerInside;
}

function findNearestIconIndex(xInRow) {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < slotEls.length; i += 1) {
    if (unitIsDivider[i] || !itemEls[i]) continue;
    const dist = Math.abs(visualCenters[i] - xInRow);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

function startWaveLoop() {
  if (rafId) return;
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(stepWave);
}

function isWaveActive() {
  return rafId !== 0;
}

// 整排图标以静止时的中线为锚，新增宽度对称地向两边展开。
// 指针只影响各图标的缩放宽度，不参与位移的逐点映射，因此不会随鼠标事件反向往回走，
// 也不会在滑过图标边界时切换锚点。
function layoutAroundCenter() {
  const count = slotEls.length;
  const widths = new Array(count);
  const lefts = new Array(count);
  const gaps = new Array(count);
  for (let i = 0; i < count; i += 1) {
    widths[i] = restWidths[i] * (unitIsDivider[i] ? 1 : scales[i]);
    if (i > 0) {
      const restGap = restCenters[i] - restCenters[i - 1] - (restWidths[i - 1] + restWidths[i]) / 2;
      gaps[i - 1] = Math.max(0, restGap);
    }
  }

  const restStart = restCenters[0] - restWidths[0] / 2;
  const restEnd = restCenters[count - 1] + restWidths[count - 1] / 2;
  let cursor = restStart;
  for (let i = 0; i < count; i += 1) {
    lefts[i] = cursor;
    cursor += widths[i];
    if (i + 1 < count) cursor += gaps[i];
  }
  const expandedEnd = cursor;
  const shift = ((restEnd - restStart) - (expandedEnd - restStart)) / 2;
  for (let i = 0; i < count; i += 1) {
    visualCenters[i] = lefts[i] + widths[i] / 2 + shift;
  }
}

function stepWave(now) {
  rafId = 0;
  const dt = Math.min(48, Math.max(8, now - lastFrameTime));
  lastFrameTime = now;
  const base = effectiveBaseSize.value;
  const active = canMagnify();
  const row = rowRef.value;

  if (!row || !slotEls.length) return;
  const rowRect = row.getBoundingClientRect();
  const pointerInRow = isVertical.value ? pointerClientY - rowRect.top : pointerClientX - rowRect.left;
  if (trackedPointerInRow === null) trackedPointerInRow = pointerInRow;
  trackedPointerInRow += (pointerInRow - trackedPointerInRow) * (1 - Math.exp(-dt / 28));
  const radius = base * PIN_LIMIT;
  const maxMagnify = 0.78;
  const alpha = 1 - Math.exp(-dt / 34);

  let maxDelta = 0;
  for (let i = 0; i < slotEls.length; i += 1) {
    let target = 1;
    if (active && !unitIsDivider[i] && itemEls[i]) {
      // 放大倍数只取决于指针到图标静止中心的距离，不受上一帧图标位移影响，
      // 避免“图标移动 → 距离变化 → 放大倍数变化 → 图标再移动”的反馈抖动。
      const d = Math.abs(restCenters[i] - trackedPointerInRow);
      const u = Math.min(1, d / radius);
      const bell = 0.5 + 0.5 * Math.cos(Math.PI * u);
      target = 1 + maxMagnify * bell;
    }
    scales[i] += (target - scales[i]) * alpha;
    if (Math.abs(target - scales[i]) < 0.0012) scales[i] = target;
    maxDelta = Math.max(maxDelta, Math.abs(target - scales[i]), Math.abs(scales[i] - 1));
  }

  // 放大的图标围绕静止中线对称展开；间距保持不变，图标不会互相重叠。
  shifts.fill(0);
  visualCenters = restCenters.slice();
  for (let i = 0; i < slotEls.length; i += 1) {
    const s = unitIsDivider[i] ? 1 : scales[i];
    // 底部 Dock 沿屏幕内侧（向上）轻微抬起；左右 Dock 以屏幕边缘为缩放锚点向内伸出，无需额外偏移。
    lifts[i] = isVertical.value || unitIsDivider[i] ? 0 : -(s - 1) * base * 0.08;
  }

  layoutAroundCenter();

  for (let i = 0; i < slotEls.length; i += 1) {
    shifts[i] = visualCenters[i] - restCenters[i];
  }

  applyVisualTransforms();

  if (active || maxDelta > 0.0015 || scales.some((s, i) => !unitIsDivider[i] && Math.abs(s - 1) > 0.001)) {
    startWaveLoop();
  } else {
    resetWaveNow();
  }
}

function updateHoveredFromPointer(clientX, clientY = pointerClientY) {
  const row = rowRef.value;
  if (!row || dragState.value || props.externalDragOver) {
    hoveredSlotIndex.value = -1;
    return;
  }
  const rowRect = row.getBoundingClientRect();
  const xInRow = isVertical.value ? clientY - rowRect.top : clientX - rowRect.left;
  // 优先选择指针落在其视觉范围内的图标，其次选最近的图标（让名称标签跟手切换）。
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < slotEls.length; i += 1) {
    if (unitIsDivider[i] || !itemEls[i]) continue;
    const halfW = (restWidths[i] * scales[i]) / 2;
    const center = visualCenters[i];
    const dist = Math.abs(center - xInRow);
    if (dist <= halfW && dist < bestDist) {
      best = i;
      bestDist = dist;
    }
  }
  if (best === -1) best = findNearestIconIndex(xInRow);
  hoveredSlotIndex.value = best;
  positionTooltip();
}

function positionTooltip() {
  const tip = tooltipRef.value;
  const row = rowRef.value;
  const pill = pillRef.value;
  if (!tip || !row || !pill) return;
  const index = hoveredSlotIndex.value >= 0 ? hoveredSlotIndex.value : keyboardFocusIndex.value;
  if (index < 0 || index >= slotEls.length || !slotEls[index]) return;
  const s = scales[index] || 1;

  if (isVertical.value) {
    const rowRect = row.getBoundingClientRect();
    const pillRect = pill.getBoundingClientRect();
    const slotRect = slotEls[index].getBoundingClientRect();
    const centerYLocal = (rowRect.top - pillRect.top) + (visualCenters[index] ?? restCenters[index]);
    tip.style.bottom = '';
    tip.style.top = `${centerYLocal.toFixed(2)}px`;
    if (dock.position === 'right') {
      const iconVisualLeftViewport = slotRect.right - slotRect.width * s;
      const rightLocal = pillRect.right - iconVisualLeftViewport + 10;
      tip.style.left = 'auto';
      tip.style.right = `${rightLocal.toFixed(2)}px`;
    } else {
      const iconVisualRightViewport = slotRect.left + slotRect.width * s;
      const leftLocal = iconVisualRightViewport - pillRect.left + 10;
      tip.style.right = 'auto';
      tip.style.left = `${leftLocal.toFixed(2)}px`;
    }
    tooltipPositioned.value = true;
    return;
  }

  const lift = lifts[index] || 0;
  const cx = hoveredSlotIndex.value >= 0 ? (visualCenters[index] ?? restCenters[index]) : restCenters[index];
  const pillOffsetHeight = pill.offsetHeight;
  const rowBottomOffset = pillOffsetHeight - (row.offsetTop + row.offsetHeight);
  const iconTopAboveRow = effectiveBaseSize.value * s - lift;
  tip.style.top = '';
  tip.style.right = 'auto';
  tip.style.left = `${(row.offsetLeft + cx).toFixed(2)}px`;
  tip.style.bottom = `${(rowBottomOffset + iconTopAboveRow + 8).toFixed(2)}px`;
  tooltipPositioned.value = true;
}

function onPillPointerMove(event) {
  if (event.pointerType === 'touch') return;
  const wasInside = pointerInside;
  pointerInside = true;
  if (!wasInside) trackedPointerInRow = null;
  pointerClientX = event.clientX;
  pointerClientY = event.clientY;
  keyboardFocusIndex.value = -1;
  if (!dragState.value && !props.externalDragOver) updateHoveredFromPointer(event.clientX, event.clientY);
  startWaveLoop();
}

function onPillPointerLeave() {
  pointerInside = false;
  hoveredSlotIndex.value = -1;
  if (!rafId) startWaveLoop();
}

function onItemFocus(slotIndex) {
  keyboardFocusIndex.value = slotIndex;
  tooltipPositioned.value = false;
  nextTick(() => {
    if (keyboardFocusIndex.value === slotIndex) positionTooltip();
  });
}

function onItemBlur(slotIndex) {
  if (keyboardFocusIndex.value === slotIndex) keyboardFocusIndex.value = -1;
}

function launchBookmark(slot) {
  if (!slot?.bookmark) return;
  closeContextMenu();
  dock.recordOpen(slot.bookmark);
  const key = slot.key;
  launchingKey.value = key;
  if (launchTimer) clearTimeout(launchTimer);
  launchTimer = setTimeout(() => {
    if (launchingKey.value === key) launchingKey.value = '';
  }, 660);
  openUrl(slot.bookmark.url);
}

function onItemClick(event, slot) {
  if (performance.now() < suppressClickUntil || pressInfo?.started || dragState.value) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  launchBookmark(slot);
}

/* ---------- 内部拖拽：固定区排序、拖出移除、最近网页拖入固定 ---------- */

function onItemPointerDown(event, slot) {
  if (event.button !== 0) return;
  if (contextMenu.value) closeContextMenu();
  if (pressInfo) return;
  pressInfo = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    bookmarkId: Number(slot.bookmark.id),
    fromPinned: slot.pinned,
    key: slot.key,
    started: false,
  };
  window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerCancel);
  window.addEventListener('blur', onWindowDragBlur);
  window.addEventListener('keydown', onWindowDragKeydown);
}

function removeDragListeners() {
  window.removeEventListener('pointermove', onWindowPointerMove, { passive: false });
  window.removeEventListener('pointerup', onWindowPointerUp);
  window.removeEventListener('pointercancel', onWindowPointerCancel);
  window.removeEventListener('blur', onWindowDragBlur);
  window.removeEventListener('keydown', onWindowDragKeydown);
}

function computeDropIndex(clientX, clientY = clientX) {
  const pinnedCount = dock.pinnedItems.length;
  if (!pinnedCount) return 0;
  const vertical = isVertical.value;
  const coord = Number(vertical ? clientY : clientX);
  for (let i = 0; i < pinnedCount; i += 1) {
    const el = slotEls[i];
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    const mid = vertical ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
    if (coord < mid) return i;
  }
  return pinnedCount;
}

function inDockDropZone(x, y) {
  const pill = pillRef.value;
  if (!pill || !dock.enabled) return false;
  const rect = pill.getBoundingClientRect();
  if (dock.position === 'left') {
    return x >= rect.left - 12 && x <= rect.right + 36 && y >= rect.top - 14 && y <= rect.bottom + 14;
  }
  if (dock.position === 'right') {
    return x >= rect.left - 36 && x <= rect.right + 12 && y >= rect.top - 14 && y <= rect.bottom + 14;
  }
  return (
    x >= rect.left - 12
    && x <= rect.right + 12
    && y >= rect.top - 36
    && y <= rect.bottom + 20
  );
}

function containsPoint(point) {
  if (!point || !dock.enabled) return false;
  return inDockDropZone(point.x, point.y);
}

function onWindowPointerMove(event) {
  const info = pressInfo;
  if (!info || event.pointerId !== info.pointerId) return;
  const dx = event.clientX - info.startX;
  const dy = event.clientY - info.startY;
  if (!info.started) {
    if (Math.hypot(dx, dy) < 7) return;
    info.started = true;
    suppressClickUntil = performance.now() + 200;
    pointerInside = false;
    hoveredSlotIndex.value = -1;
    keyboardFocusIndex.value = -1;
    resetWaveNow();
  }
  event.preventDefault();
  dragGhostPos.value = { x: event.clientX, y: event.clientY };

  const pill = pillRef.value;
  if (!pill) return;
  const overDock = inDockDropZone(event.clientX, event.clientY);
  const insertIndex = computeDropIndex(event.clientX, event.clientY);
  if (
    !dragState.value
    || dragState.value.outside !== !overDock
    || dragState.value.insertIndex !== insertIndex
  ) {
    dragState.value = {
      key: info.key,
      bookmarkId: info.bookmarkId,
      fromPinned: info.fromPinned,
      outside: !overDock,
      insertIndex,
    };
  }
}

function finishInternalDrag(cancelled) {
  const info = pressInfo;
  const state = dragState.value;
  pressInfo = null;
  dragState.value = null;
  dragGhostPos.value = null;
  removeDragListeners();
  if (!info?.started) return;

  suppressClickUntil = performance.now() + 180;
  if (cancelled || !state) return;

  if (!state.outside) {
    const result = dock.pinAt(info.bookmarkId, state.insertIndex);
    if (result === 'added') message.success('已固定到 Dock');
  } else if (info.fromPinned) {
    dock.unpin(info.bookmarkId);
    message.success('已从 Dock 移除');
  }
}

function onWindowPointerUp(event) {
  if (!pressInfo || event.pointerId !== pressInfo.pointerId) return;
  finishInternalDrag(false);
}

function onWindowPointerCancel(event) {
  if (!pressInfo || event.pointerId !== pressInfo.pointerId) return;
  finishInternalDrag(true);
}

function onWindowDragBlur() {
  if (pressInfo) finishInternalDrag(true);
}

function onWindowDragKeydown(event) {
  if (event.key !== 'Escape' || !pressInfo) return;
  event.preventDefault();
  event.stopPropagation();
  finishInternalDrag(true);
}

/* ---------- 右键菜单 ---------- */

function openContextMenu(event, slot) {
  if (slot && slot.kind !== 'icon') return;
  if (pressInfo?.started) return;
  const kind = slot ? 'icon' : 'dock';
  const key = slot ? slot.key : 'dock-root-menu';
  if (contextMenu.value?.key === key) {
    closeContextMenu();
    return;
  }
  contextMenu.value = { kind, key, slot: slot || null, x: event.clientX, y: event.clientY };
  tooltipPositioned.value = false;
  hoveredSlotIndex.value = -1;
  nextTick(() => positionContextMenu(event.clientX, event.clientY));
}

function positionContextMenu(anchorX, anchorY) {
  const menu = contextMenuRef.value;
  if (!menu || !contextMenu.value) return;
  const width = menu.offsetWidth || 210;
  const height = menu.offsetHeight || 180;
  let x = anchorX;
  let y = anchorY - height - 12;
  if (x + width > window.innerWidth - 10) x = window.innerWidth - width - 10;
  if (x < 10) x = 10;
  // 菜单优先向上弹出，避免超出屏幕底部；上方空间不足时放到图标上方外侧。
  if (y < 10) y = Math.min(window.innerHeight - height - 10, anchorY + 16);
  contextMenu.value = { ...contextMenu.value, x, y };
}

function closeContextMenu() {
  contextMenu.value = null;
}

function runMenuAction(action) {
  const slot = contextMenu.value?.slot;
  closeContextMenu();
  if (action === 'close') {
    dock.setEnabled(false);
    message.success('已关闭 Dock，可在设置中开启，或在书签菜单选择「固定到 Dock」');
    return;
  }
  if (action === 'settings') {
    emit('open-settings');
    return;
  }
  if (action.startsWith('position-')) {
    const next = action.slice('position-'.length);
    if (dockPositionMenuOptions.some((item) => item.value === next)) dock.setPosition(next);
    return;
  }
  if (!slot?.bookmark) return;
  const bookmark = slot.bookmark;
  if (action === 'open') {
    launchBookmark(slot);
    return;
  }
  if (action === 'edit') {
    emit('edit', bookmark);
    return;
  }
  if (action === 'pin') {
    const pinned = dock.togglePin(bookmark.id);
    message.success(pinned ? '已固定到 Dock' : '已从 Dock 移除');
    return;
  }
  if (action === 'dismiss-suggestion' || action === 'exclude-host') {
    const target = action === 'exclude-host' ? { host: new URL(bookmark.url).hostname } : { id: bookmark.id };
    stats.exclude(target).then(() => message.success('已排除，可在设置中恢复')).catch(error => message.error(error.message));
    return;
  }
  if (action === 'folder' && bookmark.group_id != null) {
    emit('open-folder', Number(bookmark.group_id));
  }
}

function onMenuKeydown(event) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  const items = Array.from(contextMenuRef.value?.querySelectorAll('button') || []);
  if (!items.length) return;
  const current = items.indexOf(document.activeElement);
  let next = 0;
  if (event.key === 'End') next = items.length - 1;
  else if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
  else if (event.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

function onDocumentPointerDown(event) {
  if (!contextMenu.value) return;
  if (contextMenuRef.value?.contains(event.target)) return;
  closeContextMenu();
}

function onDocumentKeydown(event) {
  if (event.key !== 'Escape' || !contextMenu.value) return;
  closeContextMenu();
}

function onWindowResize() {
  windowWidth.value = window.innerWidth;
  windowHeight.value = window.innerHeight;
  if (contextMenu.value) closeContextMenu();
  nextTick(() => {
    syncDomRefs();
    if (!isWaveActive()) applyVisualTransforms();
  });
}

watch(displaySlots, () => {
  closeContextMenu();
  nextTick(() => {
    const preserveHoverKey = displaySlots.value[hoveredSlotIndex.value]?.key;
    syncDomRefs();
    if (preserveHoverKey) {
      const nextIndex = displaySlots.value.findIndex((slot) => slot.key === preserveHoverKey);
      hoveredSlotIndex.value = nextIndex;
    }
    if (!rafId) applyVisualTransforms();
  });
}, { flush: 'post' });

watch(() => dock.iconSize, () => {
  nextTick(() => {
    syncDomRefs();
    if (rafId) return;
    applyVisualTransforms();
  });
});

watch(() => props.externalDragOver, (over) => {
  if (over) {
    hoveredSlotIndex.value = -1;
    resetWaveNow();
  }
});

watch(() => props.externalDropIndex, () => {
  // 触发 indicatorLeft 重新计算（依赖 slotEls 已同步）。
  if (props.externalDragOver && slotEls.length === 0) syncDomRefs();
});

watch(() => dock.enabled, (value) => {
  if (value) {
    nextTick(() => {
      syncDomRefs();
    });
  } else {
    if (pressInfo) finishInternalDrag(true);
    closeContextMenu();
    resetWaveNow();
  }
});

watch(() => dock.position, () => {
  closeContextMenu();
  pointerInside = false;
  hoveredSlotIndex.value = -1;
  keyboardFocusIndex.value = -1;
  tooltipPositioned.value = false;
  resetWaveNow();
  nextTick(() => {
    syncDomRefs();
    applyVisualTransforms();
  });
});

watch(tooltipItem, (item) => {
  if (!item) {
    tooltipPositioned.value = false;
    return;
  }
  tooltipPositioned.value = false;
  nextTick(() => {
    if (tooltipItem.value) positionTooltip();
  });
});

onMounted(() => {
  syncDomRefs();
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeydown);
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('blur', closeContextMenu);

  if (typeof ResizeObserver !== 'undefined' && rowRef.value) {
    resizeObserver = new ResizeObserver(() => {
      syncDomRefs();
      if (!rafId) applyVisualTransforms();
    });
    resizeObserver.observe(rowRef.value);
  }

  if (typeof window !== 'undefined' && window.matchMedia) {
    motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.value = motionMedia.matches;
    if (motionMedia.addEventListener) motionMedia.addEventListener('change', onMotionChange);
  }
});

function onMotionChange(event) {
  reducedMotion.value = Boolean(event.matches);
}

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  if (launchTimer) clearTimeout(launchTimer);
  removeDragListeners();
  resizeObserver?.disconnect();
  resizeObserver = null;
  document.removeEventListener('pointerdown', onDocumentPointerDown, true);
  document.removeEventListener('keydown', onDocumentKeydown);
  window.removeEventListener('resize', onWindowResize);
  window.removeEventListener('blur', closeContextMenu);
  if (motionMedia?.removeEventListener) motionMedia.removeEventListener('change', onMotionChange);
});

defineExpose({
  effectiveBaseSize,
  containsPoint,
  computeDropIndex,
});
</script>

<style scoped>
.dock-root {
  position: fixed;
  bottom: var(--dock-bottom);
  left: 50%;
  z-index: 120;
  transform: translateX(-50%);
  pointer-events: none;
  transition:
    transform 0.32s cubic-bezier(0.22, 1, 0.36, 1),
    opacity 0.24s ease,
    top 0.32s cubic-bezier(0.22, 1, 0.36, 1),
    left 0.32s cubic-bezier(0.22, 1, 0.36, 1),
    right 0.32s cubic-bezier(0.22, 1, 0.36, 1),
    bottom 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}

.dock-root.is-position-bottom {
  top: auto;
  right: auto;
  bottom: var(--dock-bottom);
  left: 50%;
  transform: translateX(-50%);
}

.dock-root.is-position-left {
  top: 50%;
  right: auto;
  bottom: auto;
  left: 12px;
  transform: translateY(-50%);
}

.dock-root.is-position-right {
  top: 50%;
  left: auto;
  bottom: auto;
  right: 12px;
  transform: translateY(-50%);
}

.dock-pill {
  position: relative;
  box-sizing: content-box;
  padding: var(--dock-padding);
  border-radius: var(--dock-pill-radius, 22px);
  pointer-events: auto;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}

.dock-bg {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 100%;
  border: 1px solid var(--border);
  border-radius: var(--dock-pill-radius, 22px);
  background: var(--widget-bg);
  box-shadow: var(--shadow-md);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  pointer-events: none;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, background-color 0.2s ease;
}

.dock-pill.is-external-over .dock-bg,
.dock-pill:not(.is-internal-drag):hover .dock-bg {
  border-color: var(--border-strong);
}

.dock-pill.is-external-over .dock-bg {
  border-color: rgba(var(--accent-rgb), 0.55);
  box-shadow:
    var(--shadow-md),
    0 0 0 4px rgba(var(--accent-rgb), 0.14);
}

.dock-row {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  gap: var(--dock-gap);
}

.dock-row.is-vertical {
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.dock-slot {
  position: relative;
  flex: 0 0 var(--dock-base-size, 52px);
  width: var(--dock-base-size, 52px);
  height: var(--dock-base-size, 52px);
}

.dock-divider-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-basis: var(--dock-divider-size);
  width: var(--dock-divider-size);
  pointer-events: none;
}

.dock-row.is-vertical .dock-divider-slot {
  width: var(--dock-base-size, 52px);
  height: var(--dock-divider-size);
}

.dock-divider-line {
  display: block;
  width: 1px;
  height: 68%;
  border-radius: 1px;
  background: var(--border-strong);
  box-shadow: none;
  will-change: transform;
}

.dock-row.is-vertical .dock-divider-line {
  width: 68%;
  height: 1px;
}

.dock-item {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  outline: none;
  transform-origin: 50% 100%;
  -webkit-tap-highlight-color: transparent;
  will-change: transform;
}

.dock-root.is-position-left .dock-item {
  transform-origin: 0% 50%;
}

.dock-root.is-position-right .dock-item {
  transform-origin: 100% 50%;
}

.dock-item-inner {
  display: block;
  width: 100%;
  height: 100%;
  transform-origin: 50% 100%;
  transition: transform 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.dock-root.is-vertical .dock-item-inner {
  transform-origin: 50% 50%;
}

.dock-item:active .dock-item-inner {
  transform: scale(0.92);
}

.dock-icon {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: var(--dock-icon-radius, 22.5%);
  background: var(--widget-bg);
  box-shadow: var(--shadow-sm);
  corner-shape: var(--ui-corner-shape);
  transition: box-shadow 0.18s ease, border-color 0.18s ease, background-color 0.2s ease;
}

.dock-icon :deep(.bookmark-glyph.glyph-is-fill) {
  border-radius: max(0px, calc(var(--dock-icon-radius, 22.5%) - 1px));
  corner-shape: var(--ui-corner-shape);
}

.dock-icon :deep(.bookmark-glyph.glyph-mode-text) {
  font-weight: 700;
}

.dock-item:hover .dock-icon,
.dock-item:focus-visible .dock-icon {
  background: var(--widget-bg-hover);
  box-shadow: var(--shadow-md);
}

.dock-item:focus-visible .dock-icon {
  box-shadow: var(--shadow-md), 0 0 0 2px rgba(var(--accent-rgb), 0.6);
}

.dock-item.is-dimmed {
  opacity: 0.3;
}

.dock-item.is-dimmed .dock-item-inner {
  transition: opacity 0.12s ease;
}

.dock-empty {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: min(390px, calc(100vw - 56px));
  height: var(--dock-base-size, 52px);
  color: var(--muted);
  font-size: 12px;
  text-align: center;
  text-wrap: balance;
  pointer-events: none;
}

.dock-root.is-vertical .dock-empty {
  width: 144px;
  height: auto;
  min-height: calc(var(--dock-base-size, 52px) * 2);
  padding: 12px 10px;
  line-height: 1.55;
}

@media (max-width: 840px) {
  .dock-root.is-vertical .dock-empty {
    width: var(--dock-base-size);
    padding-inline: 0;
  }
}

.dock-drag-ghost {
  position: fixed;
  z-index: 500;
  pointer-events: none;
  transform: translate(-50%, -50%);
}

.dock-drag-ghost .dock-icon {
  box-shadow: var(--shadow-modal);
}


@keyframes dock-launch {
  0%, 100% { transform: translateY(0); }
  28% { transform: translateY(-20px); }
  58% { transform: translateY(0); }
  80% { transform: translateY(-8px); }
}

@keyframes dock-launch-left {
  0%, 100% { transform: translateX(0); }
  28% { transform: translateX(20px); }
  58% { transform: translateX(0); }
  80% { transform: translateX(8px); }
}

@keyframes dock-launch-right {
  0%, 100% { transform: translateX(0); }
  28% { transform: translateX(-20px); }
  58% { transform: translateX(0); }
  80% { transform: translateX(-8px); }
}

.dock-item-inner.is-launching {
  animation: dock-launch 0.64s cubic-bezier(0.3, 0.65, 0.38, 1);
}

.dock-root.is-position-left .dock-item-inner.is-launching {
  animation-name: dock-launch-left;
}

.dock-root.is-position-right .dock-item-inner.is-launching {
  animation-name: dock-launch-right;
}

.dock-tooltip {
  position: absolute;
  bottom: 78px;
  left: 0;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: min(340px, 82vw);
  padding: 6px 11px;
  border: 1px solid var(--border);
  border-radius: 11px;
  color: var(--text);
  background: var(--widget-bg);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.16), 0 1px 4px rgba(0, 0, 0, 0.08);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  font-size: 12.5px;
  font-weight: 530;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
  transform: translateX(-50%);
  transform-origin: 50% 100%;
}

.dock-tooltip.is-positioned {
  transition: left 0.05s linear, bottom 0.05s linear;
}

.dock-root.is-vertical .dock-tooltip {
  bottom: auto;
  width: max-content;
  transform: translateY(-50%);
  transform-origin: 50% 50%;
}

.dock-root.is-vertical .dock-tooltip.is-positioned {
  transition: top 0.05s linear, left 0.05s linear, right 0.05s linear;
}

.dock-tooltip-name {
  overflow: hidden;
  text-overflow: ellipsis;
}

.dock-tooltip-tag {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 6px;
  color: var(--accent);
  background: rgba(var(--accent-rgb), 0.11);
  font-size: 10.5px;
  font-weight: 600;
}

.dock-fade-enter-active,
.dock-fade-leave-active {
  transition: opacity 0.13s ease;
}

.dock-fade-enter-from,
.dock-fade-leave-to {
  opacity: 0;
}

.dock-insert-indicator {
  position: absolute;
  top: 9px;
  z-index: 5;
  width: 3px;
  height: calc(var(--dock-base-size, 52px) + 1px);
  border-radius: 2px;
  background: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.18), 0 2px 8px rgba(var(--accent-rgb), 0.35);
  pointer-events: none;
  transition: left 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.dock-root.is-vertical .dock-insert-indicator {
  top: 14px;
  left: 50%;
  width: calc(var(--dock-base-size, 52px) + 1px);
  height: 3px;
  transform: translateX(-50%);
  transition: top 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
}

/* ---------- Dock 右键菜单（Teleport 到 body，非 scoped 无法覆盖本组件内类名？scoped 对 Teleport 内同样生效） ---------- */
.dock-menu {
  position: fixed;
  z-index: 300;
  width: 214px;
  max-height: min(420px, calc(100vh - 40px));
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
  transform-origin: bottom left;
}

.dock-menu-caption {
  padding: 7px 8px 4px;
  overflow: hidden;
  color: var(--faint);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dock-menu-divider {
  height: 1px;
  margin: 5px 6px;
  background: var(--border);
}

.dock-menu-item {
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

.dock-menu-item:hover,
.dock-menu-item:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.dock-menu-leading {
  flex: 0 0 auto;
  width: 16px;
  color: var(--muted);
  font-size: 14px;
}

.dock-menu-item:hover .dock-menu-leading,
.dock-menu-item:focus-visible .dock-menu-leading {
  color: var(--accent);
}

.dock-menu-item.is-checked {
  color: var(--accent);
  font-weight: 550;
}

.dock-menu-item.is-checked .dock-menu-leading {
  color: var(--accent);
}

.dock-menu-pop-enter-active,
.dock-menu-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.dock-menu-pop-enter-from,
.dock-menu-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(4px);
}

@media (prefers-reduced-motion: reduce) {
  .dock-root,
  .dock-item-inner,
  .dock-insert-indicator,
  .dock-menu-pop-enter-active,
  .dock-menu-pop-leave-active {
    transition: none !important;
  }

  .dock-item-inner.is-launching {
    animation: none;
  }
}
</style>
