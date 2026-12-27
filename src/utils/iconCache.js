import { openDB } from 'idb';

// 按地址单条读取。两端的精选 SVG 与扩展版的普通图标共用磁盘上限。
const LIMIT = 300;
const EDGE = 192;
const MAX_PNG_BYTES = 128 * 1024;
export const MAX_SVG_BYTES = 32 * 1024;
const STORE = 'icons';
let database;

function openIcons() {
  database ??= openDB('ytab_icon_images', 1, {
    upgrade(db) {
      db.createObjectStore(STORE, { keyPath: 'src' }).createIndex('expiry', 'expiresAt');
    },
  }).catch(error => {
    database = null;
    throw error;
  });
  return database;
}

export async function iconThumbnail(image) {
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return blob?.size <= MAX_PNG_BYTES ? blob : null;
  } catch {
    return '';
  }
}

export async function readIconImage(src, svg = false) {
  try {
    const item = await (await openIcons()).get(STORE, src);
    if (!(item?.expiresAt > Date.now())) return '';
    const data = item.data;
    // null 表示暂时跳过此前失败的图库请求，空字符串表示未缓存。
    if (svg && data === null) return null;
    if (data instanceof Blob && data.size > 0) {
      if (svg && data.type === 'image/svg+xml' && data.size <= MAX_SVG_BYTES) return data;
      if (!svg && data.type === 'image/png' && data.size <= MAX_PNG_BYTES) return data;
    }
    // 原有本地缩略图在到期前仍可离线使用。
    if (!svg && typeof data === 'string' && data.startsWith('data:image/png;base64,')) return data;
  } catch {
    // 存储不可用时仍可直接显示远程图片。
  }
  return '';
}

export async function saveIconImage(src, data, expiresAt, signal) {
  try {
    const db = await openIcons();
    if (signal?.aborted) return;
    const tx = db.transaction(STORE, 'readwrite');
    const index = tx.store.index('expiry');
    await tx.store.put({ src, data, expiresAt });
    const expired = await index.getAllKeys(IDBKeyRange.upperBound(Date.now()));
    await Promise.all(expired.map(key => tx.store.delete(key)));
    const excess = (await tx.store.count()) - LIMIT;
    if (excess > 0) {
      const oldest = await index.getAllKeys(null, excess);
      await Promise.all(oldest.map(key => tx.store.delete(key)));
    }
    await tx.done;
  } catch {
    // 配额不足时保留内存结果。
  }
}

export async function clearIconImages(src) {
  try {
    const db = await openIcons();
    if (src) await db.delete(STORE, src);
    else await db.clear(STORE);
  } catch {
    // 清理失败不影响重置桌面。
  }
}
