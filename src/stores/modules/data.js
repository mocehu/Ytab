import { computed, ref } from 'vue';
import { ACTIVE_PAGE_KEY, createPage, LAYOUT_KEY } from '@/utils/bookmarkPlan';
import { defineStore } from 'pinia';
import db, { getDB, STORES } from '@/utils/db';
import { sameSiteIcon, siteIconHint } from '@/utils/favicon';
import {
  normalizeIconMode,
  normalizeIconText,
  normalizeLocalIcon,
  normalizeUrl,
  suggestBookmarkName,
} from '@/utils/link';

const BACKUP_FORMAT = 'ytab-local-backup';
const BACKUP_VERSION = 4;

function cleanGroupName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function asId(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : value;
}

function sortGroups(list) {
  return [...list].sort((a, b) => {
    const bySort = (Number(a.sort) || 0) - (Number(b.sort) || 0);
    if (bySort !== 0) return bySort;
    return Number(a.id) - Number(b.id);
  });
}

function normalizeBookmark(payload) {
  const url = normalizeUrl(payload?.url);
  if (!url) throw new Error('请输入有效的 http 或 https 网址');
  const name = String(payload?.name ?? '').trim() || suggestBookmarkName(url);
  const icon = normalizeLocalIcon(payload?.icon);
  const iconMode = normalizeIconMode(payload?.icon_mode, icon);
  if (iconMode === 'custom' && !icon) throw new Error('请先上传自定义图片或 SVG 图标');
  return {
    url,
    name: name.slice(0, 120),
    icon,
    icon_mode: iconMode,
    site_icon: iconMode === 'favicon' ? sameSiteIcon(new URL(url), siteIconHint(url, payload.site_icon)) : '',
    icon_text: normalizeIconText(payload?.icon_text),
  };
}

/** 0 / '' / undefined 都表示“直接放在桌面”，页面里统一用 null。 */
function normalizeGroupId(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function readSettingsRecords(settings) {
  if (Array.isArray(settings)) {
    return settings
      .filter((item) => item && typeof item.key === 'string')
      .map((item) => ({
        key: item.key,
        value: item.value,
        description: item.description || '',
      }));
  }
  if (settings && typeof settings === 'object') {
    return Object.entries(settings).map(([key, value]) => ({ key, value, description: '' }));
  }
  return null;
}

export const useDataStore = defineStore('data', () => {
  const groups = ref([]);
  const urls = ref([]);
  const settings = ref({});
  const initialized = ref(false);
  const loading = ref(false);

  const groupById = computed(() => new Map(groups.value.map((group) => [Number(group.id), group])));

  const urlsByGroup = computed(() => {
    const map = {};
    for (const group of groups.value) map[Number(group.id)] = [];
    for (const bookmark of urls.value) {
      if (bookmark.group_id == null) continue;
      const key = Number(bookmark.group_id);
      if (!map[key]) map[key] = [];
      map[key].push(bookmark);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => {
        const aOrder = Number.isFinite(Number(a.sort_order)) ? Number(a.sort_order) : Number(a.id);
        const bOrder = Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : Number(b.id);
        return aOrder - bOrder || Number(a.id) - Number(b.id);
      });
    }
    return map;
  });

  // 直接摆在桌面上的书签：不属于任何文件夹。
  const looseBookmarks = computed(() => urls.value.filter((bookmark) => bookmark.group_id == null));

  const stats = computed(() => ({
    groups: groups.value.length,
    bookmarks: urls.value.length,
  }));

  function getSetting(key, fallback = '') {
    if (!Object.prototype.hasOwnProperty.call(settings.value, key)) return fallback;
    return settings.value[key] ?? fallback;
  }

  async function load() {
    loading.value = true;
    try {
      await db.initDefaultData();

      let localGroups = await db.getAll(STORES.GROUPS);
      let localUrls = await db.getAll(STORES.URLS);
      const rawSettings = await db.getAll(STORES.SETTINGS);

      // 旧版本里指向已删除分组的书签，回到桌面继续使用，而不是凭空造一个分组。
      const knownGroups = new Set(localGroups.map((group) => Number(group.id)));
      const orphans = localUrls.filter(
        (bookmark) => bookmark.group_id != null && !knownGroups.has(Number(bookmark.group_id)),
      );
      if (orphans.length > 0) {
        const repaired = [];
        for (const bookmark of orphans) {
          const next = { ...bookmark, group_id: null };
          await db.put(STORES.URLS, next);
          repaired.push(next);
        }
        const repairedById = new Map(repaired.map((bookmark) => [bookmark.id, bookmark]));
        localUrls = localUrls.map((bookmark) => repairedById.get(bookmark.id) || bookmark);
      }

      groups.value = sortGroups(localGroups);
      urls.value = [...localUrls]
        .sort((a, b) => Number(a.id) - Number(b.id))
        .map((bookmark) => ({
          ...bookmark,
          icon: normalizeLocalIcon(bookmark.icon),
          icon_mode: normalizeIconMode(bookmark.icon_mode, bookmark.icon),
          icon_text: normalizeIconText(bookmark.icon_text),
        }));
      settings.value = Object.fromEntries(rawSettings.map((record) => [record.key, record.value]));
      initialized.value = true;
    } finally {
      loading.value = false;
    }
  }

  async function init() {
    if (initialized.value) return;
    await load();
  }

  async function setSetting(key, value, description = '') {
    const existing = await db.getByKey(STORES.SETTINGS, key);
    const record = {
      ...(existing || {}),
      key,
      value,
      description: existing?.description || description,
    };
    await db.put(STORES.SETTINGS, record);
    settings.value = { ...settings.value, [key]: value };
  }

  /** 变更当前桌面时和布局一起提交，旧标签页不能覆盖其他页的新布局。 */
  async function saveLayout(value, selectedId) {
    const database = await getDB();
    const tx = database.transaction(STORES.SETTINGS, 'readwrite');
    const current = await tx.store.get(LAYOUT_KEY);
    if (current?.value?.savedAt !== getSetting(LAYOUT_KEY)?.savedAt) {
      throw new Error('其他标签页已更新桌面，请刷新后重试');
    }
    await tx.store.put({ key: LAYOUT_KEY, value, description: '多桌面布局' });
    if (selectedId !== undefined) {
      await tx.store.put({ key: ACTIVE_PAGE_KEY, value: selectedId, description: '上次打开的桌面' });
    }
    await tx.done;
    const next = { ...settings.value, [LAYOUT_KEY]: value };
    if (selectedId !== undefined) next[ACTIVE_PAGE_KEY] = selectedId;
    settings.value = next;
  }

  function newGroup(rawName, scope) {
    const name = cleanGroupName(rawName);
    if (!name) throw new Error('文件夹名称不能为空');
    if (Array.from(name).length > 40) throw new Error('文件夹名称最多 40 个字符');
    if (groups.value.some((group) => (!scope || scope.has(group.id)) && group.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('已经存在同名文件夹');
    }
    const sort = Math.max(-1, ...groups.value.map((group) => Number(group.sort) || 0)) + 1;
    return { name, sort };
  }

  async function addGroup(rawName, scope) {
    const saved = await db.add(STORES.GROUPS, newGroup(rawName, scope));
    groups.value = sortGroups([...groups.value, saved]);
    return saved;
  }

  async function updateDesktopBookmarks(ids, action, name, scope) {
    const selected = new Set(ids.map(Number));
    if (!selected.size || !['group', 'delete'].includes(action)) throw new Error('请选择桌面书签');
    const group = action === 'group' ? newGroup(name, scope) : null;
    const database = await getDB();
    const transaction = database.transaction([STORES.URLS, STORES.GROUPS], 'readwrite');
    const store = transaction.objectStore(STORES.URLS);
    const updates = new Map();
    try {
      const records = await Promise.all([...selected].map((id) => store.get(id)));
      if (records.some((record) => !record || record.group_id != null)) {
        throw new Error('所选书签已变动，请刷新后重试');
      }
      if (group) group.id = await transaction.objectStore(STORES.GROUPS).add(group);
      await Promise.all(records.map((record, index) => {
        if (!group) return store.delete(record.id);
        const updated = { ...record, group_id: group.id, sort_order: index };
        updates.set(record.id, updated);
        return store.put(updated);
      }));
      await transaction.done;
    } catch (error) {
      try { transaction.abort(); } catch {}
      await transaction.done.catch(() => {});
      throw error;
    }
    if (group) groups.value = sortGroups([...groups.value, group]);
    urls.value = group
      ? urls.value.map((record) => updates.get(record.id) || record)
      : urls.value.filter((record) => !selected.has(record.id));
    return group;
  }

  async function renameGroup(id, rawName, scope) {
    const groupId = Number(id);
    const name = cleanGroupName(rawName);
    if (!name) throw new Error('文件夹名称不能为空');
    if (Array.from(name).length > 40) throw new Error('文件夹名称最多 40 个字符');
    if (groups.value.some((group) => group.id !== groupId && (!scope || scope.has(group.id)) && group.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('已经存在同名文件夹');
    }
    const existing = groups.value.find((group) => Number(group.id) === groupId);
    if (!existing) throw new Error('文件夹不存在');
    const saved = { ...existing, name };
    await db.put(STORES.GROUPS, saved);
    groups.value = sortGroups(groups.value.map((group) => (Number(group.id) === groupId ? saved : group)));
    return saved;
  }

  /**
   * 解散文件夹：里面的书签全部回到桌面，文件夹本身消失。
   * 这样不会因为一次误操作丢掉书签。
   */
  async function dissolveGroup(id) {
    const groupId = Number(id);
    if (!groupById.value.has(groupId)) throw new Error('文件夹不存在');
    const moved = urls.value.filter((bookmark) => Number(bookmark.group_id) === groupId);
    for (const bookmark of moved) await db.put(STORES.URLS, { ...bookmark, group_id: null });
    await db.delete(STORES.GROUPS, groupId);
    groups.value = groups.value.filter((group) => Number(group.id) !== groupId);
    const movedById = new Map(moved.map((bookmark) => [bookmark.id, { ...bookmark, group_id: null }]));
    urls.value = urls.value.map((bookmark) => movedById.get(bookmark.id) || bookmark);
    return moved.length;
  }

  async function addBookmark(payload) {
    const groupId = normalizeGroupId(payload?.group_id);
    if (groupId !== null && !groupById.value.has(groupId)) throw new Error('目标文件夹不存在');
    const data = normalizeBookmark(payload);
    const saved = await db.add(STORES.URLS, {
      ...data,
      group_id: groupId,
      created_at: new Date().toISOString(),
    });
    urls.value = [...urls.value, saved];
    return saved;
  }

  /** 将确认过的归类结果、文件夹和多桌面布局放在同一笔事务里提交。 */
  async function importBrowserBookmarks(plan) {
    const { desktops, sourceGroupId } = plan;
    if (!plan.count) throw new Error('没有需要整理的书签');
    const database = await getDB();
    const tx = database.transaction([STORES.GROUPS, STORES.URLS, STORES.SETTINGS], 'readwrite');
    const groupStore = tx.objectStore(STORES.GROUPS);
    const urlStore = tx.objectStore(STORES.URLS);
    const settingStore = tx.objectStore(STORES.SETTINGS);
    const changed = new Error('书签或桌面已变动，请刷新后重新预览');
    const now = new Date().toISOString();
    let created = 0;
    let firstPageId;
    try {
      const [saved, allGroups, allUrls] = await Promise.all([
        settingStore.get(LAYOUT_KEY), groupStore.getAll(), urlStore.getAll(),
      ]);
      const layout = saved?.value;
      if (!layout || layout.savedAt !== plan.savedAt) throw changed;
      const byId = new Map(allGroups.map((group) => [group.id, group]));
      const existingUrls = new Set(allUrls.map((entry) => normalizeUrl(entry.url)));
      const counts = new Map();
      const nextOrder = new Map();
      const original = new Map();
      for (const entry of allUrls) {
        const id = entry.group_id;
        counts.set(id, (counts.get(id) || 0) + 1);
        const order = Number.isFinite(Number(entry.sort_order)) ? Number(entry.sort_order) : Number(entry.id);
        nextOrder.set(id, Math.max(nextOrder.get(id) || 0, order + 1));
        if (sourceGroupId != null && id === sourceGroupId) original.set(entry.id, entry);
      }

      let sort = allGroups.reduce((max, group) => Math.max(max, Number(group.sort) || 0), -1) + 1;
      for (const target of desktops) {
        let page = layout.pages.find((item) => item.id === target.id);
        if (!page) {
          if (target.id) throw changed;
          page = createPage(target.name);
          layout.pages.push(page);
        }
        page.topic = target.topic;
        firstPageId ||= page.id;
        for (const folder of target.folders) {
          let groupId = folder.id;
          if (groupId == null) {
            groupId = await groupStore.add({ name: folder.name, sort: sort++, created_at: now });
            page.items.push({ type: 'folder', groupId, autoSize: true });
            created++;
          } else if (byId.get(groupId)?.name !== folder.name || (counts.get(groupId) || 0) !== folder.previous) {
            throw changed;
          }

          let order = nextOrder.get(groupId) || 0;
          for (const entry of folder.entries) {
            const position = { group_id: groupId, sort_order: order++ };
            if (sourceGroupId != null) {
              const record = original.get(entry.id);
              if (!record || record.url !== entry.url || record.name !== entry.name) throw changed;
              await urlStore.put({ ...record, ...position });
              original.delete(entry.id);
            } else {
              const bookmark = normalizeBookmark({ name: entry.name, url: entry.url });
              if (existingUrls.has(bookmark.url)) throw changed;
              existingUrls.add(bookmark.url);
              await urlStore.add({ ...bookmark, ...position, sourcePath: entry.sourcePath || '', created_at: now });
            }
          }
        }
      }
      if (sourceGroupId != null) {
        if (original.size || !byId.has(sourceGroupId)) throw changed;
        await groupStore.delete(sourceGroupId);
        for (const page of layout.pages) {
          page.items = page.items.filter((item) => item.groupId !== sourceGroupId);
          page.hiddenIds = page.hiddenIds.filter((id) => id !== sourceGroupId);
        }
      }
      layout.savedAt = now;
      await settingStore.put(saved);
      await settingStore.put({ key: ACTIVE_PAGE_KEY, value: firstPageId });
      await tx.done;
    } catch (error) {
      try { tx.abort(); } catch {}
      await tx.done.catch(() => {});
      throw error;
    }
    await load();
    return { groups: created, bookmarks: plan.count, skipped: plan.skipped };
  }

  async function updateBookmark(id, payload) {
    const existing = urls.value.find((bookmark) => Number(bookmark.id) === Number(id));
    if (!existing) throw new Error('书签不存在或已被删除');
    const groupId = normalizeGroupId(payload?.group_id);
    if (groupId !== null && !groupById.value.has(groupId)) throw new Error('目标文件夹不存在');
    const data = normalizeBookmark({ ...payload, site_icon: existing.site_icon });
    const saved = { ...existing, ...data, group_id: groupId };
    await db.put(STORES.URLS, saved);
    urls.value = urls.value.map((bookmark) => (Number(bookmark.id) === Number(id) ? saved : bookmark));
    return saved;
  }

  async function deleteBookmark(id) {
    const bookmarkId = Number(id);
    const existing = urls.value.find((bookmark) => Number(bookmark.id) === bookmarkId);
    if (!existing) return;
    await db.delete(STORES.URLS, bookmarkId);
    urls.value = urls.value.filter((bookmark) => Number(bookmark.id) !== bookmarkId);
  }

  /** 把书签移动到文件夹（groupId）或桌面（null）。 */
  async function moveBookmark(id, groupId) {
    const bookmarkId = Number(id);
    const target = normalizeGroupId(groupId);
    if (target !== null && !groupById.value.has(target)) throw new Error('目标文件夹不存在');
    const existing = urls.value.find((bookmark) => Number(bookmark.id) === bookmarkId);
    if (!existing) throw new Error('书签不存在或已被删除');
    if (normalizeGroupId(existing.group_id) === target) return existing;
    const saved = { ...existing, group_id: target };
    await db.put(STORES.URLS, saved);
    urls.value = urls.value.map((bookmark) => (Number(bookmark.id) === bookmarkId ? saved : bookmark));
    return saved;
  }

  /**
   * 把多枚桌面书签一次放进已有文件夹。
   * 追加到目标文件夹末尾，同时保留书签原有内容与图标。
   */
  async function moveBookmarksToGroup(ids, groupId) {
    const target = normalizeGroupId(groupId);
    if (target === null || !groupById.value.has(target)) throw new Error('目标文件夹不存在');
    const selected = [...new Set(
      (ids || []).map(Number).filter((id) => Number.isFinite(id) && id > 0),
    )];
    if (!selected.length) throw new Error('请选择要移动的书签');

    const database = await getDB();
    const transaction = database.transaction(STORES.URLS, 'readwrite');
    const store = transaction.objectStore(STORES.URLS);
    const updates = new Map();
    try {
      const allRecords = await store.getAll();
      const records = await Promise.all(selected.map((id) => store.get(id)));
      if (records.some((record) => !record || record.group_id != null)) {
        throw new Error('所选书签已变动，请刷新后重试');
      }
      const members = allRecords.filter((record) => normalizeGroupId(record.group_id) === target);
      const lastOrder = members.reduce((max, record) => {
        const order = Number.isFinite(Number(record.sort_order))
          ? Number(record.sort_order)
          : Number(record.id) || 0;
        return Math.max(max, order);
      }, -1);
      await Promise.all(records.map((record, index) => {
        const updated = { ...record, group_id: target, sort_order: lastOrder + 1 + index };
        updates.set(Number(record.id), updated);
        return store.put(updated);
      }));
      await transaction.done;
    } catch (error) {
      try { transaction.abort(); } catch {}
      await transaction.done.catch(() => {});
      throw error;
    }
    urls.value = urls.value.map((record) => updates.get(Number(record.id)) || record);
    return [...updates.values()];
  }

  /** 保存文件夹内的子项顺序；不影响桌面卡片布局。 */
  async function reorderGroupBookmarks(groupId, orderedIds) {
    const target = normalizeGroupId(groupId);
    if (target === null) throw new Error('文件夹不存在');
    const members = urls.value.filter((bookmark) => normalizeGroupId(bookmark.group_id) === target);
    const memberById = new Map(members.map((bookmark) => [Number(bookmark.id), bookmark]));
    const seen = new Set();
    const ordered = [];
    for (const rawId of orderedIds || []) {
      const id = Number(rawId);
      if (!memberById.has(id) || seen.has(id)) continue;
      seen.add(id);
      ordered.push(memberById.get(id));
    }
    for (const bookmark of members) {
      if (!seen.has(Number(bookmark.id))) ordered.push(bookmark);
    }
    const updated = new Map();
    for (let index = 0; index < ordered.length; index += 1) {
      const bookmark = ordered[index];
      if (Number(bookmark.sort_order) === index) continue;
      const saved = { ...bookmark, sort_order: index };
      await db.put(STORES.URLS, saved);
      updated.set(Number(bookmark.id), saved);
    }
    if (updated.size) {
      urls.value = urls.value.map((bookmark) => updated.get(Number(bookmark.id)) || bookmark);
    }
  }

  function searchBookmarks(query, locationFor) {
    const needle = String(query ?? '').trim().toLowerCase();
    if (!needle) return [];
    return urls.value.filter((bookmark) => {
      const groupName = bookmark.group_id == null
        ? '桌面'
        : groupById.value.get(Number(bookmark.group_id))?.name || '';
      return [bookmark.name, bookmark.url, groupName, bookmark.sourcePath, locationFor?.(bookmark)]
        .filter(Boolean)
        .some((text) => String(text).toLowerCase().includes(needle));
    });
  }

  async function exportData() {
    const settingsRecords = await db.getAll(STORES.SETTINGS);
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        groups: await db.getAll(STORES.GROUPS),
        urls: await db.getAll(STORES.URLS),
        settings: settingsRecords,
      },
    };
  }

  async function importData(rawPayload) {
    if (!rawPayload || typeof rawPayload !== 'object') throw new Error('备份文件不是有效的 JSON 对象');
    const payload = rawPayload.data && typeof rawPayload.data === 'object' ? rawPayload.data : rawPayload;
    if (!Array.isArray(payload.groups) || !Array.isArray(payload.urls)) {
      throw new Error('备份文件缺少文件夹或书签数据');
    }
    const settingsRecords = readSettingsRecords(payload.settings ?? []);
    if (!settingsRecords) throw new Error('备份文件中的设置数据无效');

    const groupRecords = [];
    const groupIdMap = new Map();
    for (const item of payload.groups) {
      if (!item || typeof item.name !== 'string' || !cleanGroupName(item.name)) {
        throw new Error('备份文件包含无效文件夹');
      }
      const id = asId(item.id ?? `group-${groupIdMap.size + 1}`);
      groupIdMap.set(item.id, id);
      groupRecords.push({ ...item, id, name: cleanGroupName(item.name), sort: Number(item.sort) || 0 });
    }

    const urlRecords = payload.urls.map((item, index) => {
      if (!item || typeof item.url !== 'string' || !normalizeUrl(item.url)) {
        throw new Error(`备份中的第 ${index + 1} 条书签网址无效`);
      }
      const localIcon = normalizeLocalIcon(item.icon);
      let iconMode = normalizeIconMode(item.icon_mode, localIcon);
      if (iconMode === 'custom' && !localIcon) iconMode = 'favicon';
      return {
        ...item,
        id: asId(item.id ?? `url-${index + 1}`),
        name: String(item.name || '').trim() || suggestBookmarkName(item.url),
        icon: localIcon,
        icon_mode: iconMode,
        icon_text: normalizeIconText(item.icon_text),
        url: normalizeUrl(item.url),
        group_id: item.group_id == null
          ? null
          : groupIdMap.has(item.group_id)
            ? groupIdMap.get(item.group_id)
            : asId(item.group_id),
      };
    });

    const database = await db.getDB();
    const tx = database.transaction([STORES.GROUPS, STORES.URLS, STORES.SETTINGS], 'readwrite');
    await Promise.all([
      tx.objectStore(STORES.GROUPS).clear(),
      tx.objectStore(STORES.URLS).clear(),
      tx.objectStore(STORES.SETTINGS).clear(),
    ]);
    for (const record of groupRecords) await tx.objectStore(STORES.GROUPS).put(record);
    for (const record of urlRecords) await tx.objectStore(STORES.URLS).put(record);
    for (const record of settingsRecords) {
      await tx.objectStore(STORES.SETTINGS).put({
        ...record,
        key: record.key,
        value: record.value ?? '',
        description: record.description || '',
      });
    }
    await tx.done;

    await load();
    return { groups: groupRecords.length, bookmarks: urlRecords.length };
  }

  async function clearAll() {
    const database = await db.getDB();
    const tx = database.transaction([STORES.GROUPS, STORES.URLS, STORES.SETTINGS], 'readwrite');
    await Promise.all([
      tx.objectStore(STORES.GROUPS).clear(),
      tx.objectStore(STORES.URLS).clear(),
      tx.objectStore(STORES.SETTINGS).clear(),
    ]);
    await tx.done;
    await db.initDefaultData();
    await load();
  }

  return {
    groups,
    urls,
    settings,
    initialized,
    loading,
    groupById,
    urlsByGroup,
    looseBookmarks,
    stats,
    getSetting,
    load,
    init,
    setSetting,
    saveLayout,
    addGroup,
    renameGroup,
    dissolveGroup,
    addBookmark,
    importBrowserBookmarks,
    updateBookmark,
    deleteBookmark,
    updateDesktopBookmarks,
    moveBookmark,
    moveBookmarksToGroup,
    reorderGroupBookmarks,
    searchBookmarks,
    exportData,
    importData,
    clearAll,
  };
});

export default useDataStore;
