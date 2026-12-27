async page => {
  // 在生产预览 index.html 或以静态站点提供的扩展构建上运行。只操作新的临时上下文。
  const ctx = await page.context().browser().newContext({ serviceWorkers: 'block' });
  const url = new URL(page.url());
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const open = async () => {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(6000);
    await tab.goto(url.href);
    await tab.locator('.home-page').waitFor();
    return tab;
  };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let feed = 0;
  let photos = 0;
  let offline = false;
  const errors = [];
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="90"><rect width="140" height="90" fill="#116699"/></svg>';
  try {
    ctx.on('page', tab => tab.on('pageerror', error => errors.push(error.message)));
    await ctx.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.origin === url.origin || !u.protocol.startsWith('http')) return route.continue();
      if (offline) return route.abort();
      const headers = { 'access-control-allow-origin': '*' };
      if (u.hostname === 'bing.biturl.top') {
        feed++;
        await gate;
        return route.fulfill({ headers, json: { start_date: '20260304', url: 'https://images.test/today' } });
      }
      if (u.hostname === 'images.test' && u.pathname === '/today') {
        photos++;
        return route.fulfill({ headers, contentType: 'image/svg+xml', body: image });
      }
      errors.push(u.href);
      return route.abort();
    });
    const seed = await open();
    const prepare = async () => seed.evaluate(async image => {
      const write = (name, stores, run) => new Promise((resolve, reject) => {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('state', { keyPath: 'key' });
          req.result.createObjectStore('wallpapers', { keyPath: 'id' });
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction(stores, 'readwrite');
          tx.oncomplete = () => { req.result.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
          run(store => tx.objectStore(store));
        };
      });
        const old = { id: 'bing:old', url: 'https://images.test/old' };
      await write('ytab_db', ['settings'], get => {
        const settings = { wallpaper_mode: 'random', wallpaper_source: 'bing', wallpaper_auto_random: '1', wallpaper_current: JSON.stringify(old) };
        for (const [key, value] of Object.entries(settings)) get('settings').put({ key, value });
      });
      await write('ytab_media_cache', ['state', 'wallpapers'], get => {
        get('state').put({ key: 'daily:bing', date: '2000-01-01', wallpaper: old });
        const blob = new Blob([image.replace('140', '120')], { type: 'image/svg+xml' });
        get('wallpapers').put({ ...old, cachedAt: Date.now(), lastUsed: Date.now(), blob });
      });
    }, image);
    const visible = (tab, width) => tab.waitForFunction(expected => {
      const img = document.querySelector('.wallpaper-image');
      return img?.complete && img.src.startsWith('blob:') && img.naturalWidth === expected &&
        getComputedStyle(img.parentElement).opacity === '1';
    }, width);
    await prepare();
    const tabs = await Promise.all([open(), open()]);
    await Promise.all(tabs.map(tab => visible(tab, 120)));
    release();
    await Promise.all(tabs.map(tab => visible(tab, 140)));
    await Promise.all(tabs.map(tab => tab.waitForFunction(async () => {
      const db = await new Promise(resolve => {
        const req = indexedDB.open('ytab_db');
        req.onsuccess = () => resolve(req.result);
      });
      const req = db.transaction('settings').objectStore('settings').get('wallpaper_current');
      db.close();
      return new Promise(resolve => {
        req.onsuccess = () => resolve(req.result.value.includes('/today'));
      });
    })));
    await visible(await open(), 140);
    check(feed === 1 && photos === 1, '跨标签页重复请求图库或图片');
    offline = true;
    await prepare();
    const failed = await open();
    await visible(failed, 120);
    await failed.getByRole('button', { name: '打开设置' }).click();
    await failed.locator('.wallpaper-error').waitFor();
    await visible(failed, 120);
    check(!errors.length, errors.join(', '));
    return { feed, photos, offlineFallback: true };
  } finally {
    release();
    await ctx.close();
  }
}
