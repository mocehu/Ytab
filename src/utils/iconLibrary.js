import { isPublicSite } from './link.js';
import { MAX_SVG_BYTES, readIconImage, saveIconImage } from './iconCache.js';

const hosts = new Set((import.meta.env?.YTAB_ICON_HOSTS || '').split(' '));
const TTL = 7 * 24 * 60 * 60 * 1000;
const RETRY = 5 * 60 * 1000;
export const extensionBuild = ['extension', 'extension-history'].includes(import.meta.env?.MODE);

export function libraryHost(site, catalog = hosts) {
  if (!isPublicSite(site)) return '';
  const name = site.hostname.replace(/\.$/, '').replace(/^www\./, '');
  return catalog.has(name) ? name : '';
}

export function libraryUrl(site) {
  const host = libraryHost(site);
  if (!host) return '';
  const root = extensionBuild ? 'https://mocehu.github.io/Ytab/' : new URL(import.meta.env.BASE_URL, location.href);
  return new URL('icon-library/' + host + '.svg?v=1', root).href;
}

async function download(src, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 1600);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const response = await fetch(src, {
      signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
      redirect: 'error', cache: 'no-store',
    });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim() !== 'image/svg+xml'
      || Number(response.headers.get('content-length')) > MAX_SVG_BYTES || !response.body) return null;
    // 同样限制没有 Content-Length 或经过压缩的响应，避免把整个错误页读进内存。
    const reader = response.body.getReader();
    const parts = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_SVG_BYTES) return null;
      parts.push(value);
    }
    if (!size || signal.aborted) return null;
    const blob = new Blob(parts, { type: 'image/svg+xml' });
    // 只用图片解码器检查，永不把远端标记插入 DOM。错误响应不能污染离线缓存。
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    try {
      await image.decode();
      return image.naturalWidth && image.naturalHeight ? blob : null;
    } finally {
      URL.revokeObjectURL(image.src);
    }
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
    controller.abort();
  }
}

export async function loadLibraryIcon(src, signal) {
  if (!src || signal.aborted) return null;
  const load = async () => {
    const stored = await readIconImage(src, true);
    if (stored !== '' || signal.aborted || navigator.onLine === false) return stored;
    const blob = await download(src, signal).catch(() => null);
    if (signal.aborted) return null;
    // 短时记录失败，避免每个新标签页重复等待不可用的图库。清空缓存时一并删除。
    await saveIconImage(src, blob, Date.now() + (blob ? TTL : RETRY), signal);
    return blob;
  };
  // 同时打开多个标签页时，后到的标签页在锁内重新读盘即可。
  if (navigator.locks?.request) {
    return navigator.locks.request('ytab-icon:' + src, { signal }, load).catch(() => null);
  }
  return load();
}
