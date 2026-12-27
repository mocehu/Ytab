<template>
  <span
    ref="root"
    class="bookmark-glyph"
    :class="[
      `glyph-mode-${mode}`,
      {
        'glyph-has-image': src && !failed,
        'glyph-is-fill': fill,
      },
    ]"
    :style="glyphStyle"
    aria-hidden="true"
  >
    <img
      v-if="src && !failed"
      :src="src"
      alt=""
      draggable="false"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="handleError"
    />
    <span v-else-if="mode !== 'favicon' || failed || nearby || !bookmark?.url" class="bookmark-glyph-letter" :class="`glyph-count-${glyphChars.length}`">
      <span v-for="(char, index) in glyphChars" :key="`${char}-${index}`" class="glyph-char">{{ char }}</span>
    </span>
  </span>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { acquireSiteIcon, forgetSiteIcon, siteIconHint } from '@/utils/favicon';
import { observeIcon } from '@/utils/iconPool';
import { normalizeIconMode, normalizeIconSource, normalizeIconText, normalizeLocalIcon } from '@/utils/link';

const props = defineProps({
  bookmark: { type: Object, default: () => ({}) },
  size: { type: Number, default: 32 },
  // 扩展的本地图标只走浏览器缓存，失败时直接显示文字。
  localFavicon: { type: String, default: '' },
  /** 在编辑器中预览尚未保存的自定义图标时传入。 */
  previewSrc: { type: String, default: '' },
  /** 作为卡片封面时铺满父容器，由父容器负责圆角裁切。 */
  fill: { type: Boolean, default: false },
});

const failed = ref(false);
const remote = ref('');
const root = ref(null);
const nearby = ref(false);

const mode = computed(() => props.localFavicon ? 'favicon' : normalizeIconMode(props.bookmark?.icon_mode, props.bookmark?.icon));
const iconSource = computed(() => normalizeIconSource(props.bookmark?.icon_source));
const localSrc = computed(() => normalizeLocalIcon(props.previewSrc || props.bookmark?.icon));
const src = computed(() => {
  if (props.localFavicon) return props.localFavicon;
  if (mode.value === 'custom') return localSrc.value;
  if (mode.value === 'favicon') return remote.value;
  return '';
});

function handleError() {
  if (mode.value === 'favicon' && remote.value) {
    // 网站图标已加载后失效（例如网站重启）：保留 favicon 状态，退回文字。
    forgetSiteIcon(props.bookmark?.url, props.bookmark?.site_icon, iconSource.value);
    failed.value = true;
    return;
  }
  failed.value = true;
}

// 模式切换或换网址时一并释放旧图。屏幕外只保留观察器，不挂载图片或占位字形。
watch(
  [root, mode, iconSource, localSrc, () => props.localFavicon, () => props.bookmark?.url,
    () => props.bookmark?.site_icon,
    () => siteIconHint(props.bookmark?.url, props.bookmark?.site_icon)],
  ([element, nextMode, , local, localFavicon, url], _, onCleanup) => {
    failed.value = false;
    if (!element || local || localFavicon || nextMode !== 'favicon' || !url) return;
    let handle;
    let timer;
    const start = async () => {
      const current = acquireSiteIcon(url, props.bookmark?.site_icon, iconSource.value);
      handle = current;
      const resolved = await current.ready;
      if (current !== handle) return;
      remote.value = resolved;
      failed.value = !resolved;
    };
    const release = () => {
      clearTimeout(timer);
      handle?.release();
      handle = null;
      remote.value = '';
      nearby.value = false;
      failed.value = false;
    };
    const stop = observeIcon(element, visible => {
      if (!visible) return release();
      if (nearby.value) return;
      nearby.value = true;
      if (props.bookmark?.id) void start();
      else timer = setTimeout(start, 300);
    });
    onCleanup(() => {
      stop();
      release();
    });
  },
);

const glyphChars = computed(() => {
  const custom = normalizeIconText(props.bookmark?.icon_text);
  if (custom) return Array.from(custom);
  const name = String(props.bookmark?.name || props.bookmark?.url || '?').trim();
  return Array.from((Array.from(name)[0] || '?').toUpperCase());
});

function hashString(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

const glyphStyle = computed(() => {
  if (mode.value === 'favicon' && props.bookmark?.url && !nearby.value && !failed.value) {
    return { '--glyph-size': `${props.size}px` };
  }
  const seed = hashString(String(props.bookmark?.name || props.bookmark?.url || 'y'));
  const count = glyphChars.value.length;
  const ratio = count === 1 ? 0.46 : count === 2 ? 0.36 : 0.34;
  return {
    '--glyph-size': `${props.size}px`,
    '--glyph-font': `${props.size * ratio}px`,
    '--glyph-hue': (seed * 47) % 360,
  };
});
</script>

<style scoped>
.bookmark-glyph {
  --glyph-size: 32px;
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--glyph-size);
  height: var(--glyph-size);
  overflow: hidden;
  border-radius: clamp(0px, calc(var(--glyph-size) * 0.3 + var(--radius-child-delta) * 0.54), 50%);
  corner-shape: var(--ui-corner-shape);
  color: hsl(var(--glyph-hue) 62% 38%);
  background: hsl(var(--glyph-hue) 76% 62% / 0.17);
  font-size: var(--glyph-font);
  font-weight: 700;
  line-height: 1;
  user-select: none;
}

:global(html.dark .bookmark-glyph) {
  color: hsl(var(--glyph-hue) 76% 78%);
  background: hsl(var(--glyph-hue) 62% 54% / 0.22);
}

.glyph-mode-custom.glyph-has-image {
  background: transparent;
  box-shadow: none;
}

.bookmark-glyph-letter {
  display: grid;
  grid-auto-flow: column;
  place-items: center;
  justify-content: center;
  align-content: center;
  max-width: 100%;
  max-height: 100%;
  column-gap: 0.025em;
  font-size: var(--glyph-font);
  line-height: 1.08;
  letter-spacing: 0;
}

.glyph-char {
  display: block;
}

/* 三个字按「上二下一」居中，四个字用 2×2，保持每个字都有足够的字形空间。 */
.bookmark-glyph-letter.glyph-count-3,
.bookmark-glyph-letter.glyph-count-4 {
  grid-auto-flow: row;
  grid-template-columns: repeat(2, auto);
  column-gap: 0.04em;
  row-gap: 0;
}

.bookmark-glyph-letter.glyph-count-3 .glyph-char:last-child {
  grid-column: 1 / -1;
  justify-self: center;
}

/* Favicons often ship dark marks on a transparent tile. Keep them legible on dark cards too. */
.glyph-mode-favicon.glyph-has-image {
  background: #ffffff;
  box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.06);
}

:global(html.dark .bookmark-glyph.glyph-mode-favicon.glyph-has-image) {
  background: #ffffff;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14);
}

.bookmark-glyph img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  border-radius: 0;
  /* 只由外层容器裁切一次，避免父子双重圆角在连续曲率下产生抗锯齿白缝。 */
  corner-shape: round;
}

/* 卡片封面：图标就是卡片本身，不再在图标外保留一圈内边距或衬底。 */
.bookmark-glyph.glyph-is-fill {
  container-type: size;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  corner-shape: inherit;
}

/* 文字图标与图片图标一样铺满卡片。逐字排版随容器尺寸缩放，一至四字都不会裁切。 */
@supports (font-size: 1cqw) {
  .bookmark-glyph.glyph-is-fill .bookmark-glyph-letter {
    font-size: 46cqw;
  }

  .bookmark-glyph.glyph-is-fill .bookmark-glyph-letter.glyph-count-2 {
    font-size: 36cqw;
  }

  .bookmark-glyph.glyph-is-fill .bookmark-glyph-letter.glyph-count-3,
  .bookmark-glyph.glyph-is-fill .bookmark-glyph-letter.glyph-count-4 {
    font-size: 34cqw;
  }
}

.bookmark-glyph.glyph-is-fill.glyph-mode-text {
  color: hsl(var(--glyph-hue) 62% 31%);
  background:
    radial-gradient(110% 85% at 18% 8%, hsl(var(--glyph-hue) 95% 91% / 0.38), transparent 62%),
    linear-gradient(145deg, hsl(var(--glyph-hue) 80% 68% / 0.3), hsl(calc(var(--glyph-hue) + 20) 74% 56% / 0.2));
  box-shadow:
    inset 0 0 0 1px hsl(var(--glyph-hue) 62% 46% / 0.1),
    inset 0 1px 0 rgba(255, 255, 255, 0.32);
  text-shadow: 0 1px 0 hsl(var(--glyph-hue) 95% 96% / 0.22);
}

:global(html.dark .bookmark-glyph.glyph-is-fill.glyph-mode-text) {
  color: hsl(var(--glyph-hue) 86% 82%);
  background:
    radial-gradient(110% 85% at 18% 8%, hsl(var(--glyph-hue) 92% 82% / 0.22), transparent 62%),
    linear-gradient(145deg, hsl(var(--glyph-hue) 68% 60% / 0.28), hsl(calc(var(--glyph-hue) + 20) 66% 48% / 0.18));
  box-shadow:
    inset 0 0 0 1px hsl(var(--glyph-hue) 85% 80% / 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.12);
  text-shadow: 0 1px 8px hsl(var(--glyph-hue) 58% 18% / 0.24);
}

.bookmark-glyph.glyph-is-fill.glyph-mode-favicon.glyph-has-image {
  background: transparent;
  box-shadow: none;
}

:global(html.dark .bookmark-glyph.glyph-is-fill.glyph-mode-favicon.glyph-has-image) {
  background: transparent;
  box-shadow: none;
}
</style>
