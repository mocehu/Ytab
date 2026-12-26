import { openDB } from 'idb';

/**
 * 全部业务数据只写入浏览器自己的 IndexedDB（ytab_db）。
 * 数据库名与版本保持不变，升级应用时不会丢失已有书签。
 */
const DB_NAME = 'ytab_db';
const DB_VERSION = 1;

export const STORES = Object.freeze({
  GROUPS: 'groups',
  URLS: 'urls',
  SETTINGS: 'settings',
});

let dbInstance = null;

export async function getDB() {
  if (dbInstance) return dbInstance;

  dbInstance = await openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORES.GROUPS)) {
        db.createObjectStore(STORES.GROUPS, { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains(STORES.URLS)) {
        const urlStore = db.createObjectStore(STORES.URLS, { keyPath: 'id', autoIncrement: true });
        urlStore.createIndex('group_id', 'group_id', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
        db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
      }
    },
  });

  return dbInstance;
}

const DEFAULT_SETTINGS = [
      { key: 'themeColor_model', value: '#007aff', description: '主题色' },
  { key: 'footer', value: '', description: '页脚文字' },
  { key: 'backgroundImage_model', value: '', description: '背景图片' },
  { key: 'title', value: 'Y-Tab', description: '网站标题' },
];

// 旧版初始化和恢复默认外观曾写入不同的页脚，仅替换完整匹配的默认值。
const LEGACY_DEFAULT_FOOTERS = [
  'Y-Tab · 所有数据只保存在这台设备上',
  'Y-Tab · 所有书签与设置只保存在这台设备上',
];

async function initDefaultData() {
  const database = await getDB();

  // 新桌面从“空”开始：文件夹由用户按需在桌面上创建，不再预置默认分组。
  for (const setting of DEFAULT_SETTINGS) {
    const existing = await database.get(STORES.SETTINGS, setting.key);
    if (!existing) {
      await database.add(STORES.SETTINGS, setting);
    } else if (setting.key === 'footer' && LEGACY_DEFAULT_FOOTERS.includes(existing.value)) {
      await database.put(STORES.SETTINGS, { ...existing, value: setting.value });
    }
  }
}

export const db = {
  async getAll(storeName) {
    const database = await getDB();
    return database.getAll(storeName);
  },

  async getById(storeName, id) {
    const database = await getDB();
    return database.get(storeName, id);
  },

  async getByKey(storeName, key) {
    const database = await getDB();
    return database.get(storeName, key);
  },

  async getByIndex(storeName, indexName, value) {
    const database = await getDB();
    return database.getAllFromIndex(storeName, indexName, value);
  },

  async add(storeName, data) {
    const database = await getDB();
    const id = await database.add(storeName, data);
    return { ...data, id };
  },

  async put(storeName, data) {
    const database = await getDB();
    await database.put(storeName, data);
    return data;
  },

  async delete(storeName, id) {
    const database = await getDB();
    await database.delete(storeName, id);
  },

  async clear(storeName) {
    const database = await getDB();
    await database.clear(storeName);
  },

  async count(storeName) {
    const database = await getDB();
    return database.count(storeName);
  },

  STORES,
  initDefaultData,
  getDB,
};

export default db;
