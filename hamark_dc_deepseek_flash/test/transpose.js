const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/mathx.js'), 'utf8'));
const W = 640, H = 400;
const camTarget = [0, 0.4, 0.02];
const camDir = MX.vnorm([0.60, 0.385, 1.0]);
const eye = MX.vadd(camTarget, MX.vscale(camDir, 1.56));
const view = MX.m4lookAt(eye, camTarget, [0, 1, 0]);
const proj = MX.m4perspective(30 * Math.PI / 180, W / H, 0.05, 60);
const vp = MX.m4mul(proj, view);

function transpose(m) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = m[r * 4 + c];
  return o;
}
function project(m, p) {
  const cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (Math.abs(cw) < 1e-9) return [NaN, NaN];
  return [(cx / cw * 0.5 + 0.5) * W, (0.5 - cy / cw * 0.5) * H];
}
const L = MX.vnorm([-0.44, 0.76, 0.60]);
const sc = [0, 0.28, -0.06];
const shadowMat = MX.m4mul(MX.m4ortho(-1.3, 1.3, -1.3, 1.3, 0.6,6.2), MX.m4lookAt(MX.vadd(sc, MX.vscale(L, 3)), sc, [0,1,0]));

const mats = { vp, vpT: transpose(vp), proj, projT: transpose(proj), view, viewT: transpose(view), shadowMat, shadowT: transpose(shadowMat) };
const pts = { origin: [0,0,0], target: [0,0.4,0.02] };
for (const mk in mats) {
  let line = mk.padEnd(10);
  for (const pk in pts) {
    const r = project(mats[mk], pts[pk]);
    line += pk + '=' + r.map(v => isNaN(v) ? 'NaN' : v.toFixed(0)).join(',') + '  ';
  }
  console.log(line);
}
console.log('observed: origin=(631,326) target=(625,18)');
