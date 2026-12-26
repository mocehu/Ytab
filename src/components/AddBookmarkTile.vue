<template>
  <button
    type="button"
    class="add-tile-item"
    :class="{ 'is-editing': desktop.editMode }"
    :style="{ '--widget-index': index }"
    :aria-label="desktop.editMode ? '完成整理后即可添加书签' : '添加书签到桌面'"
    :title="desktop.editMode ? '完成整理后添加书签' : '添加书签到桌面'"
    :disabled="desktop.editMode"
    @click="handleClick"
  >
    <span class="add-tile-surface" :style="theme.iconCardStyle">
      <PlusOutlined class="add-tile-plus" />
    </span>
    <span class="add-tile-name desktop-copy">添加书签</span>
  </button>
</template>

<script setup>
import { PlusOutlined } from '@ant-design/icons-vue';
import useDesktopStore from '@/stores/modules/desktop';
import useThemeStore from '@/stores/modules/theme';

defineProps({ index: { type: Number, default: 0 } });
const emit = defineEmits(['add']);
const desktop = useDesktopStore();
const theme = useThemeStore();

function handleClick(event) {
  if (desktop.editMode) return;
  emit('add', event);
}
</script>

<style scoped>
.add-tile-item {
  position: relative;
  display: block;
  container-type: size;
  grid-column: span 1;
  grid-row: span 1;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  color: var(--text-soft);
  background: transparent;
  font-family: inherit;
  text-align: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  animation: add-in 0.26s cubic-bezier(0.25, 0.8, 0.3, 1) backwards;
  animation-delay: calc(min(var(--widget-index, 0), 8) * 24ms);
}

@keyframes add-in {
  from {
    opacity: 0;
    transform: scale(0.975);
  }
}

.add-tile-surface {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-widget);
  color: var(--muted);
  background: var(--widget-bg);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
  transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1), background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, box-shadow 0.2s ease;
}

.add-tile-plus {
  display: grid;
  place-items: center;
  width: 50cqw;
  height: 50cqw;
  border-radius: 50%;
  color: var(--accent-ink, var(--accent));
  background: color-mix(in srgb, var(--accent) 11%, transparent);
  font-size: 26cqw;
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), color 0.2s ease, background-color 0.2s ease;
}

.add-tile-name {
  position: absolute;
  top: calc(100% + clamp(3px, 5cqw, 5px));
  right: 2px;
  left: 2px;
  overflow: hidden;
  color: var(--text-soft);
  font-size: clamp(10.5px, 15.5cqw, 14px);
  font-weight: 530;
  line-height: 1.3;
  letter-spacing: -0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.16s ease;
}

.add-tile-item:hover .add-tile-surface,
.add-tile-item:focus-visible .add-tile-surface {
  border-color: rgba(var(--accent-rgb), 0.32);
  color: var(--accent);
  background: var(--widget-bg-hover);
  box-shadow: var(--shadow-md);
}

.add-tile-item:hover .add-tile-plus {
  transform: scale(1.06);
  background: color-mix(in srgb, var(--accent) 17%, transparent);
}

.add-tile-item:hover .add-tile-name,
.add-tile-item:focus-visible .add-tile-name {
  color: var(--text);
}

.add-tile-item:active .add-tile-surface {
  transform: scale(0.97);
}

.add-tile-item:focus-visible {
  outline: none;
}

.add-tile-item:focus-visible .add-tile-surface {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.add-tile-item.is-editing {
  cursor: default;
}

.add-tile-item.is-editing .add-tile-surface {
  box-shadow: none;
  opacity: 0.42;
}

@media (prefers-reduced-motion: reduce) {
  .add-tile-item {
    animation: none;
  }

  .add-tile-surface,
  .add-tile-plus {
    transition: none;
  }
}
</style>
