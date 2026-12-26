/**
 * Y-Tab 网格尺寸模型
 *
 * 所有尺寸都由四个基础 token 推导，组件本身不写死宽高：
 *   short = 2 × pad + child
 *   跨 n 格的边长 = n × short + (n − 1) × outer
 *   对应的子项数 = 2 × n − 1
 */
const GRID_LAYOUT_NAMES = Object.freeze({
  '1x1': ['单格', '1 个书签'],
  '1x2': ['竖版', '纵向 3 个'],
  '2x1': ['横版', '横向 3 个'],
  '2x2': ['大格', '九宫格 9 个'],
  '1x3': ['长竖版', '纵向 5 个'],
  '3x1': ['长横版', '横向 5 个'],
  '2x3': ['高大格', '3 × 5 个'],
  '3x2': ['宽大格', '5 × 3 个'],
  '3x3': ['超大格', '25 个书签'],
});

export const GRID_SIZES = Object.freeze(Object.keys(GRID_LAYOUT_NAMES));
export const MAX_GRID_SPAN = 3;

export const GRID_LAYOUTS = Object.freeze(Object.fromEntries(GRID_SIZES.map((size) => {
  const [spanCols, spanRows] = size.split('x').map(Number);
  const [name, hint] = GRID_LAYOUT_NAMES[size];
  return [size, Object.freeze({
    spanCols,
    spanRows,
    cols: spanCols * 2 - 1,
    rows: spanRows * 2 - 1,
    name,
    hint,
  })];
})));

export const GRID_TOKEN_KEYS = Object.freeze(['child', 'pad', 'inner', 'outer']);

export const GRID_TOKEN_SCHEMA = Object.freeze({
  child: Object.freeze({ label: '子项边长', min: 36, max: 88, step: 2 }),
  pad: Object.freeze({ label: '内边距', min: 6, max: 24, step: 1 }),
  inner: Object.freeze({ label: '子项间距', min: 4, max: 16, step: 1 }),
  // 行间距同时容纳卡片下方的名称标签；它必须参与网格度量，不能只写在 CSS 里。
  outer: Object.freeze({ label: '组件间距', min: 24, max: 44, step: 1 }),
});

export const DEFAULT_GRID_TOKENS = Object.freeze({
  child: 60,
  pad: 12,
  inner: 8,
  outer: 24,
});

export const GRID_STORAGE_KEY = 'ytab_grid_tokens';

export function isGridSize(size) {
  return typeof size === 'string' && Object.prototype.hasOwnProperty.call(GRID_LAYOUTS, size);
}

export function getLayout(size) {
  return GRID_LAYOUTS[isGridSize(size) ? size : '1x1'];
}

export function getCapacity(size) {
  const layout = getLayout(size);
  return layout.cols * layout.rows;
}

export function clampGridToken(key, value) {
  const schema = GRID_TOKEN_SCHEMA[key];
  if (!schema) return DEFAULT_GRID_TOKENS[key];
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_GRID_TOKENS[key];
  return Math.min(schema.max, Math.max(schema.min, Math.round(numeric)));
}

export function normalizeGridTokens(input) {
  const source = input && typeof input === 'object' ? input : {};
  return GRID_TOKEN_KEYS.reduce((tokens, key) => {
    tokens[key] = clampGridToken(key, source[key]);
    return tokens;
  }, {});
}

/** 输入 token，返回包含 short / long 的完整度量。 */
export function deriveGridMetrics(input) {
  const tokens = normalizeGridTokens(input);
  const short = 2 * tokens.pad + tokens.child;
  const long = 2 * short + tokens.outer;
  return Object.freeze({ ...tokens, short, long });
}

export function dimensionsForSize(size, metrics) {
  const layout = getLayout(size);
  const width = layout.spanCols * metrics.short + (layout.spanCols - 1) * metrics.outer;
  const height = layout.spanRows * metrics.short + (layout.spanRows - 1) * metrics.outer;
  return { width, height };
}

/** 窄屏临时缩减列数，保留用户保存的桌面尺寸。 */
export function fitFolderSize(size, maxCols) {
  const { spanCols, spanRows } = getLayout(size);
  if (spanCols <= maxCols) return size;
  // 横向文件夹能旋转放下时，保留原有的书签容量。
  if (spanRows <= maxCols) return `${spanRows}x${spanCols}`;
  return `${maxCols}x${spanRows}`;
}

/** 把 token 写成全局 CSS 变量，所有网格组件都只读取这些变量。 */
export function applyGridTokens(input, root) {
  const metrics = deriveGridMetrics(input);
  if (typeof document === 'undefined' && !root) return metrics;
  const target = root || document.documentElement;
  target.style.setProperty('--grid-child', `${metrics.child}px`);
  target.style.setProperty('--grid-pad', `${metrics.pad}px`);
  target.style.setProperty('--grid-inner', `${metrics.inner}px`);
  target.style.setProperty('--grid-outer', `${metrics.outer}px`);
  target.style.setProperty('--grid-short', `${metrics.short}px`);
  target.style.setProperty('--grid-long', `${metrics.long}px`);
  return metrics;
}

/** 没有手动调整过尺寸的组件，随书签数量自动选用合适的形态。 */
export function computeAutoSize(count) {
  const total = Math.max(0, Number(count) || 0);
  if (total <= 1) return '1x1';
  if (total <= 3) return '2x1';
  if (total <= 9) return '2x2';
  if (total <= 15) return '3x2';
  return '3x3';
}

/**
 * 将一个分组的书签装入固定容量的子项。
 * 超出容量时保留「查看全部」入口；还有空位时只补一个「添加」入口。
 * 返回的描述可直接用于渲染任意支持尺寸中的等大方格子。
 */
export function buildWidgetSlots(bookmarks, size) {
  const layout = getLayout(size);
  const capacity = layout.cols * layout.rows;
  const list = Array.isArray(bookmarks) ? bookmarks : [];
  const slots = [];

  if (list.length > capacity) {
    const shown = Math.max(0, capacity - 1);
    for (let index = 0; index < shown; index += 1) {
      slots.push({ kind: 'bookmark', bookmark: list[index], key: `b-${list[index].id}` });
    }
    // 折叠入口始终保留三层真实图标，按由后到前的顺序排成一组堆叠卡片。
    // 优先选未直接展示的书签；隐藏项不足三张时，用已展示的图标补位，
    // 并尽量不重复。极端情况下整个文件夹只有两张书签（+2），则循环复用，
    // 保证堆叠仍是三层而不是只剩两层。
    const previews = list.slice(shown, shown + 3);
    for (let index = 0; previews.length < 3 && index < list.length; index += 1) {
      if (!previews.includes(list[index])) previews.push(list[index]);
    }
    for (let index = 0; previews.length < 3 && list.length; index += 1) {
      previews.push(list[index % list.length]);
    }
    slots.push({
      kind: 'more',
      count: list.length - shown,
      previews,
      key: 'more',
    });
  } else {
    list.forEach((bookmark) => {
      slots.push({ kind: 'bookmark', bookmark, key: `b-${bookmark.id}` });
    });
    if (list.length < capacity) slots.push({ kind: 'add', key: 'add' });
  }

  return slots.slice(0, capacity).map((slot, index) => ({ ...slot, index }));
}
