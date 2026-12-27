async page => {
  const ctx = await page.context().browser().newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  const failures = [];
  const base = new URL(page.url());
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  await ctx.route('**/*', route => {
    if (new URL(route.request().url()).origin === base.origin) return route.continue();
    failures.push(route.request().url());
    return route.abort();
  });
  const tab = await ctx.newPage();
  tab.setDefaultTimeout(8000);
  tab.on('pageerror', error => failures.push(error.message));
  const openSettings = async tabName => {
    await tab.getByRole('button', { name: '打开设置' }).click();
    if (tabName) await tab.locator('.settings-nav-item').filter({ hasText: tabName }).click();
    await tab.locator('.settings-modal').waitFor();
  };
  const closeSettings = () => tab.locator('.settings-modal .ant-modal-close:visible').click();
  const readLayout = () => tab.evaluate(() => {
    const home = document.querySelector('.home-page');
    const search = document.querySelector('.hero-search');
    const top = document.querySelector('.top-actions');
    const manager = document.querySelector('.search-engine-manager');
    const nodes = [home, search, top, manager].filter(Boolean);
    return {
      overflow: nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className),
      width: window.innerWidth,
      search: search?.getBoundingClientRect().toJSON(),
      top: top?.getBoundingClientRect().toJSON(),
      manager: manager?.getBoundingClientRect().toJSON(),
    };
  });
  try {
    await tab.goto(base.href);
    await tab.locator('.home-page').waitFor();

    // 极简模式由设置和右上角按钮共同控制，保存后刷新仍应生效。
    await openSettings();
    const minimalSwitch = tab.getByRole('switch', { name: '极简模式' });
    if (await minimalSwitch.getAttribute('aria-checked') !== 'true') await minimalSwitch.click();
    await closeSettings();
    await tab.locator('.home-page.is-minimal').waitFor();
    for (const [width, height] of [[320, 568], [390, 850], [768, 850], [1366, 850]]) {
      await tab.setViewportSize({ width, height });
      const layout = await readLayout();
      check(!layout.overflow.length && layout.search.left >= 0 && layout.search.right <= width,
        '极简模式布局溢出 ' + JSON.stringify(layout));
      check(Math.abs((layout.search.left + layout.search.width / 2) - width / 2) < 24,
        '极简搜索框未居中 ' + JSON.stringify(layout));
      check(!await tab.locator('.desktop-main').count() && !await tab.locator('.dock-root').count(), '极简模式仍显示桌面或 Dock');
    }
    await tab.reload();
    await tab.locator('.home-page.is-minimal').waitFor();
    await tab.getByRole('button', { name: '退出极简模式' }).click();
    await tab.locator('.desktop-main').waitFor();

    // Ctrl/⌘+K 在桌面和极简退出后均打开本地搜索。
    await tab.keyboard.press('Control+k');
    await tab.getByLabel('搜索本地书签').waitFor();
    await tab.getByLabel('关闭搜索').click();

    // 亮暗色切换保存在 document 根节点，且不影响桌面。
    await tab.getByRole('button', { name: /切换到深色模式/ }).click();
    await tab.waitForFunction(() => document.documentElement.classList.contains('dark'));
    await tab.getByRole('button', { name: /切换到浅色模式/ }).click();
    await tab.waitForFunction(() => !document.documentElement.classList.contains('dark'));

    // 自定义搜索引擎验证错误、编码、编辑、选中、刷新持久化和删除回退。
    const manage = tab.getByRole('button', { name: '管理搜索引擎' });
    await manage.click();
    const manager = tab.locator('.search-engine-manager');
    await manager.getByLabel('搜索引擎名称').fill('坏模板');
    await manager.getByLabel('搜索网址模板').fill('https://invalid.example/search');
    await manager.getByRole('button', { name: '添加' }).click();
    check((await manager.getByRole('alert').innerText()).includes('有效'), '无效搜索模板未提示');
    await manager.getByLabel('搜索引擎名称').fill('本地搜索');
    await manager.getByLabel('搜索网址模板').fill('https://search.example/?q=%s');
    await manager.getByRole('button', { name: '添加' }).click();
    await tab.locator('.web-search-select option').filter({ hasText: '本地搜索' }).count();
    check(await tab.locator('.web-search-select').inputValue() !== 'bing', '新引擎未自动选中');
    const customId = await tab.locator('.web-search-select').inputValue();
    await manager.getByRole('button', { name: '编辑搜索引擎' }).click();
    await manager.getByLabel('搜索引擎名称').fill('本地检索');
    await manager.getByRole('button', { name: '保存' }).click();
    check(await tab.locator('.web-search-select option').filter({ hasText: '本地检索' }).count() === 1, '编辑后引擎名称未更新');
    check(await tab.evaluate(id => localStorage.getItem('ytab.web-search.engine') === id, customId), '编辑后引擎选择未保存');
    await tab.setViewportSize({ width: 320, height: 568 });
    let layout = await readLayout();
    check(layout.manager && layout.manager.left >= 0 && layout.manager.right <= 320 && layout.manager.bottom <= 568,
      '搜索引擎弹层在窄屏被截断 ' + JSON.stringify(layout));
    await manager.getByRole('button', { name: '删除搜索引擎' }).click();
    check(await tab.locator('.web-search-select').inputValue() === 'bing', '删除当前引擎未回退 Bing');
    await tab.reload();
    check(!(await tab.locator('.web-search-select option').allTextContents()).includes('本地检索'), '删除的搜索引擎刷新后仍存在');

    // 自动备份最多五份，关闭后不再写入。通过真实添加流程触发快照。
    const addBookmark = async index => {
      const addTile = tab.locator('.add-tile-item').first();
      if (await addTile.count()) await addTile.click();
      else await tab.locator('.empty-actions').getByRole('button', { name: '添加书签' }).click();
      await tab.locator('#bookmark-url').fill(`https://backup-${index}.example.test/`);
      await tab.locator('#bookmark-name').fill(`备份回归 ${index}`);
      await tab.locator('.editor-modal .icon-mode-option').filter({ hasText: '文字' }).click();
      await tab.locator('.editor-modal .ant-modal-footer .ant-btn-primary').click();
      await tab.getByText('书签已添加', { exact: true }).first().waitFor();
      await tab.waitForTimeout(460);
    };
    for (let i = 0; i < 6; i += 1) await addBookmark(i);
    await openSettings('数据与备份');
    const backupSwitch = tab.getByRole('switch', { name: '开启自动备份' });
    if (await backupSwitch.getAttribute('aria-checked') !== 'true') await backupSwitch.click();
    await tab.locator('.backup-history-row').first().waitFor();
    check(await tab.locator('.backup-history-row').count() === 5, '自动备份没有限制为最近五份');
    const historyBefore = await tab.locator('.backup-history-row').allTextContents();
    await backupSwitch.click();
    await closeSettings();
    await addBookmark(6);
    await openSettings('数据与备份');
    await tab.waitForTimeout(80);
    check((await tab.locator('.backup-history-row').allTextContents()).join() === historyBefore.join(), '关闭自动备份后仍新增快照');
    const visibleBeforeRestore = await tab.locator('.widget-stage .tile-item').count();
    await tab.locator('.backup-history-row').last().getByRole('button', { name: '恢复', exact: true }).click();
    await tab.locator('.ant-modal-confirm .ant-btn-primary').click();
    await tab.getByText('已恢复自动备份', { exact: true }).first().waitFor();
    const visibleAfterRestore = await tab.locator('.widget-stage .tile-item').count();
    check(visibleAfterRestore < visibleBeforeRestore, '恢复历史快照没有还原到较早的书签状态');
    await closeSettings();

    // Dock 左右位置和管理弹层在所有目标宽度内保持在视口中。
    await openSettings('布局');
    const dockSwitch = tab.getByLabel('启用 Dock 快捷栏');
    if (await dockSwitch.getAttribute('aria-checked') !== 'true') await dockSwitch.click();
    await tab.getByRole('radio', { name: '屏幕左侧' }).click();
    await closeSettings();
    for (const [width, height] of [[320, 568], [390, 850], [768, 850], [1366, 850]]) {
      await tab.setViewportSize({ width, height });
      layout = await readLayout();
      check(!layout.overflow.length, '常规模式布局溢出 ' + JSON.stringify(layout));
      const dock = await tab.locator('.dock-root').boundingBox();
      check(!dock || (dock.x >= 0 && dock.x + dock.width <= width && dock.y >= 0 && dock.y + dock.height <= height),
        'Dock 超出视口 ' + JSON.stringify({ width, height, dock }));
    }
    check(!failures.length, failures.join(', '));
    return { history: historyBefore.length, widths: [320, 390, 768, 1366], failures };
  } finally {
    await ctx.close();
  }
}
