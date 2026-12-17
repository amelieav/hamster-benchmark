// Report bounding boxes / centroids of debug-coloured regions in a screenshot.
const { decodePNG } = require('./png.js');
const file = process.argv[2];
const img = decodePNG(file);
const { width, height, channels, data } = img;

const targets = {
  'red(eye)': [214, 94, 94],
  'green(lid)': [94, 214, 94],
  'magenta(fur)': [214, 94, 214],
  'blue(ground)': [60, 120, 218]
};

function classify(r, g, b) {
  let best = null, bestD = 1e9;
  for (const k in targets) {
    const t = targets[k];
    const d = Math.abs(r - t[0]) + Math.abs(g - t[1]) + Math.abs(b - t[2]);
    if (d < bestD) { bestD = d; best = k; }
  }
  return bestD < 90 ? best : null;
}

const stats = {};
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const o = (y * width + x) * channels;
    const k = classify(data[o], data[o + 1], data[o + 2]);
    if (!k) continue;
    const s = stats[k] || (stats[k] = { n: 0, x0: 1e9, x1: -1, y0: 1e9, y1: -1, sx: 0, sy: 0 });
    s.n++; s.sx += x; s.sy += y;
    if (x < s.x0) s.x0 = x;
    if (x > s.x1) s.x1 = x;
    if (y < s.y0) s.y0 = y;
    if (y > s.y1) s.y1 = y;
  }
}
console.log('image', width, 'x', height);
for (const k in stats) {
  const s = stats[k];
  console.log(k.padEnd(14), 'n=' + String(s.n).padStart(7),
    'bbox=[' + s.x0 + ',' + s.y0 + ' .. ' + s.x1 + ',' + s.y1 + ']',
    'size=' + (s.x1 - s.x0 + 1) + 'x' + (s.y1 - s.y0 + 1),
    'centroid=(' + (s.sx / s.n).toFixed(0) + ',' + (s.sy / s.n).toFixed(0) + ')');
}
