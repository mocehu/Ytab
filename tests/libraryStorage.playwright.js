async page => {
  // 仅在 Vite 开发服务的临时上下文中运行，测试事务、版本迁移和大收藏夹。
  const ctx = await page.context().browser().newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [];
  await ctx.route('**/*', route => {
    if (new URL(route.request().url()).origin === new URL(page.url()).origin) return route.continue();
    errors.push(route.request().url());
    return route.abort();
  });
  try {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(10000);
    tab.on('pageerror', error => errors.push(error.message));
    await tab.addInitScript(() => {
      window.chrome.bookmarks = { getTree: done => done([{ title: '收藏夹栏', children:
        Array.from({ length: 1000 }, (_, i) => ({ id: 'node-' + i, title: 'Vue 参考 ' + i, url: 'https://bulk.test/doc/' + i })) }]) };
    });
    await tab.goto(page.url());
    await tab.locator('.home-page').waitFor();
    const result = await tab.evaluate(async () => {
      const { default: useData } = await import('/src/stores/modules/data.js');
      const { default: useDesktop } = await import('/src/stores/modules/desktop.js');
      const { default: useDock } = await import('/src/stores/modules/dock.js');
      const { collectSources } = await import('/src/utils/library.js');
      const { db } = await import('/src/utils/db.js');
      const data = useData();
      const desktop = useDesktop();
      const dock = useDock();
      await dock.flush();
      const check = (ok, reason) => { if (!ok) throw new Error(reason); };
      const backup = { version: 3, data: {
        groups: [{ id: 8, name: '原有分组' }],
        urls: [{ id: 7, name: '原有', group_id: 8, url: 'https://initial.test/', icon_mode: 'text' }],
        settings: {
          dock_usage: { 7: { count: 45 } }, dock_pinned: [7], dock_suggest: true,
          bookmark_usage_v1: { mode: 'app' }, browserToken: 'private', title: '原有桌面',
          desktop_layout_v3: { version: 3, items: [{ type: 'folder', groupId: 8 }] },
        },
      } };
      await data.importData(backup);
      await desktop.init(true);
      dock.reloadFromData();
      check(desktop.folderItems[0]?.groupId === 8 && dock.pinnedIds[0] === 7, '旧版布局或固定丢失');
      check(!data.settings.dock_usage && !data.settings.bookmark_usage_v1 && !data.settings.browserToken, '旧统计、权限或私密项进入设置');
      const original = JSON.stringify(data.settings.desktop_layout_v4);
      const request = entries => ({
        entries, signature: collectSources(entries, data.urls).signature, source: '测试收藏夹',
        choices: new Map(entries.map(entry => [entry.url, { include: true, category: '开发', reason: '标题' }])),
      });
      const rows = ['a', 'b', 'c'].map((name, index) => ({ name, url: 'https://initial.test/' + name, sourcePath: '项目', browserId: String(index) }));
      const submit = request(rows);
      const native = IDBObjectStore.prototype.add;
      let aborted = false;
      IDBObjectStore.prototype.add = function(value) {
        if (this.name === 'urls' && value.name === 'b') throw new DOMException('模拟空间不足', 'QuotaExceededError');
        return native.apply(this, arguments);
      };
      try { await data.applySources(submit); } catch (e) { aborted = e.name === 'QuotaExceededError'; }
      finally { IDBObjectStore.prototype.add = native; }
      check(aborted && (await db.getAll('urls')).length === 1, '中断后部分写入');
      await data.applySources(submit);
      const previous = await data.undoLastImport();
      await data.editLibrary([data.urls[1]], 'manual', '已核对');
      let blocked = false;
      try { await data.undoLastImport(previous); } catch { blocked = true; }
      check(blocked && data.urls.length === 4, '过期的撤销仍然生效');
      blocked = false;
      try { await data.applySources(submit); } catch { blocked = true; }
      check(blocked, '重复写入未要求重新确认');
      const moved = [{ ...rows[1], url: 'https://new.test/', saveCopy: true }];
      await data.applySources(request(moved));
      check(data.urls.find(item => item.name === 'b').sources[0].node === '' && data.urls.length === 5, '另存冲突未转移关联');
      await data.undoLastImport(await data.undoLastImport());
      check(data.urls.find(item => item.name === 'b').sources[0].node === '1' && data.urls.length === 4, '撤销未恢复原有节点');
      const exported = await data.exportData();
      check(!JSON.stringify(exported).includes('importBatch') && exported.data.urls[1].sources[0].node === '', '备份泄露绑定');
      const merged = await data.mergeData({ groups: [{ id: 8, name: '新分组' }], urls: [
        { id: 7, url: 'https://initial.test', name: '覆盖', group_id: 8 },
        { id: 8, url: 'https://merged.test', name: '合并', group_id: 8, icon_mode: 'text' },
      ] });
      check(merged.bookmarks === 1 && data.urls[0].name === '原有' && data.urls.at(-1).group_id !== 8 && JSON.stringify(data.settings.desktop_layout_v4) === original, '合并未保留目标库');
      await data.saveAutomaticBackup('测试快照');
      const snapshotId = data.backupHistory[0].id;
      await data.importData(backup);
      check(data.backupHistory.some(item => item.id === snapshotId), '覆盖丢失快照');
      await data.restoreBackup(snapshotId);
      check(data.urls.length === 5 && data.backupHistory.length >= 2, '历史恢复失败');
      await data.importData(backup);
      await desktop.init(true);
      dock.reloadFromData();
      return { aborted, blocked, restored: true };
    });
    await tab.getByRole('button', { name: '打开设置' }).click();
    await tab.locator('.settings-nav-item').filter({ hasText: '数据与备份' }).click();
    const start = Date.now();
    await tab.locator('.browser-import-button').click();
    const preview = tab.locator('.browser-import-preview');
    await preview.getByText('确认导入 1000 条').waitFor();
    const planned = Date.now();
    await preview.locator('.primary').click();
    await preview.waitFor({ state: 'hidden' });
    const saved = Date.now();
    await tab.reload();
    await tab.locator('.home-page').waitFor();
    const counts = await tab.evaluate(async () => {
      const data = (await import('/src/stores/modules/data.js')).default();
      const desktop = (await import('/src/stores/modules/desktop.js')).default();
      return [data.urls.length, data.inboxCount, desktop.widgetItems.length, desktop.pages.length, data.groups.length];
    });
    if (counts.join() !== '1001,0,1,1,1') throw new Error('大批导入改变布局或丢失记录 ' + counts);
    if (errors.length) throw new Error(errors.slice(0, 5).join(' '));
    return { ...result, counts, previewMs: planned - start, saveMs: saved - planned };
  } finally { await ctx.close(); }
}
