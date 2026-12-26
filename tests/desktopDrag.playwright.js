async page => {
  // 用 playwright-cli open 打开本地开发首页后执行 playwright-cli run-code --filename=tests/desktopDrag.playwright.js
  // 使用独立浏览器上下文，测试数据不会进入当前桌面。
  const context = await page.context().browser().newContext({
    viewport: { width: 1366, height: 768 },
    reducedMotion: 'no-preference',
  });
  try {
    const tab = await context.newPage();
    tab.setDefaultTimeout(5000);
    await tab.goto(page.url());
    await tab.locator('.brand').waitFor();
    await tab.evaluate(async () => {
      const { default: data } = await import('/src/stores/modules/data.js');
      const { default: desktop, buildDefaultItems, ADD_TILE_ID } = await import('/src/stores/modules/desktop.js');
      const icon = 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15" fill="teal"/></svg>',
      );
      // 默认网格每行 10 格，恰好填满三行，让添加按钮单独占据最后一行。
      const bookmarks = Array.from({ length: 29 }, (_, i) => ({
        id: i + 1, group_id: null, name: '示例' + i, url: 'https://example.org/' + i,
        icon_mode: 'custom', icon,
      }));
      data().groups = [{ id: 1, name: '示例文件夹' }];
      data().urls = bookmarks;
      desktop().items = [...buildDefaultItems(data().groups, bookmarks), { id: ADD_TILE_ID, type: 'add' }];
    });
    const stage = tab.locator('.widget-stage');
    await stage.waitFor();
    await stage.evaluate(async grid => {
      const animations = grid.getAnimations({ subtree: true }).filter(a => a.effect.target.parentElement === grid);
      if (!animations.length) throw new Error('未检测到正常入场动画');
      await Promise.all(animations.map(a => a.finished));
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
    });
    await tab.evaluate(async () => {
      const { default: desktop } = await import('/src/stores/modules/desktop.js');
      const { default: data } = await import('/src/stores/modules/data.js');
      const grid = document.querySelector('.widget-stage');
      const nodes = [...grid.children, ...grid.querySelectorAll('img')];
      const items = desktop().items;
      const top = window.scrollY;
      const height = grid.offsetHeight;
      if (!top || !grid.querySelector('img')) throw new Error('测试桌面需要图片和滚动条');
      const failures = [];
      grid.addEventListener('animationstart', e => {
        if (e.target.parentElement === grid) failures.push('重复播放入场动画');
      });
      new MutationObserver(records => {
        if (records.some(r => r.removedNodes.length)) failures.push('移除了原节点');
      }).observe(grid, { childList: true, subtree: true });
      data().$onAction(({ name }) => {
        if (name === 'saveLayout') failures.push('重复保存布局');
      });
      window.checkDesktop = () => {
        if (!grid.isConnected || nodes.some(n => !grid.contains(n))) failures.push('网格、卡片或图片被替换');
        if (window.scrollY !== top || grid.offsetHeight !== height) failures.push('网格跳动');
        if (items !== desktop().items) failures.push('列表被替换');
        if (failures.length) throw new Error(failures.join('、'));
      };
    });

    const card = stage.locator('[data-bookmark-id="20"]');
    for (const cancel of [false, true]) {
      await card.hover();
      await card.locator('.widget-drag-handle').hover();
      const { x, y } = await card.boundingBox();
      await tab.mouse.down();
      await tab.mouse.move(x + 27, y + 24, { steps: 3 });
      await stage.locator('.widget-ghost').waitFor();
      await tab.evaluate(() => window.checkDesktop());
      if (cancel) await tab.keyboard.press('Escape');
      await tab.mouse.up();
      await stage.locator('.widget-ghost').waitFor({ state: 'detached' });
      // 最后一张卡片的动画有延迟，等待完整的动画窗口再检查。
      await tab.waitForTimeout(500);
      await tab.evaluate(() => window.checkDesktop());
    }
    return '原位松手及取消均未刷新桌面';
  } finally {
    await context.close();
  }
}
