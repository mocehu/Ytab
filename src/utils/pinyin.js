import { pinyin } from 'pinyin-pro';

// 按需转换包含汉字的字段，避免在首屏为整库建立索引。
const cache = new Map();
const clean = value => value.normalize('NFKC').toLowerCase().trim();
const compact = value => value.replace(/[\s·_-]+/gu, '');

export function searchTextVariants(text) {
  const value = clean(String(text ?? ''));
  if (!value) return [];
  if (!/\p{Script=Han}/u.test(value)) return [value];
  if (cache.has(value)) return cache.get(value);
  const parts = pinyin(value, { toneType: 'none', type: 'array', nonZh: 'consecutive', v: true });
  const chars = Array.from(value);
  const full = [];
  const initials = [];
  let offset = 0;
  for (const part of parts) {
    const chinese = /\p{Script=Han}/u.test(chars[offset] || '');
    full.push(part);
    initials.push(chinese ? part[0] : part);
    offset += chinese ? 1 : Array.from(part).length;
  }
  const result = [value, compact(full.join('')), compact(initials.join(''))];
  if (cache.size >= 4000) cache.delete(cache.keys().next().value);
  cache.set(value, result);
  return result;
}

export function clearPinyinCache() {
  cache.clear();
}

export function matchesSearchText(text, needle) {
  const query = clean(String(needle ?? ''));
  if (!query) return false;
  const value = clean(String(text ?? ''));
  if (value.includes(query)) return true;
  if (!/[a-z]/.test(query) || !/\p{Script=Han}/u.test(value)) return false;
  const normalized = compact(query).replaceAll('ü', 'v');
  return searchTextVariants(value).slice(1).some(variant => variant.includes(normalized));
}
