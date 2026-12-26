import { isPublicSite, normalizeUrl } from '@/utils/link';
import { rememberSiteIcon } from '@/utils/favicon';

const PAGE_TITLE_ENDPOINT = 'https://api.microlink.io/';
const PAGE_TITLE_MAX_LENGTH = 120;
const titleCache = new Map();
const pendingTitles = new Map();

/** 页面标题来自第三方 HTML，只保留适合展示的纯文本。 */
export function cleanPageTitle(value) {
  const title = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(title).slice(0, PAGE_TITLE_MAX_LENGTH).join('');
}

async function readHead(response, href) {
  if (!response.headers.get('content-type')?.includes('text/html')) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  try {
    while (html.length < 131072) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value.subarray(0, 131072 - html.length), { stream: true });
      if (html.toLowerCase().includes('</head>')) break;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const template = document.createElement('template');
  template.innerHTML = html;
  const head = template.content;
  const icon = head.querySelector('link[rel~="apple-touch-icon" i][href], link[rel~="icon" i][href]');
  if (icon) rememberSiteIcon(href, icon.getAttribute('href'), response.url);
  return cleanPageTitle(head.querySelector('title')?.textContent)
    || cleanPageTitle(head.querySelector('meta[property="og:title" i], meta[name="twitter:title" i]')?.content);
}

async function lookup(href, direct) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), direct ? 2200 : 4200);
  try {
    const endpoint = new URL(direct ? href : PAGE_TITLE_ENDPOINT);
    if (!direct) {
      endpoint.searchParams.set('url', href);
      endpoint.searchParams.set('meta', 'true');
    }
    const response = await fetch(endpoint, {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
      headers: { Accept: direct ? 'text/html' : 'application/json' },
    });
    if (!response.ok) return '';
    if (direct) return await readHead(response, href);
    const payload = await response.json();
    if (payload?.status !== 'success') return '';
    const metadata = payload.data;
    rememberSiteIcon(href, metadata?.logo?.url);
    return cleanPageTitle(metadata?.title) || cleanPageTitle(metadata?.publisher);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPageTitle(rawUrl) {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized || normalized.length > 2048) return '';
  const target = new URL(normalized);
  if (!isPublicSite(target)) return '';
  target.hash = '';
  target.search = '';
  const href = target.href;
  if (titleCache.has(href)) return titleCache.get(href);
  if (pendingTitles.has(href)) return pendingTitles.get(href);

  const request = (async () => {
    const title = await lookup(href, true) || await lookup(href, false);
    if (title) titleCache.set(href, title);
    pendingTitles.delete(href);
    return title;
  })();
  pendingTitles.set(href, request);
  return request;
}
