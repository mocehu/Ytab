import { categorizeBrowserBookmark } from './browserBookmarks.js';
import { normalizeUrl, suggestBookmarkName } from './link.js';
import { matchesSearchText } from './pinyin.js';
import { byLastOpened } from './usage.js';

export const LAST_IMPORT = 'ytab_library_import';
export const LAST_CLASSIFICATION = 'ytab_library_classification';
export const AUTO_CLASSIFY = 'library_auto_classify';
export const INBOX = '待整理';

export function importUrl(raw) {
  if (!/^https?:\/\//i.test(String(raw || '').trim())) return '';
  const url = normalizeUrl(raw);
  if (!url) return '';
  const parsed = new URL(url);
  return parsed.username || parsed.password ? '' : url;
}

export function pathsOf(item) {
  return [...new Set([item.sourcePath, ...(item.sources || []).map(source => source.path)].filter(Boolean))];
}

export function categoryOf(item, groups) {
  return item.category ?? groups.get(Number(item.group_id))?.name ?? (item.libraryOnly ? '' : '桌面');
}

export function suggestion(item) {
  try {
    const topic = categorizeBrowserBookmark({ ...item, sourcePath: pathsOf(item)[0] || '' });
    const category = topic.desktop === INBOX ? '' : topic.folder;
    return { category, reason: topic.reason, viaAI: Boolean(topic.viaAI) };
  } catch {
    return { category: '', reason: '分类未完成', failed: true };
  }
}

export function searchLibrary(items, keyword, groups, location, usage = {}) {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return [];
  const ranked = [];
  const recentFirst = byLastOpened(usage);
  for (const item of items) {
    const name = item.name.toLowerCase();
    const category = categoryOf(item, groups) || INBOX;
    const fields = [category, item.url, ...pathsOf(item), location?.(item)];
    let rank;
    if (name === needle) rank = 5;
    else if (name.startsWith(needle)) rank = 4;
    else if (name.includes(needle) || new URL(item.url).hostname === needle) rank = 3;
    else if (matchesSearchText(item.name, needle)) rank = 2;
    else if (fields.some(text => text && (text.toLowerCase().includes(needle) || matchesSearchText(text, needle)))) rank = 1;
    else continue;
    ranked.push({ item, rank });
  }
  return ranked.sort((a, b) => b.rank - a.rank || recentFirst(a.item, b.item)).map(row => row.item);
}

// 在惰性模板中只遍历 Netscape 书签的目录、标题和链接。节点永远不挂载到页面。
export function parseBookmarkHtml(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const entries = [];
  const path = [];
  let pending = '';
  const walk = element => {
    for (const child of element.children) {
      if (child.tagName === 'H3') pending = child.textContent.trim();
      else if (child.tagName === 'DL') {
        const name = pending;
        pending = '';
        if (name) path.push(name);
        walk(child);
        if (name) path.pop();
        pending = '';
      } else if (child.tagName === 'A') {
        const url = child.getAttribute('href') || '';
        entries.push({
          name: child.textContent.trim() || suggestBookmarkName(importUrl(url)) || '无标题',
          url, sourcePath: path.join(' / '),
        });
        pending = '';
      } else if (['P', 'DT', 'DD', 'DIV', 'SECTION', 'UL', 'LI'].includes(child.tagName)) walk(child);
    }
  };
  walk(template.content);
  if (!entries.length) throw new Error('没有找到书签，请选择浏览器导出的 HTML 收藏夹');
  return entries;
}

export function directoryTree(entries) {
  const roots = new Map();
  for (const [index, entry] of entries.entries()) {
    let path = '';
    const names = entry.sourcePath?.split(' / ') || [''];
    for (const [depth, name] of names.entries()) {
      path = depth ? path + ' / ' + name : name;
      if (!roots.has(path)) roots.set(path, { path, depth, name: name || '根目录', indices: [] });
      roots.get(path).indices.push(index);
    }
  }
  return [...roots.values()].sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
}

export function collectSources(entries, bookmarks) {
  const existing = new Map();
  const nodes = new Map();
  for (const item of bookmarks) {
    if (!existing.has(item.url)) existing.set(item.url, item);
    for (const source of item.sources || []) if (source.node) nodes.set(source.node, item);
  }
  const counts = { invalid: 0, existing: 0, duplicate: 0, added: 0 };
  const grouped = new Map();
  const rows = [];
  const displaced = new Map();
  const conflicts = [];
  for (const entry of entries) {
    const url = importUrl(entry.url);
    const node = String(entry.browserId ?? '');
    const old = nodes.get(node);
    if (entry.selected === false) continue;
    if (url && old && old.url !== url) {
      conflicts.push({ entry, old });
      if (!entry.saveCopy) continue;
      displaced.set(node, old.id);
    }
    const status = !url ? 'invalid' : existing.has(url) ? 'existing' : grouped.has(url) ? 'duplicate' : 'added';
    counts[status]++;
    rows.push({ entry, status });
    if (!url) continue;
    if (!grouped.has(url)) grouped.set(url, { ...entry, url, existingId: existing.get(url)?.id, sources: [] });
    const sources = grouped.get(url).sources;
    const path = entry.sourcePath || '';
    if ((path || node) && !sources.some(source => source.path === path && source.node === node)) {
      sources.push({ path, node });
    }
  }
  const items = [...grouped.values()];
  return {
    rows, counts, conflicts, items, displaced,
    // 确认前在事务中重新计算，其他标签页更改过匹配或来源时必须重新核对。
    signature: JSON.stringify([items.map(item => [item.url, item.existingId, existing.get(item.url)?.sources]), [...displaced],
      conflicts.map(({ entry, old }) => [entry.browserId, old.id, old.url])]),
  };
}

export function mergeSources(previous = [], incoming = [], displaced = new Set()) {
  const result = previous.map(source => displaced.has(source.node) ? { ...source, node: '' } : source);
  for (const source of incoming) {
    const index = result.findIndex(old => source.node ? source.node === old.node : !old.node && source.path === old.path);
    if (index >= 0) result[index] = source;
    else result.push(source);
  }
  return result;
}

export function portableBookmark(item) {
  const { sources, importBatch, classificationBatch, importEdited, browserId, ...record } = item;
  if (Array.isArray(sources)) {
    record.sources = [...new Set(sources.map(source => source?.path).filter(path => typeof path === 'string' && path))]
      .map(path => ({ path, node: '' }));
  }
  return record;
}

const portableKeys = new Set([
  'minimal_mode', 'theme_mode', 'themeColor_model', 'wallpaper_accent', 'title', 'footer', 'backgroundImage_model', 'show_labels',
  'wallpaper_mode', 'wallpaper_source', 'wallpaper_current', 'wallpaper_auto_random', 'ui_radius', 'ui_blur',
  'ui_glass', 'ui_smooth', 'ui_corner_smoothness', 'text_effect', 'desktop_font', 'clock_seconds', 'grid_tokens',
  'dock_enabled', 'dock_suggest_count', 'dock_magnify', 'dock_size', 'dock_position', 'dock_pinned',
  'icon_default_source',
  'desktop_layout', 'desktop_layout_v2', 'desktop_layout_v3', 'desktop_layout_v4', 'desktop_active_page',
  'ytab_auto_backup_enabled', AUTO_CLASSIFY,
]);
export const portableSetting = record => portableKeys.has(record.key);

// 库中分类不受桌面九宫格容量约束，也不为用途不明的网址推测分组。
export function planLibrary(items, bookmarks, groups) {
  const existing = new Map(bookmarks.map(item => categoryOf(item, groups)).filter(Boolean).map(name => [name.toLowerCase(), name]));
  const topics = new Map();
  let aiCount = 0;
  for (const item of items) {
    const topic = suggestion(item);
    const name = existing.get(topic.category.toLowerCase()) || topic.category || INBOX;
    if (!topics.has(name)) topics.set(name, []);
    topics.get(name).push({ ...item, reason: topic.reason });
    if (topic.viaAI) aiCount++;
  }
  const folders = [...topics].map(([name, entries]) => ({ name, entries }));
  return { aiCount, desktops: [{ name: '书签库', topic: '书签库', count: items.length, folders }] };
}

export function classifySelected(items, ids, groupMap) {
  const names = new Map(items.map(item => categoryOf(item, groupMap)).filter(Boolean).map(name => [name.toLowerCase(), name]));
  return items.filter(item => ids.has(item.id) && !item.classificationLocked).map(item => {
    const choice = suggestion(item);
    return {
      id: item.id, name: item.name, url: item.url, previousCategory: item.category, ...choice,
      category: names.get(choice.category.toLowerCase()) || choice.category,
    };
  });
}
