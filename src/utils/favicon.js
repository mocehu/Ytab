import { shallowReactive } from 'vue';
import { isPublicSite, normalizeUrl } from '@/utils/link';

const memory = new Map();
const iconHints = shallowReactive(new Map());
const PROBE_TIMEOUT = 2400;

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
      else reject(new Error('favicon unavailable'));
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
  if (memory.has(key)) return memory.get(key);
  const host = encodeURIComponent(site.hostname);
  const groups = [
    [site.origin + '/apple-touch-icon.png', site.origin + '/favicon.ico'],
  ];
  if (hint) groups.unshift([hint]);
  if (isPublicSite(site)) {
    groups.push(['https://favicon.im/' + host, 'https://icon.horse/icon/' + host]);
    groups.push(['https://www.google.com/s2/favicons?domain=' + host + '&sz=128']);
  }
  const pending = (async () => {
    for (const group of groups) {
      const found = await Promise.any(group.map(probe)).catch(() => '');
      if (found) return found;
    }
    memory.delete(key);
    return '';
  })();
  memory.set(key, pending);
  return pending;
}

export function clearSiteIconMemory() {
  memory.clear();
  iconHints.clear();
}
