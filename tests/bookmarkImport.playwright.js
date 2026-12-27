async page => {
  // 在开发或生产预览的 index.html 上运行。仅在新的隔离上下文中模拟 Chrome 收藏夹。
  const url = new URL(page.url());
  const ctx = await page.context().browser().newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  let importing = false;
  const check = (value, message) => { if (!value) throw new Error(message); };
  try {
    await ctx.route('**/*', route => {
      const request = route.request().url();
      if (new URL(request).origin === url.origin) return route.continue();
      // 确认后桌面会加载图标，模拟站点图标仍在本机拦截。预览时连图标都不应请求。
      if (importing && route.request().resourceType() === 'image' &&
        /^https:\/\/bookmarks\.test\/(apple-touch-icon\.png|favicon\.ico)$/.test(request)) return route.abort();
      errors.push(request);
      return route.abort();
    });
    await ctx.addInitScript(() => {
      const rows = [
        ['从零搭建响应式布局', 'layout'], ['Web components and browser rendering', 'components'],
        ['品牌视觉案例精选', 'brand'], ['语言模型推理加速', 'models'], ['前端开发', 'front'],
        ['线索不足', 'other'], ['重复', 'layout'],
      ];
      const children = rows.map(([title, path], id) => ({ id, title, url: 'https://bookmarks.test/' + path }));
      window.chrome.bookmarks = { getTree: done => done([{ title: '书签栏', children }]) };
    });
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(8000);
    tab.on('pageerror', error => errors.push(error.message));
    await tab.goto(url.href);
    await tab.locator('.empty-desktop').waitFor();
    const openImport = async () => {
      await tab.getByRole('button', { name: '打开设置' }).click();
      await tab.locator('.settings-nav-item').filter({ hasText: '数据与备份' }).click();
      await tab.locator('.browser-import-button').click();
    };
    const preview = tab.locator('.browser-import-preview');
    await ctx.setOffline(true);
    await openImport();
    await preview.waitFor();
    const heading = await preview.locator('.browser-import-preview-heading').innerText();
    check(heading.includes('新增 6 条') && heading.includes('4 条由本地 AI') && heading.includes('跳过 1'), heading);
    for (const width of [320, 390, 768, 1440]) {
      await tab.setViewportSize({ width, height: 900 });
      const overflow = await preview.evaluate(el => [el, el.parentElement.parentElement, el.querySelector('.browser-import-preview-actions')].some(
        node => node.scrollWidth > node.clientWidth + 1
      ));
      check(!overflow, '导入预览溢出 ' + width);
    }
    const group = preview.locator('details').filter({ hasText: '前端开发' }).first();
    await group.locator('summary').click();
    await group.locator('li').first().waitFor();
    check((await group.innerText()).includes('本地 AI'), '未展示 AI 建议来源');
    check((await preview.innerText()).includes('待整理'), '未保留不确定分类');
    await preview.getByRole('button', { name: '取消', exact: true }).click();
    await preview.waitFor({ state: 'hidden' });
    await tab.locator('.empty-desktop').waitFor();
    await tab.locator('.browser-import-button').click();
    await preview.waitFor();
    await preview.getByLabel('导入方式').selectOption('desktop');
    importing = true;
    await preview.locator('.primary').click();
    await preview.waitFor({ state: 'hidden' });
    await tab.locator('.ant-modal-close:visible').last().click();
    await tab.locator('.widget-title-text').filter({ hasText: '前端开发' }).waitFor();
    await ctx.setOffline(false);
    await tab.reload();
    await tab.locator('.widget-title-text').filter({ hasText: '前端开发' }).waitFor();
    const pages = await tab.locator('.desktop-nav').innerText();
    for (const name of ['开发', '设计', 'AI', '待整理']) check(pages.includes(name), pages);
    check(!errors.length, errors.join(', '));
    return { heading, pages, errors };
  } finally {
    await ctx.close();
  }
}
