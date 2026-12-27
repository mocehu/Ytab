// 沿用原有键，升级时只保留每个书签最后一次打开的时间。
export const USAGE_KEY = 'bookmark_usage_v1';
const RETENTION = 30 * 86400000;

function lastOpened(entry, now) {
  const last = entry?.last;
  return Number.isFinite(last) && last > 0 && last <= now && now - last < RETENTION ? last : 0;
}

export function trimUsage(entries, now = Date.now()) {
  const result = {};
  for (const [id, entry] of Object.entries(entries || {})) {
    const last = lastOpened(entry, now);
    if (Number.isSafeInteger(+id) && +id > 0 && last) result[id] = { last };
  }
  return result;
}

export function usageReason(entry, now = Date.now()) {
  const last = lastOpened(entry, now);
  if (!last) return '近 30 天未打开';
  return '最近打开 ' + new Date(last).toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export function byLastOpened(entries, now = Date.now()) {
  return (a, b) => lastOpened(entries[b.id], now) - lastOpened(entries[a.id], now) || a.id - b.id;
}

export function recommendedIds(bookmarks, usage, pinned, excluded, hosts, limit, now = Date.now()) {
  if (limit <= 0) return [];
  const hidden = new Set([...pinned, ...excluded]);
  const used = new Set(bookmarks.filter(item => hidden.has(item.id)).map(item => item.url));
  const ranked = bookmarks.filter(item => lastOpened(usage[item.id], now)).sort(byLastOpened(usage, now));
  const ids = [];
  for (const { id, url } of ranked) {
    if (ids.length >= Math.min(limit, 5)) break;
    if (used.has(url) || (hosts.length && hosts.includes(new URL(url).hostname))) continue;
    used.add(url);
    ids.push(id);
  }
  return ids;
}

// 单独授权的历史版本也只取最近一次有效访问，结果仅存在内存中。
export function latestVisit(visits, now, since = 0) {
  let last = 0;
  for (const visit of visits) {
    if (visit.isLocal !== true || ['reload', 'auto_subframe', 'manual_subframe'].includes(visit.transition)) continue;
    const time = visit.visitTime;
    if (Number.isFinite(time) && time >= since && time <= now && time > last) last = time;
  }
  if (lastOpened({ last }, now)) return { last };
}
