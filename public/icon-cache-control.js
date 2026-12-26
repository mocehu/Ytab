/**
 * 跨域 no-cors 图片在 Service Worker 中是不透明的，无法从状态码判断 favicon 是否真的存在。
 * 页面确认加载失败后通知这里删除对应条目，避免把 404 占位响应当成有效图标缓存。
 * 成功加载的图标不发送该消息，仍由 Workbox 的 CacheFirst 策略读取。
 */
const YTAB_ICON_CACHE = 'ytab-site-icons-v1';
const YTAB_ICON_CACHE_HOSTS = /^https:\/\/(?:a\.favicon\.im|icon\.horse|icons\.duckduckgo\.com|www\.google\.com|t\d+\.gstatic\.com)\//i;

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'YTAB_ICON_CACHE_EVICT' || typeof data.url !== 'string') return;
  if (!YTAB_ICON_CACHE_HOSTS.test(data.url)) return;
  event.waitUntil(
    caches
      .open(YTAB_ICON_CACHE)
      .then(async (cache) => {
        const requests = await cache.keys();
        await Promise.all(requests.filter((request) => request.url === data.url).map((request) => cache.delete(request)));
      })
      .catch(() => {}),
  );
});
