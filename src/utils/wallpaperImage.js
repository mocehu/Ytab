const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_EDGE = 2560;
const KEEP_ORIGINAL_BYTES = 700 * 1024;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败，请重新选择'));
    reader.readAsDataURL(file);
  });
}

function decodeImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const cleanup = () => URL.revokeObjectURL(url);
    image.onload = () => {
      cleanup();
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error('这张图片没有可用的画面，请换一张试试'));
        return;
      }
      resolve(image);
    };
    image.onerror = () => {
      cleanup();
      reject(new Error('无法读取这张图片，请换成 JPG、PNG、WebP、GIF 或 AVIF'));
    };
    image.src = url;
  });
}

/**
 * 把上传的壁纸缩到适合桌面的大小，并尽量转成体积更小的 WebP。
 * 图片只在当前浏览器里用 Canvas 处理，不会上传到任何服务器。
 */
export async function optimizeWallpaperImage(file) {
  if (!file) throw new Error('请选择图片文件');
  if (!String(file.type || '').startsWith('image/')) throw new Error('请选择图片文件');
  if (file.type === 'image/svg+xml') throw new Error('请选择位图壁纸，SVG 可作为书签自定义图标');
  if (file.size > MAX_FILE_BYTES) throw new Error('壁纸原文件不能超过 25 MB，请先缩小图片');
  if (file.type === 'image/gif' && file.size > 4 * 1024 * 1024) {
    throw new Error('GIF 壁纸不能超过 4 MB，请换成其他格式');
  }

  const image = await decodeImage(file);
  const width = image.naturalWidth;
  const height = image.naturalHeight;

  // 小图直接保留原格式；GIF 也走这条路，避免把动图压成静态首帧。
  if (
    file.size <= KEEP_ORIGINAL_BYTES &&
    width <= MAX_EDGE &&
    height <= MAX_EDGE
  ) {
    return readAsDataUrl(file);
  }

  const scale = Math.min(1, MAX_EDGE / width, MAX_EDGE / height);
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('当前浏览器无法处理这张图片，请换一张试试');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, targetWidth, targetHeight);

  let optimized = canvas.toDataURL('image/webp', 0.86);
  if (!optimized.startsWith('data:image/webp')) optimized = canvas.toDataURL('image/jpeg', 0.88);
  if (!optimized || optimized === 'data:,') throw new Error('这张图片无法转换，请换一张试试');
  return optimized;
}

