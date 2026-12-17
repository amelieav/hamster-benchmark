const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/mathx.js'), 'utf8'));
const W = 640, H = 400;
const camTarget = [0, 0.4, 0.02];
const camDir = MX.vnorm([0.60, 0.385, 1.0]);
const dist = 1.56;
const eye = MX.vadd(camTarget, MX.vscale(camDir, dist));
const view = MX.m4lookAt(eye, camTarget, [0, 1, 0]);
const proj = MX.m4perspective(30 * Math.PI / 180, W / H, 0.05, 60);
const vp = MX.m4mul(proj, view);
function project(p) {
  const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  const nx = cx / cw, ny = cy / cw;
  return { ndc: [nx, ny], px: [(nx * 0.5 + 0.5) * W, (0.5 - ny * 0.5) * H], w: cw };
}
const pts = {
  eyeR: [0.125, 0.566, 0.674], eyeL: [-0.125, 0.566, 0.674],
  eyeR_top: [0.125, 0.566 + 0.036, 0.674],
  head: [0, 0.52, 0.55], nose: [0, 0.487, 0.83], rump: [0, 0.45, -0.7],
  earR: [0.128, 0.688, 0.5], chest: [0, 0.43, 0.12], origin: [0, 0, 0],
  pawR: [0.185, 0.048, 0.435], haunch: [0.222, 0.285, -0.318]
};
for (const k in pts) {
  const r = project(pts[k]);
  console.log(k.padEnd(10), 'px=(' + r.px[0].toFixed(0) + ',' + r.px[1].toFixed(0) + ')', 'ndc=(' + r.ndc.map(v => v.toFixed(3)).join(',') + ')');
}
console.log('target px=(263,87) -> ndc', [2 * 263 / 640 - 1, 1 - 2 * 87 / 400].map(v => v.toFixed(3)).join(','));
// what if the eye radius were 0.077?
const eyeTop2 = project([0.125, 0.566 + 0.077, 0.674]);
console.log('eyeR with r=0.077 ->', eyeTop2.px.map(v => v.toFixed(0)).join(','));
