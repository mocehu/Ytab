import { normalizeAppStoreIcon } from './link.js';

export const APP_STORE_SEARCH_ENDPOINT = 'https://itunes.apple.com/search';
export const APP_STORE_LOOKUP_ENDPOINT = 'https://itunes.apple.com/lookup';
export const APP_STORE_ORIGIN_PERMISSION = 'https://itunes.apple.com/*';
const REQUEST_TIMEOUT = 6000;
const PERMISSION_TIMEOUT = 8000;
const MAX_TERM_LENGTH = 80;

function defaultCountry() {
  if (typeof navigator === 'undefined') return 'us';
  return /^zh(?:-|$)/i.test(navigator.language || '') ? 'cn' : 'us';
}

export function defaultAppStoreCountry() {
  return defaultCountry();
}

/**
 * 识别 App Store 链接或数字 ID。链接中的地区只在调用方没有明确选择地区时使用。
 * 其他文本仍然按软件名称搜索，避免把普通网址误当成应用。
 */
export function parseAppStoreInput(input) {
  const value = String(input ?? '').trim();
  if (/^(?:id)?\d{6,}$/i.test(value)) {
    return { id: value.replace(/^id/i, ''), country: null };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'apps.apple.com') return null;
  const id = url.pathname.match(/(?:^|\/)id(\d+)(?:\/|$)/i)?.[1];
  if (!id) return null;
  const country = url.pathname.match(/^\/([a-z]{2})(?:\/|$)/i)?.[1]?.toLowerCase() || null;
  return { id, country };
}

function artwork512(url) {
  const normalized = normalizeAppStoreIcon(url);
  if (!normalized) return '';
  // Apple 的搜索响应通常只给 100x100，替换尺寸后仍由 Apple CDN 校验资源。
  return normalized.replace(/\/\d+x\d+bb(?:-\d+)?(?=\.[a-z]+(?:\?|$))/i, '/512x512bb');
}

function cleanText(value, max = 160) {
  return Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, max).join('');
}

export class AppStoreAccessError extends Error {}

async function checkAppleAppStoreAccess() {
  const browser = globalThis.chrome;
  if (!browser?.runtime?.id && globalThis.location?.protocol !== 'chrome-extension:') return;

  // 当前扩展已在 host_permissions 声明此来源。以浏览器实际授予的权限为准，
  // 仅在缺少权限时检查已加载的清单，区分旧版本和用户限制的站点访问。
  let declared;
  let timer;
  try {
    const access = browser.permissions.contains({ origins: [APP_STORE_ORIGIN_PERMISSION] });
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('检查扩展权限超时')), PERMISSION_TIMEOUT);
    });
    const allowed = await Promise.race([access, timeout]);
    if (allowed === true) return;
    if (allowed !== false) throw new Error('扩展权限检查未返回结果');
    declared = browser.runtime.getManifest().host_permissions?.includes(APP_STORE_ORIGIN_PERMISSION);
  } catch (cause) {
    throw new AppStoreAccessError('无法检查扩展权限，请在扩展管理页重新加载 Y-Tab，再打开新标签页。', { cause });
  } finally {
    clearTimeout(timer);
  }
  if (!declared) {
    throw new AppStoreAccessError('Y-Tab 的站点权限配置尚未更新。请在扩展管理页重新加载 Y-Tab，再打开新标签页。');
  }
  throw new AppStoreAccessError('请在 Y-Tab 扩展详情中允许访问 itunes.apple.com，然后重新搜索。');
}

export function normalizeAppStoreResult(item) {
  if (item?.kind && item.kind !== 'software' && item.kind !== 'mac-software') return null;
  const artworkUrl = artwork512(item?.artworkUrl512) || artwork512(item?.artworkUrl100);
  if (!artworkUrl) return null;
  const trackId = Number(item?.trackId);
  return {
    id: Number.isFinite(trackId) ? trackId : artworkUrl,
    name: cleanText(item?.trackName || item?.collectionName || '未命名应用'),
    artist: cleanText(item?.artistName || item?.sellerName || ''),
    artworkUrl,
    storeUrl: typeof item?.trackViewUrl === 'string' ? item.trackViewUrl : '',
  };
}

async function fetchAppleAppStore(endpoint, params, signal) {
  const url = new URL(endpoint);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  const cancel = () => controller.abort(signal?.reason);
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener('abort', cancel, { once: true });
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Apple App Store 请求失败（${response.status}）`);
    return response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/**
 * 从 Apple 的公开 iTunes Search API 查询 App Store 软件，不需要登录或密钥。
 * 结果只返回能通过 Apple CDN 域名校验的图标，避免把 API 中的任意地址写入书签。
 */
export async function searchAppleAppStore({ term, country = 'auto', limit = 8, signal } = {}) {
  const rawQuery = String(term ?? '').trim();
  if (!rawQuery) return [];
  const parsed = parseAppStoreInput(rawQuery);
  const query = parsed ? rawQuery : cleanText(rawQuery, MAX_TERM_LENGTH);
  const explicitCountry = String(country || 'auto').toLowerCase();
  const parsedCountry = parsed?.country;
  const code = explicitCountry === 'auto'
    ? (parsedCountry || defaultCountry())
    : explicitCountry.slice(0, 2);
  await checkAppleAppStoreAccess();
  const payload = parsed
    ? await fetchAppleAppStore(APP_STORE_LOOKUP_ENDPOINT, { id: parsed.id, country: code }, signal)
    : await fetchAppleAppStore(APP_STORE_SEARCH_ENDPOINT, {
      term: query,
      entity: 'software',
      country: code,
      limit: Math.max(1, Math.min(25, Number(limit) || 8)),
      lang: code === 'cn' ? 'zh_cn' : 'en_us',
    }, signal);
  const seen = new Set();
  return (Array.isArray(payload?.results) ? payload.results : [])
      .map(normalizeAppStoreResult)
      .filter(item => item && !seen.has(item.id) && seen.add(item.id));
}
