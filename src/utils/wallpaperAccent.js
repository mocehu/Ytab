export async function sampleWallpaper(url) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, 40, 40);
  const pixels = context.getImageData(0, 0, 40, 40).data;
  const palette = new Map();
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] < 128) continue;
    const channels = [pixels[offset], pixels[offset + 1], pixels[offset + 2]];
    const key = channels.map((channel) => channel >> 5).join('');
    const bucket = palette.get(key) || { count: 0, score: 0, sums: [0, 0, 0] };
    bucket.count++;
    bucket.score += 12 + Math.max(...channels) - Math.min(...channels);
    channels.forEach((channel, index) => { bucket.sums[index] += channel; });
    palette.set(key, bucket);
  }
  const [dominant] = [...palette.values()].sort((left, right) => right.score - left.score);
  if (!dominant) throw new Error('壁纸无可用颜色');
  const rgb = dominant.sums.map((sum) => sum / dominant.count);
  const brightness = 0.21 * rgb[0] + 0.72 * rgb[1] + 0.07 * rgb[2];
  const scale = Math.min(1, 102 / Math.max(1, brightness));
  const lift = Math.max(0, 64 - brightness);
  return '#' + rgb.map((value) => Math.round(Math.min(255, value * scale + lift)).toString(16).padStart(2, '0')).join('');
}
