'use strict';
// Anatomy of a Syrian (golden) hamster, in centimetres.
// Frame: x = forward (towards the nose), y = up, z = the hamster's right side.
// The skin is described as a signed distance field; fur is grown on top of it later.
(function (HM) {
const { clamp, mix, smoothstep, v3 } = HM;

function sdEll(x, y, z, a, b, c) {
  const px = x / a, py = y / b, pz = z / c;
  const k0 = Math.sqrt(px * px + py * py + pz * pz);
  const qx = px / a, qy = py / b, qz = pz / c;
  const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
  return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1;
}
function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function smax(a, b, k) { return -smin(-a, -b, k); }
// ellipsoid pitched around z (positive pitch lifts its front)
function ellP(x, y, z, cx, cy, cz, a, b, c, pitch) {
  const dx = x - cx, dy = y - cy, cs = Math.cos(pitch), sn = Math.sin(pitch);
  return sdEll(cs * dx + sn * dy, -sn * dx + cs * dy, z - cz, a, b, c);
}
// tapered capsule from A (radius r1) to B (radius r2)
function capT(x, y, z, A, B, r1, r2) {
  const px = x - A[0], py = y - A[1], pz = z - A[2];
  const bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}
function segDist(p, A, B) {
  const ab = v3.sub(B, A), ap = v3.sub(p, A);
  const h = clamp(v3.dot(ap, ab) / v3.dot(ab, ab), 0, 1);
  return v3.len(v3.sub(ap, v3.mul(ab, h)));
}

const S = HM.shape = { sdEll, smin, smax, capT };
const P = S.P = {
  headC: [3.95, 3.78, 0],
  neck: [1.8, 3.3, 0],
  eyeR: 0.41,
};

// ---------------------------------------------------------------- body skin
S.base = function (x, y, z) {
  const az = Math.abs(z);
  let d = sdEll(x + 1.95, y - 3.0, z, 3.15, 2.95, 3.1);                       // rump / hips
  d = smin(d, sdEll(x - 0.5, y - 2.9, z, 3.0, 2.6, 2.8), 1.5);               // torso
  d = smin(d, ellP(x, y, z, 2.35, 2.45, 0, 1.9, 2.05, 2.25, -0.15), 1.0);    // chest & shoulders
  d = smin(d, sdEll(x + 2.0, y - 1.9, az - 1.75, 2.35, 1.75, 1.5), 1.0);     // haunches
  d = smin(d, ellP(x, y, z, P.headC[0], P.headC[1], 0, 2.15, 1.82, 1.82, -0.14), 1.2); // cranium
  d = smin(d, sdEll(x - 3.6, y - 3.05, az - 1.3, 1.6, 1.32, 1.15), 0.8);    // cheek pouches
  d = smin(d, ellP(x, y, z, 5.3, 3.32, 0, 1.02, 0.92, 0.98, -0.2), 0.75);   // muzzle
  d = smin(d, ellP(x, y, z, 4.75, 2.82, 0, 1.0, 0.6, 0.82, 0.05), 0.6);     // lower jaw
  d = smin(d, sdEll(x - 6.12, y - 3.24, z, 0.27, 0.25, 0.31), 0.28);        // rhinarium
  d = smin(d, sdEll(x + 0.7, y - 1.0, z, 3.7, 1.0, 2.45), 0.9);              // belly spread on the floor
  d = smin(d, sdEll(x - 3.0, y - 1.5, z, 1.3, 1.25, 1.5), 0.9);             // fore-chest between the front legs
  d = smax(d, 0.32 - y, 0.6);                                                // resting on the floor
  return d;
};

function marchOut(f, o, d) {
  let t0 = 0, t1 = 0.04;
  while (f(o[0] + d[0] * t1, o[1] + d[1] * t1, o[2] + d[2] * t1) < 0 && t1 < 20) { t0 = t1; t1 += 0.04; }
  for (let i = 0; i < 30; i++) {
    const tm = (t0 + t1) / 2;
    if (f(o[0] + d[0] * tm, o[1] + d[1] * tm, o[2] + d[2] * tm) < 0) t0 = tm; else t1 = tm;
  }
  const t = (t0 + t1) / 2;
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}
S.marchOut = marchOut;

S.gradient = function (f, p, e = 0.004) {
  const [x, y, z] = p;
  return v3.norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
};

S.init = function () {
  P.noseTip = marchOut(S.base, [5.8, 3.24, 0], [1, 0, 0]);
  const eDir = v3.norm([0.37, 0.40, 0.84]);
  const eSurf = marchOut(S.base, P.headC, eDir);
  P.eyeDir = eDir;
  P.eyeC = v3.madd(eSurf, eDir, -0.17);
  const earDir = v3.norm([-0.52, 0.78, 0.40]);
  const earSurf = marchOut(S.base, P.headC, earDir);
  P.earC = v3.madd(earSurf, earDir, -0.08);
  P.padDir = v3.norm([0.32, -0.1, 1]);
  P.padC = marchOut(S.base, [5.3, 3.3, 0], P.padDir);
  P.shoulder = [2.3, 1.7, 0.95];
  P.wristRest = [3.62, 0.3, 0.78];
};

S.sdf = function (x, y, z) {
  let d = S.base(x, y, z);
  const e = P.eyeC, az = Math.abs(z);
  const dx = x - e[0], dy = y - e[1], dz = az - e[2];
  const de = Math.sqrt(dx * dx + dy * dy + dz * dz) - (P.eyeR + 0.035);
  d = smax(d, -de, 0.12);
  return d;
};

S.normal = (p) => S.gradient(S.sdf, p);

// Deformation weights: head (rigid with skull), breathing (flanks/belly), nose (twitch)
S.weights = function (p) {
  const headW = smoothstep(1.5, 3.3, p[0] + 0.12 * (p[1] - 3.0));
  const bx = (p[0] + 0.4) / 3.3, by = (p[1] - 2.5) / 2.7;
  const breathW = Math.exp(-(bx * bx + by * by)) * (1 - headW);
  const nt = P.noseTip;
  const dn2 = (p[0] - nt[0]) ** 2 + (p[1] - nt[1]) ** 2 + p[2] * p[2];
  const noseW = Math.exp(-dn2 / (0.6 * 0.6));
  return [headW, breathW, noseW];
};

// Fur description for a skin point (rest pose)
S.furAt = function (p, n) {
  const x = p[0], y = p[1], z = p[2], az = Math.abs(z), sz = z >= 0 ? 1 : -1;
  const nt = P.noseTip, e = P.eyeC, ear = P.earC;
  const dn = Math.hypot(x - nt[0], y - nt[1], z);
  const de = Math.hypot(x - e[0], y - e[1], az - e[2]) - P.eyeR;
  const dEar = Math.hypot(x - ear[0], y - ear[1], az - ear[2]);
  const nz1 = HM.fbm3(x * 0.8 + 3.1, y * 0.8, z * 0.8, 3);
  const nz2 = HM.fbm3(x * 2.6 + 11.0, y * 2.6, z * 2.6, 3);

  const faceW = smoothstep(2.7, 4.0, x + 0.25 * (y - 3.5));
  const muzzleW = smoothstep(4.5, 5.75, x);
  const cheekW = Math.exp(-(((x - 3.35) / 1.25) ** 2 + ((y - 2.95) / 1.0) ** 2 + ((az - 1.7) / 0.9) ** 2));

  // ---- colour pattern: golden back, cream belly, white cheek flash, faint dark shoulder band
  let b = 2.0 + 0.35 * smoothstep(-4.0, 1.5, x);
  const flash = Math.exp(-(((x - 2.5) / 0.65) ** 2)) * smoothstep(0.6, 1.5, az);
  b += 1.45 * flash;
  b = mix(b, 3.0 - 0.12 * muzzleW, faceW * (1 - flash));
  b += 0.22 * nz1 + 0.06 * nz2;
  let ventral = 1 - smoothstep(b - 0.32, b + 0.32, y);
  // front of the chest and throat
  const chest = smoothstep(0.25, 0.75, n[0]) * (1 - smoothstep(2.8, 3.3, y)) * smoothstep(1.2, 2.4, x) * (1 - faceW * 0.8);
  ventral = Math.max(ventral, chest);
  // around the mouth / lips
  const lip = Math.exp(-(((x - (nt[0] - 0.45)) / 0.5) ** 2 + ((y - (nt[1] - 0.45)) / 0.32) ** 2 + (az / 0.55) ** 2));
  ventral = Math.max(ventral, clamp(lip * 1.3, 0, 1));

  const bandRegion = Math.exp(-(((x - 2.05) / 1.0) ** 2)) * smoothstep(0.9, 1.9, az);
  const stripe = Math.exp(-(((y - (b + 0.3)) / 0.24) ** 2)) * bandRegion * 0.75 * (1 - ventral);

  let tone = 1 + 0.12 * nz1 + 0.06 * nz2;
  tone *= 1 - 0.28 * smoothstep(4.0, 6.2, y) * (1 - faceW * 0.4);          // darker along the spine
  tone *= 1 - 0.15 * smoothstep(4.6, 5.4, y) * faceW;                       // crown
  tone *= 1 - 0.38 * Math.exp(-(de * de) / (0.30 * 0.30));                  // dark eye ring
  tone *= 1 - 0.25 * Math.exp(-(dEar * dEar) / (0.5 * 0.5));                // darker by the ears
  tone *= 1 + 0.10 * muzzleW * (1 - ventral);                               // lighter muzzle

  // ---- fur length (cm)
  let len = 0.95 + 0.10 * nz1;
  len *= mix(1, 0.6, smoothstep(1.8, 0.4, y));
  len = mix(len, 0.58, smoothstep(2.2, 4.5, x + 0.25 * (y - 3.5)));
  len = mix(len, 0.82, cheekW);
  len = mix(len, 0.30, muzzleW);
  len = mix(len, 0.5, ventral * smoothstep(4.1, 5.1, x) * (1 - muzzleW * 0.5)); // fluffy chin
  len = mix(len, 0.9, chest * (1 - faceW));                                    // full chest ruff
  len *= smoothstep(0.24, 0.62, dn);
  len *= mix(0.06, 1, smoothstep(0.0, 0.40, de));

  // ---- fur flow direction
  let g = [-1, -0.25, 0.05 * sz];
  g = v3.lerp(g, [-0.35, -1, 0.25 * sz], smoothstep(3.6, 1.3, y));
  const fromNose = v3.norm([x - (nt[0] + 0.35), y - (nt[1] + 0.35), z]);
  g = v3.lerp(g, fromNose, faceW);
  g = v3.lerp(g, [-0.55, -0.85, 0.35 * sz], cheekW * 0.6);
  g = v3.lerp(g, [0.15, -1, 0], chest * 0.8);
  const gn = v3.dot(g, n);
  let t = v3.sub(g, v3.mul(n, gn));
  const tl = v3.len(t);
  t = tl > 1e-5 ? v3.mul(t, 1 / tl) : [0, 0, 0];
  let combS = mix(0.80, 0.95, faceW);
  combS = mix(combS, 0.62, cheekW);
  combS *= 0.9 + 0.2 * nz2;

  const skin = smoothstep(0.38, 0.27, dn);
  const clump = 1 - 0.6 * faceW;
  return { len: Math.max(0, len), ventral, stripe, tone, comb: v3.mul(t, combS), skin, clump };
};

// ambient occlusion of the skin (body + floor)
S.ao = function (f, p, n) {
  const up = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t1 = v3.norm(v3.cross(n, up)), t2 = v3.cross(n, t1);
  const dirs = [n];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    dirs.push(v3.norm(v3.add(v3.mul(n, 0.75), v3.add(v3.mul(t1, Math.cos(a) * 0.66), v3.mul(t2, Math.sin(a) * 0.66)))));
  }
  const steps = [0.25, 0.6, 1.1, 1.8, 2.7];
  let occ = 0;
  for (const d of dirs) {
    let o = 0;
    for (const s of steps) {
      const q = v3.madd(p, d, s);
      const dist = Math.min(f(q[0], q[1], q[2]), q[1] + 0.6); // the bright floor mostly bounces light back
      o += Math.max(0, s - dist) / s;
    }
    occ += o / steps.length;
  }
  occ /= dirs.length;
  return clamp(1 - 1.15 * occ, 0.12, 1);
};

// ---------------------------------------------------------------- forepaw
// Local frame: origin at the wrist, +x along the fingers, +y = back of the hand, +z = outward.
S.fingers = (function () {
  const out = [];
  const ang = [-0.52, -0.17, 0.17, 0.50];
  const l1 = [0.17, 0.22, 0.22, 0.165], l2 = [0.14, 0.17, 0.17, 0.13];
  for (let i = 0; i < 4; i++) {
    const c = Math.cos(ang[i]), s = Math.sin(ang[i]);
    const a = [0.36 + 0.07 * Math.cos(ang[i] * 2), 0.0, 0.19 * Math.sin(ang[i] * 1.6)];
    const b = [a[0] + c * l1[i], a[1] - 0.05, a[2] + s * l1[i]];
    const cc = [b[0] + c * l2[i], b[1] - 0.09, b[2] + s * l2[i]];
    const k = [cc[0] + c * 0.075, cc[1] - 0.05, cc[2] + s * 0.075];
    out.push({ a, b, c: cc, k });
  }
  return out;
})();

S.hand = function (x, y, z) {
  let d = sdEll(x - 0.22, y + 0.01, z, 0.26, 0.095, 0.2);
  d = smin(d, capT(x, y, z, [-0.4, 0.1, 0], [0.12, 0.02, 0], 0.16, 0.13), 0.12);
  for (const F of S.fingers) {
    d = smin(d, capT(x, y, z, F.a, F.b, 0.050, 0.043), 0.06);
    d = smin(d, capT(x, y, z, F.b, F.c, 0.043, 0.035), 0.035);
    d = smin(d, capT(x, y, z, F.c, F.k, 0.027, 0.005), 0.01);
  }
  d = smin(d, sdEll(x - 0.1, y + 0.03, z + 0.2, 0.075, 0.055, 0.06), 0.05);  // thumb pad
  // palm pads
  d = smin(d, sdEll(x - 0.3, y + 0.1, z, 0.12, 0.04, 0.15), 0.04);
  return d;
};
S.handClaw = function (p) {
  let m = 0;
  for (const F of S.fingers) {
    const d = segDist(p, F.c, F.k);
    const along = v3.dot(v3.sub(p, F.c), v3.norm(v3.sub(F.k, F.c)));
    m = Math.max(m, smoothstep(0.0, 0.03, along) * smoothstep(0.045, 0.025, d));
  }
  return m;
};

// ---------------------------------------------------------------- hind foot
S.toes = (function () {
  const out = [];
  const ang = [-0.5, -0.2, 0.03, 0.25, 0.5];
  const l1 = [0.12, 0.17, 0.19, 0.17, 0.13];
  for (let i = 0; i < 5; i++) {
    const c = Math.cos(ang[i]), s = Math.sin(ang[i]);
    const a = [1.05 + 0.08 * Math.cos(ang[i] * 2), 0.0, 0.26 * Math.sin(ang[i] * 1.5)];
    const b = [a[0] + c * l1[i], a[1] - 0.03, a[2] + s * l1[i]];
    const cc = [b[0] + c * 0.12, b[1] - 0.05, b[2] + s * 0.12];
    const k = [cc[0] + c * 0.07, cc[1] - 0.04, cc[2] + s * 0.07];
    out.push({ a, b, c: cc, k });
  }
  return out;
})();
S.foot = function (x, y, z) {
  let d = sdEll(x - 0.55, y, z, 0.72, 0.11, 0.25);
  for (const F of S.toes) {
    d = smin(d, capT(x, y, z, F.a, F.b, 0.055, 0.047), 0.07);
    d = smin(d, capT(x, y, z, F.b, F.c, 0.047, 0.038), 0.035);
    d = smin(d, capT(x, y, z, F.c, F.k, 0.026, 0.005), 0.01);
  }
  return d;
};
S.footClaw = function (p) {
  let m = 0;
  for (const F of S.toes) {
    const d = segDist(p, F.c, F.k);
    const along = v3.dot(v3.sub(p, F.c), v3.norm(v3.sub(F.k, F.c)));
    m = Math.max(m, smoothstep(0.0, 0.03, along) * smoothstep(0.045, 0.025, d));
  }
  return m;
};

// ---------------------------------------------------------------- whiskers (head rest space, both sides)
S.makeWhiskers = function () {
  const rnd = HM.rng(4242);
  const W = [];
  const muzzleC = [5.3, 3.3, 0];
  for (const side of [1, -1]) {
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 6; col++) {
        if (rnd() < 0.15) continue;
        const fx = col / 5, fy = row / 4;
        const dir = v3.norm([0.02 + 0.85 * fx + 0.05 * (rnd() - 0.5), -0.42 + 0.62 * fy + 0.05 * (rnd() - 0.5), 1.0]);
        let root = marchOut(S.sdf, muzzleC, dir);
        const n = S.normal(root);
        root = v3.madd(root, n, -0.025);
        let d = v3.norm(v3.add(v3.mul(n, 0.6), [-0.75 + 0.25 * fx, (fy - 0.5) * 0.7, 0.1]));
        const L = (1.25 + 2.6 * Math.pow(1 - fx, 1.2)) * (0.8 + 0.35 * rnd()) * (1 - 0.15 * Math.abs(fy - 0.5));
        let curl = v3.norm([-0.45, -0.75, 0.25]);
        curl = v3.norm(v3.sub(curl, v3.mul(d, v3.dot(curl, d))));
        W.push({
          root: [root[0], root[1], root[2] * side], dir: [d[0], d[1], d[2] * side], curl: [curl[0], curl[1], curl[2] * side],
          L, k: 0.10 + 0.14 * rnd(), w0: 0.010 + 0.006 * (1 - fx) + 0.003 * rnd(), dark: rnd() < 0.22 ? 1 : 0, side,
          phase: rnd() * 6.28,
        });
      }
    }
    // supra-orbital whiskers
    for (let i = 0; i < 3; i++) {
      const e = P.eyeC;
      const root = [e[0] - 0.05 + i * 0.12, e[1] + P.eyeR + 0.12, (e[2] - 0.12) * side];
      const d = v3.norm([-0.45 + 0.1 * i, 0.85, 0.45 * side]);
      let curl = v3.norm([-0.8, -0.2, 0]);
      curl = v3.norm(v3.sub(curl, v3.mul(d, v3.dot(curl, d))));
      W.push({ root, dir: d, curl, L: 1.1 + 0.5 * rnd(), k: 0.18, w0: 0.008, dark: 1, side, phase: rnd() * 6.28 });
    }
  }
  return W;
};

})(window.HM);
