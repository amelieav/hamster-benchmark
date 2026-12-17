const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/mathx.js'), 'utf8'));
const pts = {
  nose: [0, 0.487, 0.83], rump: [0, 0.42, -0.72], top: [0, 0.76, 0.0],
  earL: [-0.13, 0.76, 0.5], earR: [0.13, 0.76, 0.5],
  pawR: [0.185, 0.03, 0.50], pawL: [-0.185, 0.03, 0.50],
  footR: [0.25, 0.02, -0.15], cheekR: [0.21, 0.45, 0.60], cheekL: [-0.21, 0.45, 0.60],
  tail: [0, 0.30, -0.75], backTop: [0, 0.72, -0.2]
};
function proj(eye, target, fovDeg, aspect, p) {
  const view = MX.m4lookAt(eye, target, [0, 1, 0]);
  const proj4 = MX.m4perspective(fovDeg * Math.PI / 180, aspect, 0.05, 60);
  const vp = MX.m4mul(proj4, view);
  const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [cx / cw, cy / cw];
}
const candidates = [
  { dir: [0.60, 0.385, 1.0], target: [0, 0.40, 0.02], dist: 1.56, fov: 30 },
  { dir: [0.42, 0.36, 1.0], target: [0, 0.40, 0.12], dist: 1.62, fov: 30 },
  { dir: [0.35, 0.33, 1.0], target: [0, 0.38, 0.16], dist: 1.55, fov: 30 },
  { dir: [0.30, 0.30, 1.0], target: [0, 0.36, 0.20], dist: 1.45, fov: 32 },
  { dir: [0.45, 0.30, 1.0], target: [0, 0.38, 0.18], dist: 1.40, fov: 34 },
  { dir: [0.25, 0.26, 1.0], target: [0, 0.36, 0.22], dist: 1.35, fov: 34 }
];
for (const c of candidates) {
  const d = MX.vnorm(c.dir);
  const eye = MX.vadd(c.target, MX.vscale(d, c.dist));
  let line = `dir=${c.dir.join(',')} tgt=${c.target.join(',')} d=${c.dist} fov=${c.fov}\n`;
  for (const aspect of [16 / 9, 1.6]) {
    line += '  aspect ' + aspect.toFixed(2) + ': ';
    let minx = 9, maxx = -9, miny = 9, maxy = -9;
    for (const k in pts) {
      const [x, y] = proj(eye, c.target, c.fov, aspect, pts[k]);
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
    }
    line += `x[${minx.toFixed(2)},${maxx.toFixed(2)}] y[${miny.toFixed(2)},${maxy.toFixed(2)}]`;
    if (aspect === 16 / 9) {
      line += '\n    detail: ';
      for (const k in pts) {
        const [x, y] = proj(eye, c.target, c.fov, aspect, pts[k]);
        line += k + '(' + x.toFixed(2) + ',' + y.toFixed(2) + ') ';
      }
    }
    line += '\n';
  }
  console.log(line);
}
