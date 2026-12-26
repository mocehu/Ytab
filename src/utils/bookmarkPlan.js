import { categorizeBrowserBookmark, sourceFolder } from './browserBookmarks.js';
import { normalizeUrl } from './link.js';

export const FOLDER_LIMIT = 9;
export const LAYOUT_KEY = 'desktop_layout_v4';
export const ACTIVE_PAGE_KEY = 'desktop_active_page';

export function createPage(name) {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return { id, name, items: [], hiddenIds: [] };
}

export function pageGroupIds(page) {
  return new Set([
    ...page.items.filter((item) => item.type === 'folder').map((item) => Number(item.groupId)),
    ...page.hiddenIds,
  ]);
}

function numberedName(name, number) {
  const suffix = number === 1 ? '' : ` · ${number}`;
  return Array.from(name.trim().replace(/\s+/g, ' ')).slice(0, 40 - suffix.length).join('') + suffix;
}

// 大主题先尝试有意义的分组。只提取有多条书签的子集，避免每个站点都单建文件夹。
function refineLargeTopics(candidates) {
  const buckets = new Map();
  for (const item of candidates) {
    if (!item.topic.folder) continue;
    const key = JSON.stringify([item.topic.desktop, item.topic.folder]);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }
  for (const batch of buckets.values()) {
    if (batch.length <= FOLDER_LIMIT) continue;
    let remaining = batch;
    for (const getLabel of [sourceFolder, (entry) => new URL(entry.url).hostname.replace(/^www\./, '')]) {
      if (remaining.length <= FOLDER_LIMIT) break;
      const labels = remaining.map(({ entry }) => getLabel(entry));
      const counts = new Map();
      for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
      if (counts.size < 2) continue;
      remaining = remaining.filter((item, i) => {
        const label = labels[i];
        if (!label || counts.get(label) < 2 || [item.topic.desktop, item.topic.folder].includes(label)) return true;
        item.topic.folder += ` · ${label}`;
        return false;
      });
    }
  }
}

/**
 * 只计算目标位置，不改动输入。Chrome 导入按规范化网址去重，
 * 拆分本地文件夹则按书签 ID 原样保留（包括用户刻意保存的重复网址）。
 */
export function planBookmarkImport(entries, pages, groups, urls, sourceGroupId = null) {
  const seen = new Set(urls.map((entry) => normalizeUrl(entry.url)));
  const sizes = new Map();
  for (const entry of urls) sizes.set(entry.group_id, (sizes.get(entry.group_id) || 0) + 1);
  const candidates = [];
  const hostCounts = new Map();
  let skipped = 0;
  let aiCount = 0;
  for (const entry of entries) {
    const url = normalizeUrl(entry.url);
    if (!url || (sourceGroupId == null && seen.has(url))) {
      skipped++;
      continue;
    }
    seen.add(url);
    const normalized = { ...entry, url };
    const topic = categorizeBrowserBookmark(normalized);
    if (topic.viaAI) aiCount++;
    if (topic.host) hostCounts.set(topic.host, (hostCounts.get(topic.host) || 0) + 1);
    candidates.push({ entry: normalized, topic });
  }

  refineLargeTopics(candidates);
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const destinations = new Map();
  for (const { entry, topic } of candidates) {
    let target = destinations.get(topic.desktop);
    if (!target) {
      // 自动生成的桌面改名后仍通过 topic 找到它，用户自建的同名桌面也可复用。
      const page = pages.find((item) => item.topic === topic.desktop)
        || pages.find((item) => !item.topic && item.name.toLowerCase() === topic.desktop.toLowerCase());
      let name = page?.name || topic.desktop;
      if (!page) {
        let number = 1;
        while (pages.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
          name = numberedName(topic.desktop, ++number);
        }
      }
      const existing = new Map();
      if (page) {
        for (const id of pageGroupIds(page)) {
          const group = groupById.get(id);
          if (group && id !== sourceGroupId) existing.set(group.name.toLowerCase(), group);
        }
      }
      target = {
        id: page?.id, name, topic: topic.desktop,
        hidden: new Set(page?.hiddenIds),
        existing, folders: new Map(), nextNumber: new Map(), count: 0,
      };
      destinations.set(topic.desktop, target);
    }
    let base = topic.folder || (hostCounts.get(topic.host) > 1 ? topic.host : '零散收藏');
    // 后续小批导入也沿用上次按来源细分的文件夹。
    for (const label of [sourceFolder(entry), new URL(entry.url).hostname.replace(/^www\./, '')]) {
      if (!label) continue;
      const detailed = numberedName(`${base} · ${label}`, 1);
      if (target.existing.has(detailed.toLowerCase())) {
        base = detailed;
        break;
      }
    }
    let number = target.nextNumber.get(base) || 1;
    let folder;
    while (!folder) {
      const name = numberedName(base, number);
      const key = name.toLowerCase();
      const existing = target.existing.get(key);
      const previous = sizes.get(existing?.id) || 0;
      const pending = target.folders.get(key);
      // 用户收起的文件夹保持原状，不把新书签悄悄放进去。
      if (target.hidden.has(existing?.id) || previous + (pending?.entries.length || 0) >= FOLDER_LIMIT) {
        number++;
        continue;
      }
      folder = pending || { id: existing?.id, name: existing?.name || name, previous, entries: [] };
      target.folders.set(key, folder);
      target.nextNumber.set(base, number);
    }
    folder.entries.push({ ...entry, reason: topic.reason });
    target.count++;
  }

  const desktops = [...destinations.values()]
    .map(({ id, name, topic, count, folders }) => ({ id, name, topic, count, folders: [...folders.values()] }))
    .sort((a, b) => Number(a.topic === '待整理') - Number(b.topic === '待整理') || b.count - a.count);
  return { sourceGroupId, desktops, count: candidates.length, skipped, aiCount };
}
