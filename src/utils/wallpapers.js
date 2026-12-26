/**
 * 远程摄影壁纸。
 * Bing 与 Picsum 提供可轮换的摄影列表，Unsplash CDN 与 LoremFlickr 作为额外回退源。
 * 图库列表只在短时间内复用，图片字节由 wallpaperCache 负责本地缓存。
 */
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

function withTimeout(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

async function readJson(url, timeout = 9000) {
  const now = Date.now();
  const cached = feedCache.get(url);
  if (cached && cached.expiresAt > now) return cached.promise || cached.value;

  const request = withTimeout(timeout);
  const promise = fetch(url, { signal: request.signal, cache: 'force-cache' })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((payload) => {
      feedCache.set(url, { value: payload, expiresAt: Date.now() + FEED_CACHE_TTL });
      return payload;
    })
    .catch((error) => {
      feedCache.delete(url);
      throw error;
    })
    .finally(() => request.done());
  feedCache.set(url, { promise, expiresAt: now + FEED_CACHE_TTL });
  return promise;
}

function bingWallpaper(payload) {
  if (!payload?.url || !/^https:\/\//.test(payload.url)) return null;
  const date = String(payload.start_date || '');
  return {
    id: `bing:${date || payload.url.split('id=')[1]?.split('_')[0] || Date.now()}`,
    url: payload.url,
    name: date ? `Bing 每日精选 · ${date.slice(4, 6)} 月 ${date.slice(6, 8)} 日` : 'Bing 每日精选',
    credit: payload.copyright || 'Bing 每日壁纸',
    creditUrl: payload.copyright_link || 'https://www.bing.com/',
    source: 'Bing',
  };
}

function picsumWallpaper(photo) {
  return {
    id: `picsum:${photo.id}`,
    url: `https://picsum.photos/id/${photo.id}/1920/1200`,
    name: 'Picsum 随机摄影',
    credit: `摄影 · ${photo.author || 'Picsum Photos'}`,
    creditUrl: photo.url || 'https://picsum.photos/',
    source: 'Picsum',
  };
}

function unsplashWallpaper(id) {
  return {
    id: `unsplash:${id}`,
    url: `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1920&q=84`,
    name: 'Unsplash 摄影',
    credit: '摄影 · Unsplash',
    creditUrl: `https://unsplash.com/photos/${id}`,
    source: 'Unsplash',
  };
}

function loremFlickrWallpaper() {
  const lock = Math.floor(Math.random() * 100000);
  return {
    id: `loremflickr:${lock}`,
    url: `https://loremflickr.com/1920/1200/landscape,nature?lock=${lock}`,
    name: 'LoremFlickr 随机摄影',
    credit: '摄影 · LoremFlickr',
    creditUrl: 'https://loremflickr.com/',
    source: 'LoremFlickr',
  };
}

function chooseUnsplash(excludeId) {
  const pool = UNSPLASH_PHOTOS.filter((id) => `unsplash:${id}` !== excludeId);
  return unsplashWallpaper(pool[Math.floor(Math.random() * pool.length)] || UNSPLASH_PHOTOS[0]);
}

/** 读取一张随机摄影壁纸，按多个来源依次回退。 */
export async function fetchRandomWallpaper(excludeId = '') {
  let lastError = null;
  try {
    const next = bingWallpaper(await readJson(BING_FEED));
    if (next && next.id !== excludeId) return next;
  } catch (error) {
    lastError = error;
  }

  const page = PICSUM_FEEDS[Math.floor(Math.random() * PICSUM_FEEDS.length)];
  try {
    const photos = await readJson(page, 10000);
    const pool = Array.isArray(photos)
      ? photos.filter((photo) => photo?.id && `picsum:${photo.id}` !== excludeId)
      : [];
    if (pool.length) return picsumWallpaper(pool[Math.floor(Math.random() * pool.length)]);
  } catch (error) {
    lastError = error;
  }

  const unsplash = chooseUnsplash(excludeId);
  if (unsplash.id !== excludeId) return unsplash;

  try {
    return loremFlickrWallpaper();
  } catch (error) {
    lastError = error;
  }
  throw lastError || new Error('随机图库为空');
}

/** 将持久化记录解析为壁纸对象；旧版手绘壁纸 ID 会被安全忽略。 */
export function parseWallpaper(value) {
  if (!value) return null;
  try {
    const saved = typeof value === 'string' ? JSON.parse(value) : value;
    if (!saved || typeof saved.url !== 'string' || !/^https:\/\//.test(saved.url)) return null;
    return {
      id: String(saved.id || saved.url),
      url: saved.url,
      name: String(saved.name || '随机摄影壁纸'),
      credit: String(saved.credit || '远程图库'),
      creditUrl: /^https:\/\//.test(String(saved.creditUrl || '')) ? saved.creditUrl : '',
      source: String(saved.source || '远程图库'),
    };
  } catch {
    return null;
  }
}

export function wallpaperToSetting(wallpaper) {
  return wallpaper ? JSON.stringify(wallpaper) : '';
}
