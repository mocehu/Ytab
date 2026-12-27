async page => {
  // 仅对独立测试上下文执行。预览扩展构建和 Web 构建都应得到相同结果。
  const ctx = await page.context().browser().newContext({ serviceWorkers: 'block' });
  const origin = new URL(page.url()).origin;
  const check = (ok, msg) => { if (!ok) throw new Error(msg); };
  const errors = [];
  const requests = [];
  let initial = true;
  let failedHost = '';
  let blockedHost = '';
  let unblock;
  const delayed = new Promise(resolve => { unblock = resolve; });
  const open = async () => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(7000);
    await p.goto(page.url());
    await p.locator('.home-page').waitFor();
    await p.getByRole('button', { name: '打开设置' }).click();
    return p;
  };
  const source = p => p.getByRole('combobox', { name: '壁纸来源' });
  const choose = (p, value) => source(p).selectOption(value);
  const mode = (p, label) => p.locator('.wallpaper-mode-button').filter({ hasText: label }).click();
  const current = p => p.locator('.wallpaper-image').getAttribute('src');
  const ready = (p, label, prev = '') => p.waitForFunction(([label, prev]) => {
    const img = document.querySelector('.wallpaper-image');
    return img?.complete && img.naturalWidth && img.getAttribute('src') !== prev &&
      document.querySelector('.wallpaper-preview-tag')?.textContent.trim() === label;
  }, [label, prev]);
  const read = p => p.evaluate(() => new Promise(resolve => {
    const db = indexedDB.open('ytab_db');
    db.onsuccess = () => {
      const query = db.result.transaction('settings').objectStore('settings').getAll();
      db.result.close();
      query.onsuccess = () => resolve(Object.fromEntries(query.result.map(item => [item.key, item.value])));
    };
  }));
  try {
    ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
    await ctx.route(/^https?:/, async route => {
      const u = new URL(route.request().url());
      if (u.origin === origin) return route.continue();
      requests.push(u.hostname);
      // 首次自动取图只让 Bing 成功，以免后续模拟失败或延迟的照片已命中缓存。
      if (initial && !['bing.biturl.top', 'images.test'].includes(u.hostname)) return route.abort();
      if (u.hostname === blockedHost) await delayed;
      if (u.hostname === failedHost) return route.abort().catch(() => {});
      const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
      if (u.hostname === 'bing.biturl.top') {
        return route.fulfill({ headers, json: { url: 'https://images.test/random', start_date: '20260616' } });
      }
      if (u.hostname === 'picsum.photos' && u.pathname === '/v2/list') {
        return route.fulfill({ headers, json: [{ id: '10' }, { id: '21' }] });
      }
      const body = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="210"><rect width="320" height="210" fill="#6184b1"/></svg>';
      return route.fulfill({ headers, contentType: 'image/svg+xml', body }).catch(() => {});
    });
    const p = await open();
    check(!requests.length, '纯色背景不应请求网络壁纸');
    await mode(p, '随机壁纸');
    check(await source(p).inputValue() === 'auto', '首次打开来源不是自动');
    check((await source(p).locator('option').count()) === 8, '可选来源缺失');
    await ready(p, 'Bing');
    initial = false;
    await choose(p, 'hubble');
    await ready(p, 'ESA/Hubble');
    const old = await current(p);
    await p.locator('.wallpaper-shuffle').click();
    await ready(p, 'ESA/Hubble', old);
    check(await p.locator('.photo-credit').getByText('CC BY 4.0').isVisible(), '缺少出处和许可');
    const selected = (await read(p)).wallpaper_current;
    const before = requests.length;
    const other = await open();
    await ready(other, 'ESA/Hubble');
    check(await source(other).inputValue() === 'hubble' && requests.length === before, '同日新标签页没有复用指定来源');
    await choose(p, 'builtin');
    await ready(p, 'Y-Tab');
    check((await current(p)).startsWith('./wallpapers/'), '内置壁纸地址错误');
    await choose(p, 'hubble');
    await ready(p, 'ESA/Hubble');
    check((await read(p)).wallpaper_current === selected && requests.length === before, '切回来源未命中当天选择');
    await p.getByRole('switch', { name: '每天自动更换随机壁纸' }).click();
    failedHost = 'upload.wikimedia.org';
    const previous = await current(p);
    await choose(p, 'commons');
    await p.locator('.wallpaper-error').waitFor();
    check(requests.slice(before).every(host => host === failedHost), '指定来源失败后偷偷请求其他图库');
    check(await current(p) === previous && (await read(p)).wallpaper_source === 'commons', '失败后丢失原图或新偏好');
    await p.reload();
    await p.getByRole('button', { name: '打开设置' }).click();
    await p.locator('.wallpaper-error').waitFor();
    await ready(p, 'ESA/Hubble');
    check(await source(p).inputValue() === 'commons', '关闭每天自动换后，重开丢失待重试的来源');
    failedHost = '';
    await p.locator('.wallpaper-shuffle').click();
    await ready(p, 'Wikimedia Commons');
    blockedHost = 'images.unsplash.com';
    await Promise.all([
      p.waitForRequest(u => new URL(u.url()).hostname === blockedHost),
      choose(p, 'unsplash'),
    ]);
    await choose(p, 'picsum');
    await ready(p, 'Picsum');
    unblock();
    await other.locator('.wallpaper-shuffle').click();
    await other.locator('.wallpaper-error').waitFor();
    const saved = await read(p);
    check(saved.wallpaper_source === 'picsum' && JSON.parse(saved.wallpaper_current).id.startsWith('picsum:'), '迟到的请求覆盖了新来源');
    await choose(p, 'loremflickr');
    await ready(p, 'LoremFlickr');
    await choose(p, 'builtin');
    await ready(p, 'Y-Tab');
    await p.keyboard.press('Escape');
    await p.locator('.settings-shell').waitFor({ state: 'hidden' });
    const original = await current(p);
    await p.locator('.home-page').click({ position: { x: 8, y: 95 }, button: 'right' });
    await p.getByRole('menuitem', { name: '随机换一张壁纸' }).click();
    await p.waitForFunction(old => document.querySelector('.wallpaper-image')?.getAttribute('src') !== old, original);
    check((await current(p)).startsWith('./wallpapers/'), '右键换图未使用选中的来源');
    await p.getByRole('button', { name: '打开设置' }).click();
    const backup = await read(p);
    check(!backup.wallpaper_current.includes('blob:'), '不应保存临时地址');
    for (const width of [320, 375, 420, 640, 768, 860, 1024, 1440]) {
      await p.setViewportSize({ width, height: 800 });
      await p.locator('.wallpaper-box').scrollIntoViewIfNeeded();
      const overflow = await p.locator('.wallpaper-box').evaluate(el => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll('select,button,label,.wallpaper-credit')].some(child => {
          const rect = child.getBoundingClientRect();
          return rect.right > box.right + 1 || rect.left < box.left - 1;
        }) || el.scrollWidth > el.clientWidth + 1;
      });
      check(!overflow, '壁纸设置横向溢出 ' + width);
    }
    await p.getByRole('button', { name: '恢复默认外观' }).click();
    await p.locator('.wallpaper-image').waitFor({ state: 'detached' });
    const reset = await read(p);
    check(reset.wallpaper_source === 'auto' && !reset.wallpaper_current && reset.wallpaper_mode === 'solid', '恢复默认失败');
    await p.locator('.settings-nav-item').filter({ hasText: '数据与备份' }).click();
    const file = JSON.stringify({ groups: [], urls: [], settings: backup });
    await p.locator('.visually-hidden-input').setInputFiles({
      name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(file),
    });
    await p.getByRole('button', { name: '覆盖并导入' }).click();
    await p.locator('.import-confirm').waitFor({ state: 'hidden' });
    await p.locator('.settings-nav-item').filter({ hasText: '外观与网格' }).click();
    await ready(p, 'Y-Tab');
    check(await source(p).inputValue() === 'builtin' && (await read(p)).wallpaper_current === backup.wallpaper_current,
      '备份恢复后壁纸不一致');
    check(!errors.length, errors.join(', '));
    return { sources: 8, widths: 8, offline: true, persistence: true, staleWritesBlocked: true };
  } finally {
    unblock();
    await ctx.close();
  }
}
