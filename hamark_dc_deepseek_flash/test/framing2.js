const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/mathx.js'), 'utf8'));
const pts = [
  [0, 0.487, 0.83], [0, 0.42, -0.72], [0, 0.76, 0.0], [-0.13, 0.76, 0.5], [0.13, 0.76, 0.5],
  [0.185, 0.03, 0.50], [-0.185, 0.03, 0.50], [0.25, 0.02, -0.15], [0.21, 0.45, 0.60], [-0.21, 0.45, 0.60],
  [0, 0.30, -0.75], [0, 0.72, -0.2], [0.185, 0.03, 0.50], [-0.185, 0.03, 0.50]
];
function extents(eye, target, fovDeg, aspect) {
  const view = MX.m4lookAt(eye, target, [0, 1, 0]);
  const proj4 = MX.m4perspective(fovDeg * Math.PI / 180, aspect, 0.05, 60);
  const vp = MX.m4mul(proj4, view);
  let minx = 9, maxx = -9, miny = 9, maxy = -9;
  for (const p of pts) {
    const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    const x = cx / cw, y = cy / cw;
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  }
  return { minx, maxx, miny, maxy };
}
let best = null;
for (const dx of [0.30, 0.38, 0.46, 0.55]) {
  for (const dy of [0.26, 0.32, 0.40]) {
    for (const ty of [0.30, 0.34, 0.38]) {
      for (const tz of [0.06, 0.14, 0.22]) {
        for (const fov of [26, 30, 34]) {
          const dir = MX.vnorm([dx, dy, 1.0]);
          const target = [0, ty, tz];
          // binary search for the smallest distance that fits at aspect 16:9 (|y|<0.80, |x|<0.85)
          let lo = 1.0, hi = 4.0, bestDist = -1;
          for (let it = 0; it < 24; it++) {
            const mid = (lo + hi) / 2;
            const eye = MX.vadd(target, MX.vscale(dir, mid));
            const e = extents(eye, target, fov, 16 / 9);
            const okY = e.miny > -0.80 && e.maxy < 0.82;
            const okX = e.minx > -0.86 && e.maxx < 0.86;
            if (okY && okX) { bestDist = mid; hi = mid; } else lo = mid;
          }
          if (bestDist < 0) continue;
          const eye = MX.vadd(target, MX.vscale(dir, bestDist));
          const e169 = extents(eye, target, fov, 16 / 9);
          const e160 = extents(eye, target, fov, 1.6);
          const fit169 = (e169.maxy - e169.miny) / 1.62 + (e169.maxx - e169.minx) / 1.72;
          if (e160.minx < -1.02 || e160.maxx > 1.02) continue;
          if (!best || fit169 > best.fit) {
            best = { fit: fit169, dx, dy, ty, tz, fov, dist: bestDist, e169, e160, eye };
          }
        }
      }
    }
  }
}
console.log(JSON.stringify(best, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v, 1));
