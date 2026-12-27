import assert from 'node:assert/strict';
import test from 'node:test';
import {
  categoryOf, classifySelected, collectSources, directoryTree, importUrl, mergeSources,
  pathsOf, portableBookmark, portableSetting, searchLibrary,
} from '../src/utils/library.js';
import {
  byLastOpened, latestVisit, recommendedIds, trimUsage, usageReason,
} from '../src/utils/usage.js';

const now = new Date(2026, 11, 27, 14).getTime();
const day = 86400000;

test('仅合并标准化后相同的 HTTP(S) 地址，排除凭证、内部协议和相对地址', () => {
  assert.equal(importUrl('HTTPS://EXAMPLE.org:443'), 'https://example.org/');
  for (const invalid of ['abc', '//example.org/', 'chrome://newtab', 'javascript:void(0)', 'https://user:pass@x.test/', 'http://a@x.test']) {
    assert.equal(importUrl(invalid), '');
  }
  const rows = ['http://x.test/', 'https://x.test/', 'https://x.test/?a=1', 'https://x.test/#a', 'https://x.test/1'].map(url => ({ url }));
  assert.equal(collectSources(rows, []).counts.added, 5);
});

test('十条预览与二次增量重扫保持互斥，按目录汇总子项', () => {
  const entries = Array.from({ length: 8 }, (_, i) => ({
    url: 'https://x.test/' + i, browserId: String(i), sourcePath: i % 2 ? '收藏 / 工具' : '收藏 / 开发',
  }));
  entries.push({ ...entries[1], browserId: 'a', sourcePath: '其他' }, { url: 'edge://settings/' });
  const preview = collectSources(entries, [{ id: 17, url: entries[0].url }]);
  assert.deepEqual(preview.counts, { invalid: 1, existing: 1, duplicate: 1, added: 7 });
  assert.equal(preview.items[1].sources.length, 2);
  assert.deepEqual(pathsOf(preview.items[1]), ['收藏 / 工具', '其他']);
  assert.equal(directoryTree(entries).find(item => item.name === '收藏').indices.length, 8);
  const again = collectSources(entries, preview.items.map((item, i) => ({ ...item, id: i + 1 })));
  assert.equal(again.counts.added, 0);
  assert.notEqual(again.signature, preview.signature);
});

test('节点网址改变时默认跳过，另存转移关联但保留旧路径，目录变更替换关联', () => {
  const old = { id: 3, url: 'https://old.test/', sources: [{ node: '1', path: '旧' }] };
  const entry = { browserId: '1', url: 'https://new.test', sourcePath: '新' };
  const skip = collectSources([entry], [old]);
  assert.equal(skip.conflicts.length, 1);
  assert.equal(skip.items.length, 0);
  const save = collectSources([{ ...entry, saveCopy: true }], [old]);
  assert.equal(save.displaced.get('1'), 3);
  assert.equal(save.counts.added, 1);
  assert.deepEqual(mergeSources(old.sources, [], save.displaced), [{ path: '旧', node: '' }]);
  assert.deepEqual(mergeSources(old.sources, save.items[0].sources), [{ path: '新', node: '1' }]);
});

test('迁移只保留目录，旧权限、统计、撤销快照和未知设置不能注入', () => {
  const record = portableBookmark({ id: 5, sources: [{ path: '工具', node: '6' }], importBatch: 'x', classificationBatch: 'x', category: '文档' });
  assert.deepEqual(record, { id: 5, sources: [{ path: '工具', node: '' }], category: '文档' });
  const allowed = ['dock_pinned', 'desktop_layout_v4', 'wallpaper_source'];
  const others = ['dock_usage', 'dock_suggest', 'bookmark_usage_v1', 'history', 'ytab_backup_history', 'ytab_library_import', 'private'];
  assert.deepEqual([...allowed, ...others].filter(key => portableSetting({ key })), allowed);
});

test('检索覆盖原目录和分类，同等相关度按最近打开排序，锁定项不参与建议', () => {
  const rows = [
    { id: 1, name: 'Vue', url: 'https://one.test/', libraryOnly: true, classificationLocked: true },
    { id: 2, name: 'Vue', url: 'https://vuejs.org/', category: '参考', sources: [{ path: '工作 / 示例' }] },
    { id: 3, name: '收藏', url: 'https://vue.test/', group_id: 4 },
  ];
  const groups = new Map([[4, { name: '前端' }]]);
  const opened = {
    1: { last: Date.now() - 1000, days: { 1: 100 } },
    2: { last: Date.now() - 500 },
    3: { last: Date.now() },
  };
  const hits = text => searchLibrary(rows, text, groups, null, opened).map(item => item.id);
  assert.deepEqual(hits('vue'), [2, 1, 3]);
  assert.deepEqual(hits('参考'), [2]);
  assert.deepEqual(hits('示例'), [2]);
  assert.deepEqual(hits('前端'), [3]);
  assert.equal(categoryOf(rows[0], groups), '');
  assert.deepEqual(classifySelected(rows, new Set([1, 2]), groups).map(item => item.id), [2]);
});

test('升级时只保留最后一次打开时间，清除过期或无效记录', () => {
  const entries = {
    1: { last: now - 29 * day, days: { 12345: 50 } },
    2: { last: now },
    3: { last: now - 30 * day },
    4: { last: NaN },
    5: { last: now + 1 },
    6: null,
    invalid: { last: now },
  };
  assert.deepEqual(trimUsage(entries, now), { 1: { last: now - 29 * day }, 2: { last: now } });
  assert.match(usageReason(entries[2], now), /^最近打开 .*14:00/);
  assert.equal(usageReason(entries[3], now), '近 30 天未打开');
});

test('首次打开立即出现，时间优先于旧次数，同一主机的不同网页可同时出现', () => {
  const list = [1, 2, 3, 4, 5].map(id => ({ id, url: 'https://x.test/' + id }));
  const entries = { 3: { last: now - 2000, days: { 1: 99, 2: 88 } } };
  const recent = () => recommendedIds(list, entries, [], [], [], 5, now);
  assert.deepEqual(recent(), [3]);
  entries[1] = { last: now - 1000 };
  entries[4] = { last: now - 500 };
  assert.deepEqual(recent(), [4, 1, 3]);
  entries[3] = { last: now };
  assert.deepEqual(recent(), [3, 4, 1]);
  assert.deepEqual([...list].sort(byLastOpened(entries, now)).map(item => item.id), [3, 4, 1, 2, 5]);
});

test('固定和排除项按网址去重，重复网址只显示最近一项，再按数量截断', () => {
  const list = Array.from({ length: 12 }, (_, id) => ({ id: id + 1, url: 'https://' + (id <= 3 ? 'x' : id) + '.test/' + id }));
  list[4].url = list[0].url;
  list[5].url = list[6].url;
  list[8].url = list[1].url;
  const entries = Object.fromEntries(list.map(({ id }) => [id, { last: now - id }]));
  entries[9] = { last: now };
  entries[12] = { last: now - 31 * day };
  const recent = limit => recommendedIds(list, entries, [1], [7], ['7.test'], limit, now);
  assert.deepEqual(recent(8), [9, 3, 4, 10, 11]);
  assert.deepEqual(recent(2), [9, 3]);
  assert.deepEqual(recent(0), []);
  assert.deepEqual(recommendedIds(list, entries, [], [], [], 5, now), [9, 1, 3, 4, 6]);
});

test('可选历史来源只取最新本机访问，忽略同步访问、刷新、子框架和过期记录', () => {
  const visit = (delta, transition = 'link', isLocal = true) => ({ visitTime: now - delta, transition, isLocal });
  const ignored = [visit(31 * day), visit(0, 'link', false), visit(1, 'reload'),
    visit(2, 'manual_subframe'), visit(3, 'auto_subframe'), { visitTime: now }, visit(-1)];
  const visits = [visit(2000), visit(1000), visit(day), ...ignored];
  assert.deepEqual(latestVisit(visits, now), { last: now - 1000 });
  assert.equal(latestVisit(visits, now, now - 500), undefined);
  assert.equal(latestVisit(ignored, now), undefined);
});
