<template>
  <section v-if="top.enabled" class="top-sites" :class="{ 'is-collapsed': collapsed }" aria-label="常用网站" @contextmenu.stop>
    <div class="top-sites-dock">
      <div class="top-sites-dock-label">
        <AppstoreOutlined aria-hidden="true" />
        <span>常用网站</span>
        <small>{{ top.sites.length }}</small>
      </div>

      <div v-if="visible.length" class="top-sites-dock-row" :class="{ 'is-expanded': expanded }" aria-label="常用网站列表">
        <BookmarkTile
          v-for="(site, index) in visible"
          :key="site.url"
          class="top-site-dock-tile"
          :shortcut="{ name: site.title, url: site.url, icon: top.icon(site), icon_mode: 'text' }"
          :icon-size="36"
          :cover-icon="false"
          :index="index"
          :actions="actionsFor(site)"
        >
          <template #badge>
            <PushpinFilled v-if="top.isPinned(site)" class="pin-mark" aria-label="已固定" />
          </template>
        </BookmarkTile>
      </div>

      <p v-else role="status" class="top-sites-dock-message">
        {{ top.error || (top.prefs.hidden.length ? '暂无可显示的网站' : '浏览器还没有推荐网站') }}
      </p>

      <div class="top-sites-dock-actions">
        <button
          v-if="top.prefs.hidden.length"
          type="button"
          class="manage-button"
          aria-label="恢复隐藏的常用网站"
          @click="change(top.restore)"
        >
          <EyeOutlined /><span>恢复隐藏</span>
        </button>
        <button
          v-if="top.sites.length > DISPLAY_ROW_LIMIT"
          type="button"
          class="manage-button"
          :aria-expanded="expanded"
          :aria-label="expanded ? '收起更多网站' : '显示更多网站'"
          @click="toggleExpanded"
        >
          <UpOutlined v-if="expanded" /><DownOutlined v-else /><span>{{ expanded ? '收起' : '更多' }}</span>
        </button>
        <button
          type="button"
          class="manage-button"
          :aria-expanded="!collapsed"
          :aria-label="collapsed ? '显示常用网站' : '隐藏常用网站'"
          @click="collapsed = !collapsed"
        >
          <EyeOutlined v-if="collapsed" /><EyeInvisibleOutlined v-else /><span>{{ collapsed ? '显示' : '隐藏' }}</span>
        </button>
        <button type="button" class="manage-button" aria-label="刷新常用网站" @click="top.refresh">
          <ReloadOutlined /><span>刷新</span>
        </button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import {
  AppstoreOutlined, DownOutlined, EyeInvisibleOutlined, EyeOutlined, PlusOutlined,
  PushpinFilled, PushpinOutlined, ReloadOutlined, UpOutlined,
} from '@ant-design/icons-vue';
import useTopSites from '@/stores/modules/topSites';
import useDesktop from '@/stores/modules/desktop';
import useDock from '@/stores/modules/dock';
import useData from '@/stores/modules/data';
import { normalizeUrl } from '@/utils/link';
import BookmarkTile from './BookmarkTile.vue';

const top = useTopSites();
const desktop = useDesktop();
const data = useData();
const dock = useDock();
const DISPLAY_ROW_LIMIT = 11;
const expanded = ref(false);
const collapsed = ref(false);
const busy = ref(false);
const visible = computed(() => expanded.value ? top.sites : top.sites.slice(0, DISPLAY_ROW_LIMIT));
const bookmarks = computed(() => {
  const byUrl = new Map();
  for (const entry of data.urls) {
    const url = normalizeUrl(entry.url);
    if (!byUrl.has(url) || dock.isPinned(entry.id)) byUrl.set(url, entry);
  }
  return byUrl;
});
const bookmarkFor = (site) => bookmarks.value.get(site.url);
let disconnect;
onMounted(() => { disconnect = top.connect(); });
onBeforeUnmount(() => disconnect?.());
watch(() => top.enabled, () => {
  expanded.value = false;
  collapsed.value = false;
});

function toggleExpanded() {
  expanded.value = !expanded.value;
  collapsed.value = false;
}

function actionsFor(site) {
  const bookmark = bookmarkFor(site);
  const pinned = top.isPinned(site);
  const actions = [
    {
      key: 'pin', icon: pinned ? PushpinFilled : PushpinOutlined,
      label: pinned ? '取消固定' : '固定到常用网站',
      run: () => change(() => top.togglePin(site)),
    },
    {
      key: 'add', icon: PlusOutlined, disabled: busy.value || !!bookmark,
      label: bookmark ? '已收藏 · ' + desktop.locationFor(bookmark) : '添加到当前桌面',
      run: () => save(site, false),
    },
  ];
  if (dock.enabled) actions.push({
    key: 'dock', icon: AppstoreOutlined, disabled: busy.value || dock.isPinned(bookmark?.id),
    label: dockAction(site), run: () => save(site, true),
  });
  actions.push({
    key: 'hide', icon: EyeInvisibleOutlined, label: '隐藏此网站',
    run: () => change(() => top.hide(site)),
  });
  return actions;
}
function change(action) {
  try { action(); } catch (err) { message.error(err.name === 'Error' ? err.message : '无法保存常用网站偏好'); }
}
function dockAction(site) {
  const bookmark = bookmarkFor(site);
  if (!bookmark) return '添加到桌面并固定到 Dock';
  return dock.isPinned(bookmark.id) ? '已固定到 Dock' : '固定到 Dock';
}
async function save(site, pin) {
  if (busy.value) return;
  busy.value = true;
  try {
    let bookmark = bookmarkFor(site);
    if (!bookmark) {
      // 推荐网址不交给联网图标解析服务。用户可在书签编辑器中改用其他图标。
      bookmark = await data.addBookmark({ name: site.title, url: site.url, icon_mode: 'text' });
      await desktop.ensureBookmarkItem(bookmark.id);
    }
    if (pin) dock.pinAt(bookmark.id);
    message.success(pin ? '已固定到 Dock' : '已添加到当前桌面');
  } catch (err) {
    message.error(err.message || '保存书签失败');
  } finally { busy.value = false; }
}
</script>

<style scoped>
.top-sites {
  display: flex;
  justify-content: center;
  width: 100%;
  margin-bottom: calc(var(--grid-outer) + 12px);
}

.top-sites-dock {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  width: fit-content;
  max-width: 100%;
  min-height: 72px;
  padding: 8px 10px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 30px;
  background: color-mix(in srgb, var(--modal-bg) 78%, transparent);
  box-shadow: var(--shadow-sm);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  corner-shape: var(--ui-corner-shape);
}

.top-sites-dock::before {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(115deg, rgba(255, 255, 255, 0.16), transparent 42%);
  content: '';
  pointer-events: none;
}

.top-sites-dock-label,
.top-sites-dock-row,
.top-sites-dock-actions,
.top-sites-dock-message {
  position: relative;
  z-index: 1;
}

.top-sites-dock-label {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  min-width: 82px;
  padding: 0 5px;
  color: var(--text-soft);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.top-sites-dock-label :deep(.anticon) {
  color: var(--accent-ink, var(--accent));
  font-size: 15px;
}

.top-sites-dock-label small {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  color: var(--muted);
  background: var(--soft-fill);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.top-sites-dock-row {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 6px;
  max-width: min(100%, 780px);
  min-width: 0;
  padding: 2px 1px;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  scrollbar-width: thin;
}

.top-sites-dock-row :deep(.top-site-dock-tile) {
  flex: 0 0 52px;
  width: 52px;
  height: 52px;
}

.top-sites-dock-row :deep(.top-site-dock-tile .tile-surface) {
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 16px;
  background: var(--widget-bg);
  box-shadow: var(--shadow-sm);
}

.top-sites-dock-row :deep(.top-site-dock-tile .tile-link) {
  flex: 0 0 auto;
  width: 100%;
  height: 100%;
  padding: 0;
}

.top-sites-dock-row :deep(.top-site-dock-tile .tile-name) {
  display: none;
}

.top-sites-dock-row :deep(.top-site-dock-tile .tile-menu-button) {
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  font-size: 14px;
}

.top-sites-dock-row :deep(.top-site-dock-tile .bookmark-glyph) {
  border-radius: 13px;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
}

.top-sites-dock-row :deep(.top-site-dock-tile:hover .tile-surface) {
  background: var(--widget-bg-hover);
  box-shadow: var(--shadow-md);
}

.top-sites-dock-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 3px;
  margin-left: auto;
}

.top-sites-dock-actions :deep(.manage-button) {
  min-width: 30px;
  height: 30px;
  padding: 0 7px;
  gap: 4px;
  border-radius: 999px;
  font-size: 11.5px;
}

.top-sites-dock-actions :deep(.manage-button .anticon) {
  font-size: 13px;
}

.top-sites-dock-message {
  min-width: 180px;
  margin: 0;
  padding: 0 8px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
  white-space: nowrap;
}

.top-sites.is-collapsed .top-sites-dock-row,
.top-sites.is-collapsed .top-sites-dock-message {
  display: none;
}

.pin-mark {
  position: absolute;
  bottom: 4px;
  left: 4px;
  padding: 2px;
  border-radius: 50%;
  color: var(--accent);
  background: var(--surface-solid);
  box-shadow: var(--shadow-sm);
  font-size: 10px;
  pointer-events: none;
}

@media (max-width: 640px) {
  .top-sites-dock {
    gap: 5px;
    min-height: 62px;
    padding: 5px 6px;
    border-radius: 24px;
  }

  .top-sites-dock-label {
    min-width: 74px;
    gap: 4px;
    padding-inline: 3px;
    font-size: 11px;
  }

  .top-sites-dock-label small {
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    font-size: 9px;
  }

  .top-sites-dock-row {
    gap: 4px;
  }

  .top-sites-dock-row :deep(.top-site-dock-tile) {
    flex-basis: 46px;
    width: 46px;
    height: 46px;
  }

  .top-sites-dock-actions :deep(.manage-button) {
    width: 28px;
    height: 30px;
    padding: 0;
  }

  .top-sites-dock-actions :deep(.manage-button span) {
    display: none;
  }
}
</style>
