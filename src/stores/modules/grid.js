import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import useDataStore from '@/stores/modules/data';
import {
  DEFAULT_GRID_TOKENS,
  GRID_STORAGE_KEY,
  applyGridTokens,
  deriveGridMetrics,
  normalizeGridTokens,
} from '@/utils/gridHelper';

function readCachedTokens() {
  try {
    return JSON.parse(localStorage.getItem(GRID_STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

export const useGridStore = defineStore('grid', () => {
  const data = useDataStore();
  const tokens = ref(normalizeGridTokens(readCachedTokens() || DEFAULT_GRID_TOKENS));
  const metrics = computed(() => deriveGridMetrics(tokens.value));
  let initialized = false;
  let saveTimer = null;

  function cache() {
    try {
      localStorage.setItem(GRID_STORAGE_KEY, JSON.stringify(tokens.value));
    } catch {
      // 本地存储被禁用时仍然可以在本次会话内使用。
    }
  }

  function apply() {
    applyGridTokens(tokens.value);
  }

  async function init() {
    if (initialized) return;
    initialized = true;
    const saved = data.getSetting('grid_tokens', null);
    if (saved && typeof saved === 'object') tokens.value = normalizeGridTokens(saved);
    apply();
    cache();
  }

  function schedulePersist() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      data.setSetting('grid_tokens', { ...tokens.value }, '网格尺寸').catch((error) => {
        console.error('保存网格尺寸失败：', error);
      });
    }, 180);
  }

  function setTokens(next) {
    tokens.value = normalizeGridTokens(next);
    apply();
    cache();
    schedulePersist();
  }

  function setToken(key, value) {
    setTokens({ ...tokens.value, [key]: value });
  }

  function reset() {
    tokens.value = normalizeGridTokens(DEFAULT_GRID_TOKENS);
    apply();
    cache();
    schedulePersist();
  }

  async function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      await data.setSetting('grid_tokens', { ...tokens.value }, '网格尺寸');
    }
  }

  /** 导入备份或清空数据后，重新采用最新 settings。 */
  function reloadFromData() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const saved = data.getSetting('grid_tokens', null);
    tokens.value = normalizeGridTokens(saved && typeof saved === 'object' ? saved : DEFAULT_GRID_TOKENS);
    apply();
    cache();
  }

  return { tokens, metrics, init, setToken, setTokens, reset, flush, reloadFromData };
});

export default useGridStore;
