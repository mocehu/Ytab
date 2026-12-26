import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import useDataStore from '@/stores/modules/data';

/** Dock 配置持久化在 settings 表中，因此会随 JSON 备份一起导出与恢复。 */
export const DOCK_SETTING_KEYS = {
  enabled: 'dock_enabled',
  suggest: 'dock_suggest',
  suggestCount: 'dock_suggest_count',
  suggestHidden: 'dock_suggest_hidden',
  magnify: 'dock_magnify',
  size: 'dock_size',
  position: 'dock_position',
  pinned: 'dock_pinned',
  usage: 'dock_usage',
};

export const DOCK_ICON_SIZE_MIN = 40;
export const DOCK_ICON_SIZE_MAX = 64;
export const DOCK_ICON_SIZE_DEFAULT = 52;
export const DOCK_SUGGEST_COUNT_MIN = 0;
export const DOCK_SUGGEST_COUNT_MAX = 8;
export const DOCK_SUGGEST_COUNT_DEFAULT = 5;
export const DOCK_POSITIONS = ['bottom', 'left', 'right'];

// 指数时间衰减常数：3 天前的一次打开权重约为 e^-1 ≈ 0.37。
const DECAY_TAU_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_RECENT_TIMESTAMPS = 12;
const MAX_USAGE_ENTRIES = 300;
const USAGE_PERSIST_DELAY = 450;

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

function normalizeIdList(raw) {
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

function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [key, value] of Object.entries(raw)) {
    const id = normalizeId(key);
    if (!id || !value || typeof value !== 'object') continue;
    const last = Number(value.last) || 0;
    const recent = Array.isArray(value.recent)
      ? value.recent.map((ts) => Number(ts)).filter((ts) => ts > 0).slice(0, MAX_RECENT_TIMESTAMPS)
      : last > 0 ? [last] : [];
    if (!recent.length) continue;
    const count = Math.max(recent.length, Number(value.count) || 0);
    result[id] = {
      count: Math.min(Math.round(count), 100000),
      last: Math.max(last, recent[0]),
      recent,
    };
  }
  return result;
}

function computeScore(entry, now) {
  const stamps = entry.recent?.length ? entry.recent : entry.last ? [entry.last] : [];
  if (!stamps.length) return 0;
  let score = 0;
  for (const ts of stamps) {
    score += Math.exp(-Math.max(0, now - ts) / DECAY_TAU_MS);
  }
  // 长期总次数作为少量加分，让稳定高频的老站点不会完全输给一次偶然点击。
  score += Math.min(entry.count || 0, 40) * 0.05;
  return score;
}

export const useDockStore = defineStore('dock', () => {
  const data = useDataStore();

  const enabled = ref(true);
  const suggestEnabled = ref(true);
  const suggestCount = ref(DOCK_SUGGEST_COUNT_DEFAULT);
  const hiddenSuggestionIds = ref([]);
  const magnifyEnabled = ref(true);
  const iconSize = ref(DOCK_ICON_SIZE_DEFAULT);
  const position = ref('bottom');
  const pinnedIds = ref([]);
  const usage = ref({});
  const initialized = ref(false);

  let usageTimer = null;
  let sizeTimer = null;
  let pendingSize = null;
  let pinnedWriteChain = Promise.resolve();
  let lastPersistedUsageJson = '';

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

  const suggestedIds = computed(() => {
    if (!suggestEnabled.value) return [];
    const pinned = new Set(pinnedIds.value);
    const hidden = new Set(hiddenSuggestionIds.value);
    const now = Date.now();
    const ranked = [];
    for (const [key, entry] of Object.entries(usage.value)) {
      const id = normalizeId(key);
      if (!id || pinned.has(id) || hidden.has(id)) continue;
      const bookmark = byId.value.get(id);
      if (!bookmark) continue;
      const score = computeScore(entry, now);
      if (score <= 0) continue;
      ranked.push({ id, score, last: entry.last || 0 });
    }
    ranked.sort((a, b) => b.score - a.score || b.last - a.last || a.id - b.id);
    return ranked.slice(0, suggestCount.value).map((item) => item.id);
  });

  const suggestedItems = computed(() => suggestedIds.value
    .map((id) => byId.value.get(id))
    .filter(Boolean));

  function persistValue(key, value, description = '') {
    return data.setSetting(key, toPlain(value), description).catch((error) => {
      console.error('保存 Dock 设置失败：', error);
    });
  }

  function persistUsageSnapshot(description = 'Dock 书签使用频率与最近打开记录') {
    const plain = toPlain(usage.value);
    lastPersistedUsageJson = JSON.stringify(plain);
    return persistValue(DOCK_SETTING_KEYS.usage, plain, description);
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

  function scheduleUsagePersist() {
    if (usageTimer) clearTimeout(usageTimer);
    usageTimer = setTimeout(() => {
      usageTimer = null;
      persistUsageSnapshot();
    }, USAGE_PERSIST_DELAY);
  }

  function flush() {
    const tasks = [];
    if (usageTimer) {
      clearTimeout(usageTimer);
      usageTimer = null;
      tasks.push(persistUsageSnapshot());
    }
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
    if (usageTimer) {
      clearTimeout(usageTimer);
      usageTimer = null;
    }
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

  function readSettings({ forceUsage = false } = {}) {
    enabled.value = readBooleanSetting(DOCK_SETTING_KEYS.enabled);
    suggestEnabled.value = readBooleanSetting(DOCK_SETTING_KEYS.suggest);
    suggestCount.value = clampSuggestCount(data.getSetting(DOCK_SETTING_KEYS.suggestCount, DOCK_SUGGEST_COUNT_DEFAULT));
    magnifyEnabled.value = readBooleanSetting(DOCK_SETTING_KEYS.magnify);
    iconSize.value = clampSize(data.getSetting(DOCK_SETTING_KEYS.size, DOCK_ICON_SIZE_DEFAULT));
    position.value = normalizePosition(data.getSetting(DOCK_SETTING_KEYS.position, 'bottom'));

    const validIds = new Set(data.urls.map((bookmark) => Number(bookmark.id)));
    const rawHiddenSuggestions = normalizeIdList(data.getSetting(DOCK_SETTING_KEYS.suggestHidden, []));
    const nextHiddenSuggestions = rawHiddenSuggestions.filter((id) => validIds.has(id));
    hiddenSuggestionIds.value = nextHiddenSuggestions;
    if (nextHiddenSuggestions.join(',') !== rawHiddenSuggestions.join(',')) {
      persistValue(DOCK_SETTING_KEYS.suggestHidden, nextHiddenSuggestions, 'Dock 已移除的推荐书签');
    }

    const rawPinned = data.getSetting(DOCK_SETTING_KEYS.pinned, null);
    if (rawPinned === null || rawPinned === undefined || rawPinned === '') {
      // 首次启用时预置前 3 个书签，让固定区立即可用，也为右侧常用推荐留出空间。
      const seeded = data.urls.slice(0, 3).map((bookmark) => Number(bookmark.id)).filter(Boolean);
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

    if (forceUsage || !usageTimer) {
      const nextUsage = normalizeUsage(data.getSetting(DOCK_SETTING_KEYS.usage, {}));
      const nextUsageJson = JSON.stringify(nextUsage);
      const isOwnWriteEcho = !forceUsage && nextUsageJson === lastPersistedUsageJson;
      if (!isOwnWriteEcho && nextUsageJson !== JSON.stringify(usage.value)) {
        usage.value = nextUsage;
      }
    }
  }

  function pruneWithUrls() {
    const validIds = new Set(data.urls.map((bookmark) => Number(bookmark.id)));
    const nextPinned = pinnedIds.value.filter((id) => validIds.has(id));
    if (nextPinned.length !== pinnedIds.value.length) persistPinned(nextPinned);

    const nextHiddenSuggestions = hiddenSuggestionIds.value.filter((id) => validIds.has(id));
    if (nextHiddenSuggestions.length !== hiddenSuggestionIds.value.length) {
      hiddenSuggestionIds.value = nextHiddenSuggestions;
      persistValue(DOCK_SETTING_KEYS.suggestHidden, nextHiddenSuggestions, 'Dock 已移除的推荐书签');
    }

    const nextUsage = {};
    let removed = false;
    for (const [key, entry] of Object.entries(usage.value)) {
      if (validIds.has(Number(key))) nextUsage[key] = entry;
      else removed = true;
    }
    if (removed) {
      usage.value = nextUsage;
      scheduleUsagePersist();
    }
  }

  async function init() {
    if (initialized.value) return;
    readSettings({ forceUsage: true });
    initialized.value = true;
  }

  function reloadFromData() {
    discardPendingWrites();
    initialized.value = true;
    readSettings({ forceUsage: true });
    pruneWithUrls();
  }

  function setEnabled(value) {
    enabled.value = Boolean(value);
    persistValue(DOCK_SETTING_KEYS.enabled, enabled.value ? '1' : '0', '是否显示 Dock 快捷栏');
  }

  function setPosition(value) {
    position.value = normalizePosition(value);
    persistValue(DOCK_SETTING_KEYS.position, position.value, 'Dock 停靠位置（bottom/left/right）');
  }

  function setSuggestEnabled(value) {
    suggestEnabled.value = Boolean(value);
    persistValue(DOCK_SETTING_KEYS.suggest, suggestEnabled.value ? '1' : '0', 'Dock 自动推荐最近常用书签');
  }

  function setSuggestCount(value) {
    suggestCount.value = clampSuggestCount(value);
    persistValue(DOCK_SETTING_KEYS.suggestCount, suggestCount.value, 'Dock 常用推荐数量');
  }

  function dismissSuggestion(id) {
    const bookmarkId = normalizeId(id);
    if (!bookmarkId || hiddenSuggestionIds.value.includes(bookmarkId)) return false;
    hiddenSuggestionIds.value = [...hiddenSuggestionIds.value, bookmarkId];
    persistValue(DOCK_SETTING_KEYS.suggestHidden, hiddenSuggestionIds.value, 'Dock 已移除的推荐书签');
    return true;
  }

  function restoreSuggestion(id) {
    const bookmarkId = normalizeId(id);
    if (!bookmarkId || !hiddenSuggestionIds.value.includes(bookmarkId)) return false;
    hiddenSuggestionIds.value = hiddenSuggestionIds.value.filter((item) => item !== bookmarkId);
    persistValue(DOCK_SETTING_KEYS.suggestHidden, hiddenSuggestionIds.value, 'Dock 已移除的推荐书签');
    return true;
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

  /** 记录一次书签打开（用于推荐），支持传入书签对象或 ID。 */
  function recordOpen(bookmarkOrId) {
    const id = normalizeId(typeof bookmarkOrId === 'object' && bookmarkOrId !== null ? bookmarkOrId.id : bookmarkOrId);
    if (!id || !byId.value.has(id)) return;
    restoreSuggestion(id);
    const now = Date.now();
    const prev = usage.value[id] || { count: 0, last: 0, recent: [] };
    const recent = [now, ...(prev.recent || [])].slice(0, MAX_RECENT_TIMESTAMPS);
    const next = { ...usage.value, [id]: { count: (prev.count || 0) + 1, last: now, recent } };

    // 防止极端长期使用下对象无限膨胀：超限时淘汰最久未打开的条目。
    const keys = Object.keys(next);
    if (keys.length > MAX_USAGE_ENTRIES) {
      keys
        .map((key) => ({ key, last: next[key]?.last || 0 }))
        .sort((a, b) => a.last - b.last)
        .slice(0, keys.length - MAX_USAGE_ENTRIES)
        .forEach((entry) => delete next[entry.key]);
    }
    usage.value = next;
    scheduleUsagePersist();
  }

  function clearUsage() {
    if (usageTimer) {
      clearTimeout(usageTimer);
      usageTimer = null;
    }
    usage.value = {};
    hiddenSuggestionIds.value = [];
    persistValue(DOCK_SETTING_KEYS.suggestHidden, [], '清空 Dock 推荐排除记录');
    persistUsageSnapshot();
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
    hiddenSuggestionIds,
    magnifyEnabled,
    iconSize,
    position,
    pinnedIds,
    usage,
    initialized,
    pinnedItems,
    suggestedIds,
    suggestedItems,
    init,
    reloadFromData,
    flush,
    discardPendingWrites,
    setEnabled,
    setSuggestEnabled,
    setSuggestCount,
    dismissSuggestion,
    restoreSuggestion,
    setMagnifyEnabled,
    setIconSize,
    setPosition,
    isPinned,
    pinAt,
    unpin,
    togglePin,
    recordOpen,
    clearUsage,
  };
});

export default useDockStore;
