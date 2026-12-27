async page => {
  // 使用 Vite 开发页的两个隔离标签，历史接口只返回测试数据。
  const ctx = await page.context().browser().newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  ctx.on('page', tab => tab.on('pageerror', error => errors.push(error.message)));
  await ctx.addInitScript(() => {
    const api = window.chrome;
    let permitted = false;
    let removed;
    let deleted;
    window.historyReads = [];
    window.allowTestHistory = false;
    window.dropHistoryPermission = () => { permitted = false; removed?.({ permissions: ['history'] }); };
    window.forgetTestHistory = () => { window.deleted = true; deleted?.({ allHistory: true }); };
    api.runtime = { getManifest: () => ({ optional_permissions: ['history'] }) };
    api.permissions = {
      request: async () => (permitted = window.allowTestHistory),
      contains: async () => permitted,
      remove: async () => { window.dropHistoryPermission(); return true; },
      onRemoved: { addListener: f => { removed = f; }, removeListener() {} },
    };
    api.history = {
      onVisitRemoved: { addListener: f => { deleted = f; }, removeListener() { deleted = null; } },
      async getVisits({ url }) {
        window.historyReads.push(url);
        if (window.deleted) return [];
        return [0, 1, 7].map(days => ({ isLocal: true, transition: 'link', visitTime: Date.now() - 86400000 * days }));
      },
    };
  });
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  async function load() {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(6000);
    await tab.goto(page.url());
    await tab.locator('.home-page').waitFor();
    await tab.evaluate(async () => {
      const stores = await Promise.all(['data', 'dock', 'usage', 'desktop'].map(name => import('/src/stores/modules/' + name + '.js')));
      window.app = Object.fromEntries(stores.map(store => [store.default.$id, store.default()]));
      const { db } = await import('/src/utils/db.js');
      window.readUsage = async () => (await db.getByKey('settings', 'bookmark_usage_v1'))?.value;
    });
    return tab;
  }
  try {
    const a = await load();
    const id = await a.evaluate(async () => {
      const { data, dock, desktop, usage } = window.app;
      const item = await data.addBookmark({ url: 'https://local.test/a', name: '示例页面', icon_mode: 'text' });
      await desktop.syncWithData();
      if (usage.mode !== 'app') throw new Error('新用户未默认开启最近打开');
      await dock.recordOpen(item);
      const entry = (await window.readUsage()).entries[item.id];
      if (!(entry.last > 0) || Object.keys(entry).join() !== 'last') throw new Error('未仅保存最近打开时间');
      if (dock.suggestedItems[0]?.id !== item.id) throw new Error('首次打开未立即出现在 Dock');
      return item.id;
    });
    await a.evaluate(async id => {
      const { db } = await import('/src/utils/db.js');
      const key = 'bookmark_usage_v1';
      const value = await window.readUsage();
      value.entries[id].days = { 12345: 100 };
      value.entries[9999] = { last: Date.now() - 31 * 86400000, days: { 12314: 2 } };
      await db.put('settings', { key, value });
    }, id);
    const b = await load();
    const migrated = await b.evaluate(async () => (await window.readUsage()).entries);
    check(Object.keys(migrated).join() === String(id) && Object.keys(migrated[id]).join() === 'last',
      '升级未清除过期记录或旧计数');
    await a.getByRole('button', { name: '打开设置' }).click();
    await a.locator('.settings-nav-item').filter({ hasText: '布局' }).click();
    const first = await b.evaluate(id => window.app.usage.entries[id].last, id);
    await Promise.all([a, b].map(tab => tab.evaluate(id => window.app.dock.recordOpen(id), id)));
    const entry = await a.evaluate(async id => (await window.readUsage()).entries[id], id);
    check(entry.last > first && Object.keys(entry).join() === 'last', '短时间内跨标签页重开未更新时间');
    await b.waitForFunction(([id, last]) => window.app.usage.entries[id].last === last, [id, entry.last]);
    await a.waitForFunction(id => window.app.dock.suggestedItems.some(item => item.id === id), id);
    const exported = await a.evaluate(() => window.app.data.exportData());
    check(!JSON.stringify(exported).includes('bookmark_usage') && !JSON.stringify(exported).includes('dock_usage'), '统计进入备份');
    await a.evaluate(() => window.app.usage.exclude({ host: 'local.test' }));
    await b.waitForFunction(() => window.app.usage.hosts.length === 1);
    await b.evaluate(id => window.app.dock.recordOpen(id), id);
    check(!await b.evaluate(async id => (await window.readUsage()).entries[id], id), '排除主机仍采集');
    await a.evaluate(() => window.app.usage.restore({ host: 'local.test' }));
    await b.waitForFunction(() => !window.app.usage.hosts.length);
    await b.evaluate(id => window.app.dock.recordOpen(id), id);
    await a.waitForFunction(() => Object.keys(window.app.usage.entries).length === 1);
    await a.getByText('清空打开记录').click();
    await b.waitForFunction(() => !Object.keys(window.app.usage.entries).length && window.app.usage.mode === 'app');
    await a.getByLabel('显示最近打开的网页').click();
    await b.waitForFunction(() => window.app.usage.mode === 'off');
    await b.evaluate(id => window.app.dock.recordOpen(id), id);
    check(!await a.evaluate(async id => (await window.readUsage()).entries[id], id), '关闭后仍采集');
    await b.close();
    await a.evaluate(async () => {
      const { usage } = window.app;
      try { await usage.setMode('history'); } catch {}
      if (usage.mode !== 'off' || window.historyReads.length) throw new Error('拒绝授权后仍读取历史');
      window.allowTestHistory = true;
      await usage.setMode('history');
    });
    await a.waitForFunction(() => window.app.dock.suggestedItems.length === 1);
    const result = await a.evaluate(async id => {
      const { usage, dock } = window.app;
      await dock.recordOpen(id);
      return [window.historyReads, usage.reason(id), (await window.readUsage()).entries];
    }, id);
    check(result[0].join() === 'https://local.test/a' && result[1].startsWith('最近打开 ') && !Object.keys(result[2]).length, JSON.stringify(result));
    await a.evaluate(() => window.forgetTestHistory());
    await a.waitForFunction(() => !window.app.usage.historyBusy && !window.app.dock.suggestedItems.length);
    await a.evaluate(() => window.dropHistoryPermission());
    await a.waitForFunction(() => window.app.usage.mode === 'off');
    await a.evaluate(async id => {
      const { data, dock, usage } = window.app;
      await usage.setMode('app');
      await dock.recordOpen(id);
      if (!(await window.readUsage()).entries[id]) throw new Error('未记录打开');
      await data.updateBookmark(id, { name: '更改地址', url: 'https://local.test/b', icon_mode: 'text' });
      if ((await window.readUsage()).entries[id]) throw new Error('更改目标后旧统计残留');
      await dock.recordOpen(id);
      await data.deleteBookmark(id);
      if ((await window.readUsage()).entries[id]) throw new Error('删除后统计残留');
      const create = name => data.addBookmark({ name, url: 'https://local.test/c', icon_mode: 'text' });
      const first = await create('原网页');
      const copy = await create('同址书签');
      await dock.recordOpen(first);
      await dock.recordOpen(copy);
      if (dock.suggestedItems[0]?.id !== copy.id || Object.keys(usage.entries).length !== 1) {
        throw new Error('重复网址没有使用最近打开的书签');
      }
      dock.pinAt(first.id);
      if (dock.suggestedItems.length) throw new Error('与固定项同址的书签仍在最近打开中');
      dock.unpin(first.id);
      await usage.exclude({ id: first.id });
      await dock.recordOpen(copy);
      if (Object.keys(usage.entries).length) throw new Error('排除网址后同址书签仍被记录');
      await usage.restore({ id: first.id });
      await dock.recordOpen(first);
      dock.setSuggestCount(0);
      if (dock.suggestedItems.length || !usage.entries[first.id]) throw new Error('设为 0 应仅隐藏最近网页');
      dock.setSuggestCount(5);
      if (dock.suggestedItems[0]?.id !== first.id) throw new Error('恢复显示失败');
    }, id);
    check(errors.length === 0, errors.join(', '));
    return { updated: entry.last > first, history: result[1], errors };
  } finally { await ctx.close(); }
}
