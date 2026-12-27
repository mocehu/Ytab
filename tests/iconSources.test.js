import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ICON_SOURCE_OPTIONS,
  normalizeAppStoreIcon,
  normalizeIconSource,
} from '../src/utils/link.js';
import {
  APP_STORE_ORIGIN_PERMISSION,
  AppStoreAccessError,
  normalizeAppStoreResult,
  parseAppStoreInput,
  searchAppleAppStore,
} from '../src/utils/appStoreIcons.js';

test('图标来源只接受声明的选项，旧数据回到自动', () => {
  assert.equal(normalizeIconSource('duckduckgo'), 'duckduckgo');
  assert.equal(normalizeIconSource('unknown-service'), 'auto');
  assert.ok(ICON_SOURCE_OPTIONS.some(option => option.value === 'apple-app-store'));
});

test('Apple App Store 图标只允许 Apple CDN HTTPS 地址', () => {
  assert.equal(
    normalizeAppStoreIcon('https://is1-ssl.mzstatic.com/image/thumb/app/100x100bb.jpg'),
    'https://is1-ssl.mzstatic.com/image/thumb/app/100x100bb.jpg',
  );
  assert.equal(normalizeAppStoreIcon('http://is1-ssl.mzstatic.com/image/thumb/app/100x100bb.jpg'), '');
  assert.equal(normalizeAppStoreIcon('https://example.com/icon.png'), '');
  assert.equal(normalizeAppStoreIcon('https://is1-ssl.mzstatic.com.evil.test/icon.png'), '');
});

test('App Store 响应优先使用大图并过滤没有 artwork 的结果', () => {
  const result = normalizeAppStoreResult({
    trackId: 42,
    trackName: '示例应用',
    artistName: '开发者',
    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/app/100x100bb-60.jpg',
  });
  assert.equal(result.id, 42);
  assert.equal(result.artworkUrl, 'https://is1-ssl.mzstatic.com/image/thumb/app/512x512bb.jpg');
  assert.equal(normalizeAppStoreResult({ trackName: '无图标' }), null);
  assert.equal(normalizeAppStoreResult({ kind: 'song', artworkUrl512: 'https://is1-ssl.mzstatic.com/image/thumb/app/512x512bb.jpg' }), null);
});

test('App Store 输入支持应用链接和 ID', () => {
  assert.deepEqual(parseAppStoreInput('https://apps.apple.com/sg/app/siri/id6758482875?uo=4'), {
    id: '6758482875', country: 'sg',
  });
  assert.deepEqual(parseAppStoreInput('id6758482875'), { id: '6758482875', country: null });
  assert.deepEqual(parseAppStoreInput('6758482875'), { id: '6758482875', country: null });
  assert.equal(parseAppStoreInput('Siri'), null);
  assert.equal(parseAppStoreInput('https://example.com/app/id6758482875'), null);
});

function mockExtension(t, contains, manifest = { host_permissions: [APP_STORE_ORIGIN_PERMISSION] }) {
  const previous = globalThis.chrome;
  const request = t.mock.fn(async () => false);
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ results: [] }) }));
  const runtime = { id: 'test-extension', getManifest: () => manifest };
  const permissions = { contains: t.mock.fn(contains), request };
  globalThis.chrome = { runtime, permissions };
  t.after(() => {
    if (previous === undefined) delete globalThis.chrome;
    else globalThis.chrome = previous;
    assert.equal(request.mock.callCount(), 0, '不应在搜索时重复申请固定来源权限');
  });
  return { permissions, fetch };
}

test('扩展按实际授权搜索和查 ID，权限受限时停止请求，恢复后可重试', async t => {
  let allowed = true;
  const { permissions, fetch } = mockExtension(t, async () => allowed);
  await searchAppleAppStore({ term: 'Pages' });
  assert.deepEqual(permissions.contains.mock.calls[0].arguments, [{ origins: ['https://itunes.apple.com/*'] }]);
  allowed = false;
  await assert.rejects(searchAppleAppStore({ term: '361309726' }), /扩展详情.*itunes\.apple\.com/);
  assert.equal(fetch.mock.callCount(), 1);
  allowed = true;
  await searchAppleAppStore({ term: '361309726' });
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0].pathname), ['/search', '/lookup']);
});

test('未声明或仍使用旧版可选权限的扩展提示重新加载，不发送搜索词', async t => {
  const manifest = {};
  const { fetch } = mockExtension(t, async () => false, manifest);
  for (const origins of [undefined, [APP_STORE_ORIGIN_PERMISSION]]) {
    manifest.optional_host_permissions = origins;
    await assert.rejects(searchAppleAppStore({ term: 'Pages' }), /配置尚未更新.*重新加载 Y-Tab/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('权限接口异常时保留原因，不误报为用户拒绝或请求 Apple', async t => {
  const cause = new Error('Extension context invalidated');
  const { fetch } = mockExtension(t, async () => { throw cause; });
  await assert.rejects(searchAppleAppStore({ term: 'Pages' }), error =>
    error instanceof AppStoreAccessError && error.cause === cause && /无法检查扩展权限/.test(error.message));
  assert.equal(fetch.mock.callCount(), 0);
});

test('权限检查超时后停止等待，避免误报站点被禁用', async t => {
  const { fetch } = mockExtension(t, () => new Promise(() => {}));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = searchAppleAppStore({ term: 'Pages' });
  t.mock.timers.tick(8000);
  await assert.rejects(pending, /无法检查扩展权限/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('App Store 搜索只发送编码后的软件查询并限制结果数量', async t => {
  let request;
  t.mock.method(globalThis, 'fetch', async input => {
    request = new URL(input);
    return { ok: true, json: async () => ({ results: [] }) };
  });
  await searchAppleAppStore({ term: '微信 & 设计', country: 'cn', limit: 99 });
  assert.equal(request.hostname, 'itunes.apple.com');
  assert.equal(request.searchParams.get('entity'), 'software');
  assert.equal(request.searchParams.get('country'), 'cn');
  assert.equal(request.searchParams.get('limit'), '25');
  assert.equal(request.searchParams.get('term'), '微信 & 设计');
});

test('App Store 链接或 ID 使用 lookup 接口并读取应用图标', async t => {
  let request;
  t.mock.method(globalThis, 'fetch', async input => {
    request = new URL(input);
    return {
      ok: true,
      json: async () => ({ results: [{ trackId: 6758482875, kind: 'software', trackName: 'Siri', artworkUrl512: 'https://is1-ssl.mzstatic.com/image/thumb/app/512x512bb.jpg' }] }),
    };
  });
  const result = await searchAppleAppStore({ term: 'https://apps.apple.com/sg/app/siri/id6758482875', country: 'auto' });
  assert.equal(request.pathname, '/lookup');
  assert.equal(request.searchParams.get('id'), '6758482875');
  assert.equal(request.searchParams.get('country'), 'sg');
  assert.equal(result[0].name, 'Siri');
});
