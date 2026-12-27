import { getDB, STORES } from './db.js';
import { ACTIVE_PAGE_KEY, createPage, LAYOUT_KEY } from './bookmarkPlan.js';
import { collectSources, LAST_CLASSIFICATION, LAST_IMPORT, mergeSources } from './library.js';
import { forgetUsage } from './usageStorage.js';

function changed() {
  return new Error('其他操作已更改书签或桌面，请重新核对预览');
}

export async function libraryTransaction(action, mode = 'readwrite') {
  const database = await getDB();
  const tx = database.transaction([STORES.URLS, STORES.GROUPS, STORES.SETTINGS], mode);
  const urls = tx.objectStore(STORES.URLS);
  const groups = tx.objectStore(STORES.GROUPS);
  const settings = tx.objectStore(STORES.SETTINGS);
  const get = async key => (await settings.get(key))?.value;
  const put = (key, value) => settings.put({ key, value });
  try {
    const result = await action({ tx, urls, groups, settings, get, put });
    await tx.done;
    return result;
  } catch (error) {
    try { tx.abort(); } catch {}
    await tx.done.catch(() => {});
    throw error;
  }
}

function batchId() {
  return globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
}

function saveLayout(put, layout) {
  layout.savedAt = new Date(Math.max(Date.now(), (Date.parse(layout.savedAt) || 0) + 1)).toISOString();
  return put(LAYOUT_KEY, layout);
}

async function prepareDesktop({ groups, get, put }, plan, records, receipt) {
  const layout = await get(LAYOUT_KEY);
  if (!layout || layout.savedAt !== plan.savedAt) throw changed();
  const allGroups = await groups.getAll();
  let sort = Math.max(-1, ...allGroups.map(item => Number(item.sort) || 0)) + 1;
  const positions = new Map();
  receipt.previousPage = await get(ACTIVE_PAGE_KEY);
  for (const target of plan.desktops) {
    let page = layout.pages.find(item => item.id === target.id);
    if (!page) {
      if (target.id) throw changed();
      page = { ...createPage(target.name), topic: target.topic };
      layout.pages.push(page);
      receipt.pages.push({ id: page.id, name: page.name });
    }
    receipt.firstPage ||= page.id;
    for (const folder of target.folders) {
      let groupId = folder.id;
      const members = records.filter(item => item.group_id === groupId);
      if (groupId == null) {
        groupId = await groups.add({ name: folder.name, sort: sort++, created_at: receipt.createdAt });
        page.items.push({ type: 'folder', groupId, autoSize: true });
        receipt.groups.push({ id: groupId, pageId: page.id, name: folder.name });
      } else if (allGroups.find(item => item.id === groupId)?.name !== folder.name || members.length !== folder.previous) {
        throw changed();
      }
      let order = Math.max(-1, ...members.map(item => item.sort_order ?? item.id)) + 1;
      for (const entry of folder.entries) {
        positions.set(entry.url, { group_id: groupId, sort_order: order++ });
      }
    }
  }
  if (positions.size) {
    await saveLayout(put, layout);
    await put(ACTIVE_PAGE_KEY, receipt.firstPage);
  }
  return positions;
}

// 预览只是意向。写入前重新解析所选来源，库中匹配发生变化就整笔中止。
export function commitImport({ entries, signature, choices, plan, source }) {
  return libraryTransaction(async stores => {
    const { urls, put } = stores;
    const records = await urls.getAll();
    const preview = collectSources(entries, records);
    if (signature !== preview.signature) throw changed();
    const id = batchId();
    const receipt = {
      id, source, createdAt: new Date().toISOString(),
      created: [], groups: [], pages: [], patches: [],
    };
    const positions = plan ? await prepareDesktop(stores, plan, records, receipt) : null;
    const additions = new Map();
    const classification = [];
    for (const item of preview.items) {
      if (item.existingId != null) {
        additions.set(item.existingId, item.sources);
        continue;
      }
      const choice = choices.get(item.url);
      if (!choice?.include) continue;
      const position = positions?.get(item.url);
      if (positions && !position) throw changed();
      const manual = Boolean(choice.manual);
      const record = {
        name: item.name.trim().slice(0, 120) || new URL(item.url).hostname,
        url: item.url, group_id: null, ...position, libraryOnly: !position,
        icon: '', icon_mode: 'text', icon_text: '', site_icon: '',
        sources: item.sources, importBatch: id, created_at: receipt.createdAt,
        category: choice.category, categoryReason: choice.reason, classificationLocked: manual,
      };
      const classified = !manual && Boolean(choice.category) && !position;
      if (classified) record.classificationBatch = id;
      const bookmarkId = await urls.add(record);
      receipt.created.push(bookmarkId);
      if (classified) classification.push({ id: bookmarkId, category: '', reason: '' });
    }
    const displaced = new Set([...preview.displaced.keys()].filter(node =>
      preview.items.some(item => item.sources.some(s => s.node === node) &&
        (item.existingId != null || choices.get(item.url)?.include))));
    for (const item of records) {
      if (!additions.has(item.id) && !item.sources?.some(s => displaced.has(s.node))) continue;
      const before = item.sources || [];
      const after = mergeSources(before, additions.get(item.id), displaced);
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      receipt.patches.push({ id: item.id, url: item.url, before, after });
      await urls.put({ ...item, sources: after });
    }
    if (receipt.created.length || receipt.patches.length) await put(LAST_IMPORT, receipt);
    if (classification.length) await put(LAST_CLASSIFICATION, { id, entries: classification });
    return { added: receipt.created.length, linked: receipt.patches.length, groups: receipt.groups.length };
  });
}

export async function undoImport(expected) {
  return libraryTransaction(async ({ urls, groups, get, put, settings, tx }) => {
    const receipt = await get(LAST_IMPORT);
    if (!receipt || (expected && receipt.id !== expected.id)) throw changed();
    const layout = await get(LAYOUT_KEY);
    const pinned = new Set(await get('dock_pinned'));
    const records = new Map((await urls.getAll()).map(record => [record.id, record]));
    const createdGroups = new Map(receipt.groups.map(item => [item.id, item]));
    const userGroups = new Set();
    for (const group of createdGroups.values()) {
      const page = layout?.pages.find(item => item.id === group.pageId);
      const widget = page?.items.find(item => item.groupId === group.id);
      if (!widget || widget.autoSize === false || (await groups.get(group.id))?.name !== group.name) userGroups.add(group.id);
    }
    const remove = [];
    let keep = 0;
    for (const id of receipt.created) {
      const record = records.get(id);
      if (!record) continue;
      if (record.importBatch !== receipt.id || record.importEdited || record.classificationLocked ||
        pinned.has(id) || userGroups.has(record.group_id) ||
        layout?.pages.some(page => page.items.some(item => item.urlId === id))) {
        keep++;
      } else {
        remove.push(id);
        records.delete(id);
      }
    }
    const result = { id: receipt.id, remove, keep, linked: receipt.patches.length };
    if (!expected) return result;
    if (JSON.stringify(remove) !== JSON.stringify(expected.remove) || keep !== expected.keep) throw changed();
    await Promise.all(remove.map(id => urls.delete(id)));
    if (remove.length) await forgetUsage(tx, remove);
    for (const patch of receipt.patches) {
      const record = records.get(patch.id);
      if (record?.url === patch.url && JSON.stringify(record.sources) === JSON.stringify(patch.after)) {
        await urls.put({ ...record, sources: patch.before });
      }
    }
    if (layout && (receipt.groups.length || receipt.pages.length)) {
      const occupied = new Set([...records.values()].map(record => record.group_id));
      for (const group of createdGroups.values()) {
        if (occupied.has(group.id) || userGroups.has(group.id)) continue;
        await groups.delete(group.id);
        const page = layout.pages.find(item => item.id === group.pageId);
        page.items = page.items.filter(item => item.groupId !== group.id);
      }
      layout.pages = layout.pages.filter(page => page.items.length || page.hiddenIds.length ||
        !receipt.pages.some(created => created.id === page.id && created.name === page.name));
      if (!layout.pages.length) layout.pages.push(createPage('主桌面'));
      const active = await get(ACTIVE_PAGE_KEY);
      if (!layout.pages.some(page => page.id === active)) {
        const previous = layout.pages.find(page => page.id === receipt.previousPage);
        await put(ACTIVE_PAGE_KEY, (previous || layout.pages[0]).id);
      }
      await saveLayout(put, layout);
    }
    if ((await get(LAST_CLASSIFICATION))?.id === receipt.id) await settings.delete(LAST_CLASSIFICATION);
    await settings.delete(LAST_IMPORT);
    return result;
  }, expected ? 'readwrite' : 'readonly');
}

export function updateLibrary(selected, action, value) {
  return libraryTransaction(async ({ urls, get, put, settings }) => {
    const undo = action === 'undo' ? await get(LAST_CLASSIFICATION) : null;
    if (action === 'undo' && (!undo || undo.id !== value)) throw changed();
    const items = undo?.entries || selected;
    const batch = { id: batchId(), entries: [] };
    const layout = action === 'desktop' ? await get(LAYOUT_KEY) : null;
    const page = layout?.pages.find(item => item.id === value);
    if (action === 'desktop' && !page) throw changed();
    let count = 0;
    for (const entry of items) {
      const record = await urls.get(entry.id);
      if (undo) {
        if (!record || record.classificationLocked || record.classificationBatch !== undo.id) continue;
        if (entry.category == null) delete record.category;
        else record.category = entry.category;
        record.categoryReason = entry.reason;
        delete record.classificationBatch;
      } else {
        if (!record || record.url !== entry.url || record.name !== entry.name) throw changed();
        if (action === 'automatic' && !record.classificationLocked && record.category !== entry.previousCategory) throw changed();
        if (action === 'desktop') {
          if (!record.libraryOnly) continue;
          record.libraryOnly = false;
          record.importEdited = true;
          page.items.push({ type: 'bookmark', urlId: record.id });
        } else if (action === 'automatic') {
          if (record.classificationLocked || !entry.category || record.category === entry.category) continue;
          batch.entries.push({ id: record.id, category: record.category, reason: record.categoryReason });
          record.category = entry.category;
          record.categoryReason = entry.reason;
          record.classificationBatch = batch.id;
        } else if (action === 'unlock' || action === 'manual') {
          record.classificationLocked = action === 'manual';
          if (action === 'manual') {
            record.category = value;
            record.categoryReason = '手动选择';
            record.importEdited = true;
          }
          delete record.classificationBatch;
        } else throw new Error('未知书签操作');
      }
      await urls.put(record);
      count++;
    }
    if (page && count) await saveLayout(put, layout);
    if (batch.entries.length) await put(LAST_CLASSIFICATION, batch);
    if (undo) await settings.delete(LAST_CLASSIFICATION);
    return count;
  });
}
