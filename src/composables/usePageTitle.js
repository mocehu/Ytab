import { onScopeDispose, ref, watch } from 'vue';
import { normalizeUrl } from '@/utils/link';
import { fetchPageTitle } from '@/utils/pageTitle';

/**
 * 跟随网址去抖读取网页标题，并让保存动作等待同一个结果。
 * 每次输入会作废旧请求；迟到的响应不会覆盖当前网址。
 */
export function usePageTitle(url, options = {}) {
  const { delay = 320, active = null } = options;
  const pageTitle = ref('');
  const titleLoading = ref(false);
  let resolvedHref = '';
  let version = 0;
  let timer = null;

  function cancelTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function clearTitle() {
    version += 1;
    cancelTimer();
    pageTitle.value = '';
    resolvedHref = '';
    titleLoading.value = false;
  }

  async function load(href, requestVersion) {
    titleLoading.value = true;
    const title = await fetchPageTitle(href);
    if (requestVersion !== version) return '';
    resolvedHref = href;
    pageTitle.value = title;
    titleLoading.value = false;
    return title;
  }

  watch(
    [url, () => Boolean(active?.value ?? true)],
    ([value, enabled]) => {
      clearTitle();
      if (!enabled) return;
      const href = normalizeUrl(value);
      if (!href) return;
      const requestVersion = version;
      titleLoading.value = true;
      timer = setTimeout(() => {
        timer = null;
        void load(href, requestVersion);
      }, delay);
    },
    { immediate: true, flush: 'sync' },
  );

  /** 留给保存按钮：不必等防抖计时器；无标题或失败时返回空串。 */
  async function resolveTitle() {
    const href = normalizeUrl(url.value);
    if (!href) return '';
    if (resolvedHref === href && pageTitle.value) return pageTitle.value;
    cancelTimer();
    const requestVersion = ++version;
    return load(href, requestVersion);
  }

  onScopeDispose(clearTitle);

  return { pageTitle, titleLoading, resolveTitle, clearTitle };
}
