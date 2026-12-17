// Unproject a pixel to find which surface point it corresponds to.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/mathx.js', 'js/sdf.js', 'js/mesh.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const W = 640, H = 400;
const camTarget = [0, 0.4, 0.02];
const camDir = MX.vnorm([0.60, 0.385, 1.0]);
const eye = MX.vadd(camTarget, MX.vscale(camDir, 1.56));
const view = MX.m4lookAt(eye, camTarget, [0, 1, 0]);
const proj = MX.m4perspective(30 * Math.PI / 180, W / H, 0.05, 60);
const vp = MX.m4mul(proj, view);

// invert a 4x4
function invert(m) {
  const inv = new Float64Array(16);
  const a = m;
  inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
  inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
  inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
  inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
  inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
  inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
  inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
  inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
  inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
  inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
  let det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12];
  det = 1.0 / det;
  for (let i = 0; i < 16; i++) inv[i] *= det;
  return inv;
}
const inv = invert(vp);
function unproject(nx, ny) {
  // near and far points
  function tr(z) {
    const x = nx, y = ny;
    const ox = inv[0] * x + inv[4] * y + inv[8] * z + inv[12];
    const oy = inv[1] * x + inv[5] * y + inv[9] * z + inv[13];
    const oz = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
    const ow = inv[3] * x + inv[7] * y + inv[11] * z + inv[15];
    return [ox / ow, oy / ow, oz / ow];
  }
  return [tr(-1), tr(1)];
}
const [near, far] = unproject(2 * 263 / 640 - 1, 1 - 2 * 87 / 400);
const dir = MX.vnorm(MX.vsub(far, near));
console.log('ray origin', near.map(v => v.toFixed(3)).join(','), 'dir', dir.map(v => v.toFixed(3)).join(','));
let hit = null;
for (let t = 0; t < 4; t += 0.002) {
  const p = MX.vadd(near, MX.vscale(dir, t));
  if (HAM.field(p[0], p[1], p[2]) < 0) { hit = p; break; }
}
console.log('first surface hit:', hit ? hit.map(v => v.toFixed(3)).join(',') : 'none');
if (hit) {
  console.log('  distance from camera', MX.vlen(MX.vsub(hit, near)).toFixed(3));
  const info = HAM.attrsAt(hit[0], hit[1], hit[2], 0, 1, 0);
  console.log('  furLen', info.w1[2].toFixed(4), 'skinW', info.w1[3].toFixed(3));
}
