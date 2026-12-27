export const APP_VERSION = '2.1.0';
export const OFFICIAL_WEBSITE_URL = 'https://mocehu.github.io/Ytab/landing.html';
export const OFFICIAL_DOWNLOAD_URL = 'https://mocehu.github.io/Ytab/downloads/Y-Tab-extension.zip';
export const VERSION_CHECK_URL = 'https://mocehu.github.io/Ytab/version.json';
export const UPDATE_ORIGIN_PERMISSION = 'https://mocehu.github.io/Ytab/*';

const VERSION_PATTERN = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function normalizeVersion(value) {
  const match = String(value ?? '').trim().match(VERSION_PATTERN);
  if (!match) return '';
  return `${Number(match[1])}.${Number(match[2] ?? 0)}.${Number(match[3] ?? 0)}${match[4] ? `-${match[4]}` : ''}`;
}

function comparePrerelease(a, b) {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const left = a.split('.');
  const right = b.split('.');
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const x = left[index];
    const y = right[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNumber = /^\d+$/.test(x);
    const yNumber = /^\d+$/.test(y);
    if (xNumber && yNumber) return Number(x) - Number(y);
    if (xNumber !== yNumber) return xNumber ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

export function compareVersions(left, right) {
  const a = normalizeVersion(left);
  const b = normalizeVersion(right);
  if (!a || !b) return 0;
  const aMatch = a.match(VERSION_PATTERN);
  const bMatch = b.match(VERSION_PATTERN);
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(aMatch[index]) - Number(bMatch[index]);
    if (difference) return difference;
  }
  return comparePrerelease(aMatch[4] || '', bMatch[4] || '');
}

export async function requestUpdatePermission() {
  const browser = globalThis.chrome;
  if (!browser?.runtime?.id || !browser.permissions?.request) return true;
  const access = { origins: [UPDATE_ORIGIN_PERMISSION] };
  if (browser.permissions.contains && await browser.permissions.contains(access)) return true;
  return Boolean(await browser.permissions.request(access));
}

export async function checkForUpdate({ fetchImpl = globalThis.fetch, signal } = {}) {
  if (!(await requestUpdatePermission())) {
    const error = new Error('未授权访问官网版本信息');
    error.code = 'permission-denied';
    throw error;
  }
  if (typeof fetchImpl !== 'function') throw new Error('当前环境不支持网络请求');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetchImpl(`${VERSION_CHECK_URL}?t=${Date.now()}`, {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!response?.ok) throw new Error(`官网返回 ${response?.status || '错误'} 状态`);
    const payload = await response.json();
    const latestVersion = normalizeVersion(payload?.version);
    if (!latestVersion) throw new Error('官网版本信息格式不正确');
    return {
      currentVersion: APP_VERSION,
      latestVersion,
      updateAvailable: compareVersions(latestVersion, APP_VERSION) > 0,
    };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
