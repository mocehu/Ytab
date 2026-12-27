import { openDB } from 'idb';
import { matchesWallpaperSource, parseWallpaper } from './wallpapers.js';

/**
 * 远程壁纸的本地副本与每日选择。
 *
 * 「每日选择」只在日期变化时重新从图库挑选；图片字节按 LRU 保存在 IndexedDB，
 * 同一天再次打开时既不用重新请求图库，也能直接显示上次的壁纸。
 * 设置里仍只保存原始 HTTPS 地址，blob: 地址只存在于本次页面会话。
 */
const DB_NAME = 'ytab_media_cache';
const DB_VERSION = 1;
const WALLPAPERS = 'wallpapers';
const STATE = 'state';
const DAILY_KEY = 'daily';
const KEEP_WALLPAPERS = 6;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BLOB_BYTES = 12 * 1024 * 1024;
const FETCH_TIMEOUT = 18000;

let databasePromise = null;
let cacheGeneration = 0;
const objectUrls = new Map();
const cacheInFlight = new Map();

function getMediaDB() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('此浏览器不支持本地缓存'));
  if (!databasePromise) {
    databasePromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(WALLPAPERS)) database.createObjectStore(WALLPAPERS, { keyPath: 'id' });
        if (!database.objectStoreNames.contains(STATE)) database.createObjectStore(STATE, { keyPath: 'key' });
      },
    }).catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

function urlForRecord(record) {
  if (!(record?.blob instanceof Blob) || !record.blob.size) return '';
  const token = `${record.id}:${record.cachedAt}:${record.url}`;
  if (objectUrls.has(token)) return objectUrls.get(token);
  const url = URL.createObjectURL(record.blob);
  objectUrls.set(token, url);
  return url;
}

/** 本地日期（YYYY-MM-DD），不使用 UTC，避免在午夜附近提前或推迟换图。 */
export function wallpaperDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

// 旧版的 daily 记录继续供自动模式使用。
function dailyKey(source) {
  return source === 'auto' ? DAILY_KEY : `${DAILY_KEY}:${source}`;
}

export async function readDailyWallpaper(day = wallpaperDay(), source = 'auto') {
  try {
    const database = await getMediaDB();
    const record = await database.get(STATE, dailyKey(source));
    if (record?.date !== day) return null;
    const wallpaper = parseWallpaper(record.wallpaper);
    if (!matchesWallpaperSource(wallpaper, source)) return null;
    return { wallpaper, direct: record.direct === true };
  } catch {
    return null;
  }
}

export async function rememberDailyWallpaper(wallpaper, day = wallpaperDay(), direct = false, source = 'auto') {
  const generation = cacheGeneration;
  const photo = parseWallpaper(wallpaper);
  if (!matchesWallpaperSource(photo, source)) return false;
  try {
    const database = await getMediaDB();
    if (generation !== cacheGeneration) return false;
    await database.put(STATE, { key: dailyKey(source), date: day, wallpaper: photo, direct, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

/** 返回已缓存壁纸的本次会话 blob: 地址；没有缓存或记录已过期则返回空字符串。 */
export async function getCachedWallpaperUrl(wallpaper) {
  if (!wallpaper?.id || !wallpaper?.url) return '';
  try {
    const database = await getMediaDB();
    const record = await database.get(WALLPAPERS, wallpaper.id);
    if (!record || record.url !== wallpaper.url || !(record.blob instanceof Blob)) return '';
    const now = Date.now();
    if (now - record.lastUsed > MAX_AGE_MS) {
      await database.delete(WALLPAPERS, wallpaper.id);
      return '';
    }
    if (now - record.lastUsed > 60 * 60 * 1000) {
      // 只需大致维护最近使用顺序，避免每次组件读取都写一次 IndexedDB。
      // 更新使用时间失败也不能把已经读出的图片判成未命中。
      await database.put(WALLPAPERS, { ...record, lastUsed: now }).catch(() => {});
    }
    return urlForRecord(record);
  } catch {
    return '';
  }
}

async function pruneCache(database, keepId) {
  try {
    const records = await database.getAll(WALLPAPERS);
    const now = Date.now();
    const sorted = records
      .filter((record) => record.id !== keepId)
      .sort((left, right) => (right.lastUsed || 0) - (left.lastUsed || 0));
    const keepIds = new Set([keepId, ...sorted.slice(0, Math.max(0, KEEP_WALLPAPERS - 1)).map((record) => record.id)]);
    for (const record of records) {
      const expired = now - (record.lastUsed || 0) > MAX_AGE_MS;
      if (!keepIds.has(record.id) || (record.id !== keepId && expired)) await database.delete(WALLPAPERS, record.id);
    }
  } catch {
    // 清理失败不影响当前壁纸显示。
  }
}

/**
 * 下载并缓存一张壁纸，返回本次会话可直接交给 <img> 的 blob: 地址。
 * 下载、校验或本地写入失败时抛出错误，由调用方回退到远程 HTTPS 地址。
 */
async function cacheWallpaperInternal(wallpaper, signal) {
  const generation = cacheGeneration;
  if (!wallpaper?.id || !/^https:\/\//.test(String(wallpaper.url || ''))) throw new Error('壁纸地址无效');
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, FETCH_TIMEOUT);
  signal?.addEventListener('abort', abort, { once: true });
  try {
    signal?.throwIfAborted();
    const response = await fetch(wallpaper.url, {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'default',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`壁纸下载失败（HTTP ${response.status}）`);
    const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new Error('壁纸响应不是图片');
    const blob = await response.blob();
    signal?.throwIfAborted();
    if (generation !== cacheGeneration) throw new Error('壁纸缓存已重置');
    if (!blob.size || blob.size > MAX_BLOB_BYTES) throw new Error('壁纸文件大小不合适');
    const now = Date.now();
    const record = { id: String(wallpaper.id), url: wallpaper.url, blob, cachedAt: now, lastUsed: now };
    const source = urlForRecord(record);
    try {
      const database = await getMediaDB();
      if (generation !== cacheGeneration || signal?.aborted) return source;
      await database.put(WALLPAPERS, record);
      await pruneCache(database, record.id);
    } catch {
      // 存储配额不足或隐私模式禁用 IndexedDB 时，本次会话仍可使用已下载的图片。
    }
    return source;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** 同一张壁纸并发进入多个组件时共享一次下载，避免重复占用带宽与存储。 */
export function cacheWallpaper(wallpaper, signal) {
  if (!wallpaper?.id) return Promise.reject(new Error('壁纸地址无效'));
  const key = `${wallpaper.id}|${wallpaper.url || ''}`;
  const pending = cacheInFlight.get(key);
  if (pending && !pending.signal?.aborted) return pending.task;
  const task = cacheWallpaperInternal(wallpaper, signal).finally(() => {
    if (cacheInFlight.get(key)?.task === task) cacheInFlight.delete(key);
  });
  cacheInFlight.set(key, { signal, task });
  return task;
}

export async function removeCachedWallpaper(id) {
  if (!id) return;
  try {
    const database = await getMediaDB();
    await database.delete(WALLPAPERS, id);
  } catch {
    // 忽略不可用的本地缓存。
  }
}

/** 壁纸切换后释放上一条 blob: 地址占用的会话内存。 */
export function releaseWallpaperUrl(url) {
  if (!url || !url.startsWith('blob:')) return;
  for (const [token, value] of objectUrls.entries()) {
    if (value === url) objectUrls.delete(token);
  }
  URL.revokeObjectURL(url);
}

/** 恢复默认外观或清空数据时，同时丢弃每日选择与图片副本。 */
export async function clearWallpaperCache() {
  cacheGeneration++;
  cacheInFlight.clear();
  for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  objectUrls.clear();
  try {
    const database = await getMediaDB();
    await database.clear(WALLPAPERS);
    await database.clear(STATE);
  } catch {
    // 忽略不可用的本地缓存。
  }
}
