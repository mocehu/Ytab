import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { libraryHost } from '../src/utils/iconLibrary.js';
import { MAX_SVG_BYTES } from '../src/utils/iconCache.js';
import { createIconPool } from '../src/utils/iconPool.js';

test('精选资源仅匹配精确域名和 www 别名，区分专栏、微信等不同服务', async () => {
  const root = new URL('../public/icon-library/', import.meta.url);
  const files = (await readdir(root)).filter(s => s.endsWith('.svg'));
  const catalog = new Set(files.map(file => file.slice(0, -4)));
  const match = url => libraryHost(new URL(url), catalog);
  for (const file of files) {
    const host = file.slice(0, -4);
    assert.match(host, /^[a-z0-9.-]+$/);
    assert.equal(match('https://' + host), host);
    const data = await readFile(new URL(file, root));
    assert.ok(data.length <= MAX_SVG_BYTES);
    assert.match(data.toString(), /^<svg [^>]*viewBox="0 0 1024 1024"/);
    assert.doesNotMatch(data.toString(), /<script|<foreignObject|href=|onload=/i);
  }
  assert.equal(match('https://WWW.GITHUB.COM./foo?q=1#bar'), 'github.com');
  assert.equal(match('https://zhuanlan.zhihu.com/article'), 'zhuanlan.zhihu.com');
  assert.equal(match('https://weixin.qq.com'), 'weixin.qq.com');
  for (const url of ['https://github.com.other.org', 'https://sub.github.com', 'https://mail.qq.com',
    'https://localhost', 'http://github.com:8888', 'https://a@github.com', 'https://github.com@unlisted.test']) {
    assert.equal(match(url), '');
  }
});

test('相同图标仅创建一个 Blob URL，最后释放且不会意外释放下一批', async t => {
  const create = t.mock.method(URL, 'createObjectURL', () => 'blob:one');
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {});
  const pool = createIconPool();
  const load = t.mock.fn(async () => new Blob(['test']));
  const a = pool.acquire('a', load);
  const b = pool.acquire('a', load);
  assert.equal(a.ready, b.ready);
  assert.equal(await b.ready, 'blob:one');
  assert.equal(load.mock.callCount(), 1);
  assert.equal(create.mock.callCount(), 1);
  a.release();
  a.release();
  assert.equal(revoke.mock.callCount(), 0);
  pool.clear();
  assert.equal(revoke.mock.callCount(), 1);
  const c = pool.acquire('a', load);
  b.release();
  assert.equal(await c.ready, 'blob:one');
  c.release();
  assert.equal(revoke.mock.callCount(), 2);
});

test('排队项取消后不再下载，过期结果不创建 Blob URL，异常不堵塞队列', async t => {
  const create = t.mock.method(URL, 'createObjectURL', () => 'blob:late');
  const pool = createIconPool(1);
  const started = [];
  let complete;
  const first = pool.acquire('a', signal => new Promise(resolve => {
    started.push('a');
    complete = () => { assert.ok(signal.aborted); resolve(new Blob(['late'])); };
  }));
  const gone = pool.acquire('b', () => started.push('b'));
  const error = pool.acquire('c', async () => { started.push('c'); throw new Error('404'); });
  const last = pool.acquire('d', () => { started.push('d'); return 'https://example.org/icon'; });
  gone.release();
  assert.equal(await gone.ready, '');
  assert.deepEqual(started, ['a']);
  first.release();
  complete();
  assert.equal(await first.ready, '');
  assert.equal(create.mock.callCount(), 0);
  assert.equal(await error.ready, '');
  assert.equal(await last.ready, 'https://example.org/icon');
  assert.deepEqual(started, ['a', 'c', 'd']);
  pool.clear();
});
