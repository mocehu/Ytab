async page => {
  // 在本地网页版（含 /Ytab/ 生产预览）运行，使用独立临时数据和本地图标库。
  const ctx = await page.context().browser().newContext({
    viewport: { width: 994, height: 660 }, reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const base = new URL('./', page.url());
  const library = new URL('icon-library/', base).href;
  const requests = [];
  const fallback = [];
  const errors = [];
  const check = (test, message) => { if (!test) throw new Error(message); };
  const load = async () => {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(7000);
    await tab.goto(page.url());
    await tab.locator('.home-page').waitFor();
    return tab;
  };
  const tile = id => '.tile-item[data-bookmark-id="' + id + '"] .bookmark-glyph';
  const decoded = (tab, id) => tab.waitForFunction(sel => {
    const image = document.querySelector(sel + ' img');
    return image?.complete && image.naturalWidth > 0;
  }, tile(id));
  try {
    ctx.on('page', tab => tab.on('pageerror', err => errors.push(err.message)));
    await ctx.addInitScript(() => {
      window.liveIcons = new Set();
      const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
      URL.createObjectURL = blob => {
        const url = create(blob);
        if (blob.type === 'image/svg+xml') window.liveIcons.add(url);
        return url;
      };
      URL.revokeObjectURL = url => { window.liveIcons.delete(url); revoke(url); };
    });
    await ctx.route(/^https?:/, async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href.startsWith(library)) {
        const name = url.pathname.split('/').pop();
        requests.push(name);
        if (request.headers().referer || request.headers().cookie || url.search !== '?v=1') errors.push(url.href);
        if (name === 'qq.com.svg') return route.fulfill({ status: 404 });
        if (name === 'yuque.com.svg') return route.fulfill({ contentType: 'image/svg+xml', body: 'invalid' });
        if (name === 'apple.com.svg') return route.fulfill({ contentType: 'image/svg+xml', body: 'x'.repeat(33000) });
      }
      if (url.origin === base.origin) return route.continue();
      if (url.hostname === 'a.favicon.im') {
        fallback.push(url.pathname);
        return route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
          body: '<svg width="96" height="96" xmlns="http://www.w3.org/2000/svg"><circle cx="48" cy="48" r="40" fill="blue"/></svg>' });
      }
      errors.push(url.href);
      return route.abort();
    });
    const seed = await load();
    check(!requests.length, '空桌面不应下载图库');
    await seed.evaluate(async () => {
      const db = await new Promise(resolve => {
        const req = indexedDB.open('ytab_db');
        req.onsuccess = () => resolve(req.result);
      });
      const tx = db.transaction('urls', 'readwrite');
      const hosts = ['github.com', 'github.com', 'www.bilibili.com', 'zhihu.com', 'figma.com',
        'qq.com', 'yuque.com', 'apple.com', 'example.org'];
      for (let id = 1; id <= 250; id++) {
        const host = hosts[id - 1] || (id === 250 ? 'youtube.com' : 'weibo.com');
        const mode = id === 4 ? 'text' : id === 5 ? 'custom' : id <= hosts.length || id === 250 ? 'favicon' : 'text';
        const icon = id === 5 ? 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><circle cx="28" cy="28" r="24"/></svg>') : '';
        tx.objectStore('urls').put({ id, url: 'https://' + host + '/page-' + id + '?q=private#anchor',
          icon_mode: mode, icon, name: '书签' + id, group_id: null });
      }
      await new Promise(resolve => { tx.oncomplete = resolve; });
      db.close();
    });
    await seed.close();
    const tab = await load();
    await Promise.all([1, 2, 3, 5, 6, 7, 8, 9].map(id => decoded(tab, id)));
    check(await tab.locator(tile(4) + ' img').count() === 0, '文字图标被覆盖');
    check((await tab.locator(tile(5) + ' img').getAttribute('src')).startsWith('data:'), '自定义图标被覆盖');
    const urls = await Promise.all([1, 2, 3].map(i => tab.locator(tile(i) + ' img').getAttribute('src')));
    check(urls[0] === urls[1] && urls.every(x => x.startsWith('blob:')), '重复站点未共享图片');
    check(requests.sort().join() === 'apple.com.svg,bilibili.com.svg,github.com.svg,qq.com.svg,yuque.com.svg', '误请求 ' + requests);
    check([...new Set(fallback)].sort().join() === '/apple.com,/example.org,/qq.com,/yuque.com', '回退不正确 ' + fallback);
    check(await tab.evaluate(() => window.liveIcons.size) === 2, '首屏未释放临时图片');
    await tab.evaluate(() => window.scrollTo({ top: 1e6, behavior: 'instant' }));
    await decoded(tab, 250);
    await tab.waitForFunction(() => window.liveIcons.size === 1);
    check(requests.at(-1) === 'youtube.com.svg', '滚动后应加载底部图标');
    await tab.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await decoded(tab, 1);
    await decoded(tab, 3);
    check(requests.length === 6, '滚回时不应重新请求图库 ' + requests);
    const copy = await load();
    await decoded(copy, 1);
    await decoded(copy, 3);
    await decoded(copy, 8);
    check(requests.length === 6, '跨标签页应复用成功缓存并短暂跳过失败项');
    check(!errors.length, errors.join());
    return { count: 250, firstScreen: 5, firstScreenSvg: 2, bottomSvg: 1, fallback: [...new Set(fallback)] };
  } finally {
    await ctx.close();
  }
}
