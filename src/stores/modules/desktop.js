import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import useDataStore from '@/stores/modules/data';
import { computeAutoSize, getCapacity, getLayout, isGridSize } from '@/utils/gridHelper';

/**
 * 桌面模型 v3
 *
 * 桌面不再按“分组”铺满组件，而是一块自由的网格舞台，上面只放两种东西：
 *   - 文件夹（folder）：容纳一组书签，尺寸可在 1×1 / 1×2 / 2×1 / 2×2 之间切换；
 *   - 桌面书签（bookmark）：不属于任何文件夹，直接摆在桌面上，固定 1×1。
 * 书签属于哪个“分类”，完全由它所在的文件夹决定。
 */
export const LAYOUT_KEY = 'desktop_layout_v3';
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

function normalizeV3(value) {
  if (!value || typeof value !== 'object' || value.version !== 3 || !Array.isArray(value.items)) return null;
  return value.items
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
  const items = ref([]);
  const initialized = ref(false);
  const editMode = ref(false);
  const dragItemId = ref(null);
  const dropTargetId = ref(null);
  let saveQueue = Promise.resolve();

  const folderItems = computed(() => items.value.filter((item) => item.type === 'folder'));
  const bookmarkItems = computed(() => items.value.filter((item) => item.type === 'bookmark'));
  const widgetItems = computed(() => items.value.filter((item) => item.type !== 'add'));

  /** 存在但没摆到桌面上的文件夹（隐藏托盘）。 */
  const hiddenGroups = computed(() => {
    const visible = new Set(folderItems.value.map((item) => Number(item.groupId)));
    return data.groups.filter((group) => !visible.has(Number(group.id)));
  });

  function sanitize(input) {
    const validGroups = new Set(data.groups.map((group) => Number(group.id)));
    const validUrls = new Set(data.urls.map((bookmark) => Number(bookmark.id)));
    const looseUrls = new Set(data.looseBookmarks.map((bookmark) => Number(bookmark.id)));
    const seen = new Set();
    const result = [];
    for (const item of input) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'add') continue;
      if (item.type === 'bookmark') {
        const urlId = Number(item.urlId);
        if (!validUrls.has(urlId) || !looseUrls.has(urlId) || seen.has(`bookmark-${urlId}`)) continue;
        seen.add(`bookmark-${urlId}`);
        result.push(buildBookmarkItem(urlId));
        continue;
      }
      const groupId = Number(item.groupId);
      if (!validGroups.has(groupId) || seen.has(`folder-${groupId}`)) continue;
      seen.add(`folder-${groupId}`);
      const count = (data.urlsByGroup[groupId] || []).length;
      const auto = item.autoSize === true;
      result.push(
        buildFolderItem(groupId, auto ? computeAutoSize(count) : isGridSize(item.size) ? item.size : computeAutoSize(count), auto),
      );
    }
    return result;
  }

  /** 直接放在桌面的书签永远有自己的一格；移动出文件夹后自动回到桌面。 */
  function withLooseTiles(list) {
    const present = new Set(list.filter((item) => item.type === 'bookmark').map((item) => Number(item.urlId)));
    const extra = data.looseBookmarks
      .filter((bookmark) => !present.has(Number(bookmark.id)))
      .map((bookmark) => buildBookmarkItem(bookmark.id));
    return [...list, ...extra];
  }

  function persist() {
    const snapshot = items.value.map((item) => ({ ...item }));
    saveQueue = saveQueue
      .catch(() => {})
      .then(() =>
        data.setSetting(
          LAYOUT_KEY,
          { version: 3, items: snapshot, savedAt: new Date().toISOString() },
          '桌面网格布局',
        ),
      )
      .catch((error) => {
        console.error('保存桌面布局失败：', error);
      });
    return saveQueue;
  }

  async function init(force = false) {
    if (initialized.value && !force) return;
    await data.init();
    const saved = data.getSetting(LAYOUT_KEY, null);
    let base = normalizeV3(saved);

    if (!base) {
      const v2 = normalizeV2(data.getSetting(LEGACY_LAYOUT_KEY_V2, null));
      if (v2) {
        base = v2;
      } else {
        const legacy = migrateLegacyItems(data.getSetting(LEGACY_LAYOUT_KEY, null), data.groups);
        base = legacy || buildDefaultItems(data.groups, data.looseBookmarks);
      }
    }

    items.value = withAddTile(withLooseTiles(sanitize(base)));
    initialized.value = true;
    await persist();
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
    const existing = getFolderItem(numeric);
    if (existing) return existing;
    const count = (data.urlsByGroup[numeric] || []).length;
    const item = buildFolderItem(numeric, computeAutoSize(count), true);
    items.value = withAddTile([...items.value, item]);
    await persist();
    return item;
  }

  async function ensureBookmarkItem(urlId) {
    const numeric = Number(urlId);
    if (getBookmarkItem(numeric)) return getBookmarkItem(numeric);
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
    const saved = await data.addGroup(name);
    const count = (data.urlsByGroup[Number(saved.id)] || []).length;
    items.value = withAddTile([...items.value, buildFolderItem(saved.id, computeAutoSize(count), true)]);
    await persist();
    return saved;
  }

  async function renameFolder(groupId, name) {
    return data.renameGroup(groupId, name);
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
    items.value = withAddTile(sanitize(buildDefaultItems(data.groups, data.looseBookmarks)));
    await persist();
  }

  /**
   * 数据增删后重整桌面：
   *   - 已删除的文件夹 / 书签从桌面移除；
   *   - 被移进文件夹的桌面书签收起，被移出的重新出现；
   *   - 自动尺寸的文件夹随书签数伸缩。
   */
  async function syncWithData() {
    const groupIds = new Set(data.groups.map((group) => Number(group.id)));
    const looseIds = new Set(data.looseBookmarks.map((bookmark) => Number(bookmark.id)));
    let changed = false;
    const next = [];

    for (const item of items.value) {
      if (item.type === 'add') continue;
      if (item.type === 'bookmark') {
        if (!looseIds.has(Number(item.urlId))) {
          changed = true;
          continue;
        }
        next.push(item);
        continue;
      }
      if (!groupIds.has(Number(item.groupId))) {
        changed = true;
        continue;
      }
      const count = (data.urlsByGroup[Number(item.groupId)] || []).length;
      const size = item.autoSize ? computeAutoSize(count) : item.size;
      if (size !== item.size) changed = true;
      next.push({ ...item, size });
    }

    const loosePresent = new Set(
      next.filter((item) => item.type === 'bookmark').map((item) => Number(item.urlId)),
    );
    for (const bookmark of data.looseBookmarks) {
      if (loosePresent.has(Number(bookmark.id))) continue;
      next.push(buildBookmarkItem(bookmark.id));
      changed = true;
    }

    if (changed) {
      items.value = withAddTile(next);
      await persist();
    }
    return changed;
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
