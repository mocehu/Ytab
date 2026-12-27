import { getDB, STORES } from './db.js';
import { trimUsage, USAGE_KEY } from './usage.js';

export const usageDefaults = () => ({ mode: 'app', entries: {}, excluded: [], hosts: [], since: {}, clearedAt: 0 });

export async function forgetUsage(tx, ids) {
  const store = tx.objectStore(STORES.SETTINGS);
  const record = await store.get(USAGE_KEY);
  if (!record) return;
  const state = record.value;
  const removed = new Set(ids);
  for (const id of removed) {
    delete state.entries[id];
    delete state.since[id];
  }
  state.excluded = state.excluded.filter(id => !removed.has(id));
  await store.put(record);
}

// 所有标签页在同一事务中核对开关、网址和排除项，并更新最近打开时间。
export async function changeUsage(action, arg) {
  const now = Date.now();
  const database = await getDB();
  const tx = database.transaction([STORES.SETTINGS, STORES.URLS], 'readwrite');
  const store = tx.objectStore(STORES.SETTINGS);
  const urls = tx.objectStore(STORES.URLS);
  const state = (await store.get(USAGE_KEY))?.value || usageDefaults();
  const previous = state.entries;
  // 事务排队期间其他标签页可能已写入更新的时间，清理时以读取时刻为准。
  state.entries = trimUsage(previous);
  if (action === 'open') {
    if (state.mode !== 'app' || now < state.clearedAt) return;
    // 只核对同址书签和其他标签页可能新增的排除项，避免每次打开都从库里读取全部图标。
    const related = new Set([arg.id, ...(arg.copies || []), ...state.excluded]);
    const records = await Promise.all([...related].map(id => urls.get(id)));
    if (records[0]?.url !== arg.url || state.hosts.includes(new URL(arg.url).hostname)) return;
    // 同一网址只占一个位置。即使刚打开过，也要把它移到最近列表最前面。
    for (const item of records) {
      if (item?.url !== arg.url) continue;
      if (state.excluded.includes(item.id) || state.entries[item.id]?.last > now) return;
      delete state.entries[item.id];
    }
    state.entries[arg.id] = { last: now };
  } else if (action === 'mode') {
    if (!['off', 'app', 'history'].includes(arg)) throw new Error('打开记录来源无效');
    if (state.mode === arg) return;
    state.mode = arg;
    state.clearedAt = arg === 'history' ? 0 : now;
    state.entries = {};
    state.since = {};
  } else if (action === 'clear') {
    state.entries = {};
    state.clearedAt = now;
    state.since = {};
  } else if (action === 'exclude' || action === 'restore') {
    const { host, id } = arg;
    const key = host ? 'hosts' : 'excluded';
    const value = host || id;
    const url = host ? null : (await urls.get(id))?.url;
    state[key] = state[key].filter(item => item !== value);
    if (action === 'exclude') state[key].push(value);
    for (const item of await urls.getAll()) {
      if (host ? new URL(item.url).hostname !== host : item.url !== url) continue;
      delete state.entries[item.id];
      if (state.mode === 'history') state.since[item.id] = now;
    }
  } else if (action !== 'prune' || JSON.stringify(previous) === JSON.stringify(state.entries)) {
    return;
  }
  await store.put({ key: USAGE_KEY, value: state });
  await tx.done;
  return state;
}
