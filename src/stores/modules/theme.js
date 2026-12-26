import { computed, ref, watch } from 'vue';
import { sampleWallpaper } from '@/utils/wallpaperAccent';
import { defineStore } from 'pinia';
import { theme as antdTheme } from 'ant-design-vue';
import useDataStore from '@/stores/modules/data';
import { fetchRandomWallpaper, parseWallpaper, wallpaperToSetting } from '@/utils/wallpapers';
import {
  cacheWallpaper,
  clearWallpaperCache,
  getCachedWallpaperUrl,
  readDailyWallpaper,
  releaseWallpaperUrl,
  rememberDailyWallpaper,
  removeCachedWallpaper,
  wallpaperDay,
} from '@/utils/wallpaperCache';

const LOCAL_MODE_KEY = 'ytab_theme_mode';
const DEFAULT_ACCENT = '#0066cc';
const DEFAULT_TITLE = 'Y-Tab';
const DEFAULT_FOOTER = 'Y-Tab · 所有书签与设置只保存在这台设备上';
const VALID_MODES = ['light', 'dark', 'system'];
const VALID_WALLPAPER_MODES = ['solid', 'local', 'random'];
const VALID_TEXT_EFFECTS = ['auto', 'outline', 'shadow'];
const VALID_FONT_STYLES = ['system', 'rounded', 'editorial', 'mono'];
const DEFAULT_RADIUS = 20;
const DEFAULT_BLUR = 24;
const DEFAULT_GLASS = 82;
const DEFAULT_SMOOTHNESS = 62;
export const UI_RADIUS_MIN = 0;
export const UI_RADIUS_MAX = 120;

function detectSmoothCorners() {
  try {
    if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
    return CSS.supports('corner-shape', 'squircle') || CSS.supports('corner-shape', 'superellipse(4)');
  } catch {
    return false;
  }
}

function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}

function validMode(value) {
  return VALID_MODES.includes(value) ? value : null;
}

function validAccent(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : DEFAULT_ACCENT;
}

function validTextEffect(value) {
  return VALID_TEXT_EFFECTS.includes(value) ? value : 'auto';
}

function legacyLocalMode() {
  try {
    const saved = validMode(localStorage.getItem(LOCAL_MODE_KEY));
    if (saved) return saved;
    const old = localStorage.getItem('theme');
    if (old === 'dark' || old === 'light') return old;
  } catch {
    // 忽略被禁用的本地存储。
  }
  return null;
}

export const useThemeStore = defineStore('theme', () => {
  const data = useDataStore();
  const mode = ref('system');
  const manualAccent = ref(DEFAULT_ACCENT);
  const autoAccent = ref(false);
  const sampledAccent = ref('');
  const accentFailed = ref(false);
  const accent = computed(() => (autoAccent.value && sampledAccent.value) || manualAccent.value);
  const title = ref(DEFAULT_TITLE);
  const showLabels = ref(true);
  const footer = ref(DEFAULT_FOOTER);
  const localWallpaper = ref('');
  const wallpaperMode = ref('solid');
  const wallpaperId = ref('');
  const wallpaper = ref(null);
  const wallpaperSrc = ref('');
  const wallpaperLoading = ref(false);
  const wallpaperError = ref('');
  const autoRandomWallpaper = ref(true);
  const radius = ref(DEFAULT_RADIUS);
  const blur = ref(DEFAULT_BLUR);
  const glassOpacity = ref(DEFAULT_GLASS);
  const smoothCorners = ref(true);
  const cornerSmoothness = ref(DEFAULT_SMOOTHNESS);
  const textEffect = ref('auto');
  const fontStyle = ref('system');
  const clockShowSeconds = ref(false);
  const supportsSmoothCorners = ref(detectSmoothCorners());
  const systemDark = ref(false);

  let mediaQuery = null;
  let initialized = false;
  const timers = new Map();

  const resolvedMode = computed(() => (mode.value === 'system' ? (systemDark.value ? 'dark' : 'light') : mode.value));
  const isDark = computed(() => resolvedMode.value === 'dark');

  /** 所有壁纸最终都归结为一张可直接交给 <img> 的地址。 */
  const backgroundImage = computed(() => {
    if (wallpaperMode.value === 'local') return localWallpaper.value;
    if (wallpaperMode.value === 'random') return wallpaperSrc.value;
    return '';
  });

  watch([autoAccent, backgroundImage], async ([enabled, url], previous, onCleanup) => {
    sampledAccent.value = '';
    accentFailed.value = false;
    if (!enabled || !url) return;
    let active = true;
    onCleanup(() => { active = false; });
    try {
      const color = await sampleWallpaper(url);
      if (active) sampledAccent.value = color;
    } catch {
      if (active) accentFailed.value = true;
    }
  });
  watch(accent, applyDocument);

  const wallpaperName = computed(() => {
    if (wallpaperMode.value === 'random') return wallpaper.value?.name || '正在获取摄影壁纸';
    if (wallpaperMode.value === 'local') return localWallpaper.value ? '本地图片' : '尚未选择图片';
    return '纯色背景';
  });

  const wallpaperKey = computed(() => {
    if (wallpaperMode.value === 'random') return `remote:${wallpaperId.value}`;
    if (wallpaperMode.value === 'local') {
      return `local:${localWallpaper.value.length}:${localWallpaper.value.slice(-28)}`;
    }
    return 'solid';
  });

  const antTheme = computed(() => ({
    algorithm: isDark.value ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: accent.value,
      // 弹窗、输入框与菜单使用固定的系统圆角，不跟随图标圆角滑杆。
      borderRadius: 14,
      borderRadiusLG: 24,
      controlHeight: 40,
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI Variable", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Noto Sans SC", sans-serif',
      colorBgContainer: isDark.value ? '#2c2c2e' : '#ffffff',
      colorBgElevated: isDark.value ? '#2c2c2e' : '#ffffff',
      colorBgLayout: isDark.value ? '#161617' : '#f5f5f7',
      colorBorder: isDark.value ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.12)',
      colorBorderSecondary: isDark.value ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
      colorTextSecondary: isDark.value ? '#bcbcc3' : '#55555c',
      colorText: isDark.value ? '#f5f5f7' : '#1d1d1f',
      boxShadowSecondary: isDark.value
        ? '0 18px 50px rgba(0, 0, 0, 0.42)'
        : '0 18px 50px rgba(0, 0, 0, 0.14)',
    },
    components: {
      Modal: { contentBg: isDark.value ? '#242426' : '#ffffff', headerBg: 'transparent', titleFontSize: 18 },
      Tabs: { horizontalItemPadding: '12px 4px', horizontalItemGutter: 26 },
      Button: { fontWeight: 550 },
      Input: { activeShadow: `0 0 0 3px color-mix(in srgb, ${accent.value} 16%, transparent)` },
    },
  }));

  const iconCardStyle = computed(() => {
    const alpha = glassOpacity.value / 100;
    const hoverAlpha = Math.min(1, alpha + 0.08);
    return {
      '--radius-widget': `${radius.value}px`,
      '--radius-child-delta': `${radius.value - DEFAULT_RADIUS}px`,
      '--glass-blur': `blur(${blur.value}px) saturate(140%)`,
      '--widget-bg': isDark.value ? `rgba(44, 44, 46, ${alpha})` : `rgba(255, 255, 255, ${alpha})`,
      '--widget-bg-hover': isDark.value ? `rgba(58, 58, 60, ${hoverAlpha})` : `rgba(255, 255, 255, ${hoverAlpha})`,
      '--ui-corner-shape': supportsSmoothCorners.value && smoothCorners.value
        ? `superellipse(${(1 + (cornerSmoothness.value / 100) * 1.8).toFixed(2)})`
        : 'round',
    };
  });

  function applyDocument() {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', isDark.value);
    root.classList.toggle('light', !isDark.value);
    root.style.colorScheme = resolvedMode.value;
    root.dataset.theme = resolvedMode.value;
    root.style.setProperty('--accent', accent.value);
    root.style.setProperty('--accent-rgb', hexToRgb(accent.value));
    const panelAlpha = DEFAULT_GLASS / 100;
    root.style.setProperty('--panel-glass', isDark.value ? `rgba(36, 36, 38, ${panelAlpha})` : `rgba(255, 255, 255, ${panelAlpha})`);
    root.style.setProperty('--menu-glass', isDark.value ? `rgba(40, 40, 42, ${Math.min(0.99, panelAlpha + 0.05)})` : `rgba(255, 255, 255, ${Math.min(0.99, panelAlpha + 0.05)})`);
    root.dataset.textEffect = textEffect.value;
    const desktopFonts = {
      system: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif',
      rounded: '"SF Pro Rounded", "Nunito", "Arial Rounded MT Bold", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif',
      editorial: '"New York", "Iowan Old Style", Georgia, "Times New Roman", "Songti SC", SimSun, serif',
      mono: '"SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, "PingFang SC", monospace',
    };
    root.style.setProperty('--font-desktop', desktopFonts[fontStyle.value] || desktopFonts.system);
  }

  function hexToRgb(hex) {
    const numeric = Number.parseInt(hex.slice(1), 16);
    return `${(numeric >> 16) & 255}, ${(numeric >> 8) & 255}, ${numeric & 255}`;
  }

  function onSystemThemeChange(event) {
    systemDark.value = Boolean(event.matches);
    applyDocument();
  }

  function ensureMediaQuery() {
    if (mediaQuery || typeof window === 'undefined' || !window.matchMedia) return;
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    systemDark.value = mediaQuery.matches;
    if (mediaQuery.addEventListener) mediaQuery.addEventListener('change', onSystemThemeChange);
    else if (mediaQuery.addListener) mediaQuery.addListener(onSystemThemeChange);
  }

  function readFromSettings(allowLegacyLocal = true, rotateRandom = false) {
    const savedMode = validMode(data.getSetting('theme_mode', null));
    mode.value = savedMode || (allowLegacyLocal ? legacyLocalMode() : null) || 'system';
    manualAccent.value = validAccent(String(data.getSetting('themeColor_model', DEFAULT_ACCENT) || DEFAULT_ACCENT));
    autoAccent.value = String(data.getSetting('wallpaper_accent', '0')) === '1';
    title.value = String(data.getSetting('title', DEFAULT_TITLE) ?? DEFAULT_TITLE).slice(0, 40);
    showLabels.value = String(data.getSetting('show_labels', '1')) !== '0';
    const savedFooter = data.getSetting('footer', DEFAULT_FOOTER);
    footer.value = String(savedFooter ?? '').slice(0, 160);
    localWallpaper.value = String(data.getSetting('backgroundImage_model', '') || '');
    const savedWallpaperMode = String(data.getSetting('wallpaper_mode', '') || '');
    wallpaperMode.value = VALID_WALLPAPER_MODES.includes(savedWallpaperMode)
      ? savedWallpaperMode
      : localWallpaper.value
        ? 'local'
        : 'solid';
    autoRandomWallpaper.value = String(data.getSetting('wallpaper_auto_random', '1')) !== '0';
    const savedWallpaper = parseWallpaper(data.getSetting('wallpaper_current', ''));
    wallpaper.value = savedWallpaper;
    wallpaperId.value = savedWallpaper?.id || '';
    wallpaperError.value = '';
    wallpaperRequest += 1;
    wallpaperLoading.value = false;
    setWallpaperSource('');
    if (savedWallpaper) {
      const expectedId = savedWallpaper.id;
      void getCachedWallpaperUrl(savedWallpaper).then((cached) => {
        if (wallpaper.value?.id === expectedId && !wallpaperLoading.value) {
          // 先查本地副本再给 <img> 设地址：命中缓存时不建远程图片请求，只有未命中才回退 HTTPS。
          setWallpaperSource(cached || savedWallpaper.url);
        }
      }).catch(() => {
        if (wallpaper.value?.id === expectedId && !wallpaperLoading.value) setWallpaperSource(savedWallpaper.url);
      });
    }
    if (wallpaperMode.value === 'random') {
      // 开启“每天自动换”时，同一天复用每日缓存；跨过本地零点后才向图库取新图。
      if (!savedWallpaper || (rotateRandom && autoRandomWallpaper.value)) {
        void refreshWallpaper({ switchMode: false, daily: rotateRandom });
      }
    }
    radius.value = clampNumber(
      data.getSetting('ui_radius', DEFAULT_RADIUS),
      UI_RADIUS_MIN,
      UI_RADIUS_MAX,
      DEFAULT_RADIUS,
    );
    blur.value = clampNumber(data.getSetting('ui_blur', DEFAULT_BLUR), 0, 44, DEFAULT_BLUR);
    glassOpacity.value = clampNumber(data.getSetting('ui_glass', DEFAULT_GLASS), 0, 100, DEFAULT_GLASS);
    smoothCorners.value = String(data.getSetting('ui_smooth', '1')) !== '0';
    cornerSmoothness.value = clampNumber(
      data.getSetting('ui_corner_smoothness', DEFAULT_SMOOTHNESS),
      0,
      100,
      DEFAULT_SMOOTHNESS,
    );
    textEffect.value = validTextEffect(String(data.getSetting('text_effect', 'auto') || 'auto'));
    const savedFont = String(data.getSetting('desktop_font', 'system') || 'system');
    fontStyle.value = VALID_FONT_STYLES.includes(savedFont) ? savedFont : 'system';
    clockShowSeconds.value = String(data.getSetting('clock_seconds', '0')) === '1';
    applyDocument();
  }

  async function init() {
    if (initialized) {
      applyDocument();
      return;
    }
    ensureMediaQuery();
    readFromSettings(true, true);
    initialized = true;
  }

  /** 导入备份或清空数据后，丢弃旧壁纸的每日选择与副本，再从最新 settings 同步主题。 */
  async function reloadFromData() {
    cancelPending();
    wallpaperRequest += 1;
    wallpaperLoading.value = false;
    setWallpaperSource('');
    await clearWallpaperCache();
    ensureMediaQuery();
    readFromSettings(false);
    try {
      localStorage.setItem(LOCAL_MODE_KEY, mode.value);
    } catch {
      // 忽略。
    }
  }

  function cancelPending() {
    for (const entry of timers.values()) clearTimeout(entry.timer);
    timers.clear();
  }

  function scheduleSetting(key, value, description, delay = 180) {
    const existing = timers.get(key);
    if (existing) clearTimeout(existing.timer);
    const timer = setTimeout(() => {
      timers.delete(key);
      data.setSetting(key, value, description).catch((error) => {
        console.error(`保存 ${key} 失败：`, error);
      });
    }, delay);
    timers.set(key, { timer, value, description });
  }

  async function flush() {
    const entries = [...timers.entries()];
    timers.clear();
    await Promise.all(
      entries.map(([key, entry]) => {
        clearTimeout(entry.timer);
        return data.setSetting(key, entry.value, entry.description).catch((error) => {
          console.error(`保存 ${key} 失败：`, error);
        });
      }),
    );
  }

  function setMode(nextMode) {
    const next = validMode(nextMode);
    if (!next) return;
    mode.value = next;
    try {
      localStorage.setItem(LOCAL_MODE_KEY, next);
    } catch {
      // 忽略。
    }
    applyDocument();
    scheduleSetting('theme_mode', next, '深浅色模式', 60);
  }

  function toggleMode() {
    setMode(isDark.value ? 'light' : 'dark');
  }

  function setAutoAccent(enabled) {
    autoAccent.value = Boolean(enabled);
    scheduleSetting('wallpaper_accent', autoAccent.value ? '1' : '0', '壁纸取色', 60);
  }

  function setAccent(value) {
    if (autoAccent.value) setAutoAccent(false);
    manualAccent.value = validAccent(value);
    scheduleSetting('themeColor_model', manualAccent.value, '主题色', 80);
  }

  function setShowLabels(value) {
    showLabels.value = Boolean(value);
    scheduleSetting('show_labels', value ? '1' : '0', '显示图标标题');
  }

  function setTitle(value) {
    title.value = String(value ?? '').slice(0, 40);
    scheduleSetting('title', title.value, '网站标题');
  }

  function setFooter(value) {
    footer.value = String(value ?? '').slice(0, 160);
    scheduleSetting('footer', footer.value, '页脚文字');
  }

  let wallpaperRequest = 0;

  function setWallpaperSource(url) {
    const next = url || '';
    const previous = wallpaperSrc.value;
    if (previous === next) return;
    wallpaperSrc.value = next;
    releaseWallpaperUrl(previous);
  }

  function preloadWallpaper(url, timeout = 16000) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const timer = setTimeout(() => reject(new Error('壁纸图片加载超时')), timeout);
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(new Error('壁纸图片加载失败'));
      };
      image.referrerPolicy = 'no-referrer';
      image.src = url;
    });
  }

  /**
   * 优先使用本地副本；没有副本时下载到本地缓存。
   * 跨域下载受限或本地存储不可用时，仍可像以前一样直接加载远程 HTTPS 图片。
   */
  async function prepareWallpaper(next) {
    const cached = await getCachedWallpaperUrl(next).catch(() => '');
    if (cached) {
      try {
        await preloadWallpaper(cached, 6000);
        return cached;
      } catch {
        await removeCachedWallpaper(next.id);
      }
    }
    let localUrl = '';
    try {
      localUrl = await cacheWallpaper(next);
      await preloadWallpaper(localUrl, 6000);
      return localUrl;
    } catch {
      if (localUrl) await removeCachedWallpaper(next.id);
    }
    await preloadWallpaper(next.url);
    return next.url;
  }

  /**
   * 从远程摄影接口获取壁纸并显示。daily=true 时同一天直接复用每日选择；
   * 手动“换一张”始终绕过每日选择，重新向图库请求。
   */
  async function refreshWallpaper({ switchMode = true, daily = false } = {}) {
    if (wallpaperLoading.value) return null;
    const request = (wallpaperRequest += 1);
    wallpaperLoading.value = true;
    wallpaperError.value = '';
    try {
      let next = daily ? await readDailyWallpaper(wallpaperDay()) : null;
      if (request !== wallpaperRequest) return null;
      if (!next) {
        next = await fetchRandomWallpaper(wallpaperId.value);
        if (request !== wallpaperRequest) return null;
      }
      const source = await prepareWallpaper(next);
      if (request !== wallpaperRequest) return null;
      wallpaper.value = next;
      wallpaperId.value = next.id;
      setWallpaperSource(source);
      void rememberDailyWallpaper(next);
      if (switchMode || wallpaperMode.value !== 'random') {
        wallpaperMode.value = 'random';
        scheduleSetting('wallpaper_mode', 'random', '壁纸模式', 60);
      }
      scheduleSetting('wallpaper_current', wallpaperToSetting(next), '当前远程壁纸', 60);
      return next;
    } catch (error) {
      if (request === wallpaperRequest) wallpaperError.value = error?.message || '获取壁纸失败';
      return null;
    } finally {
      if (request === wallpaperRequest) wallpaperLoading.value = false;
    }
  }

  async function setWallpaperMode(nextMode) {
    if (!VALID_WALLPAPER_MODES.includes(nextMode) || nextMode === wallpaperMode.value) return;
    wallpaperMode.value = nextMode;
    scheduleSetting('wallpaper_mode', nextMode, '壁纸模式', 60);
    if (nextMode === 'random' && !wallpaper.value) await refreshWallpaper({ switchMode: false });
  }

  /** 随机换一张，并自动切到随机壁纸模式。 */
  async function randomizeWallpaper() {
    return refreshWallpaper({ switchMode: true });
  }

  function setAutoRandomWallpaper(value) {
    autoRandomWallpaper.value = Boolean(value);
    scheduleSetting('wallpaper_auto_random', autoRandomWallpaper.value ? '1' : '0', '随机壁纸自动更换', 60);
  }

  /** 应用本地壁纸；传入空字符串表示移除本地图片。 */
  function setLocalWallpaper(value) {
    const next = String(value ?? '');
    localWallpaper.value = next;
    if (next) {
      if (wallpaperMode.value !== 'local') {
        wallpaperMode.value = 'local';
        scheduleSetting('wallpaper_mode', 'local', '壁纸模式', 60);
      }
    } else if (wallpaperMode.value === 'local') {
      wallpaperMode.value = 'solid';
      scheduleSetting('wallpaper_mode', 'solid', '壁纸模式', 60);
    }
    scheduleSetting('backgroundImage_model', next, '本地壁纸', 60);
  }

  const setBackgroundImage = setLocalWallpaper;

  function setRadius(value) {
    radius.value = clampNumber(value, UI_RADIUS_MIN, UI_RADIUS_MAX, DEFAULT_RADIUS);
    scheduleSetting('ui_radius', String(radius.value), '界面圆角', 60);
  }

  function setBlur(value) {
    blur.value = clampNumber(value, 0, 44, DEFAULT_BLUR);
    scheduleSetting('ui_blur', String(blur.value), '毛玻璃模糊强度', 60);
  }

  function setGlassOpacity(value) {
    glassOpacity.value = clampNumber(value, 0, 100, DEFAULT_GLASS);
    scheduleSetting('ui_glass', String(glassOpacity.value), '玻璃材质透明度', 60);
  }

  function setSmoothCorners(value) {
    if (!supportsSmoothCorners.value) return;
    smoothCorners.value = Boolean(value);
    scheduleSetting('ui_smooth', smoothCorners.value ? '1' : '0', '平滑圆角', 60);
  }

  function setCornerSmoothness(value) {
    cornerSmoothness.value = clampNumber(value, 0, 100, DEFAULT_SMOOTHNESS);
    scheduleSetting('ui_corner_smoothness', String(cornerSmoothness.value), '平滑圆角曲率', 60);
  }

  function setTextEffect(value) {
    if (!VALID_TEXT_EFFECTS.includes(value)) return;
    textEffect.value = value;
    applyDocument();
    scheduleSetting('text_effect', textEffect.value, '桌面文字效果', 60);
  }

  function setFontStyle(value) {
    if (!VALID_FONT_STYLES.includes(value)) return;
    fontStyle.value = value;
    applyDocument();
    scheduleSetting('desktop_font', fontStyle.value, '桌面字体样式', 60);
  }

  function setClockShowSeconds(value) {
    clockShowSeconds.value = Boolean(value);
    scheduleSetting('clock_seconds', clockShowSeconds.value ? '1' : '0', '时钟显示秒数', 60);
  }

  function resetAppearance() {
    wallpaperRequest += 1;
    wallpaperLoading.value = false;
    mode.value = 'system';
    setAutoAccent(false);
    manualAccent.value = DEFAULT_ACCENT;
    title.value = DEFAULT_TITLE;
    setShowLabels(true);
    footer.value = DEFAULT_FOOTER;
    localWallpaper.value = '';
    wallpaperMode.value = 'solid';
    wallpaperId.value = '';
    wallpaper.value = null;
    wallpaperError.value = '';
    setWallpaperSource('');
    void clearWallpaperCache();
    autoRandomWallpaper.value = true;
    radius.value = DEFAULT_RADIUS;
    blur.value = DEFAULT_BLUR;
    glassOpacity.value = DEFAULT_GLASS;
    smoothCorners.value = true;
    cornerSmoothness.value = DEFAULT_SMOOTHNESS;
    textEffect.value = 'auto';
    fontStyle.value = 'system';
    clockShowSeconds.value = false;
    try {
      localStorage.setItem(LOCAL_MODE_KEY, 'system');
    } catch {
      // 忽略。
    }
    applyDocument();
    scheduleSetting('theme_mode', mode.value, '深浅色模式', 40);
    scheduleSetting('themeColor_model', accent.value, '主题色', 40);
    scheduleSetting('title', title.value, '网站标题', 40);
    scheduleSetting('footer', footer.value, '页脚文字', 40);
    scheduleSetting('backgroundImage_model', '', '本地壁纸', 40);
    scheduleSetting('wallpaper_mode', 'solid', '壁纸模式', 40);
    scheduleSetting('wallpaper_current', '', '当前随机壁纸', 40);
    scheduleSetting('wallpaper_auto_random', '1', '随机壁纸自动更换', 40);
    scheduleSetting('ui_radius', String(DEFAULT_RADIUS), '界面圆角', 40);
    scheduleSetting('ui_blur', String(DEFAULT_BLUR), '毛玻璃模糊强度', 40);
    scheduleSetting('ui_glass', String(DEFAULT_GLASS), '玻璃材质透明度', 40);
    scheduleSetting('ui_smooth', '1', '平滑圆角', 40);
    scheduleSetting('ui_corner_smoothness', String(DEFAULT_SMOOTHNESS), '平滑圆角曲率', 40);
    scheduleSetting('text_effect', 'auto', '桌面文字效果', 40);
    scheduleSetting('desktop_font', 'system', '桌面字体样式', 40);
    scheduleSetting('clock_seconds', '0', '时钟显示秒数', 40);
  }

  return {
    mode,
    accent,
    autoAccent,
    accentFailed,
    setAutoAccent,
    title,
    showLabels,
    setShowLabels,
    footer,
    localWallpaper,
    wallpaperMode,
    wallpaperId,
    wallpaper,
    wallpaperLoading,
    wallpaperError,
    autoRandomWallpaper,
    backgroundImage,
    wallpaperName,
    wallpaperKey,
    iconCardStyle,
    radius,
    blur,
    glassOpacity,
    smoothCorners,
    cornerSmoothness,
    textEffect,
    fontStyle,
    clockShowSeconds,
    supportsSmoothCorners,
    resolvedMode,
    isDark,
    antTheme,
    init,
    flush,
    reloadFromData,
    setMode,
    toggleMode,
    setAccent,
    setTitle,
    setFooter,
    setLocalWallpaper,
    setBackgroundImage,
    setWallpaperMode,
    randomizeWallpaper,
    refreshWallpaper,
    setAutoRandomWallpaper,
    setRadius,
    setBlur,
    setGlassOpacity,
    setSmoothCorners,
    setCornerSmoothness,
    setTextEffect,
    setFontStyle,
    setClockShowSeconds,
    resetAppearance,
  };
});

export default useThemeStore;
