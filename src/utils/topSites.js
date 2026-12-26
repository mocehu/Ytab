export const TOP_SITE_LIMIT = 8;

// 只接受浏览器返回的完整网页地址，也用于校验本地固定项。
export function cleanSites(items) {
  const sites = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (typeof item?.url !== 'string' || !/^https?:\/\//i.test(item.url)) continue;
    let url;
    try { url = new URL(item.url); } catch { continue; }
    if (url.username || url.password || sites.has(url.href)) continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    sites.set(url.href, { url: url.href, title: title || url.hostname.replace(/^www\./i, '') });
  }
  return [...sites.values()];
}

export function rankSites(items, pinned, hidden) {
  const excluded = new Set(hidden);
  return cleanSites([...pinned, ...items]).filter((site) => !excluded.has(site.url));
}

export function readSitePrefs(raw) {
  let prefs;
  try { prefs = JSON.parse(raw); } catch { prefs = null; }
  const pinned = cleanSites(prefs?.pinned).slice(0, TOP_SITE_LIMIT);
  const hidden = Array.isArray(prefs?.hidden) ? prefs.hidden.filter((url) => typeof url === 'string') : [];
  return { enabled: prefs?.enabled === true, pinned, hidden };
}
