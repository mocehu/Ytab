/** 只接受 http / https 链接，缺少协议时默认补全为 https。 */
export function normalizeUrl(rawUrl) {
  let value = String(rawUrl ?? '').trim();
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) {
    // 已经是其他协议的地址（如 javascript:）不应被补成 https 后放行。
    if (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^[^/:]+:\d+(\/|$)/.test(value)) return '';
    value = `https://${value}`;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function isPublicSite(parsed) {
  const host = parsed.hostname.replace(/[.]$/, '');
  return !parsed.username && !parsed.password && !parsed.port
    && host.includes('.') && !host.includes(':') && !/^[0-9.]+$/.test(host)
    && !/[.](localhost|local|internal|home|lan|test|invalid|example|arpa|corp|private)$/.test(host);
}

export function suggestBookmarkName(rawUrl) {
  const href = normalizeUrl(rawUrl);
  if (!href) return '';
  try {
    return new URL(href).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export const ICON_MODES = Object.freeze(['favicon', 'text', 'custom']);

// 图标来源保存在书签本身，因此同一网址可以在不同书签上使用不同服务。
// auto 保留旧版的多级回退行为，其他来源只请求用户明确选择的服务。
export const ICON_SOURCES = Object.freeze([
  'auto', 'library', 'site', 'favicon-im', 'icon-horse', 'duckduckgo', 'google', 'apple-app-store',
]);
export const ICON_SOURCE_OPTIONS = Object.freeze([
  { value: 'auto', label: '自动（推荐）', hint: '精选图库、网站图标与公共服务依次尝试' },
  { value: 'library', label: 'Y-Tab 精选图库', hint: '仅使用随 Y-Tab 发布的精选 SVG' },
  { value: 'site', label: '网站原始图标', hint: '读取网站的 Apple Touch Icon 或 favicon' },
  { value: 'favicon-im', label: 'Favicon.im', hint: '按域名请求大尺寸网站图标' },
  { value: 'icon-horse', label: 'Icon Horse', hint: '按域名请求公共图标' },
  { value: 'duckduckgo', label: 'DuckDuckGo', hint: '使用 DuckDuckGo 的域名图标' },
  { value: 'google', label: 'Google S2', hint: '使用 Google 的域名图标' },
  { value: 'apple-app-store', label: 'Apple App Store', hint: '搜索并使用 App Store 应用图标' },
]);
export const ICON_DEFAULT_SOURCE_KEY = 'icon_default_source';

export function normalizeIconSource(rawSource) {
  return ICON_SOURCES.includes(rawSource) ? rawSource : 'auto';
}

/** App Store artwork 只允许 Apple 的静态图片域名，避免把任意远程地址当作图标保存。 */
export function normalizeAppStoreIcon(rawIcon) {
  const value = String(rawIcon ?? '').trim();
  if (!value || value.length > 2048) return '';
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/[.]$/, '');
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port
      || !(host === 'mzstatic.com' || host.endsWith('.mzstatic.com'))) return '';
    parsed.hash = '';
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * 自定义图标只接受保存在本机的数据（上传得到的 data:image / SVG，或当前会话的 blob URL）。
 * 不是 data URL 或 blob 的 http(s) 图标地址不会用于加载；网站图标由 favicon 模式单独获取。
 */
export function normalizeLocalIcon(rawIcon) {
  const value = String(rawIcon ?? '').trim();
  if (/^data:image\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,/i.test(value)) return value;
  if (/^blob:/i.test(value)) return value;
  return '';
}

/**
 * 没有 icon_mode 的旧数据：以前能用的图标都是上传的本地图片，应继续显示为自定义图标；
 * 没有本地图标的旧书签则使用现在的默认值——网站 favicon。
 */
export function normalizeIconMode(rawMode, rawIcon = '') {
  if (ICON_MODES.includes(rawMode)) return rawMode;
  return normalizeLocalIcon(rawIcon) ? 'custom' : 'favicon';
}

export function normalizeIconText(rawText) {
  return Array.from(String(rawText ?? '').trim()).slice(0, 4).join('');
}

export function openUrl(url) {
  const href = normalizeUrl(url);
  if (!href) return false;
  window.open(href, '_blank', 'noopener,noreferrer');
  return true;
}
