// 同一图标在桌面、文件夹和 Dock 之间共享。仅在有使用者时持有图片和 Blob URL。
export function createIconPool(limit = 6) {
  const active = new Map();
  const queue = new Set();
  let running = 0;

  async function start(job) {
    running++;
    let src = '';
    try {
      const value = await job.load(job.controller.signal);
      if (!job.controller.signal.aborted && value) {
        if (value instanceof Blob) {
          job.objectUrl = URL.createObjectURL(value);
          src = job.objectUrl;
        } else src = value;
      }
    } catch {
      // 取消、网络和存储异常均由组件回退到文字。
    } finally {
      // 已完成的任务无需继续持有原网址及加载回调。
      job.load = null;
      job.finish(src);
      running--;
      pump();
    }
  }

  function pump() {
    while (running < limit && queue.size) {
      const job = queue.values().next().value;
      queue.delete(job);
      void start(job);
    }
  }

  function dispose(job) {
    if (active.get(job.key) !== job) return;
    active.delete(job.key);
    queue.delete(job);
    job.finish('');
    job.controller.abort();
    if (job.objectUrl) URL.revokeObjectURL(job.objectUrl);
  }

  function acquire(key, load) {
    let job = active.get(key);
    if (!job) {
      job = { key, load, count: 0, controller: new AbortController() };
      job.ready = new Promise(resolve => { job.finish = resolve; });
      active.set(key, job);
      queue.add(job);
      pump();
    }
    job.count++;
    let released = false;
    return {
      ready: job.ready,
      release() {
        if (released) return;
        released = true;
        if (--job.count === 0) dispose(job);
      },
    };
  }

  function clear() {
    for (const job of active.values()) dispose(job);
  }

  return { acquire, clear };
}

// 共享一个观察器。把判断放在网络探测之前，滚出缓冲区时也让组件释放图片。
const callbacks = new WeakMap();
let observer;

export function observeIcon(element, update) {
  if (typeof IntersectionObserver === 'undefined') {
    update(true);
    return () => {};
  }
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
  }, { rootMargin: '160px' });
  callbacks.set(element, update);
  observer.observe(element);
  return () => {
    observer.unobserve(element);
    callbacks.delete(element);
  };
}
