import { shallowReactive } from 'vue';
import { isPublicSite, normalizeUrl } from '@/utils/link';

const memory = new Map();
const failures = new Map();
const iconHints = shallowReactive(new Map());
const PROBE_TIMEOUT = 2400;
const FAILURE_TTL = 5 * 60 * 1000;
const ICON_MEMORY_LIMIT = 400;
const ICON_STORAGE_KEY = 'ytab_icon_cache_v1';
const ICON_STORAGE_TTL = 7 * 24 * 60 * 60 * 1000;
const CACHED_ICON_HOSTS = /^https:\/\/(?:a\.favicon\.im|icon\.horse|icons\.duckduckgo\.com|www\.google\.com|t\d+\.gstatic\.com)\//i;

function makeIconCacheKey(rawUrl, saved) {
  const href = normalizeUrl(rawUrl);
  if (!href) return '';
  const site = new URL(href);
  return site.origin + '|' + siteIconHint(href, saved);
}

function readPersistedIcon(key) {
  if (!key || typeof localStorage === 'undefined') return '';
  try {
    const raw = JSON.parse(localStorage.getItem(ICON_STORAGE_KEY) || '{}');
    const record = raw?.[key];
    if (!record?.src || Number(record.expiresAt) <= Date.now()) return '';
    return String(record.src);
  } catch {
    return '';
  }
}

function persistIcon(key, src) {
  if (!key || !src || typeof localStorage === 'undefined') return;
  try {
    const raw = JSON.parse(localStorage.getItem(ICON_STORAGE_KEY) || '{}');
    raw[key] = { src, expiresAt: Date.now() + ICON_STORAGE_TTL };
    const entries = Object.entries(raw).slice(-ICON_MEMORY_LIMIT);
    localStorage.setItem(ICON_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // 隐私模式或存储空间不足时继续使用内存缓存。
  }
}

function removePersistedIcon(key) {
  if (!key || typeof localStorage === 'undefined') return;
  try {
    const raw = JSON.parse(localStorage.getItem(ICON_STORAGE_KEY) || '{}');
    if (!Object.prototype.hasOwnProperty.call(raw, key)) return;
    delete raw[key];
    localStorage.setItem(ICON_STORAGE_KEY, JSON.stringify(raw));
  } catch {
    // 忽略不可用的本地存储。
  }
}

function rememberMemoryIcon(key, value) {
  memory.delete(key);
  memory.set(key, value);
  while (memory.size > ICON_MEMORY_LIMIT) memory.delete(memory.keys().next().value);
}

function readMemoryIcon(key) {
  const value = memory.get(key);
  if (!value) return null;
  memory.delete(key);
  memory.set(key, value);
  return value;
}

function evictFailedIcon(src) {
  if (!CACHED_ICON_HOSTS.test(src) || typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  navigator.serviceWorker.ready
    .then((registration) => registration.active?.postMessage({ type: 'YTAB_ICON_CACHE_EVICT', url: src }))
    .catch(() => {});
}

export function rememberSiteIcon(page, icon, base = page) {
  if (!icon || typeof icon !== 'string') return;
  try {
    const site = new URL(page);
    const image = new URL(icon, base);
    if (image.protocol !== 'https:' || !isPublicSite(image)) return;
    iconHints.set(site.origin + site.pathname, image.href);
  } catch {
    return;
  }
}

export function siteIconHint(rawUrl, saved = '') {
  const href = normalizeUrl(rawUrl);
  if (!href) return '';
  const site = new URL(href);
  return iconHints.get(site.origin + site.pathname) || sameSiteIcon(site, saved);
}

export function sameSiteIcon(site, candidate) {
  if (!candidate || typeof candidate !== 'string' || candidate.length > 2048) return '';
  const normalized = normalizeUrl(candidate);
  if (!normalized) return '';
  const icon = new URL(normalized);
  return icon.origin === site.origin && isPublicSite(icon) && !icon.search ? icon.href : '';
}

function probe(src) {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('no image support'));
      return;
    }
    const image = new Image();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (ok) resolve(src);
      else {
        // 不透明响应不能区分成功与 404；页面加载失败时让 Service Worker 撤销刚写入的条目。
        evictFailedIcon(src);
        reject(new Error('favicon unavailable'));
      }
    };
    const timer = setTimeout(() => finish(false), PROBE_TIMEOUT);
    image.referrerPolicy = 'no-referrer';
    image.onload = () => finish(image.naturalWidth >= 12 && image.naturalHeight >= 12);
    image.onerror = () => finish(false);
    image.src = src;
  });
}

/** 返回一个 Promise<string>：可用的图像 URL；全部失败时为空字符串。 */
export function resolveSiteIcon(rawUrl, saved) {
  const href = normalizeUrl(rawUrl);
  if (!href) return Promise.resolve('');
  const site = new URL(href);
  const hint = siteIconHint(href, saved);
  const key = site.origin + '|' + hint;
  const memoryValue = readMemoryIcon(key);
  if (memoryValue) return memoryValue;
  const persisted = readPersistedIcon(key);
  if (persisted) {
    const result = Promise.resolve(persisted);
    rememberMemoryIcon(key, result);
    return result;
  }
  if ((failures.get(key) || 0) > Date.now()) return Promise.resolve('');
  failures.delete(key);
  const host = encodeURIComponent(site.hostname);
  const groups = [];
  if (isPublicSite(site)) {
    // a.favicon.im 是首选来源：大尺寸优先，并要求找不到时返回 404，避免把占位图当成图标缓存。
    groups.push([`https://a.favicon.im/${host}?larger=true&throw-error-on-404=true`]);
  }
  if (hint) groups.push([hint]);
  groups.push([site.origin + '/apple-touch-icon.png', site.origin + '/favicon.ico']);
  if (isPublicSite(site)) {
    groups.push(['https://icon.horse/icon/' + host]);
    groups.push(['https://icons.duckduckgo.com/ip3/' + site.hostname + '.ico']);
    groups.push(['https://www.google.com/s2/favicons?domain=' + host + '&sz=128']);
  }
  const pending = (async () => {
    for (const group of groups) {
      const found = await Promise.any(group.map(probe)).catch(() => '');
      if (found) {
        persistIcon(key, found);
        return found;
      }
    }
    memory.delete(key);
    // 失败的请求只做短暂负缓存；稍后网络恢复或站点上线后仍可重试。
    failures.set(key, Date.now() + FAILURE_TTL);
    return '';
  })();
  rememberMemoryIcon(key, pending);
  return pending;
}

/** 页面确认图标失效时，同时删除内存与持久化记录，下一次才会重新探测。 */
export function forgetSiteIcon(rawUrl, saved) {
  const key = makeIconCacheKey(rawUrl, saved);
  if (!key) return;
  memory.delete(key);
  failures.delete(key);
  removePersistedIcon(key);
}

export function clearSiteIconMemory() {
  memory.clear();
  failures.clear();
  iconHints.clear();
}
