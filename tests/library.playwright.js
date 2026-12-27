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
  tab.on('pageerror', error => failures.push(error.message));
  tab.setDefaultTimeout(6000);
  const settings = async () => {
    await tab.getByRole('button', { name: '打开设置' }).click();
    await tab.locator('.settings-nav-item').filter({ hasText: '数据与备份' }).click();
  };
  const close = () => tab.locator('.ant-modal-close:visible').last().click();
  const open = () => tab.locator('.library-button').click();
  const library = tab.locator('.library');
  const preview = tab.locator('.browser-import-preview');
  const upload = contents => tab.locator('.source-import input[type=file]').evaluate((input, html) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([html], 'bookmarks.html', { type: 'text/html' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, contents);
  const read = () => tab.evaluate(async () => {
    const database = await new Promise(resolve => { const req = indexedDB.open('ytab_db'); req.onsuccess = () => resolve(req.result); });
    const stores = ['urls', 'groups', 'settings'];
    const tx = database.transaction(stores);
    const [urls, groups, settings] = await Promise.all(stores.map(store => new Promise(resolve => {
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result);
    })));
    database.close();
    return { urls, groups, settings: Object.fromEntries(settings.map(({ key, value }) => [key, value])) };
  });
  const html = '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>主目录</H3><DL><p>' +
    '<DT><A HREF="https://vuejs.org/">Vue 入门</A>' +
    '<DT><A HREF="https://figma.com/">Figma 设计</A>' +
    '<DT><H3>其次</H3><DL><p><DT><A HREF="https://unknown.test/a">暂存</A>' +
    '<DT><A HREF="https://unknown.test/b">要固定</A>' +
    '<DT><A HREF="https://unknown.test/c">移上桌面</A>' +
    '<DT><A HREF="https://vuejs.org/">重复</A>' +
    '<DT><A HREF="https://user:password@private.test">无效</A>' +
    '<DT><A HREF="javascript:alert(1)">脚本</A><img src="https://external.test/should-not-load">' +
    '</DL><p></DL><p></DL>';
  try {
    await tab.goto(base.href);
    await open();
    await library.getByText('书签库还是空的').waitFor();
    check(await library.locator('.filters').count() === 0, '空库仍显示筛选条件');
    await close();
    await settings();
    await upload(html);
    await preview.waitFor();
    const heading = await preview.locator('.browser-import-preview-heading').innerText();
    check(heading.includes('新增 5 条') && heading.includes('批内重复 1') && heading.includes('无效 2'), heading);
    await preview.getByText('选择原目录', { exact: false }).click();
    const directory = preview.getByText('其次 · 6').locator('..').locator('input');
    await directory.uncheck();
    check((await preview.innerText()).includes('新增 2 条'), '取消子目录失败');
    await directory.check();
    await preview.getByText('选择原目录', { exact: false }).click();
    await preview.locator('.primary').click();
    await preview.waitFor({ state: 'hidden' });
    const imported = await read();
    check(imported.urls.length === 5 && !imported.groups.length && imported.urls.every(item => item.libraryOnly && item.icon_mode === 'text'), '书签库导入影响桌面');
    check(imported.urls.find(item => item.name === 'Vue 入门').sources.length === 2, '重复来源丢失');
    await upload(html);
    await preview.waitFor();
    check((await preview.innerText()).includes('新增 0 条'), '重复导入不是幂等的');
    await preview.locator('.primary').click();
    await preview.waitFor({ state: 'hidden' });
    await close();
    await tab.reload();
    await tab.locator('.empty-desktop').waitFor();
    await open();
    await library.locator('article').first().waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await tab.setViewportSize({ width, height: 850 });
      check(await library.evaluate(el => [el, ...el.querySelectorAll('.filters, .selection, article, summary')].every(node => node.scrollWidth <= node.clientWidth + 1)), '书签库溢出 ' + width);
    }
    await library.getByLabel('搜索书签库').fill('不存在的书签');
    await library.getByText('没有符合条件的书签').waitFor();
    await library.getByText('清除筛选').click();
    check(await library.locator('article').count() === 5, '清除筛选后书签数不对');
    const first = library.locator('article').first();
    await first.locator('summary').press('Enter');
    await first.locator('.record-details').getByText('原目录', { exact: true }).first().waitFor();
    await first.locator('summary').press('Enter');
    await library.getByLabel('筛选原目录').selectOption('主目录 / 其次');
    check(await library.locator('article').count() === 4, '来源筛选失败');
    await library.getByLabel('筛选原目录').selectOption('');
    await library.getByLabel('选择 Vue 入门').check();
    await library.getByText('改分类', { exact: true }).click();
    await library.getByLabel('新分类名称').fill('项目文档');
    await library.getByText('保存并锁定').click();
    await library.locator('summary').filter({ hasText: '项目文档' }).waitFor();
    await library.getByText('撤销上次自动分类').click();
    await library.getByText('撤销上次自动分类').waitFor({ state: 'hidden' });
    const corrected = (await read()).urls;
    check(corrected.find(item => item.name === 'Vue 入门').category === '项目文档' &&
      !corrected.find(item => item.name === 'Figma 设计').category, '撤销分类覆盖了手动修正');
    await library.getByLabel('选择 Vue 入门').check();
    await library.getByLabel('选择 Figma 设计').check();
    await library.getByText('本地分类建议').click();
    check(await library.locator('.review-row').count() === 1, '手动锁定被覆盖');
    await library.getByText('应用所选建议').click();
    await library.locator('.review-row').waitFor({ state: 'hidden' });
    await library.getByLabel('固定到 Dock 要固定').click();
    await library.getByLabel('选择 移上桌面').check();
    await library.getByText('加入当前桌面').click();
    await library.getByText('加入当前桌面').waitFor({ state: 'hidden' });
    await close();
    await tab.keyboard.press('Control+k');
    await tab.getByLabel('搜索本地书签').fill('项目文档');
    await tab.locator('.result-name').filter({ hasText: 'Vue 入门' }).waitFor();
    await tab.keyboard.press('Escape');
    await settings();
    await tab.getByText('撤销这次导入').click();
    await tab.locator('.ant-modal-confirm').getByText('确认撤销').click();
    await tab.locator('.import-undo-banner').waitFor({ state: 'hidden' });
    const remaining = await read();
    check(remaining.urls.length === 3 && remaining.urls.every(item => ['Vue 入门', '移上桌面', '要固定'].includes(item.name)), '错误撤回 ' + remaining.urls.map(item => item.name));
    check(remaining.settings.dock_pinned.length === 1, '固定项丢失');
    check(!failures.length, failures.join(', '));
    return { heading, retained: remaining.urls.map(item => item.name), failures };
  } finally { await ctx.close(); }
}
