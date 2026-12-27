async page => {
  // 只在独立浏览器上下文中写入演示书签，跳转到本机资源的不同网址。
  const ctx = await page.context().browser().newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  const prefix = new URL('./ytab_logo.png?recent=', page.url()).href;
  const errors = [];
  const check = (ok, reason) => { if (!ok) throw new Error(reason); };
  ctx.on('page', tab => tab.on('pageerror', error => errors.push(error.message)));
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(page.url()).origin) return route.continue();
    return route.abort();
  });
  const load = async () => {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(6500);
    await tab.goto(page.url());
    await tab.locator('.home-page').waitFor();
    return tab;
  };
  const open = async (action, id) => {
    const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), action()]);
    await popup.waitForURL(prefix + id, { timeout: 6500 });
    await popup.close();
  };
  const order = async (tab, recent, pinned = [2, 1]) => {
    const labels = [
      ...pinned.map(id => '网页' + id + '（已固定到 Dock）'),
      ...(pinned.length && recent.length ? ['|'] : []),
      ...recent.map(id => '网页' + id + '（最近打开）'),
    ];
    await tab.waitForFunction(labels => {
      const slots = [...document.querySelectorAll('.dock-slot')];
      const actual = slots.map(slot => slot.querySelector('button')?.getAttribute('aria-label') || '|');
      return actual.join(',') === labels.join(',');
    }, labels).catch(async () => {
      const actual = await tab.locator('.dock-item').evaluateAll(items => items.map(item => item.ariaLabel));
      throw new Error('Dock 顺序错误，期望 ' + labels + '，实际 ' + actual);
    });
  };
  try {
    const tab = await load();
    await tab.evaluate(async prefix => {
      const db = await new Promise(resolve => {
        const req = indexedDB.open('ytab_db');
        req.onsuccess = () => resolve(req.result);
      });
      const tx = db.transaction(['urls', 'groups', 'settings'], 'readwrite');
      tx.objectStore('groups').put({ id: 1, name: '文件夹', sort: 1 });
      for (let id = 1; id <= 9; id++) {
        tx.objectStore('urls').put({
          id, name: '网页' + id, url: prefix + id, icon_mode: 'text',
          group_id: [5, 6].includes(id) ? 1 : null, libraryOnly: id === 7,
        });
      }
      tx.objectStore('settings').delete('desktop_layout_v4');
      tx.objectStore('settings').put({ key: 'dock_pinned', value: [2, 1] });
      tx.objectStore('settings').put({ key: 'dock_magnify', value: '0' });
      await new Promise(resolve => { tx.oncomplete = resolve; });
      db.close();
    }, prefix);
    await tab.reload();
    await order(tab, []);
    const second = await load();
    const tile = id => tab.locator('.tile-link[aria-label="打开 网页' + id + '"]');
    const dock = id => tab.locator('.dock-item[aria-label^="网页' + id + '（"]');
    await open(() => tile(3).click(), 3);
    await order(tab, [3]);
    await order(second, [3]);
    await open(() => tile(4).click({ button: 'middle' }), 4);
    await order(tab, [4, 3]);
    await open(() => dock(3).click(), 3);
    await order(tab, [3, 4]);
    await order(second, [3, 4]);
    await open(() => dock(1).click(), 1);
    await order(tab, [3, 4]);
    await open(() => tab.locator('.slot-bookmark[aria-label="打开 网页5"]').click(), 5);
    await order(tab, [5, 3, 4]);
    await tab.locator('.widget-title').click();
    await open(() => tab.locator('.card-open[aria-label="打开 网页6"]').click(), 6);
    await order(tab, [6, 5, 3, 4]);
    await tab.locator('.library-button').click();
    await open(() => tab.locator('.record a[href$="?recent=7"]').click(), 7);
    await tab.getByLabel('书签排序').selectOption({ label: '最近打开' });
    const names = await tab.locator('.record-copy strong').allTextContents();
    check(names.slice(0, 6).join() === '网页7,网页6,网页5,网页1,网页3,网页4', '书签库排序异常 ' + names);
    await tab.locator('.library-modal .ant-modal-close').click();
    await order(tab, [7, 6, 5, 3, 4]);
    await tab.keyboard.press('Control+k');
    await tab.getByLabel('搜索本地书签').fill('网页8');
    await open(() => tab.getByLabel('搜索本地书签').press('Enter'), 8);
    await order(tab, [8, 7, 6, 5, 3]);
    await order(second, [8, 7, 6, 5, 3]);
    await second.close();
    await dock(7).click({ button: 'right' });
    await tab.getByRole('menuitem', { name: '固定到 Dock' }).click();
    await order(tab, [8, 6, 5, 3, 4], [2, 1, 7]);
    await tab.setViewportSize({ width: 320, height: 568 });
    await tab.waitForFunction(() => {
      const rect = document.querySelector('.dock-pill').getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth;
    });
    await tab.setViewportSize({ width: 1280, height: 800 });
    await dock(6).click({ button: 'right' });
    await tab.getByRole('menuitem', { name: '排除此网页' }).click();
    await order(tab, [8, 5, 3, 4], [2, 1, 7]);
    await tab.reload();
    await order(tab, [8, 5, 3, 4], [2, 1, 7]);
    const positions = await tab.locator('.dock-item').evaluateAll(items => items.map(item => item.getBoundingClientRect().x));
    check(positions.every((x, i) => !i || x > positions[i - 1]), '固定项应位于最近网页左侧');
    await tab.locator('.dock-pill').click({ button: 'right', position: { x: 6, y: 12 } });
    await tab.getByRole('menuitem', { name: 'Dock 设置' }).click();
    await tab.getByLabel('显示最近打开的网页').click();
    await order(tab, [], [2, 1, 7]);
    await tab.reload();
    await open(() => tile(9).click(), 9);
    await tab.reload();
    await order(tab, [], [2, 1, 7]);
    check(!errors.length, errors.join(', '));
    return { pinned: [2, 1, 7], recentBeforeDisabling: [8, 5, 3, 4], errors };
  } finally { await ctx.close(); }
}
