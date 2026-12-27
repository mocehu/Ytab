import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { collections, licenseLinks } from '../src/utils/wallpaperCollections.js';
import {
  fetchRandomWallpaper, matchesWallpaperSource, normalizeWallpaperSource,
  parseWallpaper, wallpaperSources, wallpaperToSetting,
} from '../src/utils/wallpapers.js';

function choose(source, previous = null, load = async photo => photo.url, signal = new AbortController().signal) {
  return fetchRandomWallpaper({ source, previous, load, signal });
}

test('旧版、未知来源和无效输入使用自动，支持原来的 HTTPS 记录', () => {
  for (const input of [null, undefined, 'unknown', '__proto__', ['bing'], 0]) {
    assert.equal(normalizeWallpaperSource(input), 'auto');
  }
  for (const { id } of wallpaperSources) assert.equal(normalizeWallpaperSource(id), id);
  const old = parseWallpaper('{"url":"https://images.test/old","creditUrl":"javascript:alert(1)"}');
  assert.equal(old.creditUrl, '');
  assert.ok(matchesWallpaperSource(old, 'auto'));
  assert.ok(!matchesWallpaperSource(old, 'commons'));
  for (const url of ['blob:fake', 'http://example.org/', 'https://', 'file:///test.jpg', './wallpapers/a.svg']) {
    assert.equal(parseWallpaper({ url }), null);
  }
});

test('内置壁纸从固定清单还原，备份不能注入任意本地地址或篡改摄影署名', async () => {
  const all = Object.values(collections).flat();
  assert.equal(new Set(all.map(item => item.id)).size, all.length);
  for (const photo of all) {
    const saved = wallpaperToSetting(photo);
    assert.deepEqual(parseWallpaper(saved), photo);
    assert.deepEqual(parseWallpaper({ id: photo.id, url: 'file:///test.jpg', credit: 'fake' }), photo);
    if (photo.id.startsWith('builtin:')) {
      assert.deepEqual(JSON.parse(saved), { id: photo.id });
      const svg = await readFile(new URL('../public/' + photo.url, import.meta.url), 'utf8');
      assert.ok(svg.includes('<title>' + photo.name + '</title>'));
    } else {
      assert.ok(photo.credit);
      assert.ok(photo.license === 'Public domain' || licenseLinks[photo.license]?.startsWith('https://'));
      assert.ok(photo.url.startsWith('https://') && photo.creditUrl.startsWith('https://'));
    }
  }
  assert.equal(parseWallpaper({ id: 'builtin:unknown', url: 'https://images.test/x' }), null);
});

test('指定来源连续换图避开上一张，自动模式不混入离线插画或受限来源', async () => {
  for (const source of ['commons', 'hubble', 'unsplash', 'builtin', 'loremflickr']) {
    let previous;
    for (let i = 0; i < 24; i++) {
      const { next } = await choose(source, previous);
      assert.ok(matchesWallpaperSource(next, source));
      assert.notEqual(next.id, previous?.id);
      assert.notEqual(next.url, previous?.url);
      previous = next;
    }
  }
  assert.deepEqual(wallpaperSources.filter(item => !item.automatic).map(item => item.id).sort(),
    ['auto', 'builtin', 'loremflickr']);
});

test('Bing 随机响应不长期缓存，重复时改查历史日期，不接受相同 URL', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([new URL(url).searchParams.get('index'), options.cache]);
    return Response.json({ url: calls.length > 2 ? 'https://images.test/new' : 'https://images.test/same',
      start_date: '2026122' + calls.length });
  });
  const { next } = await choose('bing');
  const second = await choose('bing', next);
  assert.equal(second.src, 'https://images.test/new');
  assert.deepEqual(calls.map(call => call[1]), ['no-store', 'no-store', 'no-store']);
  assert.deepEqual(calls.slice(0, 2).map(call => call[0]), ['random', 'random']);
  assert.match(calls[2][0], /^[0-6]$/);
});

test('Picsum 跳过竖图与无效编号，可用数字 0 作为编号', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json([
    { id: '2', width: 1200, height: 1800 }, { id: 'x?x' }, { id: 0 }, { id: '3' },
  ]));
  const { next } = await choose('picsum', { id: 'picsum:3' });
  assert.equal(next.id, 'picsum:0');
  assert.equal(next.url, 'https://picsum.photos/id/0/1920/1200');
});

test('只有自动模式在图片加载失败后换源，指定图库会返回可重试错误', async t => {
  t.mock.method(Math, 'random', () => 0);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ url: 'https://images.test/broken' }));
  const seen = [];
  const load = async item => {
    seen.push(item.source);
    if (item.source === 'Bing') throw new Error('bad image');
    return 'blob:ok';
  };
  await assert.rejects(choose('bing', null, load), /Bing/);
  assert.deepEqual(seen, ['Bing']);
  const result = await choose('auto', null, load);
  assert.deepEqual(seen, ['Bing', 'Bing', 'Wikimedia Commons']);
  assert.equal(result.src, 'blob:ok');
});

test('切换来源取消请求后，自动模式立即停止', async t => {
  const controller = new AbortController();
  t.mock.method(Math, 'random', () => 0);
  t.mock.method(globalThis, 'fetch', async () => {
    controller.abort();
    return Response.json({ url: 'https://images.test/late' });
  });
  const load = t.mock.fn();
  await assert.rejects(choose('auto', null, load, controller.signal), { name: 'AbortError' });
  assert.equal(load.mock.callCount(), 0);
});
