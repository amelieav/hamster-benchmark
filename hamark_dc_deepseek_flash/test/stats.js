// Luminance histogram / clipping statistics for a screenshot.
const { decodePNG } = require('./png.js');
const img = decodePNG(process.argv[2]);
const { width, height, channels, data } = img;
const hist = new Array(16).fill(0);
let n = 0, clipped = 0, dark = 0, sum = 0;
let sr = 0, sg = 0, sb = 0;
for (let i = 0; i < width * height; i++) {
  const o = i * channels;
  const r = data[o], g = data[o + 1], b = data[o + 2];
  sr += r; sg += g; sb += b;
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  sum += l; n++;
  if (l > 250) clipped++;
  if (l < 12) dark++;
  hist[Math.min(15, Math.floor(l / 16))]++;
}
const pct = v => (100 * v / n).toFixed(1) + '%';
console.log('mean RGB', (sr / n).toFixed(1), (sg / n).toFixed(1), (sb / n).toFixed(1), 'meanLum', (sum / n).toFixed(1));
console.log('clipped', pct(clipped), 'crushed', pct(dark));
console.log('hist', hist.map((h, i) => i + ':' + pct(h)).join(' '));
