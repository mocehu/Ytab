import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPinia, setActivePinia } from 'pinia';
import { createServer } from 'vite';
import { ACTIVE_PAGE_KEY, LAYOUT_KEY } from '../src/utils/bookmarkPlan.js';

// 使用项目现有的 Vite 解析 @ 别名，测试实际 Pinia 操作，仅替换 IndexedDB 写入。
const vite = await createServer({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { default: useData } = await vite.ssrLoadModule('/src/stores/modules/data.js');
const { default: useDesktop, isPageEmpty } = await vite.ssrLoadModule('/src/stores/modules/desktop.js');
await vite.close();

async function fixture(active = 'a') {
  setActivePinia(createPinia());
  const data = useData();
  const desktop = useDesktop();
  const writes = [];
  data.initialized = true;
  data.groups = [{ id: 1, name: '设计' }, { id: 2, name: '存档' }, { id: 3, name: '研究' }];
  data.urls = [{ id: 4 }, { id: 5, group_id: 2 }, { id: 6 }];
  data.settings = {
    [ACTIVE_PAGE_KEY]: active,
    [LAYOUT_KEY]: {
      version: 4,
      pages: [
        { id: 'a', name: '主桌面', topic: '办公', items: [{ type: 'bookmark', urlId: 4 }], hiddenIds: [] },
        { id: 'b', name: '阅读', items: [
          { type: 'folder', groupId: 1, size: '2x1', autoSize: false },
          { type: 'bookmark', urlId: 6 },
        ], hiddenIds: [2] },
        { id: 'c', name: '资料', items: [], hiddenIds: [3] },
        { id: 'd', name: '临时', items: [], hiddenIds: [] },
      ],
    },
  };
  data.saveLayout = async (layout, selectedId) => {
    writes.push({ layout, selectedId });
    data.settings[LAYOUT_KEY] = layout;
    if (selectedId !== undefined) data.settings[ACTIVE_PAGE_KEY] = selectedId;
  };
  await desktop.init();
  return { desktop, data, writes };
}

test('调整顺序和改名保留当前桌面、导入主题和原有卡片，跳过无效写入', async () => {
  const { desktop, writes } = await fixture('b');
  const cards = desktop.items;
  await desktop.renamePage('  首页   Home ', 'a');
  await desktop.reorderPages(['d', 'b', 'c', 'a']);
  await desktop.reorderPages(['d', 'b', 'c', 'a']);
  await desktop.renamePage('首页 Home', 'a');
  assert.equal(writes.length, 2);
  assert.equal(writes[1].selectedId, undefined);
  assert.equal(desktop.activeId, 'b');
  assert.equal(desktop.items, cards);
  assert.deepEqual(desktop.pages.map((page) => page.name), ['临时', '阅读', '资料', '首页 Home']);
  assert.equal(desktop.pages.at(-1).topic, '办公');
  assert.ok(writes[1].layout.pages.every((page) => page.items.every((item) => item.type !== 'add')));
  await desktop.init(true);
  assert.deepEqual(desktop.pages.map((page) => page.id), ['d', 'b', 'c', 'a']);
  assert.equal(desktop.activeId, 'b');
});

test('拒绝缺失、重复或陌生的桌面 ID，以及重复、过长和空白名称', async () => {
  const { desktop, writes } = await fixture();
  for (const ids of [['a', 'b', 'c'], ['a', 'b', 'b', 'c'], ['a', 'b', 'c', 'x']]) {
    await assert.rejects(desktop.reorderPages(ids), /列表已变动/);
  }
  await assert.rejects(desktop.renamePage('阅读', 'd'), /同名/);
  await assert.rejects(desktop.renamePage('标题', 'x'), /找不到/);
  await assert.rejects(desktop.addPage('   '), /20/);
  await assert.rejects(desktop.addPage('词'.repeat(21)), /20/);
  assert.equal(writes.length, 0);
});

test('空文件夹、仅含隐藏文件夹和最后一个桌面均不能移除', async () => {
  const { desktop, writes } = await fixture();
  assert.equal(desktop.countPage(desktop.pages[2]), 0);
  assert.equal(isPageEmpty(desktop.pages[2]), false);
  assert.equal(isPageEmpty({ items: [{ type: 'folder' }], hiddenIds: [] }), false);
  for (const id of ['a', 'b', 'c', 'missing']) await assert.rejects(desktop.removeEmptyPage(id), /空桌面/);
  desktop.pages = [desktop.pages[3]];
  desktop.activeId = 'd';
  await assert.rejects(desktop.removeEmptyPage(), /至少保留/);
  assert.equal(writes.length, 0);
});

test('新建和移除当前桌面同步保存选中项，移除其他桌面不切换', async () => {
  const { desktop, writes } = await fixture();
  await desktop.addPage('Work');
  const id = desktop.activeId;
  assert.equal(writes[0].selectedId, id);
  await assert.rejects(desktop.addPage('  work  '), /同名/);
  await desktop.removeEmptyPage('d');
  assert.equal(desktop.activeId, id);
  assert.equal(writes[1].selectedId, undefined);
  await desktop.removeEmptyPage();
  assert.equal(desktop.activeId, 'c');
  assert.equal(writes[2].selectedId, 'c');
  await desktop.init(true);
  assert.equal(desktop.activeId, 'c');
});

test('合并按目标、来源的顺序保留书签、手动尺寸和隐藏文件夹，刷新后归属正确', async () => {
  const { desktop, data, writes } = await fixture('b');
  await desktop.mergePage('b', 'a');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].selectedId, 'a');
  await desktop.init(true);
  assert.equal(desktop.activeId, 'a');
  assert.equal(desktop.activePage.topic, '办公');
  assert.deepEqual(desktop.items.map((item) => item.id), ['bookmark-4', 'folder-1', 'bookmark-6', 'add-bookmark']);
  assert.equal(desktop.items[1].size, '2x1');
  assert.equal(desktop.items[1].autoSize, false);
  assert.deepEqual(desktop.activePage.hiddenIds, [2]);
  assert.equal(desktop.locationFor(data.urls[1]), '主桌面 / 存档');
  assert.equal(desktop.countPage(desktop.activePage), 3);
  await desktop.mergePage('c', 'a');
  assert.equal(writes[1].selectedId, undefined);
  assert.deepEqual(desktop.activePage.hiddenIds, [2, 3]);
});

test('同名隐藏文件夹和无效合并目标不会改写布局', async () => {
  const { desktop, data, writes } = await fixture();
  data.groups[1].name = 'News';
  data.groups[2].name = 'NEWS';
  await assert.rejects(desktop.mergePage('b', 'c'), /News/);
  await assert.rejects(desktop.mergePage('a', 'a'), /其他桌面/);
  await assert.rejects(desktop.mergePage('b', 'x'), /其他桌面/);
  assert.equal(writes.length, 0);
  assert.equal(desktop.pages.length, 4);
});

test('移动文件夹到新桌面或已有桌面时，布局和当前桌面同步生效', async () => {
  const { desktop, writes } = await fixture('b');
  await desktop.moveFolder(1, '', '新分类');
  assert.equal(desktop.activePage.name, '新分类');
  assert.equal(writes[0].selectedId, desktop.activeId);
  assert.equal(desktop.pages[1].items.some((item) => item.groupId === 1), false);
  await desktop.moveFolder(1, 'a');
  assert.equal(writes[1].selectedId, 'a');
  await desktop.init(true);
  assert.equal(desktop.activeId, 'a');
  assert.deepEqual(desktop.items.map((item) => item.id), ['bookmark-4', 'folder-1', 'add-bookmark']);
});

test('写入被其他标签页拒绝时，所有管理操作都保持原有布局和选择', async () => {
  const { desktop, data } = await fixture('b');
  const before = JSON.stringify(desktop.pages);
  data.saveLayout = async () => { throw new Error('请刷新'); };
  data.setSetting = data.saveLayout;
  for (const perform of [
    () => desktop.switchPage('a'), () => desktop.moveFolder(1, 'a'),
    () => desktop.addPage('新桌面'), () => desktop.renamePage('临时改名'),
    () => desktop.mergePage('b', 'a'), () => desktop.removeEmptyPage('d'),
    () => desktop.reorderPages(['d', 'c', 'b', 'a']),
  ]) {
    await assert.rejects(perform(), /请刷新/);
    assert.equal(JSON.stringify(desktop.pages), before);
    assert.equal(desktop.activeId, 'b');
  }
});
