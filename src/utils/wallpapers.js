import { collections } from './wallpaperCollections.js';

// 离线插画只在主动选择时使用。LoremFlickr 部分网络要求验证，不参与自动轮换。
export const wallpaperSources = [
  { id: 'auto', label: '自动 · 多个图库' },
  { id: 'bing', label: 'Bing · 每日精选', automatic: true },
  { id: 'commons', label: 'Wikimedia · 世界风光', automatic: true },
  { id: 'hubble', label: 'ESA/Hubble · 星空', automatic: true },
  { id: 'unsplash', label: 'Unsplash · 自然', automatic: true },
  { id: 'picsum', label: 'Picsum · 随机摄影', automatic: true },
  { id: 'builtin', label: 'Y-Tab · 离线插画' },
  { id: 'loremflickr', label: 'LoremFlickr · 可能受限' },
];

export function normalizeWallpaperSource(value) {
  return wallpaperSources.some(item => item.id === value) ? value : 'auto';
}

export function matchesWallpaperSource(wallpaper, source) {
  if (!wallpaper) return false;
  return source === 'auto' ? !wallpaper.id.startsWith('builtin:') : wallpaper.id.startsWith(`${source}:`);
}

const BING_FEED = 'https://bing.biturl.top/?resolution=1920&format=json&index=random';
const PICSUM_FEEDS = [1, 2, 3, 4].map((page) => `https://picsum.photos/v2/list?page=${page}&limit=40`);
const FEED_CACHE_TTL = 15 * 60 * 1000;
const feedCache = new Map();

const UNSPLASH_PHOTOS = [
  '1500534623283-312aade485b7',
  '1519681393784-d120267933ba',
  '1507525428034-b723cf961d3e',
  '1470770841072-f978cf4d019e',
  '1497250681960-ef046c08a56e',
  '1469474968028-56623f02e42e',
  '1441974231531-c6227db76b6e',
  '1501785888041-af3ef285b470',
  '1511497584788-876760111969',
  '1472214103451-9374bd1c798e',
  '1433086966358-54859d0ed716',
  '1454496522488-7a8e488e8606',
];

function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

async function readJson(url, signal, cacheList = false) {
  const cached = feedCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 8000);
  signal?.addEventListener('abort', abort, { once: true });
  try {
    signal?.throwIfAborted();
    const response = await fetch(url, {
      signal: controller.signal,
      cache: cacheList ? 'default' : 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const value = await response.json();
    if (cacheList && Array.isArray(value) && value.length) {
      feedCache.set(url, { value, expiresAt: Date.now() + FEED_CACHE_TTL });
    }
    return value;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function httpsUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return '';
  try {
    const url = new URL(value);
    return url.username || url.password ? '' : url.href;
  } catch {
    return '';
  }
}

function bingWallpaper(payload) {
  if (!httpsUrl(payload?.url)) return null;
  const date = String(payload.start_date || '');
  return {
    id: `bing:${date || payload.url}`,
    url: payload.url,
    name: date ? `Bing 每日精选 · ${date.slice(4, 6)} 月 ${date.slice(6, 8)} 日` : 'Bing 每日精选',
    credit: payload.copyright || 'Bing 每日壁纸',
    creditUrl: httpsUrl(payload.copyright_link) || 'https://www.bing.com/',
    source: 'Bing',
  };
}

function picsumWallpaper(photo) {
  return {
    id: `picsum:${photo.id}`,
    url: `https://picsum.photos/id/${photo.id}/1920/1200`,
    name: 'Picsum 随机摄影',
    credit: `摄影 · ${photo.author || 'Picsum Photos'}`,
    creditUrl: httpsUrl(photo.url) || 'https://picsum.photos/',
    source: 'Picsum',
  };
}

function unsplashWallpaper(id) {
  return {
    id: `unsplash:${id}`,
    url: `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1920&q=84`,
    name: 'Unsplash 摄影',
    credit: '摄影 · Unsplash',
    creditUrl: 'https://unsplash.com/',
    source: 'Unsplash',
  };
}

function loremFlickrWallpaper(excludeId) {
  let lock = Math.floor(Math.random() * 100000);
  if (`loremflickr:${lock}` === excludeId) lock = (lock + 1) % 100000;
  return {
    id: `loremflickr:${lock}`,
    url: `https://loremflickr.com/1920/1200/landscape,nature?lock=${lock}`,
    name: 'LoremFlickr 随机摄影',
    credit: '摄影 · LoremFlickr',
    creditUrl: 'https://loremflickr.com/',
    source: 'LoremFlickr',
  };
}

async function choosePhoto(source, previous, signal) {
  const different = item => item && item.id !== previous?.id && item.url !== previous?.url;
  if (source === 'bing') {
    // 随机接口只返回一张。再次命中当前照片时，改查两个不同的历史日期。
    const offset = Math.floor(Math.random() * 7);
    for (const index of ['random', offset, (offset + 1) % 7]) {
      const photo = bingWallpaper(await readJson(BING_FEED.replace('random', index), signal));
      if (different(photo)) return photo;
      if (!photo) break;
    }
    return null;
  }
  if (source === 'picsum') {
    const photos = await readJson(pick(PICSUM_FEEDS), signal, true);
    if (!Array.isArray(photos)) return null;
    const pool = photos.filter(photo => /^\d+$/.test(photo?.id) &&
      (!photo.width || !photo.height || photo.width >= photo.height));
    return pick(pool.map(picsumWallpaper).filter(different));
  }
  if (source === 'loremflickr') return loremFlickrWallpaper(previous?.id);
  const photos = source === 'unsplash' ? UNSPLASH_PHOTOS.map(unsplashWallpaper) : collections[source];
  return pick(photos.filter(different));
}

/** 只有图片实际加载成功才算选中。自动模式随机遍历图库，优先尝试上次以外的来源。 */
export async function fetchRandomWallpaper({ source, previous, signal, load }) {
  const selected = normalizeWallpaperSource(source);
  const pool = selected === 'auto'
    ? wallpaperSources.filter(item => item.automatic).map(item => item.id)
    : [selected];
  while (pool.length) {
    signal.throwIfAborted();
    const others = pool.filter(id => !matchesWallpaperSource(previous, id));
    const id = pick(others.length ? others : pool);
    pool.splice(pool.indexOf(id), 1);
    try {
      const next = await choosePhoto(id, previous, signal);
      signal.throwIfAborted();
      if (next) return { next, src: await load(next) };
    } catch {
      signal.throwIfAborted();
    }
  }
  const label = wallpaperSources.find(item => item.id === selected).label.split(' · ')[0];
  throw new Error(selected === 'auto' ? '暂时无法获取新壁纸' : `${label} 暂时没有可用的新壁纸`);
}

const curated = new Map(Object.values(collections).flat().map(photo => [photo.id, photo]));

/** 本地资源只按内置清单还原，不能让导入的设置指定任意本地路径。 */
export function parseWallpaper(value) {
  if (!value) return null;
  try {
    const saved = typeof value === 'string' ? JSON.parse(value) : value;
    if (curated.has(saved?.id)) return { ...curated.get(saved.id) };
    if (String(saved?.id).startsWith('builtin:') || !httpsUrl(saved?.url)) return null;
    return {
      id: String(saved.id || saved.url),
      url: saved.url,
      name: String(saved.name || '随机摄影壁纸'),
      credit: String(saved.credit || '远程图库'),
      creditUrl: httpsUrl(saved.creditUrl),
      source: String(saved.source || '远程图库'),
    };
  } catch {
    return null;
  }
}

export function wallpaperToSetting(wallpaper) {
  if (!wallpaper) return '';
  return JSON.stringify(wallpaper.id.startsWith('builtin:') ? { id: wallpaper.id } : wallpaper);
}
