async page => {
  // 在 Vite 开发服务或生产预览的 landing.html 上执行 playwright-cli run-code --filename=tests/landing.playwright.js
  const url = new URL(page.url());
  const ctx = await page.context().browser().newContext({ reducedMotion: 'reduce', hasTouch: true });
  const errors = [];
  const viewports = [
    [320, 480], [320, 568], [320, 640], [360, 640], [375, 667], [390, 844],
    [480, 844], [500, 844], [501, 844], [568, 320], [600, 740], [600, 741], [600, 844],
    [601, 844], [667, 375], [768, 844], [800, 844], [801, 844], [844, 390], [900, 844],
    [1024, 559], [1024, 560], [1024, 600], [1024, 844], [1101, 1024],
    [1280, 720], [1366, 768], [1440, 900], [1920, 1080],
  ];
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
    const shots = tab.locator('.feature-shot');
    const shotNames = ['classify', 'dock', 'recent', 'corners', 'grid'];
    check(await shots.count() === shotNames.length, '特色截图数量不符');
    const checkImage = async (img, name) => {
      await img.evaluate(el => { el.loading = 'eager'; return el.decode(); });
      const src = await img.evaluate(el => el.currentSrc);
      check(src === new URL('./landing/' + name + '.webp', url).href, src);
    };
    for (const [width, height] of viewports) {
      await tab.setViewportSize({ width, height });
      await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await checkImage(screen, width <= 600 ? 'compact' : 'workspace');
      const issues = await tab.evaluate(() => {
        const problems = [];
        if (document.documentElement.scrollWidth > innerWidth) problems.push('页面横向溢出');
        for (const el of document.querySelectorAll('a,button,summary,h1,.tagline,.tour-options small')) {
          if (!el.getClientRects().length) continue;
          const box = el.getBoundingClientRect();
          if (box.left < -1 || box.right > innerWidth + 1) problems.push(el.outerHTML.slice(0, 80));
        }
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        if ([...document.querySelectorAll('h1, h1 span')].some(el => getComputedStyle(el).opacity === '0')) {
          problems.push('减少动态效果时标题不可见');
        }
        const image = document.querySelector('.desktop');
        const preview = image.getBoundingClientRect();
        if (preview.bottom > innerHeight) problems.push('首屏 Dock 被裁掉');
        if (!preview.width || Math.abs(preview.height - preview.width * image.naturalHeight / image.naturalWidth) > 2) {
          problems.push('首屏预览缺失或比例异常');
        }
        const centerY = rect => rect.top + rect.height / 2;
        const reference = box(innerWidth <= 800 || innerHeight < 560 ? '.slide-options button' : '.browser');
        for (const arrow of [box('.previous'), box('.next')]) {
          if (Math.abs(centerY(arrow) - centerY(reference)) > 1) problems.push('轮播箭头未对齐');
        }
        const command = box('.showcase-command');
        const overlaps = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
        if (overlaps(command, box('.float-right')) || overlaps(command, box('.next'))) problems.push('预览卡片重叠');
        if (overlaps(box('.hero-actions'), box('.browser'))) problems.push('按钮和预览重叠');
        if (overlaps(box('.tab-title'), box('.zoom'))) problems.push('放大按钮遮挡预览标题');
        if (box('.float-left').left < 0) problems.push('预览卡片超出左边界');
        if (box('.button.primary').height > 66 || box('.button.secondary').height > 66) problems.push('按钮换行');
        if (box('.tour-options [aria-pressed=true] small').bottom > box('.tour-preview').top && innerWidth <= 800) problems.push('介绍和截图重叠');
        return problems;
      });
      check(!issues.length, width + '×' + height + ' ' + issues.join(', '));
      await checkImage(shots.first().locator('img'), width <= 500 ? 'compact-classify' : 'classify');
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
      for (const [index, name] of shotNames.entries()) {
        const shot = shots.nth(index);
        const expected = mobile && index === 0 ? 'compact-classify' : name;
        const img = shot.locator('img');
        await checkImage(img, expected);
        const alt = await img.getAttribute('alt');
        check(alt && await img.evaluate(el => Math.abs(el.clientHeight - el.clientWidth * el.naturalHeight / el.naturalWidth) < 2),
          '特色截图缺少说明或变形 ' + name);
        if (mobile) await shot.tap();
        else await shot.press('Enter');
        const enlarged = tab.locator('dialog[open] img');
        await checkImage(enlarged, expected);
        check(await enlarged.getAttribute('alt') === alt, '放大图说明不一致 ' + name);
        await tab.keyboard.press('Escape');
        await tab.locator('dialog').waitFor({ state: 'hidden' });
        if (!mobile) check(await shot.evaluate(el => el === document.activeElement), '关闭预览后焦点丢失');
      }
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
    return { viewports, serviceWorker: Boolean(sw), errors };
  } finally {
    await ctx.close();
  }
}
