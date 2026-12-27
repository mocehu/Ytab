import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import useDataStore from '@/stores/modules/data';
import { computeAutoSize, getCapacity, getLayout, isGridSize } from '@/utils/gridHelper';

import { ACTIVE_PAGE_KEY, createPage, LAYOUT_KEY, pageGroupIds, planBookmarkImport } from '@/utils/bookmarkPlan';

export { LAYOUT_KEY };
export const LEGACY_LAYOUT_KEY_V2 = 'desktop_layout_v2';
export const LEGACY_LAYOUT_KEY = 'desktop_layout';
export const ADD_TILE_ID = 'add-bookmark';

const BOOKMARK_SIZE = '1x1';

function buildFolderItem(groupId, size, autoSize = true) {
  const numeric = Number(groupId);
  return {
    id: `folder-${numeric}`,
    type: 'folder',
    groupId: numeric,
    size: isGridSize(size) ? size : '1x1',
    autoSize,
  };
}

function buildBookmarkItem(urlId) {
  const numeric = Number(urlId);
  return { id: `bookmark-${numeric}`, type: 'bookmark', urlId: numeric, size: BOOKMARK_SIZE };
}

function buildAddItem() {
  return { id: ADD_TILE_ID, type: 'add', size: BOOKMARK_SIZE };
}

/** 桌面的添加书签按钮始终只有一个、始终是 1×1，并排在所有卡片之后。 */
function withAddTile(list) {
  return [...(list || []).filter((item) => item?.type !== 'add'), buildAddItem()];
}

export function isPageEmpty(page) {
  return !page.hiddenIds.length && page.items.every((item) => item.type === 'add');
}

/** 生成默认桌面：按文件夹顺序排列，再把直接放在桌面的书签接在后面。 */
export function buildDefaultItems(groups, looseBookmarks) {
  const folders = [...groups]
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || Number(a.id) - Number(b.id))
    .map((group) => buildFolderItem(group.id, computeAutoSize(0)));
  const tiles = [...(looseBookmarks || [])]
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((bookmark) => buildBookmarkItem(bookmark.id));
  return [...folders, ...tiles];
}

function normalizeItems(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      if (item.type === 'bookmark' && Number.isFinite(Number(item.urlId))) {
        return buildBookmarkItem(item.urlId);
      }
      if (Number.isFinite(Number(item.groupId))) {
        return buildFolderItem(item.groupId, item.size, item.autoSize !== false);
      }
      return null;
    })
    .filter(Boolean);
}

/** v2：每个分组一个组件，没有桌面书签。 */
function normalizeV2(value) {
  if (!value || typeof value !== 'object' || value.version !== 2 || !Array.isArray(value.widgets)) return null;
  return value.widgets
    .filter((widget) => widget && Number.isFinite(Number(widget.groupId)))
    .map((widget) => buildFolderItem(widget.groupId, widget.size, widget.autoSize !== false));
}

/**
 * v1：桌面保存的是 folder-* / icon-* 混排的 items。
 * 现在按分组归并为文件夹，保留原有顺序和手动尺寸；icon 项交给桌面书签去补齐。
 */
function migrateLegacyItems(value, groups) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.items)) return null;
  const groupByOldId = new Map(groups.map((group) => [Number(group.id), group]));
  const groupByName = new Map(groups.map((group) => [group.name, group]));
  const result = [];

  for (const item of value.items) {
    if (!item || typeof item !== 'object') continue;
    if (String(item.id || '').startsWith('icon-') || item.type === 'icon') continue;

    let groupId = null;
    const rawGroupId = item.groupId ?? item.group_id ?? String(item.id || '').replace(/^folder-/, '');
    if (groupByOldId.has(Number(rawGroupId))) groupId = Number(rawGroupId);
    else if (item.folderName && groupByName.has(item.folderName)) groupId = Number(groupByName.get(item.folderName).id);
    if (!Number.isFinite(groupId) || !groupByOldId.has(groupId)) continue;

    const exists = result.find((widget) => widget.groupId === groupId);
    if (exists) {
      if (!exists.manual && item.size) {
        exists.size = item.size;
        exists.autoSize = false;
        exists.manual = true;
      }
      continue;
    }

    result.push({
      ...buildFolderItem(groupId, item.size),
      autoSize: !item.size,
      manual: Boolean(item.size),
    });
  }

  return result.map(({ manual, ...widget }) => widget);
}

export const useDesktopStore = defineStore('desktop', () => {
  const data = useDataStore();
  const pages = ref([createPage('主桌面')]);
  const activeId = ref(pages.value[0].id);
  const activePage = computed(() => pages.value.find((page) => page.id === activeId.value) || pages.value[0]);
  const items = computed({
    get: () => activePage.value.items,
    set: (next) => { activePage.value.items = next; },
  });
  const initialized = ref(false);
  const editMode = ref(false);
  const dragItemId = ref(null);
  const dropTargetId = ref(null);
  let saveQueue = Promise.resolve();

  const folderItems = computed(() => items.value.filter((item) => item.type === 'folder'));
  const bookmarkItems = computed(() => items.value.filter((item) => item.type === 'bookmark'));
  const widgetItems = computed(() => items.value.filter((item) => item.type !== 'add'));
  const activeGroupIds = computed(() => pageGroupIds(activePage.value));
  const hiddenGroups = computed(() => activePage.value.hiddenIds.map((id) => data.groupById.get(id)).filter(Boolean));
  const locations = computed(() => {
    const index = new Map();
    for (const page of pages.value) {
      for (const item of page.items) if (item.type !== 'add') index.set(item.id, page);
      for (const id of page.hiddenIds) index.set(`folder-${id}`, page);
    }
    return index;
  });

  function pageFor(bookmark) {
    const key = bookmark.group_id == null ? `bookmark-${bookmark.id}` : `folder-${bookmark.group_id}`;
    return locations.value.get(key) || activePage.value;
  }

  function locationFor(bookmark) {
    if (bookmark.libraryOnly) return '书签库 / ' + (bookmark.category || '待整理');
    const folder = data.groupById.get(Number(bookmark.group_id));
    return [pageFor(bookmark).name, folder?.name].filter(Boolean).join(' / ');
  }

  function countPage(page) {
    let count = page.items.filter((item) => item.type === 'bookmark').length;
    for (const id of pageGroupIds(page)) count += data.urlsByGroup[id]?.length || 0;
    return count;
  }

  /** 每个文件夹（包括已隐藏的）和散放书签只属于一个桌面。 */
  function reconcile(list, fallbackId) {
    const remainingGroups = new Set(data.groups.map((group) => Number(group.id)));
    const remainingUrls = new Set(data.looseBookmarks.map((bookmark) => Number(bookmark.id)));
    for (const page of list) {
      const valid = [];
      for (const item of page.items) {
        if (item.type === 'bookmark' && remainingUrls.delete(item.urlId)) {
          valid.push(buildBookmarkItem(item.urlId));
        } else if (item.type === 'folder' && remainingGroups.delete(item.groupId)) {
          const size = item.autoSize ? computeAutoSize(data.urlsByGroup[item.groupId]?.length || 0) : item.size;
          valid.push(buildFolderItem(item.groupId, size, item.autoSize));
        }
      }
      page.items = withAddTile(valid);
      page.hiddenIds = page.hiddenIds.filter((id) => remainingGroups.delete(id));
    }
    const fallback = list.find((page) => page.id === fallbackId) || list[0];
    fallback.hiddenIds.push(...remainingGroups);
    fallback.items = withAddTile([...fallback.items, ...Array.from(remainingUrls, buildBookmarkItem)]);
    return list;
  }

  function snapshot(list) {
    return list.map((page) => ({
      id: page.id, name: page.name, topic: page.topic,
      items: page.items.filter((item) => item.type !== 'add').map((item) => ({ ...item })),
      hiddenIds: [...page.hiddenIds],
    }));
  }

  function flush() {
    return saveQueue;
  }

  function persist(list = pages.value, selectedId) {
    const value = { version: 4, pages: snapshot(list), savedAt: new Date().toISOString() };
    saveQueue = saveQueue.catch(() => {}).then(() => data.saveLayout(value, selectedId));
    return saveQueue;
  }

  // 管理操作先保存候选布局，写入失败时保持原有桌面、顺序和选中状态。
  async function commitPages(next, selectedId) {
    if (dragItemId.value) throw new Error('请先结束拖动');
    await persist(next, selectedId);
    pages.value = next;
    if (selectedId !== undefined) {
      editMode.value = false;
      activeId.value = selectedId;
    }
  }

  async function init(force = false) {
    if (initialized.value && !force) return;
    await data.init();
    const saved = data.getSetting(LAYOUT_KEY, null);
    const list = [];
    if (saved?.version === 4 && Array.isArray(saved.pages)) {
      for (const page of saved.pages) {
        if (!page?.id || typeof page.name !== 'string' || !page.name.trim() || list.some((p) => p.id === page.id)) continue;
        list.push({
          id: page.id, name: page.name, topic: page.topic,
          items: normalizeItems(page.items),
          hiddenIds: Array.isArray(page.hiddenIds) ? page.hiddenIds.map(Number) : [],
        });
      }
    }
    const migrating = !list.length;
    if (migrating) {
      const v3 = data.getSetting('desktop_layout_v3', null);
      const base = (v3?.version === 3 && Array.isArray(v3.items) ? normalizeItems(v3.items) : null)
        || normalizeV2(data.getSetting(LEGACY_LAYOUT_KEY_V2, null))
        || migrateLegacyItems(data.getSetting(LEGACY_LAYOUT_KEY, null), data.groups)
        || buildDefaultItems(data.groups, data.looseBookmarks);
      list.push({ ...createPage('主桌面'), items: base });
    }
    pages.value = reconcile(list, list[0].id);
    const selected = data.getSetting(ACTIVE_PAGE_KEY);
    activeId.value = list.some((page) => page.id === selected) ? selected : list[0].id;
    initialized.value = true;
    if (migrating) await persist();
  }

  async function switchPage(id) {
    if (!pages.value.some((page) => page.id === id) || dragItemId.value) return;
    await data.setSetting(ACTIVE_PAGE_KEY, id, '上次打开的桌面');
    editMode.value = false;
    activeId.value = id;
  }

  function validateName(raw, exceptId) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!name || Array.from(name).length > 20) throw new Error('桌面名称需要 1 到 20 个字符');
    if (pages.value.some((page) => page.id !== exceptId && page.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('已经存在同名桌面');
    }
    return name;
  }

  async function addPage(raw) {
    const page = createPage(validateName(raw));
    page.items = withAddTile([]);
    await commitPages([...pages.value, page], page.id);
  }

  async function renamePage(raw, id = activeId.value) {
    const page = pages.value.find((entry) => entry.id === id);
    if (!page) throw new Error('找不到此桌面');
    const name = validateName(raw, id);
    if (name === page.name) return;
    await commitPages(pages.value.map((entry) => entry === page ? { ...page, name } : entry));
  }

  async function reorderPages(ids) {
    const byId = new Map(pages.value.map((page) => [page.id, page]));
    if (ids.length !== byId.size || new Set(ids).size !== ids.length || ids.some((id) => !byId.has(id))) {
      throw new Error('桌面列表已变动，请重新排序');
    }
    if (ids.every((id, index) => id === pages.value[index].id)) return;
    await commitPages(ids.map((id) => byId.get(id)));
  }

  async function removeEmptyPage(id = activeId.value) {
    const index = pages.value.findIndex((page) => page.id === id);
    if (pages.value.length < 2 || index < 0 || !isPageEmpty(pages.value[index])) {
      throw new Error('只能移除空桌面，并且至少保留一个桌面');
    }
    const next = pages.value.filter((page) => page.id !== id);
    const neighbor = next[index] || next[index - 1];
    await commitPages(next, id === activeId.value ? neighbor.id : undefined);
  }

  function checkFolderNames(target, incomingIds) {
    const names = new Set([...pageGroupIds(target)].map((id) => data.groupById.get(id)?.name.toLowerCase()));
    for (const id of incomingIds) {
      const name = data.groupById.get(id)?.name;
      if (name && names.has(name.toLowerCase())) {
        throw new Error(`两个桌面都有「${name}」文件夹，请先重命名其中一个`);
      }
    }
  }

  async function mergePage(sourceId, targetId) {
    const source = pages.value.find((page) => page.id === sourceId);
    const target = pages.value.find((page) => page.id === targetId);
    if (!source || !target || source === target) throw new Error('请选择其他桌面');
    checkFolderNames(target, pageGroupIds(source));
    const merged = {
      ...target,
      items: withAddTile([...target.items, ...source.items]),
      hiddenIds: [...target.hiddenIds, ...source.hiddenIds],
    };
    const next = pages.value.filter((page) => page !== source).map((page) => page === target ? merged : page);
    await commitPages(next, sourceId === activeId.value ? targetId : undefined);
  }

  async function moveFolder(groupId, targetId, newName) {
    const page = targetId ? pages.value.find((item) => item.id === targetId) : createPage(validateName(newName));
    const folder = getFolderItem(groupId);
    if (!page || !folder || page === activePage.value) throw new Error('请选择其他桌面');
    checkFolderNames(page, [folder.groupId]);
    const target = { ...page, items: withAddTile([...page.items, folder]) };
    const next = pages.value.map((entry) => {
      if (entry === activePage.value) return { ...entry, items: entry.items.filter((item) => item !== folder) };
      return entry === page ? target : entry;
    });
    if (!targetId) next.push(target);
    await commitPages(next, target.id);
  }

  function previewImport(entries, sourceGroupId = null) {
    const plan = planBookmarkImport(entries, pages.value, data.groups, data.urls, sourceGroupId);
    return { ...plan, savedAt: data.getSetting(LAYOUT_KEY)?.savedAt };
  }

  async function applyImport(plan) {
    await saveQueue;
    const result = await data.importBrowserBookmarks(plan);
    editMode.value = false;
    await init(true);
    return result;
  }

  function findItem(id) {
    return items.value.find((item) => item.id === id);
  }

  function getFolderItem(groupId) {
    const numeric = Number(groupId);
    return folderItems.value.find((item) => Number(item.groupId) === numeric) || null;
  }

  function getBookmarkItem(urlId) {
    const numeric = Number(urlId);
    return bookmarkItems.value.find((item) => Number(item.urlId) === numeric) || null;
  }

  async function ensureFolder(groupId) {
    const numeric = Number(groupId);
    if (!data.groupById.has(numeric)) return null;
    const owner = locations.value.get(`folder-${numeric}`) || activePage.value;
    const existing = owner.items.find((item) => item.groupId === numeric);
    if (existing) return existing;
    owner.hiddenIds = owner.hiddenIds.filter((id) => id !== numeric);
    const count = (data.urlsByGroup[numeric] || []).length;
    const item = buildFolderItem(numeric, computeAutoSize(count), true);
    owner.items = withAddTile([...owner.items, item]);
    await persist();
    return item;
  }

  async function ensureBookmarkItem(urlId) {
    const numeric = Number(urlId);
    const existing = locations.value.get(`bookmark-${numeric}`)?.items.find((item) => item.urlId === numeric);
    if (existing) return existing;
    const bookmark = data.urls.find((entry) => Number(entry.id) === numeric);
    if (!bookmark || bookmark.group_id != null) return null;
    const item = buildBookmarkItem(numeric);
    items.value = withAddTile([...items.value, item]);
    await persist();
    return item;
  }

  async function removeItem(id) {
    const item = findItem(id);
    if (!item) return;
    if (item.type === 'folder') activePage.value.hiddenIds.push(item.groupId);
    items.value = items.value.filter((entry) => entry.id !== item.id);
    await persist();
  }

  async function updateSize(id, size) {
    if (!isGridSize(size)) return;
    const item = findItem(id);
    if (!item || item.type !== 'folder') return;
    items.value = items.value.map((entry) =>
      entry.id === item.id ? { ...entry, size, autoSize: false } : entry,
    );
    await persist();
  }

  /** 重新交由书签数量决定尺寸；大文件夹自动扩展到 15 格或 25 格。 */
  async function setAutoSize(id) {
    const item = findItem(id);
    if (!item || item.type !== 'folder') return;
    const count = (data.urlsByGroup[Number(item.groupId)] || []).length;
    items.value = items.value.map((entry) =>
      entry.id === item.id ? { ...entry, size: computeAutoSize(count), autoSize: true } : entry,
    );
    await persist();
  }

  async function reorder(next) {
    const ids = (Array.isArray(next) ? next : []).map((entry) => (typeof entry === 'string' ? entry : entry?.id));
    const byId = new Map(items.value.map((item) => [item.id, item]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    for (const item of items.value) {
      if (!ordered.some((entry) => entry.id === item.id)) ordered.push(item);
    }
    items.value = withAddTile(ordered);
    await persist();
  }

  /** 新建文件夹：数据层建分组，桌面立即出现一块空网格。 */
  async function addFolder(name) {
    const saved = await data.addGroup(name, activeGroupIds.value);
    const count = (data.urlsByGroup[Number(saved.id)] || []).length;
    items.value = withAddTile([...items.value, buildFolderItem(saved.id, computeAutoSize(count), true)]);
    await persist();
    return saved;
  }

  async function renameFolder(groupId, name) {
    return data.renameGroup(groupId, name, activeGroupIds.value);
  }

  /** 解散文件夹：书签回到桌面，文件夹与其中的分类信息一起消失。 */
  async function dissolveFolder(groupId) {
    const numeric = Number(groupId);
    const moved = await data.dissolveGroup(numeric);
    items.value = items.value.filter(
      (item) => !(item.type === 'folder' && Number(item.groupId) === numeric),
    );
    await syncWithData();
    return moved;
  }

  async function moveBookmarkToFolder(urlId, groupId) {
    const moved = await data.moveBookmark(urlId, groupId);
    await syncWithData();
    return moved;
  }

  async function moveBookmarksToFolder(urlIds, groupId) {
    const moved = await data.moveBookmarksToGroup(urlIds, groupId);
    await syncWithData();
    return moved;
  }

  async function resetLayout() {
    const groups = data.groups.filter((group) => activeGroupIds.value.has(group.id));
    const loose = data.looseBookmarks.filter((bookmark) => pageFor(bookmark).id === activeId.value);
    activePage.value.hiddenIds = [];
    items.value = withAddTile(buildDefaultItems(groups, loose));
    await syncWithData();
  }

  /** 在所有桌面同步增删、尺寸和位置。编辑时可显式指定散放书签的目标桌面。 */
  async function syncWithData(pageId = activeId.value, looseId = null) {
    if (looseId != null) {
      const from = locations.value.get(`bookmark-${looseId}`);
      if (from && from.id !== pageId) from.items = from.items.filter((item) => item.urlId !== looseId);
    }
    reconcile(pages.value, pageId);
    await persist();
  }

  function setEditMode(value) {
    editMode.value = Boolean(value);
  }

  function toggleEditMode() {
    editMode.value = !editMode.value;
  }

  function startDrag(itemId) {
    dragItemId.value = itemId || null;
    dropTargetId.value = null;
  }

  function setDropTarget(itemId) {
    dropTargetId.value = itemId || null;
  }

  function endDrag() {
    dragItemId.value = null;
    dropTargetId.value = null;
  }

  function getCapacityFor(item) {
    return getLayout(item.size).cols * getLayout(item.size).rows;
  }

  return {
    pages,
    activeId,
    activePage,
    activeGroupIds,
    countPage,
    pageFor,
    locationFor,
    addPage,
    renamePage,
    reorderPages,
    removeEmptyPage,
    mergePage,
    switchPage,
    moveFolder,
    previewImport,
    applyImport,
    items,
    initialized,
    editMode,
    dragItemId,
    dropTargetId,
    folderItems,
    bookmarkItems,
    widgetItems,
    hiddenGroups,
    init,
    flush,
    persist,
    findItem,
    getFolderItem,
    getBookmarkItem,
    ensureFolder,
    ensureBookmarkItem,
    removeItem,
    updateSize,
    setAutoSize,
    reorder,
    addFolder,
    renameFolder,
    dissolveFolder,
    moveBookmarkToFolder,
    moveBookmarksToFolder,
    resetLayout,
    syncWithData,
    setEditMode,
    toggleEditMode,
    startDrag,
    setDropTarget,
    endDrag,
    getCapacityFor,
    getCapacity,
  };
});

export default useDesktopStore;
