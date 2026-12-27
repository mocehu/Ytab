import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import useUsageStore from './usage';
import useDataStore from '@/stores/modules/data';

/** Dock 配置持久化在 settings 表中，因此会随 JSON 备份一起导出与恢复。 */
export const DOCK_SETTING_KEYS = {
  enabled: 'dock_enabled',
  suggestCount: 'dock_suggest_count',
  magnify: 'dock_magnify',
  size: 'dock_size',
  position: 'dock_position',
  pinned: 'dock_pinned',
};

export const DOCK_ICON_SIZE_MIN = 40;
export const DOCK_ICON_SIZE_MAX = 64;
export const DOCK_ICON_SIZE_DEFAULT = 52;
export const DOCK_SUGGEST_COUNT_MIN = 0;
export const DOCK_SUGGEST_COUNT_MAX = 5;
export const DOCK_SUGGEST_COUNT_DEFAULT = 5;
export const DOCK_POSITIONS = ['bottom', 'left', 'right'];

function clampSize(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DOCK_ICON_SIZE_DEFAULT;
  return Math.min(DOCK_ICON_SIZE_MAX, Math.max(DOCK_ICON_SIZE_MIN, Math.round(number)));
}

function normalizePosition(value) {
  return DOCK_POSITIONS.includes(value) ? value : 'bottom';
}

function normalizeId(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function normalizePinned(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const result = [];
  for (const item of raw) {
    const id = normalizeId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function clampSuggestCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DOCK_SUGGEST_COUNT_DEFAULT;
  return Math.min(DOCK_SUGGEST_COUNT_MAX, Math.max(DOCK_SUGGEST_COUNT_MIN, Math.round(number)));
}

export const useDockStore = defineStore('dock', () => {
  const data = useDataStore();

  const enabled = ref(true);
  const stats = useUsageStore();
  const suggestEnabled = computed(() => stats.enabled);
  const suggestCount = ref(DOCK_SUGGEST_COUNT_DEFAULT);
  const magnifyEnabled = ref(true);
  const iconSize = ref(DOCK_ICON_SIZE_DEFAULT);
  const position = ref('bottom');
  const pinnedIds = ref([]);
  const initialized = ref(false);

  let sizeTimer = null;
  let pendingSize = null;
  let pinnedWriteChain = Promise.resolve();

  // IndexedDB 结构化克隆无法处理 Vue 响应式 Proxy，写库前统一转成纯 JSON 对象。
  function toPlain(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  const byId = computed(() => new Map(data.urls.map((bookmark) => [Number(bookmark.id), bookmark])));

  const pinnedItems = computed(() => {
    const list = [];
    for (const id of pinnedIds.value) {
      const bookmark = byId.value.get(id);
      if (bookmark) list.push(bookmark);
    }
    return list;
  });

  const suggestedIds = computed(() => stats.suggestions(pinnedIds.value, suggestCount.value));

  const suggestedItems = computed(() => suggestedIds.value
    .map((id) => byId.value.get(id))
    .filter(Boolean));

  function persistValue(key, value, description = '') {
    return data.setSetting(key, toPlain(value), description).catch((error) => {
      console.error('保存 Dock 设置失败：', error);
    });
  }

  /** 固定列表立即写库但串行排队，保证连续拖放/排序的落库顺序与点击顺序一致。 */
  function persistPinned(next) {
    pinnedIds.value = next;
    const snapshot = [...next];
    pinnedWriteChain = pinnedWriteChain
      .catch(() => {})
      .then(() => data.setSetting(DOCK_SETTING_KEYS.pinned, snapshot, 'Dock 固定的书签 ID 列表'));
    pinnedWriteChain.catch((error) => console.error('保存 Dock 固定项失败：', error));
  }

  function flush() {
    const tasks = [pinnedWriteChain];
    if (sizeTimer) {
      clearTimeout(sizeTimer);
      sizeTimer = null;
      pendingSize = null;
      tasks.push(persistValue(DOCK_SETTING_KEYS.size, iconSize.value, 'Dock 图标基础尺寸'));
    }
    return Promise.all(tasks);
  }

  /** 导入或清空数据前丢弃尚未落库的防抖写入，避免旧本地状态覆盖新数据。 */
  function discardPendingWrites() {
    if (sizeTimer) {
      clearTimeout(sizeTimer);
      sizeTimer = null;
      pendingSize = null;
    }
  }

  function readBooleanSetting(key) {
    const raw = data.getSetting(key, '1');
    return raw !== false && raw !== 0 && String(raw) !== '0';
  }

  function readSettings() {
    enabled.value = readBooleanSetting(DOCK_SETTING_KEYS.enabled);
    suggestCount.value = clampSuggestCount(data.getSetting(DOCK_SETTING_KEYS.suggestCount, DOCK_SUGGEST_COUNT_DEFAULT));
    magnifyEnabled.value = readBooleanSetting(DOCK_SETTING_KEYS.magnify);
    iconSize.value = clampSize(data.getSetting(DOCK_SETTING_KEYS.size, DOCK_ICON_SIZE_DEFAULT));
    position.value = normalizePosition(data.getSetting(DOCK_SETTING_KEYS.position, 'bottom'));

    const rawPinned = data.getSetting(DOCK_SETTING_KEYS.pinned, null);
    if (rawPinned === null || rawPinned === undefined || rawPinned === '') {
      // 首次启用时预置前 3 个书签，最近打开的网页排在固定项之后。
      const seeded = data.urls.filter(item => !item.libraryOnly).slice(0, 3).map((bookmark) => Number(bookmark.id)).filter(Boolean);
      persistPinned(seeded);
    } else {
      const next = normalizePinned(rawPinned);
      const validIds = new Set(data.urls.map((bookmark) => Number(bookmark.id)));
      const filtered = next.filter((id) => validIds.has(id));
      if (filtered.join(',') !== pinnedIds.value.join(',')) {
        pinnedIds.value = filtered;
      }
      if (filtered.length !== next.length || filtered.join(',') !== normalizePinned(rawPinned).join(',')) {
        persistValue(DOCK_SETTING_KEYS.pinned, filtered, 'Dock 固定的书签 ID 列表');
      }
    }

  }

  function pruneWithUrls() {
    const validIds = new Set(data.urls.map((bookmark) => Number(bookmark.id)));
    const nextPinned = pinnedIds.value.filter((id) => validIds.has(id));
    if (nextPinned.length !== pinnedIds.value.length) persistPinned(nextPinned);

  }

  async function init() {
    if (initialized.value) return;
    readSettings();
    await stats.init();
    initialized.value = true;
  }

  function reloadFromData() {
    discardPendingWrites();
    initialized.value = true;
    readSettings();
    pruneWithUrls();
    void stats.reload();
  }

  function setEnabled(value) {
    enabled.value = Boolean(value);
    persistValue(DOCK_SETTING_KEYS.enabled, enabled.value ? '1' : '0', '是否显示 Dock 快捷栏');
  }

  function setPosition(value) {
    position.value = normalizePosition(value);
    persistValue(DOCK_SETTING_KEYS.position, position.value, 'Dock 停靠位置（bottom/left/right）');
  }

  function setSuggestCount(value) {
    suggestCount.value = clampSuggestCount(value);
    persistValue(DOCK_SETTING_KEYS.suggestCount, suggestCount.value, 'Dock 最近网页数量');
  }

  function setMagnifyEnabled(value) {
    magnifyEnabled.value = Boolean(value);
    persistValue(DOCK_SETTING_KEYS.magnify, magnifyEnabled.value ? '1' : '0', 'Dock 悬停波浪放大动效');
  }

  function setIconSize(value) {
    iconSize.value = clampSize(value);
    pendingSize = iconSize.value;
    if (sizeTimer) clearTimeout(sizeTimer);
    sizeTimer = setTimeout(() => {
      sizeTimer = null;
      const next = pendingSize;
      pendingSize = null;
      if (next !== null) persistValue(DOCK_SETTING_KEYS.size, next, 'Dock 图标基础尺寸');
    }, 180);
  }

  function isPinned(id) {
    const bookmarkId = normalizeId(id);
    return bookmarkId !== null && pinnedIds.value.includes(bookmarkId);
  }

  /**
   * 固定到 Dock。
   * @param {number|string} id 书签 ID
   * @param {number|null} [index] 目标下标（相对固定区 0..length），null 表示追加到末尾
   * @returns {'added'|'moved'|'unchanged'} 操作结果
   */
  function pinAt(id, index = null) {
    const bookmarkId = normalizeId(id);
    if (!bookmarkId || !byId.value.has(bookmarkId)) return 'unchanged';
    const currentList = pinnedIds.value;
    const existingIndex = currentList.indexOf(bookmarkId);

    if (existingIndex !== -1) {
      if (index === null || index === undefined) return 'unchanged';
      // index 语义为当前可视列表中的插入位置（移除自身之前的下标），与插入指示线一致。
      let target = Math.max(0, Math.min(currentList.length, Math.round(Number(index) || 0)));
      if (target > existingIndex) target -= 1;
      const rest = currentList.filter((item) => item !== bookmarkId);
      target = Math.max(0, Math.min(rest.length, target));
      const next = [...rest.slice(0, target), bookmarkId, ...rest.slice(target)];
      if (next.join(',') === currentList.join(',')) return 'unchanged';
      persistPinned(next);
      return 'moved';
    }

    const target = index === null || index === undefined
      ? currentList.length
      : Math.max(0, Math.min(currentList.length, Math.round(Number(index) || 0)));
    const next = [...currentList.slice(0, target), bookmarkId, ...currentList.slice(target)];
    persistPinned(next);
    return 'added';
  }

  function unpin(id) {
    const bookmarkId = normalizeId(id);
    if (!bookmarkId || !pinnedIds.value.includes(bookmarkId)) return false;
    persistPinned(pinnedIds.value.filter((item) => item !== bookmarkId));
    return true;
  }

  function togglePin(id) {
    if (isPinned(id)) {
      unpin(id);
      return false;
    }
    pinAt(id);
    return true;
  }

  function recordOpen(bookmarkOrId) {
    const id = normalizeId(bookmarkOrId?.id ?? bookmarkOrId);
    return stats.recordOpen(byId.value.get(id));
  }

  watch(() => data.settings, () => {
    if (!initialized.value) return;
    // 本地防抖中的滑块尺寸不被自身旧值回写覆盖。
    const currentSize = iconSize.value;
    readSettings();
    if (sizeTimer) iconSize.value = currentSize;
  });

  watch(() => data.urls, () => {
    if (!initialized.value) return;
    pruneWithUrls();
  });

  return {
    enabled,
    suggestEnabled,
    suggestCount,
    magnifyEnabled,
    iconSize,
    position,
    pinnedIds,
    initialized,
    pinnedItems,
    suggestedIds,
    suggestedItems,
    init,
    reloadFromData,
    flush,
    discardPendingWrites,
    setEnabled,
    setSuggestCount,
    setMagnifyEnabled,
    setIconSize,
    setPosition,
    isPinned,
    pinAt,
    unpin,
    togglePin,
    recordOpen,
  };
});

export default useDockStore;
