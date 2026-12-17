// Small math helpers (vec3 as arrays, mat3/mat4 as column-major Float32Array)
var MX = (function () {
  'use strict';

  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vcross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function vlen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
  function vnorm(a) {
    var l = vlen(a);
    if (l < 1e-12) return [0, 0, 0];
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  // ---------- mat3 (column major) ----------
  function m3() { return new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]); }
  function m3mul(a, b) {
    var o = new Float32Array(9);
    for (var c = 0; c < 3; c++) {
      for (var r = 0; r < 3; r++) {
        o[c * 3 + r] = a[0 * 3 + r] * b[c * 3 + 0] + a[1 * 3 + r] * b[c * 3 + 1] + a[2 * 3 + r] * b[c * 3 + 2];
      }
    }
    return o;
  }
  function m3mulv(m, v) {
    return [
      m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
      m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
      m[2] * v[0] + m[5] * v[1] + m[8] * v[2]
    ];
  }
  function m3rotX(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([1, 0, 0, 0, c, s, 0, -s, c]);
  }
  function m3rotY(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 1, 0, s, 0, c]);
  }
  function m3rotZ(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return new Float32Array([c, s, 0, -s, c, 0, 0, 0, 1]);
  }
  function m3fromBasis(x, y, z) {
    // columns
    return new Float32Array([x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]]);
  }
  function m3euler(pitchX, yawY, rollZ) {
    return m3mul(m3rotY(yawY), m3mul(m3rotX(pitchX), m3rotZ(rollZ)));
  }

  // ---------- mat4 (column major) ----------
  function m4() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  function m4mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }
  function m4perspective(fovy, aspect, near, far) {
    var f = 1.0 / Math.tan(fovy * 0.5);
    var o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f;
    o[10] = (far + near) / (near - far);
    o[11] = -1;
    o[14] = (2 * far * near) / (near - far);
    return o;
  }
  function m4ortho(l, r, b, t, n, f) {
    var o = new Float32Array(16);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = 2 / (n - f);
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (n - f);
    o[15] = 1;
    return o;
  }
  function m4lookAt(eye, center, up) {
    var z = vnorm(vsub(eye, center));
    var x = vnorm(vcross(up, z));
    var y = vcross(z, x);
    var o = new Float32Array(16);
    o[0] = x[0]; o[1] = y[0]; o[2] = z[0]; o[3] = 0;
    o[4] = x[1]; o[5] = y[1]; o[6] = z[1]; o[7] = 0;
    o[8] = x[2]; o[9] = y[2]; o[10] = z[2]; o[11] = 0;
    o[12] = -vdot(x, eye); o[13] = -vdot(y, eye); o[14] = -vdot(z, eye); o[15] = 1;
    return o;
  }
  function m4translation(t) {
    var o = m4();
    o[12] = t[0]; o[13] = t[1]; o[14] = t[2];
    return o;
  }
  function m3fromMat4(m) {
    return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
  }

  // smooth pseudo random helpers (CPU side)
  function hash1(n) {
    var s = Math.sin(n * 127.1) * 43758.5453123;
    return s - Math.floor(s);
  }
  function hash2(a, b) {
    var s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  }
  // smooth 1D value noise (continuous, deterministic)
  function noise1(x) {
    var i = Math.floor(x), f = x - i;
    var u = f * f * (3 - 2 * f);
    return mix(hash1(i), hash1(i + 1), u);
  }
  // smooth 1D noise in [-1,1] built from sines with irrational ratios
  function wobble(t, seed) {
    return (Math.sin(t * 1.0 + seed * 2.3) * 0.5 +
      Math.sin(t * 2.137 + seed * 5.1) * 0.28 +
      Math.sin(t * 4.317 + seed * 9.7) * 0.14 +
      Math.sin(t * 7.913 + seed * 17.3) * 0.08);
  }

  return {
    clamp: clamp, mix: mix, smoothstep: smoothstep,
    vadd: vadd, vsub: vsub, vscale: vscale, vdot: vdot, vcross: vcross, vlen: vlen, vnorm: vnorm,
    m3: m3, m3mul: m3mul, m3mulv: m3mulv, m3rotX: m3rotX, m3rotY: m3rotY, m3rotZ: m3rotZ,
    m3fromBasis: m3fromBasis, m3euler: m3euler,
    m4: m4, m4mul: m4mul, m4perspective: m4perspective, m4ortho: m4ortho, m4lookAt: m4lookAt,
    m4translation: m4translation, m3fromMat4: m3fromMat4,
    hash1: hash1, hash2: hash2, noise1: noise1, wobble: wobble
  };
})();
