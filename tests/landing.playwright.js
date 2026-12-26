async page => {
  // 在 Vite 开发服务或生产预览的 landing.html 上执行 playwright-cli run-code --filename=tests/landing.playwright.js
  const url = new URL(page.url());
  const ctx = await page.context().browser().newContext({ reducedMotion: 'reduce', hasTouch: true });
  const errors = [];
  const widths = [320, 390, 480, 600, 601, 768, 800, 801, 900, 1024, 1280, 1440, 1920];
  const check = (pass, message) => { if (!pass) throw new Error(message); };
  try {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(6000);
    tab.on('pageerror', error => errors.push(error.message));
    tab.on('response', response => {
      if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
    });
    await tab.goto(url.href);
    const screen = tab.locator('.desktop');
    const checkImage = async (img, name) => {
      await img.evaluate(el => el.decode());
      const src = await img.evaluate(el => el.currentSrc);
      check(src === new URL('./landing/' + name + '.webp', url).href, src);
    };
    for (const width of widths) {
      await tab.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
      await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const issues = await tab.evaluate(() => {
        const problems = [];
        if (document.documentElement.scrollWidth > innerWidth) problems.push('页面横向溢出');
        for (const el of document.querySelectorAll('a,button,summary,h1,.tagline,.tour-options small')) {
          if (!el.getClientRects().length) continue;
          const box = el.getBoundingClientRect();
          if (box.left < -1 || box.right > innerWidth + 1) problems.push(el.outerHTML.slice(0, 80));
        }
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        if (box('.button.primary').height > 66 || box('.button.secondary').height > 66) problems.push('按钮换行');
        if (box('.tour-options [aria-pressed=true] small').bottom > box('.tour-preview').top && innerWidth <= 800) problems.push('介绍和截图重叠');
        return problems;
      });
      check(!issues.length, width + 'px ' + issues.join(', '));
      await checkImage(screen, width <= 600 ? 'compact' : 'workspace');
    }
    for (const width of [1440, 390]) {
      await tab.setViewportSize({ width, height: 850 });
      const mobile = width < 800;
      const prefix = mobile ? 'compact-' : '';
      await tab.locator('.next').click();
      await checkImage(screen, prefix + 'light');
      await tab.keyboard.press('ArrowRight');
      await checkImage(screen, prefix + 'dark');
      await tab.locator('.previous').click();
      await tab.locator('.slide-options button').first().click();
      await checkImage(screen, mobile ? 'compact' : 'workspace');
      await tab.locator('.zoom').click();
      await tab.locator('dialog[open] img').evaluate(el => el.decode());
      await tab.keyboard.press('Escape');
      await tab.locator('dialog').waitFor({ state: 'hidden' });
      const navigate = async id => {
        if (mobile) await tab.locator('.menu-toggle').tap();
        await tab.locator('nav a[href="#' + id + '"]').click();
        await tab.locator('nav a[href="#' + id + '"][aria-current]').waitFor({ state: 'attached' });
        if (mobile) check(!await tab.locator('nav').isVisible(), '移动导航未关闭');
      };
      await navigate('features');
      for (const name of ['folder', 'search', 'appearance']) {
        await tab.locator('[data-image="' + name + '"]').click();
        await checkImage(tab.locator('.tour-preview img'), name);
      }
      await tab.locator('.tour-preview').click();
      await checkImage(tab.locator('dialog[open] img'), 'appearance');
      await tab.locator('dialog button').click();
      await navigate('start');
      await tab.locator('.copy-address').click();
      await tab.locator('.copy-message:not(:empty)').waitFor();
      await navigate('boundary');
      await tab.locator('summary').nth(1).click();
      check(await tab.locator('details').nth(1).evaluate(el => el.open), '常见问题没有展开');
      await tab.locator('summary').nth(1).click();
      check(!await tab.locator('details').nth(1).evaluate(el => el.open), '常见问题没有收起');
      await navigate('top');
      if (mobile) {
        await tab.locator('.menu-toggle').tap();
        await tab.keyboard.press('Escape');
        check(!await tab.locator('nav').isVisible(), 'Esc 没有关闭导航');
      }
    }
    const download = async () => {
      const [file] = await Promise.all([
        tab.waitForEvent('download', { timeout: 30000 }),
        tab.locator('.primary').click(),
      ]);
      check(file.suggestedFilename() === 'Y-Tab-extension.zip' && !await file.failure(), '下载失败');
    };
    await download();
    await tab.locator('.secondary').click();
    await tab.locator('.web-search-box').waitFor();
    check(tab.url() === new URL('./index.html', url).href, '网页版路径错误');
    const sw = await tab.locator('script[src*="registerSW"]').count();
    if (sw) {
      await tab.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await tab.goto(url.href);
      await tab.locator('.primary').waitFor();
      await download();
    }
    check(!errors.length, errors.join(', '));
    return { widths, serviceWorker: Boolean(sw), errors };
  } finally {
    await ctx.close();
  }
}
