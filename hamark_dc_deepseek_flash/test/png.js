// Minimal PNG decoder + image inspection helpers (no dependencies).
const fs = require('fs');
const zlib = require('zlib');

function decodePNG(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a png');
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (bitDepth !== 8) throw new Error('only 8-bit supported');
      if (data[12] !== 0) throw new Error('interlaced unsupported');
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 0;
  if (!channels) throw new Error('unsupported color type ' + colorType);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const line = raw.subarray(rp, rp + stride);
    rp += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = (prev && x >= channels) ? prev[x - channels] : 0;
      let v = line[x];
      switch (filter) {
        case 0: break;
        case 1: v = v + a; break;
        case 2: v = v + b; break;
        case 3: v = v + ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          v = v + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c));
          break;
        }
        default: throw new Error('bad filter ' + filter);
      }
      cur[x] = v & 0xff;
    }
  }
  return { width, height, channels, data: out };
}

function inspect(file, cols, rows) {
  const img = decodePNG(file);
  const { width, height, channels, data } = img;
  const lum = (x, y) => {
    const o = (y * width + x) * channels;
    return 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
  };
  const rgb = (x, y) => {
    const o = (y * width + x) * channels;
    return [data[o], data[o + 1], data[o + 2]];
  };
  let sum = [0, 0, 0], mn = 255, mx = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = rgb(x, y);
    sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2];
    const l = lum(x, y);
    if (l < mn) mn = l; if (l > mx) mx = l;
  }
  const n = width * height;
  const avg = sum.map(v => Math.round(v / n));
  console.log(`image ${width}x${height} ch=${channels} avgRGB=${avg.join(',')} minLum=${mn.toFixed(1)} maxLum=${mx.toFixed(1)}`);

  cols = cols || 64; rows = rows || 32;
  const chars = ' .:-=+*#%@';
  let out = '';
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * width / cols), x1 = Math.floor((c + 1) * width / cols);
      const y0 = Math.floor(r * height / rows), y1 = Math.floor((r + 1) * height / rows);
      let s = 0, cnt = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += lum(x, y); cnt++; }
      const v = s / cnt / 255;
      line += chars[Math.min(chars.length - 1, Math.max(0, Math.round(v * (chars.length - 1))))];
    }
    out += line + '\n';
  }
  console.log(out);
  return img;
}

module.exports = { decodePNG, inspect };

if (require.main === module) {
  const file = process.argv[2];
  const cols = parseInt(process.argv[3] || '72', 10);
  const rows = parseInt(process.argv[4] || '36', 10);
  inspect(file, cols, rows);
}
