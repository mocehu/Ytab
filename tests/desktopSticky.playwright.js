async page => {
  // 在本地 Vite 开发首页执行 playwright-cli run-code --filename=tests/desktopSticky.playwright.js
  const context = await page.context().browser().newContext({ reducedMotion: 'reduce' });
  try {
    const tab = await context.newPage();
    tab.setDefaultTimeout(5000);
    await tab.goto(page.url());
    await tab.locator('.desktop-tab').first().waitFor();
    await tab.evaluate(async () => {
      const { default: data } = await import('/src/stores/modules/data.js');
      const { default: desktop, buildDefaultItems } = await import('/src/stores/modules/desktop.js');
      const { default: theme } = await import('/src/stores/modules/theme.js');
      const { default: dock } = await import('/src/stores/modules/dock.js');
      const bookmarks = Array.from({ length: 144 }, (_, i) => ({
        id: i + 1, group_id: null, name: '书签' + i, url: 'https://demo.test/' + i, icon_mode: 'text',
      }));
      data().urls = bookmarks;
      desktop().items = buildDefaultItems([], bookmarks);
      theme().footer = '我喜欢的书签和常用网站'.repeat(16);
      dock().iconSize = 64;
      dock().pinnedIds = [1, 2, 3];
    });
    await tab.locator('.widget-stage .tile-item').first().waitFor();

    const measure = top => tab.evaluate(async y => {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const bar = rect('.top-actions');
      const box = rect('.web-search-box');
      return {
        y: scrollY,
        bar: bar.top,
        search: box.top,
        separate: box.top >= bar.bottom || (box.left >= rect('.brand').right && box.right <= bar.left),
      };
    }, top);
    const input = tab.locator('.web-search-input');
    const engine = tab.locator('.web-search-select');
    for (const [width, height, position] of [
      [1366, 768, 'bottom'], [667, 375, 'bottom'], [320, 480, 'bottom'],
      [320, 568, 'left'], [320, 568, 'right'],
    ]) {
      await tab.setViewportSize({ width, height });
      await tab.evaluate(async side => {
        const { default: dock } = await import('/src/stores/modules/dock.js');
        dock().position = side;
      }, position);
      const label = width + '×' + height + ' ' + position;
      const start = await measure(0);
      const middle = await measure(500);
      const end = await measure(1e6);
      if (end.y <= middle.y || middle.search < 0 || middle.search >= start.search
          || !end.separate || Math.abs(end.search - middle.search) > 1 || end.bar !== start.bar) {
        throw new Error(label + ' 吸顶位置异常 ' + JSON.stringify({ start, middle, end }));
      }
      await engine.selectOption('duckduckgo');
      await input.click();
      await input.fill('书签在哪里？');
      await tab.locator('.ai-hint').waitFor();
      const box = await input.boundingBox();
      if (!box || box.width < 48) throw new Error(label + ' 输入框不足三个汉字宽');
      await tab.locator('.web-search-clear').click();
      await engine.selectOption('bing');
      if (await input.inputValue() || await tab.evaluate(() => scrollY) !== end.y) {
        throw new Error(label + ' 页底输入或清空后发生跳动');
      }
      if ((await measure(0)).search !== start.search) throw new Error(label + ' 回顶后搜索框未归位');
    }
    return '宽屏、横屏和窄屏侧边 Dock 的吸顶、输入、清空、引擎切换及回顶均通过';
  } finally {
    await context.close();
  }
}
