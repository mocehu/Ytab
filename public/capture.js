const DB_NAME = 'ytab_db';
const DB_VERSION = 1;
const statusNode = document.querySelector('#status');
const pageNode = document.querySelector('#page');
const saveButton = document.querySelector('#save');
const title = document.querySelector('#title');
const urlInput = document.querySelector('#url');
const target = document.querySelector('#target');
let editing;
let database;
let records;
let pages;

function setStatus(text, error = false) {
  statusNode.textContent = text;
  statusNode.classList.toggle('error', error);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('groups')) database.createObjectStore('groups', { keyPath: 'id', autoIncrement: true });
      if (!database.objectStoreNames.contains('urls')) {
        const store = database.createObjectStore('urls', { keyPath: 'id', autoIncrement: true });
        store.createIndex('group_id', 'group_id', { unique: false });
      }
      if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法打开 Y-Tab 数据库'));
  });
}

function normalizeUrl(value) {
  const raw = String(value || '').trim();
  if (!/^https?:\/\//i.test(raw)) return '';
  try {
    const url = new URL(raw);
    return !url.username && !url.password && ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

async function readActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const tab = tabs[0];
  const url = normalizeUrl(tab?.url);
  if (!url) throw new Error('当前页面不支持收藏，请在普通 http 或 https 网页上重试');
  return { url, name: String(tab.title || '').trim().slice(0, 120) || new URL(url).hostname.replace(/^www\./, '') };
}

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function locationOf(item) {
  if (item.group_id != null) return 'group-' + item.group_id;
  if (item.libraryOnly) return 'library';
  const page = pages.find(p => p.items.some(tile => tile.urlId === item.id));
  return page ? 'page-' + page.id : 'desktop';
}

function showDuplicate() {
  const url = normalizeUrl(urlInput.value);
  editing = records.find(item => item.url === url);
  if (editing) {
    title.value = editing.name;
    target.value = locationOf(editing);
    if (!target.value) target.value = 'library';
  }
  saveButton.textContent = editing ? '更新已有书签' : '保存到 Y-Tab';
  pageNode.textContent = editing ? '已收藏在「' + target.selectedOptions[0].text + '」，可修改标题和位置。' : '保存到本机，不修改浏览器收藏夹。';
}

async function init() {
  try {
    const currentTab = await readActiveTab();
    database = await openDatabase();
    const tx = database.transaction(['groups', 'urls', 'settings']);
    const [groups, urls, layout, selected] = await Promise.all([
      result(tx.objectStore('groups').getAll()), result(tx.objectStore('urls').getAll()),
      result(tx.objectStore('settings').get('desktop_layout_v4')),
      result(tx.objectStore('settings').get('desktop_active_page')),
    ]);
    records = urls;
    pages = layout?.value?.pages || [];
    target.add(new Option('书签库 · 待整理', 'library'));
    if (!pages.length) target.add(new Option('主桌面', 'desktop'));
    for (const page of pages) target.add(new Option(page.name, 'page-' + page.id));
    for (const group of groups) {
      const page = pages.find(p => p.items.some(tile => tile.groupId === group.id) || p.hiddenIds.includes(group.id));
      target.add(new Option((page ? page.name + ' / ' : '') + group.name, 'group-' + group.id));
    }
    target.value = pages.length ? 'page-' + (selected?.value || pages[0].id) : 'desktop';
    if (!target.value) target.value = 'library';
    title.value = currentTab.name;
    urlInput.value = currentTab.url;
    showDuplicate();
    urlInput.addEventListener('input', showDuplicate);
    saveButton.disabled = false;
  } catch (error) {
    pageNode.textContent = error.message;
    document.querySelector('#bookmark').hidden = true;
  }
}

async function saveBookmark(name, url) {
  const tx = database.transaction(['urls', 'groups', 'settings'], 'readwrite');
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('保存失败'));
  });
  const store = tx.objectStore('urls');
  const settings = tx.objectStore('settings');
  try {
    const existing = (await result(store.getAll())).find(item => item.url === url);
    if (JSON.stringify(editing) !== JSON.stringify(existing)) throw new Error('书签已更改，请重新打开收藏窗口');
    const layout = await result(settings.get('desktop_layout_v4'));
    const list = layout?.value?.pages || [];
    const value = target.value;
    const groupId = value.startsWith('group-') ? Number(value.slice(6)) : null;
    const group = groupId ? await result(tx.objectStore('groups').get(groupId)) : null;
    const page = list.find(p => 'page-' + p.id === value);
    if ((groupId && !group) || (value.startsWith('page-') && !page)) throw new Error('保存位置已更改，请重新打开收藏窗口');
    const record = {
      icon: '', icon_mode: 'text', icon_text: '', site_icon: '', created_at: new Date().toISOString(),
      ...existing, name, url, group_id: groupId, libraryOnly: value === 'library',
    };
    const moved = !existing || locationOf(existing) !== value;
    if (existing) record.importEdited = true;
    if (moved) {
      delete record.classificationBatch;
      delete record.sort_order;
      record.classificationLocked = Boolean(group || existing);
      record.categoryReason = record.classificationLocked ? '手动选择' : '';
      record.category = group?.name || (record.libraryOnly ? '' : '桌面');
    }
    const id = await result(store.put(record));
    if (layout && moved && (page || existing)) {
      for (const p of list) p.items = p.items.filter(item => item.urlId !== id);
      if (page) page.items.push({ type: 'bookmark', urlId: id });
      layout.value.savedAt = new Date().toISOString();
      settings.put(layout);
    }
    await done;
  } catch (error) {
    try { tx.abort(); } catch {}
    await done.catch(() => {});
    throw error;
  }
}

document.querySelector('#bookmark').addEventListener('submit', async event => {
  event.preventDefault();
  if (saveButton.disabled) return;
  const url = normalizeUrl(urlInput.value);
  const name = title.value.trim();
  if (!url || !name) return setStatus('请填写标题和不含账号密码的 HTTP(S) 网址', true);
  saveButton.disabled = true;
  try {
    await saveBookmark(name, url);
    setStatus(editing ? '已更新书签' : '已保存到 Y-Tab');
    document.querySelector('#bookmark').hidden = true;
    pageNode.textContent = name;
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('ytab-library');
      channel.postMessage('capture');
      channel.close();
    }
  } catch (error) {
    setStatus(error.message || '保存失败，请重试', true);
    saveButton.disabled = false;
  }
});

document.querySelector('#open').addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
  window.close();
});

void init();
