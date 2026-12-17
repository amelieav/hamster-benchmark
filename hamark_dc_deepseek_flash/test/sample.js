const { decodePNG } = require('./png.js');
const file = process.argv[2];
const img = decodePNG(file);
const { width, height, channels, data } = img;
const cols = parseInt(process.argv[3] || '12', 10);
const rows = parseInt(process.argv[4] || '8', 10);
const px = (x, y) => {
  const o = (y * width + x) * channels;
  return [data[o], data[o + 1], data[o + 2]];
};
for (let r = 0; r < rows; r++) {
  let line = '';
  for (let c = 0; c < cols; c++) {
    const x = Math.min(width - 1, Math.floor((c + 0.5) * width / cols));
    const y = Math.min(height - 1, Math.floor((r + 0.5) * height / rows));
    const p = px(x, y);
    line += p.map(v => v.toString(16).padStart(2, '0')).join('') + ' ';
  }
  console.log(line);
}
