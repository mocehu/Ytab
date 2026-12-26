<template>
  <Teleport to="body">
    <Transition name="bookmark-menu-pop">
      <div
        v-if="open && bookmark"
        ref="menuRef"
        class="bookmark-action-menu"
        :class="`align-${align}`"
        :style="menuStyle"
        role="menu"
        :aria-label="label || `${bookmark.name} 的书签设置`"
        @click.stop
        @contextmenu.prevent.stop
        @keydown="onMenuKeydown"
      >
        <div class="menu-caption">
          <span>{{ bookmark.name }}</span>
        </div>

        <template v-if="actions">
          <button
            v-for="action in actions"
            :key="action.key"
            type="button"
            role="menuitem"
            class="menu-item"
            :disabled="action.disabled"
            @click="close(); action.run()"
          >
            <component :is="action.icon" class="menu-leading" />
            <span>{{ action.label }}</span>
          </button>
        </template>
        <template v-else>
          <button type="button" role="menuitem" class="menu-item" @click="handleEdit">
            <EditOutlined class="menu-leading" />
            <span>编辑书签</span>
          </button>

          <button
            type="button"
            role="menuitem"
            class="menu-item"
            :class="{ 'is-dock-pinned': isDockPinned }"
            @click="handleToggleDockPin"
          >
            <PushpinFilled v-if="isDockPinned" class="menu-leading" />
            <PushpinOutlined v-else class="menu-leading" />
            <span>{{ isDockPinned ? '从 Dock 移除' : '固定到 Dock' }}</span>
          </button>

          <button v-if="showMoveOut" type="button" role="menuitem" class="menu-item" @click="handleMoveOut">
            <MinusOutlined class="menu-leading" />
            <span>移回桌面</span>
          </button>

          <div class="menu-divider"></div>
          <button type="button" role="menuitem" class="menu-item is-danger" @click="handleDelete">
            <DeleteOutlined class="menu-leading" />
            <span>删除书签</span>
          </button>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { Modal, message } from 'ant-design-vue';
import {
  DeleteOutlined,
  EditOutlined,
  MinusOutlined,
  PushpinFilled,
  PushpinOutlined,
} from '@ant-design/icons-vue';
import useDataStore from '@/stores/modules/data';
import useDesktopStore from '@/stores/modules/desktop';
import useDockStore from '@/stores/modules/dock';

const props = defineProps({
  open: { type: Boolean, default: false },
  label: { type: String, default: '' },
  actions: { type: Array, default: null },
  bookmark: { type: Object, default: null },
  /** 视口坐标（通常来自鼠标位置或触发元素的矩形）。 */
  position: { type: Object, default: null },
  align: { type: String, default: 'left' },
  showMoveOut: { type: Boolean, default: false },
});
const emit = defineEmits(['update:open', 'edit', 'move-out', 'changed']);

const data = useDataStore();
const desktop = useDesktopStore();
const dock = useDockStore();

const menuRef = ref(null);
const placed = ref(null);
const isDockPinned = computed(() => (props.bookmark ? dock.isPinned(props.bookmark.id) : false));
const menuStyle = computed(() => {
  if (!placed.value) return { left: '0px', top: '0px', visibility: 'hidden' };
  return { left: `${placed.value.left}px`, top: `${placed.value.top}px` };
});

let placeToken = 0;

async function placeMenu() {
  const token = (placeToken += 1);
  if (!props.open || !props.position) return;
  placed.value = null;
  await nextTick();
  if (token !== placeToken || !props.open) return;

  const menu = menuRef.value;
  if (!menu) return;
  // 入场时的 scale 过渡会缩小 getBoundingClientRect；用布局尺寸计算，避免
  // 动画结束后菜单实际宽高恢复、却仍按缩放后的尺寸贴边而溢出一截。
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const margin = 8;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);
  placed.value = {
    left: Math.max(margin, Math.min(Number(props.position.left) || 0, maxLeft)),
    top: Math.max(margin, Math.min(Number(props.position.top) || 0, maxTop)),
  };
  await nextTick();
  if (token !== placeToken || !props.open) return;
  menuRef.value?.querySelector('[role="menuitem"]:enabled')?.focus({ preventScroll: true });
}

watch(
  () => [props.open, props.position, props.bookmark?.id],
  ([open]) => {
    if (!open) {
      placeToken += 1;
      return;
    }
    placeMenu();
  },
);

function onMenuKeydown(event) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(menuRef.value?.querySelectorAll('[role="menuitem"]:enabled') || []);
  if (!items.length) return;
  const current = items.indexOf(document.activeElement);
  let next = 0;
  if (event.key === 'End') next = items.length - 1;
  else if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
  else if (event.key === 'ArrowUp') next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

function close() {
  emit('update:open', false);
}

function handleEdit() {
  const target = props.bookmark;
  if (!target) return;
  close();
  emit('edit', target);
}

function handleToggleDockPin() {
  const bookmark = props.bookmark;
  if (!bookmark) return;
  close();
  if (!dock.enabled) {
    dock.setEnabled(true);
    if (!dock.isPinned(bookmark.id)) dock.pinAt(bookmark.id);
    message.success('已开启 Dock 并固定「' + bookmark.name + '」');
    return;
  }
  const pinned = dock.togglePin(bookmark.id);
  if (pinned) {
    message.success(`已把「${bookmark.name}」固定到 Dock`);
  } else {
    message.success(`已从 Dock 移除「${bookmark.name}」`);
  }
}

function handleMoveOut() {
  const target = props.bookmark;
  if (!target) return;
  close();
  emit('move-out', target);
}

function handleDelete() {
  const target = props.bookmark;
  if (!target) return;
  close();
  Modal.confirm({
    title: `删除「${target.name || '这个书签'}」？`,
    content: '书签会从桌面和文件夹中一起移除，此操作无法撤销。',
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      try {
        await data.deleteBookmark(target.id);
        await desktop.syncWithData();
        message.success('书签已删除');
        emit('changed', target);
      } catch (error) {
        message.error(error?.message || '删除书签失败');
      }
    },
  });
}

defineExpose({
  contains: (target) => Boolean(menuRef.value && target && menuRef.value.contains(target)),
});
</script>

<style scoped>
.bookmark-action-menu {
  position: fixed;
  z-index: 1200;
  width: 220px;
  max-height: min(420px, calc(100vh - 16px));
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

.bookmark-action-menu.align-right {
  transform-origin: top right;
}

.bookmark-menu-pop-enter-active,
.bookmark-menu-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.bookmark-menu-pop-enter-from,
.bookmark-menu-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(-3px);
}

.menu-caption {
  padding: 7px 8px 4px;
  overflow: hidden;
  color: var(--faint);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.menu-divider {
  height: 1px;
  margin: 5px 6px;
  background: var(--border);
}

.menu-item {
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
  transition: background-color 0.12s ease, color 0.12s ease;
}

.menu-item:disabled {
  color: var(--muted);
  cursor: default;
  opacity: 0.7;
}

.menu-item span {
  overflow-wrap: anywhere;
}

.menu-item:enabled:hover,
.menu-item:focus-visible {
  color: var(--text);
  background: var(--soft-fill-hover);
  outline: none;
}

.menu-item.is-danger {
  color: var(--danger);
}

.menu-item.is-danger:hover,
.menu-item.is-danger:focus-visible {
  color: var(--danger);
  background: rgba(255, 59, 48, 0.1);
}

.menu-leading {
  flex: 0 0 auto;
  width: 16px;
  color: var(--muted);
  font-size: 15px;
}

.menu-item:hover .menu-leading {
  color: currentColor;
}

@media (prefers-reduced-motion: reduce) {
  .bookmark-menu-pop-enter-active,
  .bookmark-menu-pop-leave-active {
    transition: none;
  }
}
</style>
