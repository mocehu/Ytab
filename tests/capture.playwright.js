async page => {
  // 静态扩展或 Web 预览。只模拟用户点击扩展图标后可见的活动标签，不访问用户配置。
  const ctx = await page.context().browser().newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors = [];
  const url = new URL(page.url());
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  ctx.on('page', tab => tab.on('pageerror', error => errors.push(error.message)));
  await ctx.addInitScript(() => {
    window.chrome ??= {};
    window.chrome.tabs = {
      query: async () => [{ title: '常看资料', url: window.sessionStorage.testUrl || 'https://local.test/one' }],
    };
    window.chrome.runtime = { id: 'temporary' };
    window.chrome.permissions = {
      async request() {
        if (!window.approve) return false;
        window.chrome.bookmarks = { getTree: done => done([{ title: '项目', children: [
          { id: '7', title: '文档', url: window.testBookmark || 'https://local.test/doc' },
        ] }]) };
        return true;
      },
      async remove() { delete window.chrome.bookmarks; return true; },
      async contains() { return false; },
    };
  });
  try {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(7000);
    await tab.goto(url.href);
    await tab.locator('.import-empty-button').click();
    await tab.getByText('未授权读取收藏夹', { exact: false }).waitFor();
    await tab.evaluate(() => { window.approve = true; });
    await tab.locator('.browser-import-button').click();
    const preview = tab.locator('.browser-import-preview');
    await preview.getByLabel('导入方式').selectOption('inbox');
    await preview.locator('.primary').click();
    await preview.waitFor({ state: 'hidden' });
    await tab.evaluate(() => { window.testBookmark = 'https://local.test/doc-new'; });
    await tab.locator('.browser-import-button').click();
    await preview.getByText('来源网址已改变', { exact: false }).waitFor();
    check(await preview.locator('.primary').isDisabled(), '未确认就另存冲突项');
    await preview.getByLabel('另存', { exact: false }).check();
    await preview.locator('.primary').click();
    await preview.waitFor({ state: 'hidden' });
    await tab.getByText('移除授权', { exact: true }).click();
    await tab.locator('.ant-modal-close:visible').last().click();
    const popup = await ctx.newPage();
    popup.setDefaultTimeout(6000);
    await popup.goto(new URL('./capture.html', url).href);
    await popup.waitForSelector('#save:enabled');
    check(await popup.locator('#title').inputValue() === '常看资料', '未预填标题');
    await popup.locator('#target').selectOption('library');
    await popup.locator('#save').click();
    await popup.locator('#status').getByText('已保存到 Y-Tab').waitFor();
    await tab.getByRole('button', { name: '书签库，待整理 3 条' }).waitFor();
    await popup.reload();
    await popup.getByText('更新已有书签').waitFor();
    await popup.locator('#title').fill('修改后的资料');
    await popup.locator('#target').selectOption({ label: '主桌面' });
    await popup.locator('#save').click();
    await popup.getByText('已更新书签').waitFor();
    await tab.getByText('修改后的资料').first().waitFor();
    await tab.locator('.library-button').click();
    check(await tab.locator('.library article').count() === 3, '重复网址新建了副本');
    await popup.evaluate(() => { sessionStorage.testUrl = 'https://user:pass@local.test'; });
    await popup.reload();
    await popup.locator('#page').getByText('当前页面不支持', { exact: false }).waitFor();
    check(!errors.length, errors.join(', '));
    return '按需授权、撤权、来源冲突另存、快捷收藏与编辑、跨页刷新和凭证过滤通过';
  } finally { await ctx.close(); }
}
