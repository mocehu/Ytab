import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { message } from 'ant-design-vue';
import useDataStore from './data';
import db, { STORES } from '@/utils/db';
import { latestVisit, recommendedIds, USAGE_KEY, usageReason } from '@/utils/usage';
import { changeUsage, usageDefaults } from '@/utils/usageStorage';

const historyRequest = { permissions: ['history'] };

export const useUsageStore = defineStore('usage', () => {
  const data = useDataStore();
  const state = shallowRef(usageDefaults());
  const historyEntries = shallowRef({});
  const historyBusy = ref(false);
  const historyError = ref('');
  const api = globalThis.chrome;
  const canUseHistory = Boolean(api?.runtime?.getManifest?.().optional_permissions?.includes('history'));
  const privateWindow = Boolean(api?.extension?.inIncognitoContext);
  const channel = !privateWindow && typeof window !== 'undefined' && window.BroadcastChannel
    ? new BroadcastChannel('ytab-usage') : null;
  let historyRun = 0;
  let refreshRun = 0;
  const mode = computed(() => state.value.mode);
  const entries = computed(() => mode.value === 'history' ? historyEntries.value : state.value.entries);
  const excluded = computed(() => state.value.excluded);
  const hosts = computed(() => state.value.hosts);
  const enabled = computed(() => mode.value !== 'off' && !privateWindow);
  const historyAllowed = () => canUseHistory && api.permissions.contains(historyRequest);

  function reason(id) {
    return usageReason(entries.value[id]);
  }

  function suggestions(pinned, limit) {
    if (!enabled.value) return [];
    return recommendedIds(data.urls, entries.value, pinned, excluded.value, hosts.value, limit);
  }

  async function refreshHistory() {
    if (mode.value !== 'history' || privateWindow) return;
    const run = ++historyRun;
    historyBusy.value = true;
    historyError.value = '';
    try {
      if (!await historyAllowed()) {
        if (run === historyRun) await change('mode', 'off');
        return;
      }
      const used = new Set(data.urls.filter(item => excluded.value.includes(item.id)).map(item => item.url));
      const queue = data.urls.filter(item => {
        if (used.has(item.url) || hosts.value.includes(new URL(item.url).hostname)) return false;
        used.add(item.url);
        return true;
      });
      const result = {};
      async function worker() {
        while (queue.length && run === historyRun) {
          const { url, id } = queue.pop();
          const visits = await api.history.getVisits({ url });
          const since = Math.max(state.value.clearedAt, state.value.since[id] || 0);
          const entry = latestVisit(visits, Date.now(), since);
          if (entry) result[id] = entry;
        }
      }
      await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
      if (run === historyRun) historyEntries.value = result;
    } catch {
      if (run === historyRun) {
        historyEntries.value = {};
        historyError.value = '浏览器历史读取失败，请检查权限后重试';
      }
    } finally {
      if (run === historyRun) historyBusy.value = false;
    }
  }

  function apply(next, reset) {
    const old = state.value;
    state.value = privateWindow ? usageDefaults() : (next || usageDefaults());
    if (reset || mode.value !== old.mode || state.value.clearedAt !== old.clearedAt) {
      historyRun++;
      historyBusy.value = false;
      historyError.value = '';
      historyEntries.value = {};
      if (mode.value === 'history') void refreshHistory();
    }
  }

  async function refresh(reset = false) {
    const run = ++refreshRun;
    const record = await db.getByKey(STORES.SETTINGS, USAGE_KEY);
    if (run === refreshRun) apply(record?.value, reset);
  }

  async function change(action, arg) {
    try {
      const next = await changeUsage(action, arg);
      if (!next) return;
      const reset = action === 'mode' || action === 'clear' || mode.value === 'history';
      channel?.postMessage({ reset });
      await refresh(reset);
    } catch (error) {
      if (action === 'open') return;
      throw error;
    }
  }

  async function setMode(value) {
    if (privateWindow || value === mode.value) return;
    if (value === 'history') {
      if (!canUseHistory || !await api.permissions.request(historyRequest)) {
        throw new Error('未授权读取历史，原有设置保持不变');
      }
    }
    const revoke = mode.value === 'history' && value !== 'history';
    try {
      await change('mode', value);
    } catch (error) {
      if (value === 'history') await api.permissions.remove(historyRequest);
      throw error;
    }
    if (revoke && await historyAllowed()) await api.permissions.remove(historyRequest);
  }

  function recordOpen(bookmark) {
    if (!enabled.value || mode.value !== 'app' || !bookmark) return;
    const { id, url } = bookmark;
    const copies = data.urls.filter(item => item.id !== id && item.url === url).map(item => item.id);
    return change('open', { id, url, copies });
  }

  function onRemoved(event) {
    if (mode.value !== 'history' || !event.permissions?.includes('history')) return;
    historyRun++;
    historyEntries.value = {};
    void change('mode', 'off').catch(error => message.error(error.message));
  }

  function onDeleted() {
    if (mode.value !== 'history') return;
    historyEntries.value = {};
    void refreshHistory();
  }

  if (channel) channel.onmessage = event => { void refresh(event.data?.reset); };
  if (canUseHistory) api.permissions.onRemoved.addListener(onRemoved);
  // 动态授权后 history 命名空间才可用。
  let historyEvent;
  watch(mode, current => {
    historyEvent?.removeListener(onDeleted);
    historyEvent = canUseHistory && current === 'history' ? api.history?.onVisitRemoved : null;
    historyEvent?.addListener(onDeleted);
  });
  watch(() => data.urls, (items, before) => {
    if (!enabled.value) return;
    const urls = new Map(items.map(item => [item.id, item.url]));
    const removed = before.filter(item => urls.get(item.id) !== item.url);
    if (!removed.length) return;
    const kept = { ...entries.value };
    removed.forEach(item => delete kept[item.id]);
    if (mode.value === 'history') historyEntries.value = kept;
    else state.value = { ...state.value, entries: kept };
    void refresh();
  });
  onScopeDispose(() => {
    historyRun++;
    channel?.close();
    if (canUseHistory) api.permissions.onRemoved.removeListener(onRemoved);
    historyEvent?.removeListener(onDeleted);
  });

  async function init() {
    if (privateWindow) return;
    await changeUsage('prune');
    await refresh(true);
  }

  return {
    init, mode, enabled, entries, excluded, hosts, privateWindow, canUseHistory,
    historyBusy, historyError, refreshHistory, reason, suggestions, setMode, recordOpen,
    exclude: arg => change('exclude', arg),
    restore: arg => change('restore', arg),
    clear: () => change('clear'),
    async reload() {
      const previous = mode.value;
      channel?.postMessage({ reset: true });
      await refresh(true);
      if (previous === 'history' && mode.value !== 'history' && await historyAllowed()) {
        await api.permissions.remove(historyRequest);
      }
    },
  };
});

export default useUsageStore;
