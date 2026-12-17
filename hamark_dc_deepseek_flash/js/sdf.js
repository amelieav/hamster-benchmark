// Hamster signed distance field + per-vertex region attributes.
// Object space: x = right, y = up (ground at y = 0), z = forward (nose toward +z).
// Units: 1 unit = 10 cm. Body length (nose to rump) ~= 1.45 units.
var HAM = (function () {
  'use strict';

  var clamp = MX.clamp, mix = MX.mix, smoothstep = MX.smoothstep;
  var vdot = MX.vdot, vcross = MX.vcross, vnorm = MX.vnorm, vsub = MX.vsub, vscale = MX.vscale;

  // ------------------------------------------------------------------ SDF prims
  function smin(a, b, k) {
    var h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
    return mix(b, a, h) - k * h * (1 - h);
  }
  function smax(a, b, k) { return -smin(-a, -b, k); }

  function sdEll(px, py, pz, cx, cy, cz, rx, ry, rz) {
    var x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz;
    var k0 = Math.sqrt(x * x + y * y + z * z);
    var k1 = Math.sqrt(x * x / (rx * rx) + y * y / (ry * ry) + z * z / (rz * rz));
    if (k1 < 1e-9) return -Math.min(rx, Math.min(ry, rz));
    return k0 * (k0 - 1.0) / k1;
  }
  function sdSph(px, py, pz, cx, cy, cz, r) {
    var dx = px - cx, dy = py - cy, dz = pz - cz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }
  function sdCap(px, py, pz, ax, ay, az, bx, by, bz, r) {
    var pax = px - ax, pay = py - ay, paz = pz - az;
    var bax = bx - ax, bay = by - ay, baz = bz - az;
    var t = (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    var dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  }
  function sdEllLocal(lx, ly, lz, rx, ry, rz) {
    var x = lx / rx, y = ly / ry, z = lz / rz;
    var k0 = Math.sqrt(x * x + y * y + z * z);
    var k1 = Math.sqrt(x * x / (rx * rx) + y * y / (ry * ry) + z * z / (rz * rz));
    if (k1 < 1e-9) return -Math.min(rx, Math.min(ry, rz));
    return k0 * (k0 - 1.0) / k1;
  }

  // ------------------------------------------------------------------ anatomy constants
  var EYE = { x: 0.125, y: 0.566, z: 0.674, r: 0.036 };
  var NOSE = { x: 0.0, y: 0.487, z: 0.795 };
  var TAILC = [0.0, 0.295, -0.715];

  // ear frames (local x = across ear, y = along ear up, z = ear facing direction)
  var EARS = [];
  (function () {
    for (var s = -1; s <= 1; s += 2) {
      var c = [s * 0.128, 0.688, 0.500];
      var f = vnorm([s * 0.50, 0.32, 0.80]);          // ear faces forward + outward + slightly up
      var up = [s * 0.32, 1.0, -0.10];
      var d = vdot(up, f);
      var u = vnorm(vsub(up, vscale(f, d)));           // orthogonalised ear "up"
      var r = vnorm(vcross(u, f));                     // ear "across"
      EARS.push({ c: c, r: r, u: u, f: f, side: s });
    }
  })();

  var EAR_RX = 0.050, EAR_RY = 0.074, EAR_RZ = 0.0135;

  // ------------------------------------------------------------------ the hamster
  function field(x, y, z) {
    var ax = Math.abs(x);

    // ---------------- torso ----------------
    var d = sdEll(x, y, z, 0.0, 0.425, -0.150, 0.300, 0.298, 0.430);
    d = smin(d, sdEll(x, y, z, 0.0, 0.400, -0.375, 0.288, 0.300, 0.300), 0.10);   // rump
    d = smin(d, sdEll(x, y, z, 0.0, 0.430, 0.120, 0.272, 0.262, 0.235), 0.10);    // chest
    d = smin(d, sdEll(x, y, z, 0.0, 0.470, 0.300, 0.212, 0.212, 0.200), 0.12);    // shoulders / neck
    // slight spine ridge
    d = smin(d, sdCap(x, y, z, 0.0, 0.700, 0.16, 0.0, 0.660, -0.34, 0.055), 0.07);

    // ---------------- head ----------------
    var h = sdEll(x, y, z, 0.0, 0.520, 0.550, 0.200, 0.186, 0.210);
    h = smin(h, sdEll(x, y, z, 0.0, 0.468, 0.712, 0.100, 0.082, 0.104), 0.065);   // muzzle
    h = smin(h, sdEll(ax, y, z, 0.104, 0.452, 0.600, 0.104, 0.100, 0.106), 0.070); // cheeks (pouches)
    h = smin(h, sdEll(x, y, z, 0.0, 0.402, 0.688, 0.076, 0.046, 0.076), 0.050);   // lower jaw / chin
    h = smin(h, sdEll(x, y, z, 0.0, 0.442, 0.762, 0.050, 0.030, 0.048), 0.030);   // upper lip
    h = smin(h, sdEll(x, y, z, 0.0, 0.487, 0.795, 0.043, 0.036, 0.030), 0.020);   // nose
    h = smin(h, sdEll(ax, y, z, 0.070, 0.585, 0.660, 0.062, 0.050, 0.060), 0.045); // brow
    // nostrils
    h = smax(h, -sdEll(ax, y, z, 0.016, 0.498, 0.817, 0.0085, 0.0075, 0.0095), 0.005);
    // mouth crease + philtrum
    var mouth = Math.min(
      sdCap(x, y, z, 0.0, 0.430, 0.770, 0.058, 0.418, 0.700, 0.0072),
      sdCap(x, y, z, 0.0, 0.430, 0.770, -0.058, 0.418, 0.700, 0.0072)
    );
    mouth = Math.min(mouth, sdCap(x, y, z, 0.0, 0.452, 0.790, 0.0, 0.430, 0.770, 0.0048));
    h = smax(h, -mouth, 0.010);

    // ears
    for (var e = 0; e < 2; e++) {
      var E = EARS[e];
      var dx = x - E.c[0], dy = y - E.c[1], dz = z - E.c[2];
      var lx = dx * E.r[0] + dy * E.r[1] + dz * E.r[2];
      var ly = dx * E.u[0] + dy * E.u[1] + dz * E.u[2];
      var lz = dx * E.f[0] + dy * E.f[1] + dz * E.f[2];
      var ear = sdEllLocal(lx, ly, lz, EAR_RX, EAR_RY, EAR_RZ);
      var cup = sdEllLocal(lx, ly - 0.004, lz - 0.010, 0.033, 0.050, 0.015);
      ear = Math.max(ear, -cup);
      h = smin(h, ear, 0.022);
    }

    // eye sockets
    h = smax(h, -sdSph(ax, y, z, EYE.x, EYE.y, EYE.z, 0.044), 0.018);

    d = smin(d, h, 0.070);

    // ---------------- legs & paws ----------------
    var leg = sdCap(ax, y, z, 0.172, 0.345, 0.250, 0.185, 0.082, 0.392, 0.054);
    leg = smin(leg, sdEll(ax, y, z, 0.185, 0.048, 0.435, 0.052, 0.026, 0.072), 0.028);
    var hind = sdEll(ax, y, z, 0.222, 0.285, -0.318, 0.124, 0.153, 0.168);
    hind = smin(hind, sdCap(ax, y, z, 0.242, 0.200, -0.282, 0.250, 0.078, -0.118, 0.054), 0.050);
    hind = smin(hind, sdEll(ax, y, z, 0.252, 0.037, -0.052, 0.050, 0.026, 0.098), 0.028);
    d = smin(d, smin(leg, hind, 0.075), 0.055);

    // ---------------- tail ----------------
    var tail = sdCap(x, y, z, 0.0, 0.318, -0.600, 0.0, 0.297, -0.706, 0.030);
    tail = smin(tail, sdSph(x, y, z, TAILC[0], TAILC[1] - 0.004, TAILC[2] - 0.012, 0.031), 0.020);
    d = smin(d, tail, 0.028);

    return d;
  }

  // Gradient via central differences
  function grad(x, y, z) {
    var e = 0.0022;
    var dx = field(x + e, y, z) - field(x - e, y, z);
    var dy = field(x, y + e, z) - field(x, y - e, z);
    var dz = field(x, y, z + e) - field(x, y, z - e);
    var l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-9) return [0, 1, 0];
    return [dx / l, dy / l, dz / l];
  }

  // Vertex AO from the distance field
  function aoAt(x, y, z, nx, ny, nz) {
    var occ = 0.0, sca = 1.0;
    for (var i = 0; i < 5; i++) {
      var h = 0.014 + 0.030 * i;
      var d = field(x + nx * h, y + ny * h, z + nz * h);
      occ += Math.max(0.0, h - d) * sca;
      sca *= 0.72;
    }
    return clamp(1.0 - 2.6 * occ, 0.0, 1.0);
  }

  // ------------------------------------------------------------------ region helpers
  function earInfo(x, y, z) {
    var best = { m: 0, side: 0, lz: 0, ly: 0 };
    for (var e = 0; e < 2; e++) {
      var E = EARS[e];
      var dx = x - E.c[0], dy = y - E.c[1], dz = z - E.c[2];
      var lx = dx * E.r[0] + dy * E.r[1] + dz * E.r[2];
      var ly = dx * E.u[0] + dy * E.u[1] + dz * E.u[2];
      var lz = dx * E.f[0] + dy * E.f[1] + dz * E.f[2];
      var k = Math.sqrt((lx / EAR_RX) * (lx / EAR_RX) + (ly / EAR_RY) * (ly / EAR_RY) + (lz / EAR_RZ) * (lz / EAR_RZ));
      var m = 1.0 - smoothstep(0.80, 1.35, k);
      if (m > best.m) { best.m = m; best.side = E.side; best.lz = lz; best.ly = ly; }
    }
    return best;
  }

  // Per-vertex attribute set. Returns an object with all weights and colours.
  function attrsAt(x, y, z, nx, ny, nz) {
    var ax = Math.abs(x);
    var ear = earInfo(x, y, z);
    var earMask = ear.m;
    var innerW = earMask * smoothstep(0.0035, 0.0115, ear.lz);

    var headW = smoothstep(0.360, 0.575, z) * smoothstep(0.300, 0.420, y);

    var dC1 = Math.sqrt(x * x + (y - 0.440) * (y - 0.440) + (z - 0.100) * (z - 0.100));
    var dC2 = Math.sqrt(x * x + (y - 0.420) * (y - 0.420) + (z + 0.320) * (z + 0.320));
    var breathW = Math.max(1.0 - smoothstep(0.16, 0.40, dC1), 1.0 - smoothstep(0.16, 0.40, dC2));
    breathW *= (1.0 - headW);

    var plantW = smoothstep(0.030, 0.220, y);

    var dNose = Math.sqrt(x * x + (y - NOSE.y) * (y - NOSE.y) + (z - NOSE.z) * (z - NOSE.z));
    var snoutW = 1.0 - smoothstep(0.050, 0.165, dNose);

    var dEye = Math.sqrt((ax - EYE.x) * (ax - EYE.x) + (y - EYE.y) * (y - EYE.y) + (z - EYE.z) * (z - EYE.z));
    var dTail = Math.sqrt(x * x + (y - TAILC[1]) * (y - TAILC[1]) + (z - TAILC[2]) * (z - TAILC[2]));

    // ---- fur length ----
    var L = 0.076;
    L = mix(L, 0.090, smoothstep(0.340, 0.620, y) * (1.0 - smoothstep(0.05, 0.45, z)));  // long back fur
    L = mix(L, 0.062, smoothstep(0.340, 0.170, y));                                        // lower flanks
    L = mix(L, 0.047, headW);                                                              // head
    L = mix(L, 0.030, snoutW * 0.75);
    L = mix(L, 0.005, smoothstep(0.075, 0.038, dNose));                                    // nose tip: bare
    L = mix(L, 0.010, earMask);
    L = mix(L, 0.006, smoothstep(0.062, 0.046, dEye));                                     // bare eye rim
    L = mix(L, 0.018, smoothstep(0.085, 0.055, dTail));                                    // tail
    L = mix(L, 0.048, smoothstep(0.270, 0.110, y) * (1.0 - headW));                        // legs
    L = mix(L, 0.020, smoothstep(0.085, 0.038, y));                                        // paws

    // ---- coat colour weights ----
    var yb = 0.245 + 0.300 * smoothstep(0.10, 0.55, z);
    var whiteW = smoothstep(yb + 0.075, yb - 0.075, y);
    whiteW = Math.max(whiteW, smoothstep(-0.30, -0.72, ny));
    whiteW = Math.max(whiteW, 1.0 - smoothstep(0.045, 0.130, dNose));
    whiteW = Math.max(whiteW, smoothstep(0.575, 0.445, y) * smoothstep(0.44, 0.63, z) * 0.9);
    whiteW = clamp(whiteW, 0.0, 1.0);

    var dorsalW = smoothstep(0.500, 0.680, y) * (1.0 - smoothstep(0.050, 0.170, ax)) * (1.0 - smoothstep(0.30, 0.60, z));
    dorsalW *= (1.0 - 0.65 * headW);
    dorsalW = Math.max(dorsalW, 0.42 * headW * smoothstep(0.560, 0.670, y) * (1.0 - smoothstep(0.055, 0.175, ax)));
    dorsalW = clamp(dorsalW, 0.0, 1.0);

    // ---- mouth line darkening ----
    var m1 = sdCap(x, y, z, 0.0, 0.430, 0.770, 0.058, 0.418, 0.700, 0.0);
    var m2 = sdCap(x, y, z, 0.0, 0.430, 0.770, -0.058, 0.418, 0.700, 0.0);
    var m3 = sdCap(x, y, z, 0.0, 0.452, 0.790, 0.0, 0.430, 0.770, 0.0);
    var lipD = Math.min(m1, Math.min(m2, m3));
    var lipW = 1.0 - smoothstep(0.004, 0.016, lipD);

    // ---- skin regions ----
    var skinW = 0.0, glossW = 0.0;
    var skr = 0.0, skg = 0.0, skb = 0.0;
    var wNose = 1.0 - smoothstep(0.024, 0.046, dNose);
    if (wNose > skinW) { skinW = wNose; skr = 0.52; skg = 0.30; skb = 0.29; glossW = 1.0; }
    var wEyeBowl = 1.0 - smoothstep(0.047, 0.066, dEye);
    if (wEyeBowl > skinW) { skinW = wEyeBowl; skr = 0.085; skg = 0.065; skb = 0.058; glossW = 0.25; }
    var wEarIn = innerW;
    if (wEarIn > skinW) { skinW = wEarIn; skr = 0.74; skg = 0.47; skb = 0.45; glossW = 0.2; }
    var wTail = 1.0 - smoothstep(0.050, 0.082, dTail);
    if (wTail > skinW) { skinW = wTail; skr = 0.66; skg = 0.49; skb = 0.44; glossW = 0.15; }

    // ---- fur flow direction (rest space, tangent) ----
    var fx = 0.0, fy = -0.42, fz = -1.0;
    // legs / paws: fur flows down
    var legW = smoothstep(0.265, 0.120, y) * (1.0 - headW);
    fx = mix(fx, 0.0, legW); fy = mix(fy, -1.0, legW); fz = mix(fz, -0.12, legW);
    // muzzle: fur sweeps back and out
    fx += 0.30 * snoutW * (x >= 0 ? 1 : -1);
    // head: slightly more downward-back
    fy = mix(fy, -0.30, headW * 0.6);
    // project onto tangent plane
    var d = fx * nx + fy * ny + fz * nz;
    fx -= nx * d; fy -= ny * d; fz -= nz * d;
    var fl = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (fl < 1e-6) { fx = 0; fy = 0; fz = -1; fl = 1; }
    fx /= fl; fy /= fl; fz /= fl;

    var ao = aoAt(x, y, z, nx, ny, nz);

    return {
      w0: [headW, breathW, plantW, earMask * ear.side],
      w1: [snoutW, ao, L, skinW],
      coat: [whiteW, dorsalW, lipW, glossW],
      skin: [skr, skg, skb],
      flow: [fx, fy, fz]
    };
  }

  return {
    field: field, grad: grad, attrsAt: attrsAt, earInfo: earInfo, aoAt: aoAt,
    EYE: EYE, NOSE: NOSE, EARS: EARS, TAILC: TAILC
  };
})();
