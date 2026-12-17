// Project named 3D points with the app camera (t = 2.0) and report screenshot colours.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { decodePNG } = require('./png.js');
const root = path.join(__dirname, '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'js/mathx.js'), 'utf8'));

const file = process.argv[2];
const img = decodePNG(file);
const W = img.width, H = img.height, ch = img.channels;
function px(x, y) {
  x = Math.max(0, Math.min(W - 1, Math.round(x)));
  y = Math.max(0, Math.min(H - 1, Math.round(y)));
  const o = (y * W + x) * ch;
  return [img.data[o], img.data[o + 1], img.data[o + 2]];
}
const CAM_TARGET = [-0.08, 0.31, 0.08];
const CAM_DIR = MX.vnorm([0.50, 0.28, 1.0]);
const t = 2.0;
const FOV = 30 * Math.PI / 180;
const yaw = 0.075 * MX.wobble(t * 0.062, 1.1);
const vert = 0.028 * MX.wobble(t * 0.087, 2.7);
const dist = 2.16 + 0.035 * MX.wobble(t * 0.053, 4.3);
const eye = MX.vadd(CAM_TARGET, MX.vscale(MX.m3mulv(MX.m3rotY(yaw), CAM_DIR), dist));
eye[1] += vert;
const view = MX.m4lookAt(eye, CAM_TARGET, [0, 1, 0]);
const proj = MX.m4perspective(FOV, W / H, 0.05, 60);
const vp = MX.m4mul(proj, view);
function project(p) {
  const cx = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const cy = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [(cx / cw * 0.5 + 0.5) * W, (0.5 - cy / cw * 0.5) * H];
}
const pts = {
  eyeR: [0.125, 0.566, 0.674],
  eyeR_hi: [0.130, 0.578, 0.688],
  nose: [0.0, 0.487, 0.828],
  noseSide: [0.02, 0.495, 0.80],
  muzzleSide: [0.06, 0.45, 0.76],
  cheekR: [0.16, 0.45, 0.62],
  forehead: [0.0, 0.66, 0.60],
  back: [0.0, 0.72, -0.10],
  backSide: [0.15, 0.68, -0.1],
  haunch: [0.28, 0.33, -0.30],
  throat: [0.0, 0.40, 0.44],
  pawFront: [0.19, 0.05, 0.47],
  footHind: [0.25, 0.03, -0.05],
  earR: [0.128, 0.735, 0.50],
  ground: [0.4, 0.0, 0.6],
  groundNear: [0.0, 0.0, 1.1],
  bg: [0.0, 2.0, -6.0]
};
for (const k in pts) {
  const [x, y] = project(pts[k]);
  const c = px(x, y);
  console.log((k + '').padEnd(12), 'px=(' + x.toFixed(0) + ',' + y.toFixed(0) + ')',
    'rgb=' + c.join(','), '   lum=' + (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]).toFixed(0));
}
