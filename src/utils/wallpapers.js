/**
 * 远程摄影壁纸。
 * 主源为 Bing 每日精选（通过公开的 JSON 镜像读取），失败时回退到 Picsum 的
 * 真实摄影图库。应用不内置、也不自行绘制任何壁纸。
 */
const BING_FEED = 'https://bing.biturl.top/?resolution=1920&format=json&index=random';
const PICS_FEED = 'https://picsum.photos/v2/list?page=2&limit=40';

function withTimeout(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

async function readJson(url, timeout = 9000) {
  const request = withTimeout(timeout);
  try {
    const response = await fetch(url, { signal: request.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    request.done();
  }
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

/** 读取一张随机摄影壁纸。返回可直接交给 <img> 的 HTTPS 地址与署名信息。 */
export async function fetchRandomWallpaper(excludeId = '') {
  let bingError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const payload = await readJson(`${BING_FEED}&t=${Date.now()}`);
      const next = bingWallpaper(payload);
      if (next && next.id !== excludeId) return next;
    } catch (error) {
      bingError = error;
      break;
    }
  }

  try {
    const photos = await readJson(PICS_FEED, 10000);
    const pool = Array.isArray(photos)
      ? photos.filter((photo) => photo?.id && `picsum:${photo.id}` !== excludeId)
      : [];
    if (!pool.length) throw new Error('随机图库为空');
    return picsumWallpaper(pool[Math.floor(Math.random() * pool.length)]);
  } catch (error) {
    if (bingError) throw new Error('远程壁纸服务暂时不可用，请稍后重试');
    throw error;
  }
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
