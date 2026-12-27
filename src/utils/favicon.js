import { shallowReactive } from 'vue';
import { isPublicSite, normalizeUrl } from '@/utils/link';
import { clearIconImages, iconThumbnail, readIconImage, saveIconImage } from '@/utils/iconCache';
import { extensionBuild as extension, libraryUrl, loadLibraryIcon } from './iconLibrary.js';
import { createIconPool } from './iconPool.js';
import { normalizeAppStoreIcon, normalizeIconSource } from './link.js';

const pool = createIconPool();
const failures = new Map();
const iconHints = shallowReactive(new Map());
const PROBE_TIMEOUT = 2400;
const FAILURE_TTL = 5 * 60 * 1000;
const ICON_STORAGE_LIMIT = 400;
const ICON_STORAGE_KEY = 'ytab_icon_cache_v1';
const ICON_STORAGE_TTL = 7 * 24 * 60 * 60 * 1000;
let lastIconJson;
let lastIconRecords;
const CACHED_ICON_HOSTS = /^https:\/\/(?:a\.favicon\.im|icon\.horse|icons\.duckduckgo\.com|www\.google\.com|t\d+\.gstatic\.com)\//i;

function makeIconCacheKey(rawUrl, saved, source = 'auto') {
  const href = normalizeUrl(rawUrl);
  if (!href) return '';
  const site = new URL(href);
  const selected = normalizeIconSource(source);
  const hint = selected === 'apple-app-store' ? normalizeAppStoreIcon(saved) : siteIconHint(href, saved);
  return site.origin + '|' + selected + '|' + hint;
}

function readPersistedIcon(key) {
  if (!key || typeof localStorage === 'undefined') return '';
  try {
    const json = localStorage.getItem(ICON_STORAGE_KEY) || '{}';
    // 首屏可能同时绘制几百个图标。只在记录发生变化时重新解析。
    if (json !== lastIconJson) {
      lastIconRecords = JSON.parse(json);
      lastIconJson = json;
    }
    const record = lastIconRecords?.[key];
    if (!record?.src || !(Number(record.expiresAt) > Date.now())) return '';
    return record;
  } catch {
    return '';
  }
}

function persistIcon(key, src, expiresAt, direct) {
  if (!key || !src || typeof localStorage === 'undefined') return;
  try {
    const raw = JSON.parse(localStorage.getItem(ICON_STORAGE_KEY) || '{}');
    raw[key] = { src, expiresAt, direct };
    const entries = Object.entries(raw).slice(-ICON_STORAGE_LIMIT);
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

function remember(map, key, value) {
  map.delete(key);
  map.set(key, value);
  if (map.size > ICON_STORAGE_LIMIT) map.delete(map.keys().next().value);
}

function evictFailedIcon(src) {
  if (extension || !CACHED_ICON_HOSTS.test(src) || typeof navigator === 'undefined' || !navigator.serviceWorker) return;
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
    remember(iconHints, site.origin + site.pathname, image.href);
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

function probe(src, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted || typeof Image === 'undefined') {
      reject(new Error('no image support'));
      return;
    }
    const image = new Image();
    let settled = false;
    const cancel = () => finish(false);
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      image.onload = null;
      image.onerror = null;
      if (ok) resolve({ src, image });
      else if (signal.aborted) {
        image.removeAttribute('src');
        reject(signal.reason);
      } else {
        image.removeAttribute('src');
        // 不透明响应不能区分成功与 404；页面加载失败时让 Service Worker 撤销刚写入的条目。
        evictFailedIcon(src);
        reject(new Error('favicon unavailable'));
      }
    };
    const timer = setTimeout(() => finish(false), PROBE_TIMEOUT);
    signal.addEventListener('abort', cancel, { once: true });
    image.referrerPolicy = 'no-referrer';
    image.onload = () => finish(image.naturalWidth >= 12 && image.naturalHeight >= 12);
    if (extension && CACHED_ICON_HOSTS.test(src)) image.crossOrigin = 'anonymous';
    image.onerror = () => {
      // 有些服务允许嵌入图片但不允许读取像素，沿用原来的普通图片路径。
      if (image.crossOrigin === 'anonymous') {
        image.removeAttribute('crossorigin');
        image.src = src;
      } else finish(false);
    };
    image.src = src;
  });
}

/** 只在实际显示时申请。最后一个组件释放后取消排队或网络请求，并回收图片。 */
export function acquireSiteIcon(rawUrl, saved, source = 'auto') {
  const href = normalizeUrl(rawUrl);
  if (!href) return { ready: Promise.resolve(''), release() {} };
  const site = new URL(href);
  const selected = normalizeIconSource(source);
  const hint = selected === 'apple-app-store' ? normalizeAppStoreIcon(saved) : siteIconHint(href, saved);
  const key = site.origin + '|' + selected + '|' + hint;
  return pool.acquire(key, async signal => {
    if (selected === 'apple-app-store' && !hint) return '';
    if (selected === 'auto' || selected === 'library') {
      const icon = await loadLibraryIcon(libraryUrl(site), signal);
      if (icon || signal.aborted || selected === 'library') return icon;
    }
    return resolveFavicon(site, hint, key, signal, selected);
  });
}

async function resolveFavicon(site, hint, key, signal, source = 'auto') {
  const persisted = readPersistedIcon(key);
  if (persisted && (!extension || persisted.direct || !CACHED_ICON_HOSTS.test(persisted.src))) {
    return persisted.src;
  }
  if (failures.get(key) > Date.now()) return '';
  failures.delete(key);
  const host = encodeURIComponent(site.hostname);
  const groups = [];
  const siteIcons = [site.origin + '/apple-touch-icon.png', site.origin + '/favicon.ico'];
  if (source === 'apple-app-store') {
    if (hint) groups.push([hint]);
  } else if (source === 'site') {
    groups.push(siteIcons);
  } else if (source === 'favicon-im') {
    if (isPublicSite(site)) groups.push([`https://a.favicon.im/${host}?larger=true&throw-error-on-404=true`]);
  } else if (source === 'icon-horse') {
    if (isPublicSite(site)) groups.push(['https://icon.horse/icon/' + host]);
  } else if (source === 'duckduckgo') {
    if (isPublicSite(site)) groups.push(['https://icons.duckduckgo.com/ip3/' + site.hostname + '.ico']);
  } else if (source === 'google') {
    if (isPublicSite(site)) groups.push(['https://www.google.com/s2/favicons?domain=' + host + '&sz=128']);
  } else {
    if (isPublicSite(site)) {
      // a.favicon.im 是首选来源：大尺寸优先，并要求找不到时返回 404，避免把占位图当成图标缓存。
      groups.push([`https://a.favicon.im/${host}?larger=true&throw-error-on-404=true`]);
    }
    if (hint) groups.push([hint]);
    groups.push(siteIcons);
    if (isPublicSite(site)) {
      groups.push(['https://icon.horse/icon/' + host]);
      groups.push(['https://icons.duckduckgo.com/ip3/' + site.hostname + '.ico']);
      groups.push(['https://www.google.com/s2/favicons?domain=' + host + '&sz=128']);
    }
  }
  if (persisted) {
    const data = await readIconImage(persisted.src);
    if (data) return data;
    if (!groups[0]?.includes(persisted.src)) groups.unshift([persisted.src]);
  }
  for (const group of groups) {
    if (signal.aborted) return '';
    const found = await Promise.any(group.map(src => probe(src, signal))).catch(() => null);
    if (!found || signal.aborted) continue;
    const data = found.image.crossOrigin === 'anonymous' ? await iconThumbnail(found.image) : null;
    if (signal.aborted) return '';
    const expiresAt = Date.now() + ICON_STORAGE_TTL;
    persistIcon(key, found.src, expiresAt, extension && !data);
    if (data) await saveIconImage(found.src, data, expiresAt, signal);
    return data || found.src;
  }
  if (!signal.aborted) remember(failures, key, Date.now() + FAILURE_TTL);
  return '';
}

/** 页面确认图标失效时，同时删除内存与持久化记录，下一次才会重新探测。 */
export function forgetSiteIcon(rawUrl, saved, source = 'auto') {
  const key = makeIconCacheKey(rawUrl, saved, source);
  if (!key) return;
  failures.delete(key);
  const src = readPersistedIcon(key)?.src;
  if (extension && src && CACHED_ICON_HOSTS.test(src)) void clearIconImages(src);
  removePersistedIcon(key);
}

export function clearSiteIconMemory() {
  pool.clear();
  lastIconJson = lastIconRecords = undefined;
  failures.clear();
  iconHints.clear();
}

export async function clearSiteIconCache() {
  clearSiteIconMemory();
  try {
    localStorage.removeItem(ICON_STORAGE_KEY);
  } catch {
    // 隐私模式可能禁用 localStorage。
  }
  await clearIconImages();
}
