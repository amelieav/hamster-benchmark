// Print an ASCII mask of pixels close to a target colour.
// usage: node test/mask.js shot.png R G B [cols] [rows]
const { decodePNG } = require('./png.js');
const file = process.argv[2];
const tr = +process.argv[3], tg = +process.argv[4], tb = +process.argv[5];
const cols = parseInt(process.argv[6] || '80', 10);
const rows = parseInt(process.argv[7] || '40', 10);
const img = decodePNG(file);
const { width, height, channels, data } = img;
let out = '';
for (let r = 0; r < rows; r++) {
  let line = '';
  for (let c = 0; c < cols; c++) {
    const x0 = Math.floor(c * width / cols), x1 = Math.max(x0 + 1, Math.floor((c + 1) * width / cols));
    const y0 = Math.floor(r * height / rows), y1 = Math.max(y0 + 1, Math.floor((r + 1) * height / rows));
    let hit = 0, tot = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const o = (y * width + x) * channels;
      const d = Math.abs(data[o] - tr) + Math.abs(data[o + 1] - tg) + Math.abs(data[o + 2] - tb);
      tot++;
      if (d < 90) hit++;
    }
    const f = hit / tot;
    line += f > 0.75 ? '#' : f > 0.4 ? '+' : f > 0.1 ? '.' : ' ';
  }
  out += line + '\n';
}
console.log(out);
