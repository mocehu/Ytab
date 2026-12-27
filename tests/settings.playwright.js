async page => {
  const ctx = await page.context().browser().newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const tab = await ctx.newPage();
  tab.setDefaultTimeout(6000);
  const panel = tab.locator('.settings-modal');
  const open = () => tab.getByRole('button', { name: '打开设置' }).click();
  const about = async () => {
    await panel.locator('.settings-nav-item').filter({ hasText: '关于 Y-Tab' }).click();
    return panel.locator('.about-hero h3').innerText();
  };
  try {
    await tab.goto(page.url());
    await open();
    await panel.locator('.settings-shell').waitFor();
    for (const width of [390, 1440]) {
      await tab.setViewportSize({ width, height: 850 });
      const gap = await panel.evaluate(el => {
        const header = el.querySelector('.ant-modal-header');
        const shell = el.querySelector('.settings-shell');
        return shell.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
      });
      if (Math.abs(gap) > 0.5) throw new Error(width + 'px 窗口中设置标题栏与内容间隔 ' + gap + 'px');
    }
    const original = await about();
    if (!original.startsWith('Y-Tab v')) throw new Error('产品名称或版本缺失');
    await panel.locator('.settings-nav-item').filter({ hasText: '外观' }).click();
    const title = '我的研究桌面';
    await panel.locator('#settings-title').fill(title);
    if (await tab.title() !== title || await about() !== original) throw new Error('桌面标题与产品名未独立');
    await panel.locator('.ant-modal-close').click();
    await panel.waitFor({ state: 'hidden' });
    await tab.reload();
    await open();
    if (await tab.title() !== title || await about() !== original) throw new Error('刷新后标题或产品名异常');
    return '设置标题栏、桌面标题持久化和关于页产品名通过';
  } finally { await ctx.close(); }
}
