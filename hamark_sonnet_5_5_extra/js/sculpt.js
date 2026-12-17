// The hamster's body: signed distance fields, meshing, coat pattern and fur roots.
// Units: 1 = about 5 cm. Ground is y = 0, the hamster faces +z.

// ---------------------------------------------------------------- SDF primitives
function ell(x, y, z, rx, ry, rz) {
  const k0 = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry) + (z * z) / (rz * rz));
  const k1 = Math.sqrt((x * x) / (rx * rx * rx * rx) + (y * y) / (ry * ry * ry * ry) + (z * z) / (rz * rz * rz * rz));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}

function cone(x, y, z, a, b, r1, r2) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const yy = px * bx + py * by + pz * bz;
  const zz = yy - l2;
  const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = yy * yy * l2;
  const z2 = zz * zz * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
}

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const smax = (a, b, k) => -smin(-a, -b, k);

// ---------------------------------------------------------------- landmarks
const EYE = { c: [0.346, 1.824, 0.462], r: 0.115, gaze: V.norm([0.7, 0.1, 0.71]) };
const NOSE = [0, 1.645, 0.945];
const NECK = [0, 1.42, 0.02];
const EAR_BASE = [0.36, 2.04, 0.02];
const SHOULDER = [0.33, 1.3, 0.2];
const ARM = { upper: 0.33, fore: 0.32 };

const BONE = {
  body: 0, head: 1, muzzle: 2, earL: 3, earR: 4,
  upperL: 5, foreL: 6, handL: 7, upperR: 8, foreR: 9, handR: 10, fixed: 11,
};

// ---------------------------------------------------------------- shapes
function bodySDF(x, y, z) {
  const ax = Math.abs(x);
  let d = ell(x, y - 0.62, z + 0.34, 0.74, 0.64, 0.74); // rump
  d = smin(d, ell(x, y - 1.02, z + 0.26, 0.6, 0.66, 0.58), 0.3); // back
  d = smin(d, ell(x, y - 0.7, z - 0.04, 0.62, 0.64, 0.58), 0.25); // belly
  d = smin(d, ell(x, y - 1.18, z - 0.02, 0.53, 0.54, 0.49), 0.25); // chest
  d = smin(d, ell(ax - 0.55, y - 0.44, z + 0.03, 0.31, 0.45, 0.5), 0.07); // thighs
  d = smin(d, ell(ax - 0.44, y - 0.09, z - 0.2, 0.15, 0.13, 0.2), 0.12); // ankles
  d = smin(d, ell(ax - 0.34, y - 1.24, z + 0.02, 0.26, 0.34, 0.31), 0.18); // shoulders

  let h = ell(x, y - 1.74, z - 0.14, 0.55, 0.48, 0.52); // skull
  h = smin(h, ell(ax - 0.315, y - 1.6, z - 0.28, 0.32, 0.26, 0.31), 0.12); // cheeks
  h = smin(h, cone(x, y, z, [0, 1.71, 0.42], [0, 1.635, 0.78], 0.27, 0.145), 0.14); // snout
  h = smin(h, ell(ax - 0.082, y - 1.578, z - 0.775, 0.115, 0.095, 0.115), 0.06); // whisker pads
  h = smin(h, ell(x, y - 1.475, z - 0.595, 0.14, 0.1, 0.165), 0.09); // chin
  h = smin(h, ell(x, y - 1.648, z - 0.9, 0.082, 0.062, 0.062), 0.045); // nose
  h = smin(h, ell(ax - 0.22, y - 1.93, z - 0.32, 0.2, 0.14, 0.2), 0.12); // brows
  d = smin(d, h, 0.2);
  d = smin(d, cone(x, y, z, [0, 0.36, -1.02], [0, 0.28, -1.23], 0.075, 0.045), 0.08); // tail

  d = smax(d, -(Math.hypot(ax - EYE.c[0], y - EYE.c[1], z - EYE.c[2]) - 0.108), 0.028); // eye sockets
  return smax(d, 0.004 - y, 0.1); // weight flattens the underside
}

const upperArmSDF = (x, y, z) => cone(x, y, z, [0, 0, 0], [0, 0, ARM.upper], 0.135, 0.092);
const foreArmSDF = (x, y, z) => cone(x, y, z, [0, 0, 0], [0, 0, ARM.fore], 0.102, 0.056);

// Hand: origin at wrist, fingers toward +z, palm faces -y, thumb on -x.
const FINGERS = [-0.048, -0.016, 0.017, 0.05].map((x, i) => ({
  a: [x * 0.82, -0.002, 0.1],
  b: [x * 1.28, -0.01, 0.168 + (i === 1 || i === 2 ? 0.018 : 0)],
  c: [x * 1.42, -0.045, 0.19 + (i === 1 || i === 2 ? 0.02 : 0)],
}));
function handSDF(x, y, z) {
  let d = cone(x, y, z, [0, 0, -0.03], [0, -0.002, 0.055], 0.058, 0.05);
  d = smin(d, ell(x, y + 0.002, z - 0.075, 0.066, 0.036, 0.066), 0.03);
  let f = cone(x, y, z, [-0.052, -0.008, 0.05], [-0.088, -0.032, 0.098], 0.021, 0.0145); // thumb
  for (const g of FINGERS) {
    f = Math.min(f, cone(x, y, z, g.a, g.b, 0.0205, 0.0155), cone(x, y, z, g.b, g.c, 0.0155, 0.0142));
  }
  return smin(d, f, 0.018);
}

// Hind foot: origin at heel, toes toward +z.
const TOES = [-0.066, -0.034, 0, 0.034, 0.064].map((x, i) => ({
  a: [x * 0.7, 0.012, 0.27],
  c: [x * 1.55, 0.0, [0.37, 0.415, 0.43, 0.415, 0.36][i]],
}));
function footSDF(x, y, z) {
  let d = cone(x, y, z, [0, 0.045, 0], [0, 0.018, 0.27], 0.09, 0.055);
  let f = 1;
  for (const t of TOES) f = Math.min(f, cone(x, y, z, t.a, t.c, 0.023, 0.017));
  return smin(d, f, 0.022);
}

function basisFrom(origin, up, fwd) {
  const y = V.norm(up);
  const z = V.norm(V.sub(fwd, V.scale(y, V.dot(fwd, y))));
  const x = V.cross(y, z);
  return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, origin[0], origin[1], origin[2], 1]);
}

// Two-bone IK. s = +1 / -1 side. Returns absolute bone matrices.
function solveArm(s, shoulder, wrist, handDir, handUp) {
  const a = ARM.upper, b = ARM.fore;
  const to = V.sub(wrist, shoulder);
  const d = clamp(V.len(to), Math.abs(a - b) + 0.02, a + b - 0.002);
  const dir = V.norm(to);
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  let pole = [0.5 * s, -0.75, -0.45];
  pole = V.norm(V.sub(pole, V.scale(dir, V.dot(pole, dir))));
  const elbow = V.add(shoulder, V.add(V.scale(dir, a * cosA), V.scale(pole, a * Math.sqrt(1 - cosA * cosA))));
  const w = V.add(shoulder, V.scale(dir, d));
  return {
    upper: M4.basis(shoulder, elbow, [0, 0.3, 1]),
    fore: M4.basis(elbow, w, [0, 1, 0.2]),
    hand: M4.basis(w, V.add(w, handDir), handUp),
    wrist: w,
  };
}

const REST_HAND = (s) => ({
  wrist: [0.15 * s, 1.15, 0.63],
  dir: V.norm([-0.22 * s, -0.72, 0.66]),
  up: V.norm([0.12 * s, 0.62, 0.78]),
});
const restArm = (s) => {
  const h = REST_HAND(s);
  return solveArm(s, [SHOULDER[0] * s, SHOULDER[1], SHOULDER[2]], h.wrist, h.dir, h.up);
};

const footMatrix = (s) => M4.mul(M4.translate(0.45 * s, 0.022, 0.27), M4.rotY(0.24 * s));
const earMatrix = (s) => basisFrom([EAR_BASE[0] * s, EAR_BASE[1], EAR_BASE[2]], [0.4 * s, 0.9, -0.12], [0.5 * s, 0.05, 0.86]);

// Everything at rest, used for ambient occlusion.
let occluders = null;
function sceneSDF(x, y, z, withArms = true) {
  if (!occluders) {
    occluders = [];
    const local = (m, fn, arm) => occluders.push({ m, fn, arm, c: V.add([m[12], m[13], m[14]], V.scale([m[8], m[9], m[10]], 0.14)) });
    for (const s of [1, -1]) {
      const arm = restArm(s);
      local(arm.upper, upperArmSDF, true);
      local(arm.fore, foreArmSDF, true);
      local(arm.hand, s > 0 ? handSDF : (x2, y2, z2) => handSDF(-x2, y2, z2), true);
      local(footMatrix(s), footSDF);
    }
  }
  let d = Math.min(bodySDF(x, y, z), y + 0.0);
  for (const o of occluders) {
    const dx = x - o.c[0], dy = y - o.c[1], dz = z - o.c[2];
    if (dx * dx + dy * dy + dz * dz > 0.36 || (o.arm && !withArms)) continue;
    const m = o.m, px = x - m[12], py = y - m[13], pz = z - m[14];
    d = Math.min(d, o.fn(
      m[0] * px + m[1] * py + m[2] * pz,
      m[4] * px + m[5] * py + m[6] * pz,
      m[8] * px + m[9] * py + m[10] * pz,
    ));
  }
  return d;
}

// ---------------------------------------------------------------- surface nets
function gradient(f, x, y, z) {
  const e = 0.004;
  return V.norm([
    f(x + e, y, z) - f(x - e, y, z),
    f(x, y + e, z) - f(x, y - e, z),
    f(x, y, z + e) - f(x, y, z - e),
  ]);
}

function surfaceNets(f, min, max, h) {
  const n = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / h) + 1);
  const [nx, ny, nz] = n;
  const val = new Float32Array(nx * ny * nz);
  const B = 6;
  // Skip blocks that are clearly far from the surface.
  for (let bk = 0; bk < nz; bk += B) {
    for (let bj = 0; bj < ny; bj += B) {
      for (let bi = 0; bi < nx; bi += B) {
        const c = f(min[0] + (bi + 2.5) * h, min[1] + (bj + 2.5) * h, min[2] + (bk + 2.5) * h);
        const far = Math.abs(c) > 9.5 * h;
        for (let k = bk; k < Math.min(bk + B, nz); k++) {
          for (let j = bj; j < Math.min(bj + B, ny); j++) {
            for (let i = bi; i < Math.min(bi + B, nx); i++) {
              val[i + nx * (j + ny * k)] = far ? c : f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
            }
          }
        }
      }
    }
  }

  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const step = [1, nx, nx * ny];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const id = i + nx * (j + ny * k);
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          if (val[id + (c & 1) + ((c >> 1) & 1) * nx + ((c >> 2) & 1) * nx * ny] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (let c = 0; c < 8; c++) {
          for (let a = 0; a < 3; a++) {
            if (c & (1 << a)) continue;
            const d = c | (1 << a);
            if (((mask >> c) & 1) === ((mask >> d) & 1)) continue;
            const v0 = val[id + (c & 1) + ((c >> 1) & 1) * nx + ((c >> 2) & 1) * nx * ny];
            const v1 = val[id + (d & 1) + ((d >> 1) & 1) * nx + ((d >> 2) & 1) * nx * ny];
            const t = v0 / (v0 - v1);
            sx += (c & 1) + (a === 0 ? t : 0);
            sy += ((c >> 1) & 1) + (a === 1 ? t : 0);
            sz += ((c >> 2) & 1) + (a === 2 ? t : 0);
            count++;
          }
        }
        cell[id] = pos.length;
        pos.push([min[0] + (i + sx / count) * h, min[1] + (j + sy / count) * h, min[2] + (k + sz / count) * h]);
      }
    }
  }

  const tris = [];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const id = i + nx * (j + ny * k);
        const p = [i, j, k];
        const inside = val[id] < 0;
        for (let a = 0; a < 3; a++) {
          const b = (a + 1) % 3, c = (a + 2) % 3;
          if (p[b] === 0 || p[c] === 0) continue;
          if (val[id + step[a]] < 0 === inside) continue;
          const q = [cell[id - step[b] - step[c]], cell[id - step[c]], cell[id], cell[id - step[b]]];
          if (q.some((v) => v < 0)) continue;
          if (!inside) q.reverse();
          tris.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      }
    }
  }

  // One relaxation pass, then snap back onto the exact surface.
  const sum = pos.map(() => [0, 0, 0, 0]);
  for (let t = 0; t < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e], b = tris[t + ((e + 1) % 3)];
      for (const [from, to] of [[a, b], [b, a]]) {
        sum[to][0] += pos[from][0]; sum[to][1] += pos[from][1]; sum[to][2] += pos[from][2]; sum[to][3]++;
      }
    }
  }
  const verts = pos.map((p, v) => {
    let q = sum[v][3] ? [sum[v][0] / sum[v][3], sum[v][1] / sum[v][3], sum[v][2] / sum[v][3]] : p;
    let nrm;
    for (let it = 0; it < 2; it++) {
      nrm = gradient(f, q[0], q[1], q[2]);
      q = V.sub(q, V.scale(nrm, clamp(f(q[0], q[1], q[2]), -h, h)));
    }
    return { p: q, n: nrm };
  });
  return { verts, tris };
}

function ambientOcclusion(p, n, withArms) {
  let occ = 0;
  for (const [d, w] of [[0.03, 0.34], [0.07, 0.26], [0.13, 0.2], [0.22, 0.13], [0.34, 0.09]]) {
    const q = V.add(p, V.scale(n, d));
    occ += w * clamp((d - sceneSDF(q[0], q[1], q[2], withArms)) / d, 0, 1);
  }
  return clamp(1 - occ * 1.05, 0.22, 1);
}

// ---------------------------------------------------------------- coat pattern
const lin = (c) => c.map((v) => Math.pow(v / 255, 2.2));
const COAT = {
  gold: lin([170, 112, 66]),
  light: lin([202, 153, 102]),
  brown: lin([112, 76, 50]),
  dark: lin([92, 62, 44]),
  cream: lin([232, 214, 188]),
  white: lin([240, 235, 225]),
  ring: lin([224, 186, 144]),
  rim: lin([62, 42, 32]),
  pink: lin([190, 122, 116]),
};

function segDist(p, a, b) {
  const ab = V.sub(b, a);
  const t = clamp(V.dot(V.sub(p, a), ab) / V.dot(ab, ab), 0, 1);
  return V.len(V.sub(p, V.add(a, V.scale(ab, t))));
}

// Fur colour, length, skin exposure, groom direction etc. at a point on the body.
function bodyCoat(p, n) {
  const [x, y, z] = p;
  const ax = Math.abs(x);
  const q = [ax, y, z];
  const n1 = noise3(x * 6.5, y * 6.5, z * 6.5);
  const n2 = noise3(x * 17 + 9, y * 17, z * 17);
  const n3 = noise3(x * 2.6 + 3, y * 2.6, z * 2.6 + 7);

  const topness = n[1] * 0.7 - n[2] * 0.45;
  let c = V.lerp(COAT.light, COAT.gold, smoothstep(-0.35, 0.45, topness + n1 * 0.3));
  c = V.lerp(c, COAT.brown, smoothstep(0.42, 0.95, topness + n1 * 0.25 + n3 * 0.3) * 0.72);
  c = V.lerp(c, COAT.brown, Math.max(0, n3) * 0.3);

  const forehead = Math.hypot(ax * 0.85, (y - 2.2) * 0.75, (z - 0.36) * 0.8);
  c = V.lerp(c, COAT.dark, smoothstep(0.46, 0.14, forehead + n1 * 0.09) * 0.8);

  // Syrian "cheek flash": a dark bar with a pale crescent in front of it.
  const flash = smoothstep(0.17, 0.05, segDist(q, [0.55, 1.63, 0.36], [0.52, 1.34, 0.14]) + n1 * 0.045 + n2 * 0.02);
  c = V.lerp(c, COAT.dark, flash * 0.85);
  const crescent = smoothstep(0.17, 0.07, segDist(q, [0.41, 1.5, 0.52], [0.5, 1.2, 0.3]) + n1 * 0.035 + n2 * 0.02);

  const front = n[2] * 0.72 - Math.max(0, n[1]) * 0.4 + (z - 0.12) * 0.75 - ax * 0.66;
  const belly = smoothstep(0.1, 0.46, front + n1 * 0.17 + n2 * 0.08) * smoothstep(1.6, 1.44, y + n1 * 0.06);
  const under = smoothstep(-0.25, -0.8, n[1]);
  const lower = smoothstep(0.4, 0.62, z + n1 * 0.05) * smoothstep(1.665, 1.575, y - (z - 0.75) * 0.22 + n2 * 0.028) * smoothstep(0.46, 0.22, ax + n1 * 0.05);
  const pads = smoothstep(0.19, 0.08, Math.hypot(ax - 0.11, y - 1.575, z - 0.82) + n2 * 0.02) * smoothstep(1.67, 1.6, y);
  const white = Math.max(crescent, belly, under, lower, pads);
  c = V.lerp(c, COAT.cream, smoothstep(0, 0.6, white));
  c = V.lerp(c, COAT.white, smoothstep(0.5, 1, white));

  c = V.scale(c, 1 - white * Math.max(0, noise3(x * 13, y * 4.5, z * 13)) * 0.2);
  const wash = smoothstep(0.12, 0.34, ax) * smoothstep(1.62, 1.42, y) * smoothstep(0.95, 1.2, y);
  c = V.lerp(c, COAT.light, wash * smoothstep(-0.15, 0.7, n1 + n3) * 0.75);

  // Pale muzzle sides fading into the golden nose bridge.
  const muzzle = smoothstep(0.42, 0.16, V.len(V.sub(p, NOSE))) * smoothstep(0.85, 0.2, n[1]);
  c = V.lerp(c, COAT.cream, muzzle * 0.65);

  // dark follicle dots where the whiskers sprout
  const faceDist = V.len(V.sub(p, NOSE));
  let mouth = 1;
  if (faceDist < 0.24 && z > 0.74) {
    let dot = 1;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        dot = Math.min(dot, Math.hypot(ax - 0.055 - col * 0.027, y - 1.615 + row * 0.027 - col * 0.005));
      }
    }
    c = V.lerp(c, COAT.brown, smoothstep(0.0115, 0.005, dot) * 0.75);
    mouth = Math.min(segDist([ax, y, 0], [0, 1.636, 0], [0, 1.556, 0]), segDist([ax, y, 0], [0, 1.556, 0], [0.026, 1.528, 0]), segDist([ax, y, 0], [0.026, 1.528, 0], [0.058, 1.522, 0]), Math.hypot(ax, y - 1.518) - 0.012);
  }

  const haunch = ell(ax - 0.55, y - 0.44, z + 0.03, 0.31, 0.45, 0.5);
  const crease = smoothstep(0.11, 0.0, Math.abs(haunch - 0.04 + n1 * 0.02)) * smoothstep(0.3, 0.6, y) * smoothstep(0.3, 0.6, ax);
  c = V.scale(c, 1 - crease * 0.42);

  const de = V.len(V.sub(q, EYE.c));
  c = V.lerp(c, COAT.ring, smoothstep(0.215, 0.145, de + n2 * 0.015) * 0.55);
  c = V.lerp(c, COAT.rim, smoothstep(0.138, 0.118, de) * 0.55);

  const nose = Math.hypot(x / 0.074, (y - 1.652) / 0.056, (z - 0.952) / 0.075);
  const skin = smoothstep(1.3, 0.85, nose + n2 * 0.06);
  c = V.lerp(c, COAT.pink, skin);

  const head = smoothstep(1.42, 1.7, y + z * 0.12);
  let len = mix(0.15, 0.175, smoothstep(0, -0.8, n[2]));
  len = mix(len, 0.092, head);
  len = mix(len, 0.125, smoothstep(0.42, 0.18, Math.hypot(ax - 0.4, y - 1.55, z - 0.25)));
  len *= mix(0.17, 1, smoothstep(0.05, 0.55, faceDist));
  len = Math.min(len, mix(0.013, 0.2, smoothstep(0.12, 0.32, de)));
  len *= 1 + n3 * 0.14;
  len = Math.min(len, 0.07 + y * 0.5);
  len = mix(len, 0.008, smoothstep(0.1, 0.6, skin)); // nose keeps a faint fuzz
  len *= smoothstep(0.006, 0.02, mouth);

  const face = smoothstep(0.62, 0.3, faceDist);
  const dens = (1 + 3.2 * face + 1.4 * smoothstep(0.34, 0.14, de) + 0.5 * head) * mix(1, 0.45, smoothstep(-0.25, -0.75, n[2])) * (1 - 0.75 * skin);
  const width = mix(0.0046, 0.0032, Math.max(face, head * 0.5));

  const headFlow = V.norm([x * 1.1, y - 1.6 - 0.06, z - 1.02]);
  const bodyFlow = [Math.sign(x) * 0.12, -0.82, -0.55];
  const bellyFlow = [x * 0.35, -1, 0.06];
  let flow = V.lerp(bodyFlow, bellyFlow, belly);
  flow = V.lerp(flow, headFlow, smoothstep(1.34, 1.62, y));
  flow = V.add(flow, [n2 * 0.14, n1 * 0.1, n3 * 0.14]);
  let comb = V.sub(flow, V.scale(n, V.dot(flow, n)));
  comb = V.len(comb) > 1e-3 ? V.norm(comb) : V.norm(V.cross(n, [1, 0, 0]));

  const wHead = smoothstep(1.3, 1.66, y + 0.2 * z);
  const wMuzzle = 1 - smoothstep(0.08, 0.27, Math.hypot(x, y - 1.62, z - 0.9));
  const bones = wMuzzle > 0.001 ? [BONE.muzzle, BONE.head, wMuzzle] : [BONE.head, BONE.body, wHead];
  const breath = smoothstep(1.05, 0.45, Math.hypot(x * 0.85, y - 0.82, (z - 0.05) * 0.85)) * (1 - wHead);

  return { color: c, len, skin, dens, width, comb, bones, breath, white, lock: 1 };
}

function armCoat(part, s) {
  // p, n are in the limb's local frame (hand mirrored so the thumb is always on -x).
  return (p, n) => {
    const [x, y, z] = p;
    const lx = x * s; // + is lateral
    const n1 = noise3(p[0] * 14 + 4 * s, y * 14, z * 14);
    let c, len, skin = 0, width = 0.0036, dens = 1.6;
    if (part === 'upper') {
      c = V.lerp(COAT.cream, COAT.gold, smoothstep(-0.35, 0.45, n[0] * s + n1 * 0.4));
      len = 0.105;
    } else if (part === 'fore') {
      c = V.lerp(COAT.white, COAT.light, smoothstep(-0.1, 0.8, n[0] * s + n1 * 0.5) * 0.8);
      len = mix(0.105, 0.046, smoothstep(0.14, 0.29, z));
      dens = 2.6;
    } else {
      skin = smoothstep(0.0, 0.07, z + n1 * 0.012);
      c = V.lerp(COAT.white, COAT.pink, skin);
      c = V.lerp(c, lin([214, 118, 116]), smoothstep(0.13, 0.19, z) * 0.6);
      const top = smoothstep(-0.2, 0.5, n[1]);
      len = mix(0.062, 0.009, smoothstep(0.0, 0.1, z)) * mix(top, 1, smoothstep(0.04, 0.0, z));
      width = 0.0022;
      dens = 1.8 - smoothstep(0.05, 0.14, z);
    }
    const flow = [lx * 0, part === 'hand' ? 0 : -0.25, 1];
    const comb = V.norm(V.sub(flow, V.scale(n, V.dot(flow, n))));
    return { color: c, len, skin, dens, width, comb, breath: 0, white: 1, lock: 0.5 };
  };
}

function footCoat(local) {
  return (p, n, lp) => {
    const n1 = noise3(p[0] * 15, p[1] * 15, p[2] * 15);
    const skin = smoothstep(0.17, 0.3, lp[2] + n1 * 0.03);
    let c = V.lerp(COAT.cream, COAT.pink, skin);
    c = V.lerp(c, lin([216, 128, 124]), smoothstep(0.34, 0.42, lp[2]) * 0.5);
    const top = smoothstep(-0.1, 0.5, n[1]);
    const len = mix(0.085, 0.01, smoothstep(0.1, 0.32, lp[2])) * top;
    const flow = M4.dir(local, [0, -0.15, 1]);
    const comb = V.norm(V.sub(flow, V.scale(n, V.dot(flow, n))));
    return { color: c, len, skin, dens: 1.6, width: 0.0026, comb, breath: 0, white: 1, lock: 0.5 };
  };
}

// ---------------------------------------------------------------- ears and claws
function earMesh(s) {
  const W = 0.215, H = 0.43, NU = 26, NV = 26;
  const halfW = (v) => (v < 0.45 ? W * (0.74 + 0.26 * Math.sin(((v / 0.45) * Math.PI) / 2)) : W * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.45) / 0.55, 2))));
  const m = earMatrix(s);
  const verts = [], tris = [];
  const surface = (u, v, side) => {
    const rim = smoothstep(0.62, 1, Math.max(Math.abs(u), v));
    const cup = -0.085 * (1 - u * u) * Math.sin(v * Math.PI * 0.85 + 0.12) + 0.022 * rim + 0.02 * v * v;
    const thick = 0.026 * (1 - Math.pow(Math.abs(u), 6)) * (1 - Math.pow(v, 8)) + 0.002;
    return [u * halfW(v), v * H - 0.04, cup + side * thick * 0.5];
  };
  for (const side of [1, -1]) {
    const base = verts.length;
    for (let j = 0; j <= NV; j++) {
      const v = j / NV;
      for (let i = 0; i <= NU; i++) {
        const u = (i / NU) * 2 - 1;
        const vv = Math.min(v, 0.995);
        const du = V.sub(surface(Math.min(1, u + 0.02), vv, side), surface(Math.max(-1, u - 0.02), vv, side));
        const dv = V.sub(surface(u, Math.min(1, vv + 0.004), side), surface(u, Math.max(0, vv - 0.02), side));
        let n = V.scale(V.norm(V.cross(du, dv)), side);
        if (V.len(n) < 0.5) n = [0, 1, 0];
        const rim = smoothstep(0.66, 0.97, Math.max(Math.abs(u), v));
        const n1 = noise3(u * 4 + s * 5, v * 6, side * 3);
        let c, skin, len, dens;
        if (side > 0) {
          c = V.lerp(lin([112, 88, 84]), lin([54, 44, 44]), Math.max(rim, 0.35 + 0.45 * noise3(u * 7, v * 9, s * 3)) * 0.9);
          c = V.lerp(c, lin([176, 134, 100]), smoothstep(0.3, 0.05, v));
          skin = 1 - smoothstep(0.25, 0.08, v);
          len = v < 0.22 ? 0.085 : mix(0.02, 0.012, rim);
          dens = v < 0.22 ? 1.4 : 0.22 + rim * 0.9;
        } else {
          c = V.lerp(lin([138, 102, 76]), lin([92, 68, 60]), smoothstep(0.2, 0.7, v + n1 * 0.25));
          c = V.scale(c, 1 + 0.3 * noise3(u * 9 + s, v * 11, 2) + 0.55 * rim);
          skin = 0.35;
          len = mix(0.075, 0.028, smoothstep(0.1, 0.7, v));
          dens = 1.1;
        }
        const flow = V.norm([u * 0.5, 1, 0]);
        const comb = V.norm(V.sub(flow, V.scale(n, V.dot(flow, n))));
        verts.push({
          p: M4.point(m, surface(u, v, side)), n: V.norm(M4.dir(m, n)), comb: V.norm(M4.dir(m, comb)),
          color: c, len, skin, dens, width: 0.0028, breath: 0, white: 0, lock: 0.3,
          bones: [s > 0 ? BONE.earL : BONE.earR, BONE.head, smoothstep(-0.02, 0.14, v)], part: 1, ao: mix(0.5, 1, smoothstep(0, 0.45, v)),
        });
      }
    }
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
        if (side > 0) tris.push(a, b, d, a, d, c);
        else tris.push(a, d, b, a, c, d);
      }
    }
  }
  return { verts, tris };
}

// Small translucent cone; base/dir in the parent mesh's space.
function addClaw(mesh, base, dir, length, radius, bones) {
  const d = V.norm(dir);
  const u = V.norm(V.cross(d, [0.3, 1, 0.1]));
  const w = V.cross(d, u);
  const first = mesh.verts.length;
  const make = (p, n) => mesh.verts.push({
    p, n, comb: d, color: lin([205, 172, 158]), len: 0, skin: 1, dens: 0, width: 0.002,
    breath: 0, white: 1, lock: 0, bones, part: 2, ao: 0.95,
  });
  const SIDES = 7, RINGS = 4;
  for (let r = 0; r <= RINGS; r++) {
    const t = r / RINGS;
    const centre = V.add(V.add(base, V.scale(d, length * t)), [0, -length * 0.35 * t * t, 0]);
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2;
      const n = V.add(V.scale(u, Math.cos(a)), V.scale(w, Math.sin(a)));
      make(V.add(centre, V.scale(n, radius * (1 - t * 0.92))), n);
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let i = 0; i < SIDES; i++) {
      const a = first + r * SIDES + i, b = first + r * SIDES + ((i + 1) % SIDES);
      mesh.tris.push(a, b, b + SIDES, a, b + SIDES, a + SIDES);
    }
  }
}

// ---------------------------------------------------------------- assembly
function dress(mesh, coat, part, bones) {
  for (const v of mesh.verts) Object.assign(v, coat(v.p, v.n), { part }, bones ? { bones } : {});
}

function buildBody(detail = 1) {
  const meshes = [];

  const body = surfaceNets(bodySDF, [-1.0, -0.06, -1.35], [1.0, 2.36, 1.1], 0.021 / detail);
  dress(body, bodyCoat, 0);
  for (const v of body.verts) v.ao = ambientOcclusion(v.p, v.n, false);
  meshes.push(body);

  for (const s of [1, -1]) {
    const L = s > 0;
    const arm = restArm(s);
    const limb = (name, sdf, m, min, max, cell, bone) => {
      const mesh = surfaceNets(sdf, min, max, cell / detail);
      dress(mesh, armCoat(name, s), 2, [bone, bone, 1]);
      for (const v of mesh.verts) v.ao = ambientOcclusion(M4.point(m, v.p), V.norm(M4.dir(m, v.n)));
      return mesh;
    };
    meshes.push(limb('upper', upperArmSDF, arm.upper, [-0.16, -0.16, -0.16], [0.16, 0.16, 0.42], 0.022, L ? BONE.upperL : BONE.upperR));
    meshes.push(limb('fore', foreArmSDF, arm.fore, [-0.13, -0.13, -0.13], [0.13, 0.13, 0.37], 0.015, L ? BONE.foreL : BONE.foreR));
    const sdf = L ? handSDF : (x, y, z) => handSDF(-x, y, z);
    const hand = limb('hand', sdf, arm.hand, [-0.12, -0.085, -0.1], [0.12, 0.06, 0.24], 0.0062, L ? BONE.handL : BONE.handR);
    for (const g of FINGERS) {
      const bone = L ? BONE.handL : BONE.handR;
      addClaw(hand, [g.c[0] * s, g.c[1] - 0.006, g.c[2] + 0.006], [0, -0.55, 0.8], 0.027, 0.0065, [bone, bone, 1]);
    }
    meshes.push(hand);

    const fm = footMatrix(s);
    const foot = surfaceNets(footSDF, [-0.16, -0.06, -0.12], [0.16, 0.16, 0.48], 0.0085 / detail);
    const coat = footCoat(fm);
    for (const v of foot.verts) {
      const lp = v.p;
      v.p = M4.point(fm, lp);
      v.n = V.norm(M4.dir(fm, v.n));
      Object.assign(v, coat(v.p, v.n, lp), { part: 2, bones: [BONE.fixed, BONE.fixed, 1], ao: ambientOcclusion(v.p, v.n) });
    }
    for (const t of TOES) {
      addClaw(foot, M4.point(fm, [t.c[0], t.c[1] + 0.004, t.c[2] + 0.01]), M4.dir(fm, [0, -0.2, 1]), 0.024, 0.0062, [BONE.fixed, BONE.fixed, 1]);
    }
    meshes.push(foot);

    meshes.push(earMesh(s));
  }
  return meshes;
}

const VERT_FLOATS = 20;
function packMeshes(meshes) {
  let nv = 0, ni = 0;
  for (const m of meshes) { nv += m.verts.length; ni += m.tris.length; }
  const data = new Float32Array(nv * VERT_FLOATS);
  const index = new Uint32Array(ni);
  let v = 0, i = 0, base = 0;
  for (const m of meshes) {
    for (const t of m.tris) index[i++] = base + t;
    for (const q of m.verts) {
      data.set([...q.p, ...q.n, ...q.color, ...q.comb, q.len, q.skin, q.ao, q.breath, ...q.bones, q.part], v * VERT_FLOATS);
      v++;
    }
    base += m.verts.length;
  }
  return { data, index };
}

// ---------------------------------------------------------------- fur roots
const STRAND_FLOATS = 23;
function growFur(meshes, count, seed = 7) {
  const rng = makeRng(seed);
  const tris = [];
  const cdf = [];
  let total = 0;
  for (const m of meshes) {
    for (let t = 0; t < m.tris.length; t += 3) {
      const a = m.verts[m.tris[t]], b = m.verts[m.tris[t + 1]], c = m.verts[m.tris[t + 2]];
      const area = V.len(V.cross(V.sub(b.p, a.p), V.sub(c.p, a.p))) / 2;
      const w = (area * (a.dens + b.dens + c.dens)) / 3;
      if (w <= 0) continue;
      total += w;
      tris.push([a, b, c]);
      cdf.push(total);
    }
  }

  const out = new Float32Array(count * STRAND_FLOATS);
  let made = 0;
  for (let k = 0; k < count; k++) {
    const r = rng() * total;
    let lo = 0, hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    const [a, b, c] = tris[lo];
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    const blend = (key) => [0, 1, 2].map((i) => a[key][i] * w + b[key][i] * u + c[key][i] * v);
    const num = (key) => a[key] * w + b[key] * u + c[key] * v;
    const near = w >= u && w >= v ? a : u >= v ? b : c;

    const root = blend('p');
    const nrm = V.norm(blend('n'));
    // The body is re-evaluated per root so coat markings stay crisp.
    const coat = a.part === 0 ? bodyCoat(root, nrm) : null;
    let len = coat ? coat.len : num('len');
    if (len < 0.004) continue;
    let color = coat ? coat.color : blend('color');
    const width = coat ? coat.width : num('width');
    const white = coat ? coat.white : num('white');
    let comb = V.norm(coat ? coat.comb : blend('comb'));
    const bare = coat ? coat.skin : num('skin');
    if (bare > 0.4 && a.part === 0) color = V.scale(color, 1.7);
    if (bare > 0.4 && a.part === 1) color = V.scale(color, 3.6); // pale down on the ears

    // Neighbouring hairs gather into small locks.
    const CELL = len > 0.1 ? 0.062 : 0.04;
    const ix = Math.floor(root[0] / CELL), iy = Math.floor(root[1] / CELL), iz = Math.floor(root[2] / CELL);
    const h1 = hash3(ix, iy, iz), h2 = hash3(iy + 17, iz, ix), h3 = hash3(iz, ix + 31, iy);
    let tip = V.sub([(ix + 0.2 + h1 * 0.6) * CELL, (iy + 0.2 + h2 * 0.6) * CELL, (iz + 0.2 + h3 * 0.6) * CELL], root);
    tip = V.sub(tip, V.scale(nrm, V.dot(tip, nrm)));
    tip = V.scale(tip, 0.6 * near.lock * Math.min(1, len * 9));
    comb = V.norm(V.add(comb, V.scale([h2 - 0.5, h3 - 0.5, h1 - 0.5], 0.42 * near.lock)));
    comb = V.norm(V.add(comb, V.scale([rng() - 0.5, rng() - 0.5, rng() - 0.5], 0.5)));

    // Colour variation: per lock, per hair, plus agouti guard hairs.
    let shade = (1 + (h1 - 0.5) * 0.22) * (1 + (rng() - 0.5) * 0.26);
    len *= 0.72 + rng() * 0.5 + (h3 - 0.5) * 0.18;
    const pick = rng();
    if (pick < 0.1 + 0.11 * (1 - white)) {
      shade *= mix(0.36, 0.88, white);
      len *= 1.28;
    } else if (pick > 0.9) {
      shade *= mix(1.5, 1.08, white);
      len *= 1.14;
    }
    color = V.scale(color, shade);

    out.set([
      ...root, ...nrm, ...comb, ...tip, ...color, rng(),
      len, width * (0.75 + rng() * 0.5), num('ao'), coat ? coat.breath : 0,
      ...(coat ? coat.bones : near.bones),
    ], made * STRAND_FLOATS);
    made++;
  }
  // Eyelid hairs sit on the eyeball. The breathing slot holds -(1 + the blink amount
  // at which the lid covers the root); the shader keeps them flat until then.
  const lids = [];
  for (const s of [1, -1]) {
    const c = [EYE.c[0] * s, EYE.c[1], EYE.c[2]];
    const gz = [EYE.gaze[0] * s, EYE.gaze[1], EYE.gaze[2]];
    const ex = V.norm(V.cross([0, 1, 0], gz));
    const ey = V.cross(gz, ex);
    let placed = 0;
    while (placed < 1800) {
      const x = rng() * 1.9 - 0.95, y = rng() * 1.9 - 0.95;
      const rr = x * x * 0.92 + y * y * 1.12;
      if (rr > 0.97 || x * x + y * y > 0.97) continue;
      const upper = (0.8 - 0.24 * x * x - y) / 0.96;
      const lower = (y + 0.8 - 0.22 * x * x) / 0.6;
      const at = rr > 0.82 ? 0.55 : Math.max(0.05, Math.min(upper, lower));
      if (at > 0.93 || Math.abs(y + 0.18 + (x * x - 0.3) * 0.16) < 0.085) continue;
      placed++;
      const nrm = V.add(V.add(V.scale(ex, x), V.scale(ey, y)), V.scale(gz, Math.sqrt(1 - x * x - y * y)));
      // hairs at the margin sweep outward over the rim so a shut eye melts into the face
      const margin = rr > 0.6;
      let comb = margin ? V.add(V.scale(ex, x), V.scale(ey, y)) : [s * 0.35, upper < lower ? -1 : 0.6, -0.15];
      comb = V.norm(V.sub(comb, V.scale(nrm, V.dot(comb, nrm))));
      const color = V.scale(V.lerp(COAT.ring, COAT.brown, rng() * (margin ? 0.55 : 0.9)), 0.75 + rng() * 0.4);
      lids.push(
        ...V.add(c, V.scale(nrm, EYE.r * 1.004)), ...nrm, ...comb, 0, 0, 0, ...color, rng(),
        (margin ? 0.034 : 0.014) + rng() * 0.012, 0.0024, 0.9, -(1 + at), BONE.head, BONE.head, 1,
      );
    }
  }
  const data = new Float32Array(made * STRAND_FLOATS + lids.length);
  data.set(out.subarray(0, made * STRAND_FLOATS));
  data.set(lids, made * STRAND_FLOATS);
  return { data, count: made, lidCount: lids.length / STRAND_FLOATS };
}

// ---------------------------------------------------------------- eyes
function eyeMesh() {
  const data = [], index = [];
  const N = 48, M = 48;
  let base = 0;
  for (const s of [1, -1]) {
    const c = [EYE.c[0] * s, EYE.c[1], EYE.c[2]];
    const gz = [EYE.gaze[0] * s, EYE.gaze[1], EYE.gaze[2]];
    const ex = V.norm(V.cross([0, 1, 0], gz));
    const ey = V.cross(gz, ex);
    for (let j = 0; j <= M; j++) {
      const th = (j / M) * Math.PI; // angle from the gaze axis
      for (let i = 0; i <= N; i++) {
        const ph = (i / N) * Math.PI * 2;
        const l = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
        const nrm = V.add(V.add(V.scale(ex, l[0]), V.scale(ey, l[1])), V.scale(gz, l[2]));
        data.push(...V.add(c, V.scale(nrm, EYE.r)), ...nrm, ...l);
      }
    }
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const a = base + j * (N + 1) + i, b = a + N + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    base += (M + 1) * (N + 1);
  }
  return { data: new Float32Array(data), index: new Uint32Array(index) };
}

// ---------------------------------------------------------------- whiskers
function makeWhiskers() {
  const rng = makeRng(99);
  const list = [];
  const onSkin = (p) => {
    let q = p;
    for (let i = 0; i < 4; i++) q = V.sub(q, V.scale(gradient(bodySDF, ...q), bodySDF(...q)));
    return q;
  };
  for (const s of [1, -1]) {
    const add = (root, dir, len, width, bone, droop) => {
      const d = V.norm([dir[0] * s, dir[1], dir[2]]);
      list.push({
        root: onSkin([root[0] * s, root[1], root[2]]), dir: d, len, width, bone, s,
        bend: [(rng() - 0.5) * 0.08 * len, -droop * len, -0.3 * len],
        shade: rng() < 0.16 ? 0.35 : 0.85 + rng() * 0.15,
        phase: rng() * 6.28,
      });
    };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const back = col / 4;
        add(
          [0.055 + col * 0.027, 1.615 - row * 0.027 + col * 0.005, 0.9 - col * 0.033 - row * 0.008],
          [0.85 + rng() * 0.25, 0.2 - row * 0.17 + (rng() - 0.5) * 0.14, 0.62 - back * 0.5 + (rng() - 0.5) * 0.18],
          0.16 + back * 0.44 + rng() * 0.2, 0.0018 + back * 0.0018, BONE.muzzle, 0.13 + row * 0.08 + back * 0.12,
        );
      }
    }
    for (let i = 0; i < 5; i++) { // above the eyes
      add([0.27 + i * 0.033, 1.99 - Math.abs(i - 2) * 0.008, 0.47 - i * 0.018], [0.5 + i * 0.1, 0.75 - rng() * 0.2, 0.55], 0.14 + rng() * 0.14, 0.0022, BONE.head, -0.02);
    }
    for (let i = 0; i < 4; i++) { // cheek
      add([0.5, 1.6 - i * 0.04, 0.33 - i * 0.02], [1, 0.05 - i * 0.12, 0.2], 0.2 + rng() * 0.16, 0.002, BONE.head, 0.15);
    }
    for (let i = 0; i < 6; i++) { // chin
      add([0.025 + rng() * 0.09, 1.47 - rng() * 0.04, 0.73 - rng() * 0.06], [0.4, -0.7, 0.55], 0.07 + rng() * 0.07, 0.0017, BONE.head, 0.15);
    }
  }
  return list;
}
