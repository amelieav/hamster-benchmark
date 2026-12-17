// Print a coarse classification map of a screenshot to "see" the composition.
const path = require('path');
const { decodePNG } = require('./png.js');

const file = process.argv[2];
const cols = parseInt(process.argv[3] || '88', 10);
const rows = parseInt(process.argv[4] || '44', 10);
const img = decodePNG(file);
const { width, height, channels, data } = img;

function cell(x0, x1, y0, y1) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * width + x) * channels;
    r += data[o]; g += data[o + 1]; b += data[o + 2]; n++;
  }
  return [r / n, g / n, b / n];
}

function classify(r, g, b) {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const sat = mx > 0 ? (mx - mn) / mx : 0;
  const warm = r - b;
  if (lum < 45) return 'D';
  if (lum < 80) return 'd';
  if (r > 100 && b > 80 && g < r * 0.62 && g < b * 0.75) return 'M';   // magenta
  if (b > 90 && b > r * 1.5 && b > g * 1.2) return 'B';                // blue
  if (sat < 0.045) return lum > 195 ? 'W' : (lum > 150 ? 'n' : ' ');
  if (warm > 55 && g - b > 22) return 'G';   // strong golden
  if (warm > 34) return lum > 170 ? 'w' : 'g';  // warm mid / light
  return '.';
}

let out = '';
for (let r = 0; r < rows; r++) {
  let line = '';
  for (let c = 0; c < cols; c++) {
    const x0 = Math.floor(c * width / cols), x1 = Math.max(x0 + 1, Math.floor((c + 1) * width / cols));
    const y0 = Math.floor(r * height / rows), y1 = Math.max(y0 + 1, Math.floor((r + 1) * height / rows));
    const [R, G, B] = cell(x0, x1, y0, y1);
    line += classify(R, G, B);
  }
  out += line + '\n';
}
console.log(out);
console.log('legend: G=strong golden  g=warm mid  w=warm light  W=white  n=neutral light  .=faint  D/d=dark');
