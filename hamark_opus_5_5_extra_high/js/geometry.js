'use strict';
// Mesh generation: surface nets over the SDFs, plus eyes, ears and the strand textures.
(function (HM) {
const { clamp, mix, smoothstep, v3 } = HM;

HM.surfaceNets = function (f, min, max, h) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1;
  const ny = Math.ceil((max[1] - min[1]) / h) + 1;
  const nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const F = new Float32Array(nx * ny * nz);
  let o = 0;
  for (let k = 0; k < nz; k++) {
    const z = min[2] + k * h;
    for (let j = 0; j < ny; j++) {
      const y = min[1] + j * h;
      for (let i = 0; i < nx; i++) F[o++] = f(min[0] + i * h, y, z);
    }
  }
  const sy = nx, sz = nx * ny;
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cell = new Int32Array(cx * cy * cz).fill(-1);
  const P = [];
  const cOff = [0, 1, sy, 1 + sy, sz, 1 + sz, sy + sz, 1 + sy + sz];
  const cPos = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const val = new Float64Array(8);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    const base = i + j * sy + k * sz;
    let neg = 0;
    for (let c = 0; c < 8; c++) { const v = F[base + cOff[c]]; val[c] = v; if (v < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let ax = 0, ay = 0, az = 0, n = 0;
    for (let e = 0; e < 12; e++) {
      const a = E[e][0], b = E[e][1], va = val[a], vb = val[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb), A = cPos[a], B = cPos[b];
      ax += A[0] + t * (B[0] - A[0]); ay += A[1] + t * (B[1] - A[1]); az += A[2] + t * (B[2] - A[2]); n++;
    }
    cell[i + cx * (j + cy * k)] = P.length / 3;
    P.push(min[0] + (i + ax / n) * h, min[1] + (j + ay / n) * h, min[2] + (k + az / n) * h);
  }
  const C = (i, j, k) => cell[i + cx * (j + cy * k)];
  const Q = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const base = i + j * sy + k * sz;
    const in0 = F[base] < 0;
    if (i < cx && j > 0 && j < cy && k > 0 && k < cz && in0 !== (F[base + 1] < 0)) {
      const a = C(i, j - 1, k - 1), b = C(i, j, k - 1), c = C(i, j, k), d = C(i, j - 1, k);
      if (in0) Q.push(a, b, c, d); else Q.push(a, d, c, b);
    }
    if (j < cy && i > 0 && i < cx && k > 0 && k < cz && in0 !== (F[base + sy] < 0)) {
      const a = C(i - 1, j, k - 1), b = C(i - 1, j, k), c = C(i, j, k), d = C(i, j, k - 1);
      if (in0) Q.push(a, b, c, d); else Q.push(a, d, c, b);
    }
    if (k < cz && i > 0 && i < cx && j > 0 && j < cy && in0 !== (F[base + sz] < 0)) {
      const a = C(i - 1, j - 1, k), b = C(i, j - 1, k), c = C(i, j, k), d = C(i - 1, j, k);
      if (in0) Q.push(a, b, c, d); else Q.push(a, d, c, b);
    }
  }
  const nv = P.length / 3;
  const pos = new Float32Array(P), nrm = new Float32Array(nv * 3);
  const e = h * 0.05;
  const grad = (x, y, z) => [
    (f(x + e, y, z) - f(x - e, y, z)) / (2 * e),
    (f(x, y + e, z) - f(x, y - e, z)) / (2 * e),
    (f(x, y, z + e) - f(x, y, z - e)) / (2 * e)];
  for (let v = 0; v < nv; v++) {
    const x0 = pos[v * 3], y0 = pos[v * 3 + 1], z0 = pos[v * 3 + 2];
    let x = x0, y = y0, z = z0;
    for (let it = 0; it < 4; it++) {
      const d = f(x, y, z), g = grad(x, y, z), g2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
      if (g2 < 1e-12) break;
      x -= d * g[0] / g2; y -= d * g[1] / g2; z -= d * g[2] / g2;
    }
    if (Math.hypot(x - x0, y - y0, z - z0) < h) { pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; }
    const g = v3.norm(grad(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]));
    nrm[v * 3] = g[0]; nrm[v * 3 + 1] = g[1]; nrm[v * 3 + 2] = g[2];
  }
  const idx = new Uint32Array(Q.length / 4 * 6);
  const D = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  for (let q = 0, w = 0; q < Q.length; q += 4) {
    const a = Q[q], b = Q[q + 1], c = Q[q + 2], d = Q[q + 3];
    if (D(a, c) <= D(b, d)) { idx[w++] = a; idx[w++] = b; idx[w++] = c; idx[w++] = a; idx[w++] = c; idx[w++] = d; }
    else { idx[w++] = a; idx[w++] = b; idx[w++] = d; idx[w++] = b; idx[w++] = c; idx[w++] = d; }
  }
  return { pos, nrm, idx, count: nv };
};

HM.uvSphere = function (r, nu, nv) {
  const pos = [], nrm = [], idx = [];
  for (let j = 0; j <= nv; j++) {
    const th = j / nv * Math.PI;
    for (let i = 0; i <= nu; i++) {
      const ph = i / nu * Math.PI * 2;
      // pole along +z (the look direction of the eye)
      const n = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      nrm.push(...n); pos.push(n[0] * r, n[1] * r, n[2] * r);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + nu + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
};

// Thin cupped pinna. Local frame: base at origin, +y up the ear, +z = where the opening faces.
HM.earMesh = function () {
  const NU = 22, NV = 64;
  const P = (u, th) => {
    const rx = 0.60, ry = 0.66;
    const wob = 1 + 0.03 * Math.sin(th * 3.0 + 0.5);
    const x = Math.sin(th) * rx * u * wob;
    const y = 0.60 + Math.cos(th) * ry * u * wob;
    // bowl, deeper toward the base, the rim rolls slightly forward
    let z = -0.30 * (1 - u * u) - 0.10 * Math.max(0, -Math.cos(th)) * u;
    z += 0.05 * Math.pow(u, 6);
    // fold where the ear meets the head
    z -= 0.10 * Math.max(0, -Math.cos(th)) * u * u * Math.abs(Math.sin(th));
    return [x, y, z];
  };
  const pos = [], nrm = [], uv = [], idx = [];
  for (let j = 0; j <= NU; j++) {
    const u = Math.max(j / NU, 0.002);
    for (let i = 0; i <= NV; i++) {
      const th = i / NV * Math.PI * 2;
      const p = P(u, th);
      const du = v3.sub(P(Math.min(u + 0.01, 1), th), P(Math.max(u - 0.01, 0.0), th));
      const dt = v3.sub(P(u, th + 0.01), P(u, th - 0.01));
      let n = v3.norm(v3.cross(dt, du));
      if (n[2] < 0 && u < 0.05) n = [0, 0, 1];
      pos.push(...p); nrm.push(...n); uv.push(u, i / NV, 0);
    }
  }
  for (let j = 0; j < NU; j++) for (let i = 0; i < NV; i++) {
    const a = j * (NV + 1) + i, b = a + NV + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  // make normals face +z (the concave front)
  for (let i = 0; i < nrm.length; i += 3) if (nrm[i + 2] < 0 && Math.abs(nrm[i + 2]) > 0.2) { nrm[i] *= -1; nrm[i + 1] *= -1; nrm[i + 2] *= -1; }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), ex: new Float32Array(uv), idx: new Uint32Array(idx) };
};

// Tileable 3D Worley texture. mode 0: R = distance to nearest feature (cells), GBA = random ids.
// mode 1: RGB = offset to the nearest feature (cells, /1.5 packed), A = id.
HM.cellTexture3D = function (N, G, seed, mode) {
  const rnd = HM.rng(seed);
  const n3 = G * G * G;
  const px = new Float32Array(n3), py = new Float32Array(n3), pz = new Float32Array(n3);
  const id = new Uint8Array(n3 * 3);
  for (let c = 0; c < n3; c++) {
    px[c] = rnd(); py[c] = rnd(); pz[c] = rnd();
    id[c * 3] = rnd() * 255; id[c * 3 + 1] = rnd() * 255; id[c * 3 + 2] = rnd() * 255;
  }
  const data = new Uint8Array(N * N * N * 4);
  const s = G / N;
  let o = 0;
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * s, y = (j + 0.5) * s, z = (k + 0.5) * s;
    const ci = Math.floor(x), cj = Math.floor(y), ck = Math.floor(z);
    let best = 1e9, bc = 0, bx = 0, by = 0, bz = 0;
    for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = ci + di, b = cj + dj, c = ck + dk;
      const wa = ((a % G) + G) % G, wb = ((b % G) + G) % G, wc = ((c % G) + G) % G;
      const cell = wa + G * (wb + G * wc);
      const fx = a + px[cell] - x, fy = b + py[cell] - y, fz = c + pz[cell] - z;
      const d2 = fx * fx + fy * fy + fz * fz;
      if (d2 < best) { best = d2; bc = cell; bx = fx; by = fy; bz = fz; }
    }
    if (mode === 0) {
      data[o] = Math.min(255, Math.sqrt(best) * 255);
      data[o + 1] = id[bc * 3]; data[o + 2] = id[bc * 3 + 1]; data[o + 3] = id[bc * 3 + 2];
    } else {
      data[o] = clamp((bx / 1.5) * 127.5 + 127.5, 0, 255);
      data[o + 1] = clamp((by / 1.5) * 127.5 + 127.5, 0, 255);
      data[o + 2] = clamp((bz / 1.5) * 127.5 + 127.5, 0, 255);
      data[o + 3] = id[bc * 3];
    }
    o += 4;
  }
  return data;
};

// ---------------------------------------------------------------- hamster assembly
HM.buildHamster = function () {
  const S = HM.shape;
  S.init();
  const t0 = performance.now();
  const m = HM.surfaceNets(S.sdf, [-5.6, 0.25, -3.75], [6.95, 6.55, 3.75], 0.095);
  const n = m.count;
  const rest = m.pos, nrm = m.nrm;
  const fur = new Float32Array(n * 4), aux = new Float32Array(n * 4), comb = new Float32Array(n * 3), wts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = [rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]];
    const q = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
    const a = S.furAt(p, q);
    fur[i * 4] = a.len; fur[i * 4 + 1] = a.ventral; fur[i * 4 + 2] = a.stripe; fur[i * 4 + 3] = a.tone;
    comb[i * 3] = a.comb[0]; comb[i * 3 + 1] = a.comb[1]; comb[i * 3 + 2] = a.comb[2];
    aux[i * 4] = S.ao(S.sdf, p, q); aux[i * 4 + 1] = a.skin; aux[i * 4 + 2] = a.clump; aux[i * 4 + 3] = 0;
    const w = S.weights(p);
    wts[i * 3] = w[0]; wts[i * 3 + 1] = w[1]; wts[i * 3 + 2] = w[2];
  }
  const body = { count: n, rest, nrm, comb, fur, aux, wts, idx: m.idx };

  const hm = HM.surfaceNets(S.hand, [-0.45, -0.32, -0.5], [1.0, 0.28, 0.5], 0.0105);
  const hex = new Float32Array(hm.count * 3);
  for (let i = 0; i < hm.count; i++) {
    const p = [hm.pos[i * 3], hm.pos[i * 3 + 1], hm.pos[i * 3 + 2]];
    const q = [hm.nrm[i * 3], hm.nrm[i * 3 + 1], hm.nrm[i * 3 + 2]];
    hex[i * 3] = S.ao((x, y, z) => S.hand(x, y, z), p, q) * 0.5 + 0.5;
    hex[i * 3 + 1] = S.handClaw(p);
    hex[i * 3 + 2] = smoothstep(0.05, -0.25, p[0]); // wrist end (fur covered)
  }
  const hand = { pos: hm.pos, nrm: hm.nrm, ex: hex, idx: hm.idx };

  const fm = HM.surfaceNets(S.foot, [-0.3, -0.25, -0.55], [1.75, 0.25, 0.55], 0.012);
  const fex = new Float32Array(fm.count * 3);
  for (let i = 0; i < fm.count; i++) {
    const p = [fm.pos[i * 3], fm.pos[i * 3 + 1], fm.pos[i * 3 + 2]];
    fex[i * 3] = 1; fex[i * 3 + 1] = S.footClaw(p); fex[i * 3 + 2] = smoothstep(0.9, 0.3, p[0]);
  }
  const foot = { pos: fm.pos, nrm: fm.nrm, ex: fex, idx: fm.idx };

  console.log('hamster built in', (performance.now() - t0).toFixed(0), 'ms; body verts', n, 'tris', m.idx.length / 3,
    'hand verts', hm.count, 'foot verts', fm.count);
  return { body, hand, foot, eye: HM.uvSphere(1, 64, 48), ear: HM.earMesh(), whiskers: S.makeWhiskers() };
};

// mirror a mesh across z (left side), flipping winding
HM.mirrorZ = function (m) {
  const pos = m.pos.slice(), nrm = m.nrm.slice();
  for (let i = 2; i < pos.length; i += 3) { pos[i] = -pos[i]; nrm[i] = -nrm[i]; }
  const idx = m.idx.slice();
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  return { pos, nrm, ex: m.ex, idx };
};

})(window.HM);
