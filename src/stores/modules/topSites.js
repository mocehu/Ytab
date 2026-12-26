import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { cleanSites, rankSites, readSitePrefs, TOP_SITE_LIMIT } from '@/utils/topSites';

// 与当前浏览器配置绑定，不放进会导出到 JSON 的书签设置。
const KEY = 'ytab_browser_top_sites_v1';
const access = { permissions: ['topSites', 'favicon'] };

export default defineStore('topSites', () => {
  const browser = globalThis.chrome;
  const available = Boolean(browser?.runtime?.id && browser.permissions?.request);
  const prefs = ref(readSitePrefs(null));
  const results = ref([]);
  const verified = ref(false);
  const enabled = computed(() => available && prefs.value.enabled);
  const sites = computed(() => enabled.value && verified.value
    ? rankSites(results.value, prefs.value.pinned, prefs.value.hidden) : []);
  const busy = ref(false);
  const error = ref('');
  let revision = 0;

  function load() {
    if (!available) return;
    try { prefs.value = readSitePrefs(localStorage.getItem(KEY)); }
    catch { error.value = '无法读取常用网站设置'; }
  }

  function save(change) {
    const next = { ...prefs.value, ...change };
    localStorage.setItem(KEY, JSON.stringify(next));
    prefs.value = next;
  }

  function disable(clear = false) {
    // 先停止显示和读取，即使本地存储不可写也要继续撤权。
    verified.value = false;
    results.value = [];
    if (clear) prefs.value = readSitePrefs(null);
    else prefs.value.enabled = false;
    try {
      if (clear) localStorage.removeItem(KEY);
      else save({ enabled: false });
    } catch {
      error.value = clear ? '无法清除常用网站偏好' : '无法保存常用网站设置';
    }
  }

  async function revoke() {
    try {
      if (await browser.permissions.remove(access)) return;
      // 若原本就没有权限，无需提示用户处理。
      const { permissions } = await browser.permissions.getAll();
      if (!access.permissions.some((name) => permissions.includes(name))) return;
    } catch {
      // 撤销失败时保留关闭状态，提示用户检查浏览器权限。
    }
    error.value = '常用网站已关闭，请在扩展设置中检查剩余权限';
  }

  async function refresh() {
    if (!enabled.value || busy.value) return;
    const current = ++revision;
    try {
      const allowed = await browser.permissions.contains(access);
      if (current !== revision) return;
      verified.value = allowed;
      if (!allowed) {
        error.value = '权限已撤销，重新开启即可授权';
        disable();
        return;
      }
      if (!browser.topSites?.get) {
        error.value = '授权后请重新打开新标签页，以加载浏览器推荐';
        return;
      }
      const list = await browser.topSites.get();
      if (current !== revision) return;
      results.value = cleanSites(list);
      error.value = '';
    } catch {
      if (current === revision) {
        results.value = [];
        error.value = '暂时无法读取常用网站，请稍后重试';
      }
    }
  }

  async function toggle(value) {
    if (busy.value || !available) return;
    busy.value = true;
    error.value = '';
    const current = ++revision;
    try {
      if (!value) {
        disable();
        await revoke();
        return;
      }
      // request 必须直接由开关的用户操作触发。
      const granted = await browser.permissions.request(access);
      if (current !== revision) {
        // 授权期间可能已清空数据，或者在另一个标签页关闭了开关。
        if (granted && !enabled.value) await revoke();
      } else if (!granted) {
        error.value = '未授权，常用网站保持关闭';
      } else {
        try { save({ enabled: true }); }
        catch {
          error.value = '无法保存常用网站设置';
          await revoke();
        }
      }
    } catch {
      if (current === revision) error.value = '无法开启常用网站，请检查扩展权限';
    } finally {
      busy.value = false;
    }
    if (enabled.value) await refresh();
  }

  function isPinned(site) {
    return prefs.value.pinned.some((entry) => entry.url === site.url);
  }
  function togglePin(site) {
    const pinned = prefs.value.pinned;
    if (isPinned(site)) save({ pinned: pinned.filter((entry) => entry.url !== site.url) });
    else {
      if (pinned.length >= TOP_SITE_LIMIT) throw new Error('最多固定 8 个网站，请先取消一个固定项');
      save({ pinned: [...pinned, site] });
    }
  }
  function hide(site) {
    save({
      pinned: prefs.value.pinned.filter((entry) => entry.url !== site.url),
      hidden: [...new Set([...prefs.value.hidden, site.url])],
    });
  }
  function restore() { save({ hidden: [] }); }
  function clearChoices() { save({ pinned: [], hidden: [] }); }
  async function reset() {
    if (!available) return;
    revision++;
    error.value = '';
    disable(true);
    await revoke();
  }
  function icon(site) {
    const url = new URL(browser.runtime.getURL('/_favicon/'));
    url.searchParams.set('pageUrl', site.url);
    url.searchParams.set('size', '128');
    return url.href;
  }
  function connect() {
    if (!available) return;
    function sync(event) {
      if (event.key !== null && event.key !== KEY) return;
      revision++;
      load();
      if (!enabled.value) {
        results.value = [];
        verified.value = false;
      }
      else refresh();
    }
    function revoked(change) {
      if (change.permissions?.some((name) => access.permissions.includes(name))) refresh();
    }
    load();
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', sync);
    browser.permissions.onRemoved?.addListener(revoked);
    return () => {
      revision++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', sync);
      browser.permissions.onRemoved?.removeListener(revoked);
    };
  }
  return { available, enabled, busy, error, prefs, sites, connect, refresh, toggle, isPinned, togglePin, hide, restore, clearChoices, reset, icon };
});
