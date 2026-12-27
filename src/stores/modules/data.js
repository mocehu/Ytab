import { computed, ref, toRaw } from 'vue';
import { ACTIVE_PAGE_KEY, createPage, LAYOUT_KEY } from '@/utils/bookmarkPlan';
import { defineStore } from 'pinia';
import db, { getDB, STORES } from '@/utils/db';
import { sameSiteIcon, siteIconHint } from '@/utils/favicon';
import {
  normalizeAppStoreIcon,
  ICON_DEFAULT_SOURCE_KEY,
  normalizeIconMode,
  normalizeIconSource,
  normalizeIconText,
  normalizeLocalIcon,
  normalizeUrl,
  suggestBookmarkName,
} from '@/utils/link';
import {
  AUTO_CLASSIFY, categoryOf, collectSources, importUrl, portableBookmark, portableSetting, searchLibrary, suggestion,
} from '@/utils/library';
import { commitImport, libraryTransaction, undoImport, updateLibrary } from '@/utils/libraryTransactions';
import { clearPinyinCache } from '@/utils/pinyin';
import { forgetUsage } from '@/utils/usageStorage';

const BACKUP_FORMAT = 'ytab-local-backup';
const BACKUP_VERSION = 4;
const AUTO_BACKUP_KEY = 'ytab_backup_history';
const AUTO_BACKUP_ENABLED_KEY = 'ytab_auto_backup_enabled';
const MAX_BACKUP_HISTORY = 5;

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
  let iconSource = normalizeIconSource(payload?.icon_source);
  if (iconMode === 'custom' && !icon) throw new Error('请先上传自定义图片或 SVG 图标');
  // 快捷添加和导入没有 App Store 选择器，避免把没有图标地址的记录保存成空来源。
  if (iconMode === 'favicon' && iconSource === 'apple-app-store' && !normalizeAppStoreIcon(payload?.site_icon)) {
    iconSource = 'auto';
  }
  const siteIcon = iconMode === 'favicon'
    ? iconSource === 'apple-app-store'
      ? normalizeAppStoreIcon(payload?.site_icon)
      : sameSiteIcon(new URL(url), siteIconHint(url, payload.site_icon))
    : '';
  return {
    url,
    name: name.slice(0, 120),
    icon,
    icon_mode: iconMode,
    site_icon: siteIcon,
    icon_source: iconSource,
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
  let backupTimer = null;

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
  const looseBookmarks = computed(() => urls.value.filter((bookmark) => bookmark.group_id == null && !bookmark.libraryOnly));

  const inboxCount = computed(() => urls.value.filter(item => !categoryOf(item, groupById.value)).length);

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

      const database = await getDB();
      const tx = database.transaction([STORES.GROUPS, STORES.URLS, STORES.SETTINGS]);
      const [localGroups, records, rawSettings] = await Promise.all([
        tx.objectStore(STORES.GROUPS).getAll(), tx.objectStore(STORES.URLS).getAll(),
        tx.objectStore(STORES.SETTINGS).getAll(),
      ]);
      let localUrls = records;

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
          icon_source: normalizeIconSource(bookmark.icon_source),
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
    // 旧版本采集的明细不迁移到最近打开记录。
    for (const key of ['dock_usage', 'dock_suggest_hidden', 'dock_suggest', 'ytab_last_import_undo']) {
      if (Object.hasOwn(settings.value, key)) {
        await db.delete(STORES.SETTINGS, key);
        delete settings.value[key];
      }
    }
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

  const backupHistory = computed(() => {
    const value = settings.value[AUTO_BACKUP_KEY];
    return Array.isArray(value) ? value.filter((item) => item?.payload?.data) : [];
  });

  function isAutoBackupEnabled() {
    return getSetting(AUTO_BACKUP_ENABLED_KEY, true) !== false;
  }

  async function captureBackupPayload({ groups, urls, settings }) {
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        groups: await groups.getAll(),
        urls: (await urls.getAll()).map(portableBookmark),
        settings: (await settings.getAll()).filter(portableSetting),
      },
    };
  }

  async function saveAutomaticBackup(reason = '自动备份') {
    if (!isAutoBackupEnabled()) return;
    const next = await libraryTransaction(async ({ groups, urls, settings, get, put }) => {
      if (await get(AUTO_BACKUP_ENABLED_KEY) === false) return;
      const payload = await captureBackupPayload({ groups, urls, settings });
      const previous = await get(AUTO_BACKUP_KEY);
      const history = [
        { id: Date.now() + '-' + Math.random(), createdAt: payload.exportedAt, reason, payload },
        ...(Array.isArray(previous) ? previous : []),
      ].slice(0, MAX_BACKUP_HISTORY);
      await put(AUTO_BACKUP_KEY, history);
      return history;
    });
    if (next) settings.value = { ...settings.value, [AUTO_BACKUP_KEY]: next };
  }

  function scheduleAutomaticBackup(reason = '自动备份') {
    if (!isAutoBackupEnabled()) return;
    if (backupTimer) clearTimeout(backupTimer);
    backupTimer = setTimeout(() => {
      backupTimer = null;
      saveAutomaticBackup(reason).catch(() => {});
    }, 420);
  }

  async function setAutoBackupEnabled(value) {
    await setSetting(AUTO_BACKUP_ENABLED_KEY, Boolean(value), '修改前自动备份');
  }

  async function restoreBackup(historyId) {
    const record = backupHistory.value.find((item) => item.id === historyId);
    if (!record) throw new Error('找不到这份自动备份');
    const payload = JSON.parse(JSON.stringify(record.payload));
    await saveAutomaticBackup('恢复历史前自动备份');
    await replaceData(payload);
    return { groups: record.payload.data.groups.length, bookmarks: record.payload.data.urls.length };
  }

  function parseBackup(rawPayload) {
    if (!rawPayload || typeof rawPayload !== 'object') throw new Error('备份文件不是有效的 JSON 对象');
    const payload = rawPayload.data && typeof rawPayload.data === 'object' ? rawPayload.data : rawPayload;
    if (!Array.isArray(payload.groups) || !Array.isArray(payload.urls)) {
      throw new Error('备份文件缺少文件夹或书签数据');
    }
    const settingsRecords = readSettingsRecords(payload.settings ?? []);
    if (!settingsRecords) throw new Error('备份文件中的设置数据无效');

    const groupRecords = [];
    const groupIdMap = new Map();
    const usedGroups = new Set();
    const usedUrls = new Set();
    for (const item of payload.groups) {
      if (!item || typeof item.name !== 'string' || !cleanGroupName(item.name)) {
        throw new Error('备份文件包含无效文件夹');
      }
      const id = asId(item.id ?? groupIdMap.size + 1);
      if (!Number.isSafeInteger(id) || id < 1 || usedGroups.has(id)) throw new Error('文件夹 ID 无效或重复');
      usedGroups.add(id);
      groupIdMap.set(item.id, id);
      groupRecords.push({ ...item, id, name: cleanGroupName(item.name), sort: Number(item.sort) || 0 });
    }

    const urlRecords = payload.urls.map((item, index) => {
      if (!item || typeof item.url !== 'string' || !importUrl(normalizeUrl(item.url))) {
        throw new Error(`备份中的第 ${index + 1} 条书签网址无效`);
      }
      const id = asId(item.id ?? index + 1);
      if (!Number.isSafeInteger(id) || id < 1 || usedUrls.has(id)) throw new Error('书签 ID 无效或重复');
      usedUrls.add(id);
      if (item.category != null && typeof item.category !== 'string') throw new Error('书签分类无效');
      if (item.sourcePath != null && typeof item.sourcePath !== 'string') throw new Error('书签目录无效');
      const localIcon = normalizeLocalIcon(item.icon);
      let iconMode = normalizeIconMode(item.icon_mode, localIcon);
      if (iconMode === 'custom' && !localIcon) iconMode = 'favicon';
      const normalizedUrl = normalizeUrl(item.url);
      const iconSource = normalizeIconSource(item.icon_source);
      const siteIcon = iconMode === 'favicon'
        ? iconSource === 'apple-app-store'
          ? normalizeAppStoreIcon(item.site_icon)
          : sameSiteIcon(new URL(normalizedUrl), siteIconHint(normalizedUrl, item.site_icon))
        : '';
      return {
        ...portableBookmark(item),
        id,
        libraryOnly: item.group_id == null && item.libraryOnly === true,
        name: String(item.name || '').trim() || suggestBookmarkName(item.url),
        icon: localIcon,
        icon_mode: iconMode,
        icon_source: iconSource,
        site_icon: siteIcon,
        icon_text: normalizeIconText(item.icon_text),
        url: normalizedUrl,
        group_id: item.group_id == null
          ? null
          : groupIdMap.has(item.group_id)
            ? groupIdMap.get(item.group_id)
            : asId(item.group_id),
      };
    });

    return { groupRecords, urlRecords, settingsRecords: settingsRecords.filter(portableSetting) };
  }

  async function replaceData(rawPayload) {
    const { groupRecords, urlRecords, settingsRecords } = parseBackup(rawPayload);
    clearTimeout(backupTimer);
    await libraryTransaction(async ({ groups, urls, settings, get, put }) => {
      const history = await get(AUTO_BACKUP_KEY);
      await Promise.all([groups.clear(), urls.clear(), settings.clear()]);
      for (const record of groupRecords) await groups.add(record);
      for (const record of urlRecords) await urls.add(record);
      for (const record of settingsRecords) await settings.put(record);
      if (history) await put(AUTO_BACKUP_KEY, history);
    });
    clearPinyinCache();
    await load();
    return { groups: groupRecords.length, bookmarks: urlRecords.length };
  }

  async function mergeData(rawPayload) {
    const { groupRecords, urlRecords } = parseBackup(rawPayload);
    const result = await libraryTransaction(async ({ groups, urls }) => {
      const known = new Set((await urls.getAll()).map(item => item.url));
      const names = new Map((await groups.getAll()).map(group => [group.name.toLowerCase(), group.id]));
      const mapping = new Map();
      let added = 0;
      let folders = 0;
      for (const { id, ...group } of groupRecords) {
        const name = group.name.toLowerCase();
        if (!names.has(name)) {
          names.set(name, await groups.add(group));
          folders++;
        }
        mapping.set(id, names.get(name));
      }
      for (const { id, ...item } of urlRecords) {
        if (!importUrl(item.url) || known.has(item.url)) continue;
        known.add(item.url);
        const target = mapping.get(item.group_id) || null;
        await urls.add({ ...item, group_id: target, libraryOnly: target == null });
        added++;
      }
      return { groups: folders, bookmarks: added };
    });
    await load();
    scheduleAutomaticBackup('合并备份');
    return result;
  }

  // 壁纸请求可能跨越多次设置变更。在同一个事务里核对请求发起时的设置并保存结果。
  async function saveWallpaperSettings(changes, expected = {}) {
    const database = await getDB();
    const tx = database.transaction(STORES.SETTINGS, 'readwrite');
    for (const [key, value] of Object.entries(expected)) {
      const current = (await tx.store.get(key))?.value ?? '';
      // 另一页已完成同一张每日壁纸时，允许复用它。
      if (current !== value && current !== changes[key]) {
        throw new Error('其他标签页已更改壁纸，请刷新后重试');
      }
    }
    const labels = {
      wallpaper_mode: '壁纸模式',
      wallpaper_source: '随机壁纸来源',
      wallpaper_current: '当前随机壁纸',
      wallpaper_auto_random: '随机壁纸自动更换',
    };
    for (const [key, value] of Object.entries(changes)) {
      await tx.store.put({ key, value, description: labels[key] });
    }
    await tx.done;
    settings.value = { ...settings.value, ...changes };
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
    scheduleAutomaticBackup('新建文件夹后的自动备份');
    return saved;
  }

  async function updateDesktopBookmarks(ids, action, name, scope) {
    const selected = new Set(ids.map(Number));
    if (!selected.size || !['group', 'delete'].includes(action)) throw new Error('请选择桌面书签');
    const group = action === 'group' ? newGroup(name, scope) : null;
    const database = await getDB();
    const transaction = database.transaction([STORES.URLS, STORES.GROUPS, STORES.SETTINGS], 'readwrite');
    const store = transaction.objectStore(STORES.URLS);
    const updates = new Map();
    try {
      const records = await Promise.all([...selected].map((id) => store.get(id)));
      if (records.some((record) => !record || record.group_id != null)) {
        throw new Error('所选书签已变动，请刷新后重试');
      }
      if (!group) await forgetUsage(transaction, selected);
      if (group) group.id = await transaction.objectStore(STORES.GROUPS).add(group);
      await Promise.all(records.map((record, index) => {
        if (!group) return store.delete(record.id);
        const updated = { ...record, ...manualLocation(group), group_id: group.id, sort_order: index };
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
    scheduleAutomaticBackup('整理书签后的自动备份');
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
    scheduleAutomaticBackup('重命名文件夹后的自动备份');
    return saved;
  }

  /**
   * 解散文件夹：里面的书签全部回到桌面，文件夹本身消失。
   * 这样不会因为一次误操作丢掉书签。
   */
  async function dissolveGroup(id) {
    const groupId = Number(id);
    if (!groupById.value.has(groupId)) throw new Error('文件夹不存在');
    const movedById = new Map();
    await libraryTransaction(async ({ groups, urls }) => {
      for (const item of await urls.getAll()) {
        if (item.group_id !== groupId) continue;
        const record = { ...item, ...manualLocation(null), group_id: null };
        await urls.put(record);
        movedById.set(item.id, record);
      }
      await groups.delete(groupId);
    });
    groups.value = groups.value.filter((group) => Number(group.id) !== groupId);
    urls.value = urls.value.map((bookmark) => movedById.get(bookmark.id) || bookmark);
    scheduleAutomaticBackup('解散文件夹后的自动备份');
    return movedById.size;
  }

  function manualLocation(group) {
    return {
      libraryOnly: false, importEdited: true, classificationLocked: true,
      category: group?.name || '桌面', categoryReason: '手动选择', classificationBatch: undefined,
    };
  }

  async function addBookmark(payload) {
    const groupId = normalizeGroupId(payload?.group_id);
    if (groupId !== null && !groupById.value.has(groupId)) throw new Error('目标文件夹不存在');
    const data = normalizeBookmark({
      ...payload,
      icon_source: payload?.icon_source ?? getSetting(ICON_DEFAULT_SOURCE_KEY, 'auto'),
    });
    const choice = !groupId && getSetting(AUTO_CLASSIFY, false) === true ? suggestion(data) : null;
    const saved = await db.add(STORES.URLS, {
      ...data,
      ...(groupId ? { classificationLocked: true } : {}),
      ...(choice ? { category: choice.category, categoryReason: choice.reason } : {}),
      libraryOnly: groupId == null && Boolean(payload.libraryOnly),
      group_id: groupId,
      created_at: new Date().toISOString(),
    });
    urls.value = [...urls.value, saved];
    scheduleAutomaticBackup('添加书签后的自动备份');
    return saved;
  }

  /** 保留既有桌面整理入口。外部书签和书签库使用相同的导入事务。 */
  async function importBrowserBookmarks(plan) {
    const { desktops, sourceGroupId } = plan;
    if (sourceGroupId == null) {
      const entries = [];
      const choices = new Map();
      for (const page of desktops) {
        for (const folder of page.folders) {
          for (const entry of folder.entries) {
            entries.push(entry);
            choices.set(entry.url, { include: true, category: page.topic === '待整理' ? '' : folder.name, reason: entry.reason });
          }
        }
      }
      const preview = collectSources(entries, urls.value);
      if (preview.counts.added !== entries.length) throw new Error('书签已变动，请重新预览');
      const result = await applySources({ entries, signature: preview.signature, choices, plan, source: '浏览器收藏夹' });
      return { groups: result.groups, bookmarks: result.added, skipped: plan.skipped };
    }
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
            const record = original.get(entry.id);
            if (!record || record.url !== entry.url || record.name !== entry.name) throw changed;
            await urlStore.put({ ...record, ...position, ...manualLocation(folder) });
            original.delete(entry.id);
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
    scheduleAutomaticBackup('拆分文件夹后的自动备份');
    return { groups: created, bookmarks: plan.count, skipped: plan.skipped };
  }

  async function changeLibrary(task, reason) {
    const result = await task;
    await load();
    scheduleAutomaticBackup(reason);
    return result;
  }

  function applySources(preview) {
    return changeLibrary(commitImport(preview), '导入收藏夹');
  }

  function undoLastImport(expected) {
    if (!expected) return undoImport();
    return changeLibrary(undoImport(expected), '撤销导入');
  }

  function editLibrary(entries, action, value) {
    return changeLibrary(updateLibrary(entries, action, value), '整理书签库');
  }

  async function updateBookmark(id, payload) {
    const existing = urls.value.find((bookmark) => Number(bookmark.id) === Number(id));
    if (!existing) throw new Error('书签不存在或已被删除');
    const groupId = normalizeGroupId(payload?.group_id);
    if (groupId !== null && !groupById.value.has(groupId)) throw new Error('目标文件夹不存在');
    const data = normalizeBookmark({
      ...payload,
      site_icon: payload?.site_icon ?? existing.site_icon,
      icon_source: payload?.icon_source ?? existing.icon_source,
    });
    const libraryOnly = groupId == null && Boolean(payload.libraryOnly);
    const moved = groupId !== existing.group_id || libraryOnly !== Boolean(existing.libraryOnly);
    const saved = await libraryTransaction(async ({ tx, urls }) => {
      const record = await urls.get(existing.id);
      if (!record || record.url !== existing.url || record.name !== existing.name) throw new Error('书签已变动，请刷新后重试');
      const next = { ...record, ...data, group_id: groupId, libraryOnly, importEdited: true };
      if (moved && !libraryOnly) Object.assign(next, manualLocation(groupById.value.get(groupId)));
      if (record.url !== data.url) {
        await forgetUsage(tx, [existing.id]);
        delete next.sources;
        delete next.sourcePath;
        delete next.classificationBatch;
      }
      await urls.put(next);
      return next;
    });
    urls.value = urls.value.map((bookmark) => (Number(bookmark.id) === Number(id) ? saved : bookmark));
    scheduleAutomaticBackup('编辑书签后的自动备份');
    return saved;
  }

  async function deleteBookmark(id) {
    const bookmarkId = Number(id);
    const existing = urls.value.find((bookmark) => Number(bookmark.id) === bookmarkId);
    if (!existing) return;
    await libraryTransaction(async ({ urls, tx }) => {
      await urls.delete(bookmarkId);
      await forgetUsage(tx, [bookmarkId]);
    });
    urls.value = urls.value.filter((bookmark) => Number(bookmark.id) !== bookmarkId);
    scheduleAutomaticBackup('删除书签后的自动备份');
  }

  /** 把书签移动到文件夹（groupId）或桌面（null）。 */
  async function moveBookmark(id, groupId) {
    const bookmarkId = Number(id);
    const target = normalizeGroupId(groupId);
    if (target !== null && !groupById.value.has(target)) throw new Error('目标文件夹不存在');
    const existing = urls.value.find((bookmark) => Number(bookmark.id) === bookmarkId);
    if (!existing) throw new Error('书签不存在或已被删除');
    if (normalizeGroupId(existing.group_id) === target && !existing.libraryOnly) return existing;
    const saved = { ...toRaw(existing), ...manualLocation(groupById.value.get(target)), group_id: target };
    await db.put(STORES.URLS, saved);
    urls.value = urls.value.map((bookmark) => (Number(bookmark.id) === bookmarkId ? saved : bookmark));
    scheduleAutomaticBackup('移动书签后的自动备份');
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
        const updated = { ...record, ...manualLocation(groupById.value.get(target)), group_id: target, sort_order: lastOrder + 1 + index };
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
    scheduleAutomaticBackup('批量移动书签后的自动备份');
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
      const saved = { ...toRaw(bookmark), importEdited: true, sort_order: index };
      await db.put(STORES.URLS, saved);
      updated.set(Number(bookmark.id), saved);
    }
    if (updated.size) {
      urls.value = urls.value.map((bookmark) => updated.get(Number(bookmark.id)) || bookmark);
      scheduleAutomaticBackup('排序书签后的自动备份');
    }
  }

  function searchBookmarks(query, locationFor, usage) {
    return searchLibrary(urls.value, query, groupById.value, locationFor, usage);
  }

  async function exportData() {
    return libraryTransaction(captureBackupPayload, 'readonly');
  }

  async function importData(rawPayload) {
    await saveAutomaticBackup('覆盖导入前自动备份');
    return replaceData(rawPayload);
  }

  async function clearAll() {
    clearTimeout(backupTimer);
    const database = await db.getDB();
    const tx = database.transaction([STORES.GROUPS, STORES.URLS, STORES.SETTINGS], 'readwrite');
    await Promise.all([
      tx.objectStore(STORES.GROUPS).clear(),
      tx.objectStore(STORES.URLS).clear(),
      tx.objectStore(STORES.SETTINGS).clear(),
    ]);
    await tx.done;
    clearPinyinCache();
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
    saveWallpaperSettings,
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
    backupHistory,
    isAutoBackupEnabled,
    saveAutomaticBackup,
    setAutoBackupEnabled,
    restoreBackup,
    undoLastImport,
    inboxCount,
    editLibrary,
    applySources,
    mergeData,
    clearAll,
  };
});

export default useDataStore;
