export const SEARCH_ENGINES_KEY = 'ytab.web-search.custom-engines';
export const SEARCH_ENGINE_KEY = 'ytab.web-search.engine';
const placeholder = /%s|\{query\}/gi;

export function searchUrl(template, query) {
  const raw = String(template || '').trim();
  if (!/^https?:\/\//i.test(raw) || !/%s|\{query\}/i.test(raw)) return '';
  // 关键词只可进入路径、参数或片段，不允许动态改变目标站点。
  if (/%s|\{query\}/i.test(raw.replace(/^https?:\/\//i, '').split(/[/?#]/)[0])) return '';
  try {
    const url = new URL(raw.replace(placeholder, () => encodeURIComponent(query)));
    return !url.username && !url.password && ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

export function readEngines(value) {
  try {
    const items = JSON.parse(value);
    const seen = new Set();
    return Array.isArray(items) ? items.filter(item => {
      if (typeof item?.id !== 'string' || !item.id.startsWith('custom-') || seen.has(item.id) ||
        typeof item.label !== 'string' || !item.label.trim() || typeof item.template !== 'string' ||
        !searchUrl(item.template, 'test')) return false;
      seen.add(item.id);
      return true;
    }) : [];
  } catch { return []; }
}
