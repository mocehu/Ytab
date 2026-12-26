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
