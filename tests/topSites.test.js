import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createPinia, setActivePinia } from 'pinia';
import { createServer } from 'vite';
import { cleanSites, rankSites, readSitePrefs } from '../src/utils/topSites.js';

const vite = await createServer({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { default: useTopSites } = await vite.ssrLoadModule('/src/stores/modules/topSites.js');
await vite.close();

const sites = Array.from({ length: 10 }, (_, i) => ({ title: '网站' + i, url: 'https://site' + i + '.example.org/' }));

test('常规版仅快捷收藏使用 activeTab，收藏夹和推荐按需授权，App Store 使用固定来源，不声明历史', async () => {
  const manifest = JSON.parse(await readFile(new URL('../public/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.permissions, ['activeTab']);
  assert.deepEqual(manifest.optional_permissions, ['bookmarks', 'topSites', 'favicon']);
  assert.deepEqual(manifest.host_permissions, ['https://itunes.apple.com/*']);
  assert.deepEqual(manifest.optional_host_permissions, ['https://mocehu.github.io/Ytab/*']);
});

test('过滤非网页地址、凭证和重复项，无标题时使用主机名', () => {
  const items = [null, {}, { url: 'javascript:alert(0)' }, { url: 'chrome://flags' },
    { url: 'https://someone@website.org/' }, { url: 'https://www.example.org' },
    { url: 'https://www.example.org/', title: '别名' }];
  assert.deepEqual(cleanSites(items), [{ url: 'https://www.example.org/', title: 'example.org' }]);
  assert.deepEqual(readSitePrefs('{oops').pinned, []);
  assert.equal(readSitePrefs('{"enabled":"false"}').enabled, false);
});

test('固定优先、隐藏后补位、保持剩余推荐顺序', () => {
  const ranked = rankSites(sites, [sites[9]], [sites[0].url]);
  assert.deepEqual(ranked, [sites[9], ...sites.slice(1, 9)]);
  assert.deepEqual(rankSites([], [sites[1]], []), [sites[1]]);
});

function setup(t, stored = null) {
  setActivePinia(createPinia());
  const events = new EventTarget();
  const mock = { allowed: false, reads: 0, requests: 0, stored, list: sites };
  const permissions = {
    request: async () => { mock.requests++; return mock.allowed; },
    contains: async () => mock.allowed,
    getAll: async () => ({ permissions: mock.allowed ? ['topSites', 'favicon'] : [] }),
    remove: async () => { mock.allowed = false; return true; },
  };
  const globals = {
    window: events,
    localStorage: {
      getItem: () => mock.stored,
      setItem: (_, raw) => { mock.stored = raw; },
      removeItem: () => { mock.stored = null; },
    },
    chrome: {
      runtime: { id: 'test', getURL: (path) => 'chrome-extension://test' + path },
      permissions,
      topSites: { get: async () => { mock.reads++; return mock.list; } },
    },
  };
  let disconnect;
  t.after(() => disconnect?.());
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const store = useTopSites();
  disconnect = store.connect();
  return { mock, store, permissions };
}

test('关闭状态和拒绝授权均不读取，允许后只保存用户选择，关闭后停止读取', async (t) => {
  const { mock, store } = setup(t);
  assert.equal(mock.requests, 0);
  assert.equal(store.enabled, false);
  await store.toggle(true);
  assert.equal(store.enabled, false);
  assert.equal(mock.reads, 0);
  mock.allowed = true;
  await store.toggle(true);
  assert.equal(store.enabled, true);
  assert.equal(store.sites.length, 10);
  assert.equal(mock.stored.includes('example.org'), false);
  assert.equal(new URL(store.icon(sites[0])).searchParams.get('pageUrl'), sites[0].url);
  store.togglePin(sites[3]);
  store.hide(sites[0]);
  assert.equal(store.sites[0].url, sites[3].url);
  assert.equal(mock.stored.includes(sites[2].url), false);
  store.restore();
  assert.equal(store.sites.length, 10);
  await store.toggle(false);
  assert.equal(mock.allowed, false);
  await store.refresh();
  assert.equal(mock.reads, 1);
  await store.reset();
  assert.equal(mock.stored, null);
});

test('清空所有数据同时撤销权限、删除偏好，失焦再返回也不会读取', async (t) => {
  const { mock, store } = setup(t);
  mock.allowed = true;
  await store.toggle(true);
  store.togglePin(sites[2]);
  store.hide(sites[4]);
  await store.reset();
  window.dispatchEvent(new Event('focus'));
  await Promise.resolve();
  assert.equal(mock.allowed, false);
  assert.equal(mock.stored, null);
  assert.equal(store.enabled, false);
  assert.deepEqual(store.sites, []);
  assert.equal(mock.reads, 1);
});

test('清空数据后才完成的授权不能重新开启推荐或写回偏好', async (t) => {
  const { mock, store, permissions } = setup(t);
  let grant;
  permissions.request = () => new Promise(resolve => {
    grant = () => { mock.allowed = true; resolve(true); };
  });
  const pending = store.toggle(true);
  await store.reset();
  grant();
  await pending;
  assert.equal(mock.allowed, false);
  assert.equal(mock.stored, null);
  assert.equal(store.enabled, false);
  assert.equal(mock.reads, 0);
});

test('无法保存开关时，开启失败或关闭都不保留授权', async (t) => {
  const { mock, store } = setup(t);
  const write = localStorage.setItem;
  const fail = () => { throw new Error('QuotaExceededError'); };
  localStorage.setItem = fail;
  mock.allowed = true;
  await store.toggle(true);
  assert.equal(mock.allowed, false);
  assert.equal(store.enabled, false);
  assert.equal(mock.reads, 0);
  assert.match(store.error, /保存/);

  localStorage.setItem = write;
  mock.allowed = true;
  await store.toggle(true);
  assert.equal(store.sites.length, 10);
  localStorage.setItem = fail;
  await store.toggle(false);
  assert.equal(mock.allowed, false);
  assert.equal(store.enabled, false);
  assert.deepEqual(store.sites, []);
  assert.match(store.error, /保存/);
});

test('浏览器未能撤权时保持关闭并给出提示', async (t) => {
  const { mock, store, permissions } = setup(t);
  mock.allowed = true;
  await store.toggle(true);
  permissions.remove = async () => false;
  await store.toggle(false);
  assert.equal(store.enabled, false);
  assert.deepEqual(store.sites, []);
  assert.match(store.error, /权限/);
});

test('权限被撤销后关闭，旧请求不能重新显示推荐', async (t) => {
  const { mock, store } = setup(t);
  mock.allowed = true;
  await store.toggle(true);
  let resolve;
  mock.list = new Promise((done) => { resolve = done; });
  const pending = store.refresh();
  await Promise.resolve();
  mock.allowed = false;
  await store.refresh();
  resolve(sites);
  await pending;
  assert.equal(store.enabled, false);
  assert.deepEqual(store.sites, []);
  assert.equal(mock.requests, 1);
});

test('刷新时先核对权限，过期偏好中的固定项不会短暂显示', async (t) => {
  const { store, mock } = setup(t, JSON.stringify({ enabled: true, pinned: [sites[4]], hidden: [] }));
  assert.deepEqual(store.sites, []);
  await store.refresh();
  assert.equal(mock.reads, 0);
  assert.equal(store.enabled, false);
  assert.deepEqual(store.sites, []);
});

test('固定上限为八个，隐藏已固定项会取消固定，清除偏好后恢复默认排名', async (t) => {
  const { mock, store } = setup(t);
  mock.allowed = true;
  await store.toggle(true);
  for (const site of sites.slice(0, 8)) store.togglePin(site);
  assert.throws(() => store.togglePin(sites[8]), /最多固定/);
  store.hide(sites[1]);
  assert.equal(store.isPinned(sites[1]), false);
  store.clearChoices();
  assert.deepEqual(store.sites, sites);
});

