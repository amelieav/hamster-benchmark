'use strict';
// Renderer: builds the hamster, then every frame poses it, renders shadows, the coat (shells),
// eyes, ears, paws and whiskers into an HDR multisampled target, then depth of field + tone mapping.
(function (HM) {
const { clamp, mix, smoothstep, v3, m3, m4 } = HM;
const canvas = document.getElementById('c');
const msgEl = document.getElementById('msg');
const fail = (m) => { msgEl.textContent = m; msgEl.style.display = 'flex'; console.error(m); };

const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
if (!gl) { fail('This page needs WebGL 2.'); return; }
const hasFloat = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');

// ------------------------------------------------------------------ GL helpers
let cur = null;
function compileShader(type, src, name) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    console.error(name + '\n' + log + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
    throw new Error(name + ': ' + log);
  }
  return s;
}
const isSampler = (t) => t === gl.SAMPLER_2D || t === gl.SAMPLER_3D || t === gl.SAMPLER_2D_SHADOW;
function program(vs, fs, name) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs, name + '.vs'));
  gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs, name + '.fs'));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ' link: ' + gl.getProgramInfoLog(p));
  const u = {};
  let unit = 0;
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size, unit: isSampler(info.type) ? unit++ : -1 };
  }
  return { p, u, name };
}
function use(prog) { gl.useProgram(prog.p); cur = prog; }
function set(name, v) {
  const u = cur.u[name];
  if (!u) return;
  switch (u.type) {
    case gl.FLOAT: if (u.size > 1) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v); break;
    case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
    case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
    case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
    case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
    case gl.INT: gl.uniform1i(u.loc, v); break;
  }
}
const boundSamplers = new Set();
function tex(name, target, t, sampler) {
  const u = cur.u[name];
  if (!u) return;
  gl.activeTexture(gl.TEXTURE0 + u.unit); gl.bindTexture(target, t); gl.uniform1i(u.loc, u.unit);
  if (sampler) { gl.bindSampler(u.unit, sampler); boundSamplers.add(u.unit); }
}
function unbindSamplers() { for (const u of boundSamplers) gl.bindSampler(u, null); boundSamplers.clear(); }
function vbo(data, usage) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW); return b; }
function attrib(loc, buf, size, stride, off) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
}
function ibo(idx) { const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); return b; }
function meshVao(m) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  attrib(0, vbo(m.pos), 3, 0, 0);
  attrib(1, vbo(m.nrm), 3, 0, 0);
  if (m.ex) attrib(2, vbo(m.ex), 3, 0, 0); else gl.vertexAttrib3f(2, 1, 0, 0);
  ibo(m.idx);
  gl.bindVertexArray(null);
  return { vao, n: m.idx.length };
}
function tex2D(w, h, ifmt, fmt, type, filter) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function fbo(colorTex, depthTex) {
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  if (colorTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
  if (depthTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
  return f;
}
function tex3D(data, N, mip) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (mip) gl.generateMipmap(gl.TEXTURE_3D);
  return t;
}

// ------------------------------------------------------------------ build everything
let ham;
try { ham = HM.buildHamster(); } catch (e) { fail('Build failed: ' + e.message); throw e; }
const S = HM.shape, P = S.P;
const B = ham.body;

let progs;
try {
  const SRC = HM.SRC;
  progs = {
    fur: program(SRC.furVS, SRC.furFS, 'fur'),
    strand: program(SRC.strandVS, SRC.strandFS, 'strand'),
    shFur: program(SRC.shadowFurVS, SRC.shadowFS, 'shadowFur'),
    shMesh: program(SRC.shadowMeshVS, SRC.shadowFS, 'shadowMesh'),
    skin: program(SRC.meshVS, SRC.skinFS, 'skin'),
    eye: program(SRC.meshVS, SRC.eyeFS, 'eye'),
    lid: program(SRC.meshVS, SRC.lidFS, 'lid'),
    ear: program(SRC.meshVS, SRC.earFS, 'ear'),
    whisker: program(SRC.whiskerVS, SRC.whiskerFS, 'whisker'),
    floor: program(SRC.floorVS, SRC.floorFS, 'floor'),
    bg: program(SRC.fsTriVS, SRC.bgFS, 'bg'),
    dof: program(SRC.fsTriVS, SRC.dofFS, 'dof'),
    final: program(SRC.fsTriVS, SRC.finalFS, 'final'),
    down: program(SRC.fsTriVS, SRC.downFS, 'down'),
    blur: program(SRC.fsTriVS, SRC.blurFS, 'blur'),
  };
} catch (e) { fail('Shader error: ' + e.message); throw e; }

// strand textures
const strandTex = tex3D(HM.cellTexture3D(96, 12, 11, 0), 96, true);
const clumpTex = tex3D(HM.cellTexture3D(64, 8, 23, 1), 64, false);
// tile sizes (cm): guard hairs ~0.06 cm apart, underfur ~0.028 cm apart, locks 0.35 cm
const FUR_SCALE = [1 / 0.7, 1 / 0.34, 1 / 2.8, 8];
const LAYERS = 72, H_MAX = 1.1;

// body buffers
const bodyDyn = new Float32Array(B.count * 9);
const bodyDynBuf = vbo(bodyDyn, gl.DYNAMIC_DRAW);
// static layout: rest pos (3), fur (4), aux (4), rest-space comb (3) = 14 floats
function staticFur(count, rest, fur, aux, rcomb) {
  const s = new Float32Array(count * 14);
  for (let i = 0; i < count; i++) {
    s.set(rest.subarray(i * 3, i * 3 + 3), i * 14);
    s.set(fur.subarray(i * 4, i * 4 + 4), i * 14 + 3);
    s.set(aux.subarray(i * 4, i * 4 + 4), i * 14 + 7);
    s.set(rcomb.subarray(i * 3, i * 3 + 3), i * 14 + 11);
  }
  return s;
}
function furVao(dynBuf, statBuf, idx) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  attrib(0, dynBuf, 3, 36, 0); attrib(1, dynBuf, 3, 36, 12); attrib(2, dynBuf, 3, 36, 24);
  attrib(3, statBuf, 3, 56, 0); attrib(4, statBuf, 4, 56, 12); attrib(5, statBuf, 4, 56, 28); attrib(6, statBuf, 3, 56, 44);
  ibo(idx);
  gl.bindVertexArray(null);
  return vao;
}
const bodyStatBuf = vbo(staticFur(B.count, B.rest, B.fur, B.aux, B.comb));
const bodyVao = furVao(bodyDynBuf, bodyStatBuf, B.idx);
// stray hairs drawn as lines: STRAND_K per body vertex, STRAND_SEG segments each
const STRAND_K = 1, STRAND_SEG = 4;
const strandVao = gl.createVertexArray(); gl.bindVertexArray(strandVao);
attrib(0, bodyDynBuf, 3, 36, 0); attrib(1, bodyDynBuf, 3, 36, 12); attrib(2, bodyDynBuf, 3, 36, 24);
attrib(4, bodyStatBuf, 4, 56, 12); attrib(5, bodyStatBuf, 4, 56, 28);
for (const l of [0, 1, 2, 4, 5]) gl.vertexAttribDivisor(l, STRAND_K);
gl.bindVertexArray(null);

// arms: two fur-covered tubes regenerated every frame
const AR = 16, AC = 5, AS = 22;
const armRings = AR + 1 + AC, armVerts = armRings * (AS + 1);
const armDyn = new Float32Array(armVerts * 2 * 9);
const armDynBuf = vbo(armDyn, gl.DYNAMIC_DRAW);
const armRest = new Float32Array(armVerts * 2 * 3), armFur = new Float32Array(armVerts * 2 * 4), armAux = new Float32Array(armVerts * 2 * 4);
const armIdx = [];
for (let a = 0; a < 2; a++) {
  const base = a * armVerts;
  for (let r = 0; r < armRings - 1; r++) for (let s = 0; s < AS; s++) {
    const i0 = base + r * (AS + 1) + s, i1 = i0 + AS + 1;
    if (a === 0) armIdx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1); else armIdx.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1);
  }
}
// static per-vertex fur data of the arms (white fur, shorter toward the wrist)
for (let a = 0; a < 2; a++) for (let r = 0; r < armRings; r++) for (let j = 0; j <= AS; j++) {
  const vi = a * armVerts + r * (AS + 1) + j;
  const th = j / AS * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
  const sArc = r <= AR ? r / AR * 2.6 : 2.6 + (r - AR) * 0.05;
  armRest[vi * 3] = sArc + a * 7.3; armRest[vi * 3 + 1] = c * 0.4 + a * 3.1; armRest[vi * 3 + 2] = sn * 0.4;
  armFur[vi * 4] = mix(0.46, 0.16, smoothstep(0.25, 1.0, r / armRings)) * (r > AR + 2 ? 0.3 : 1);
  armFur[vi * 4 + 1] = 1; armFur[vi * 4 + 2] = 0; armFur[vi * 4 + 3] = 0.95 + 0.1 * HM.noise3(sArc * 3, c, sn);
  armAux[vi * 4] = 0.8; armAux[vi * 4 + 1] = 0; armAux[vi * 4 + 2] = 0.7; armAux[vi * 4 + 3] = 0;
}
const armRComb = new Float32Array(armVerts * 2 * 3);
for (let i = 0; i < armVerts * 2; i++) armRComb[i * 3] = 0.85;
const armVao = furVao(armDynBuf, vbo(staticFur(armVerts * 2, armRest, armFur, armAux, armRComb)), new Uint32Array(armIdx));

// rigid meshes
const handMesh = meshVao(ham.hand), footMesh = meshVao(ham.foot), eyeMesh = meshVao(ham.eye), earMesh = meshVao(ham.ear);

// whiskers
const WH = ham.whiskers, WK = 20;
const whiskData = new Float32Array(WH.length * (WK + 1) * 2 * 10);
const whiskBuf = vbo(whiskData, gl.DYNAMIC_DRAW);
const whiskIdx = [];
for (let w = 0; w < WH.length; w++) for (let k = 0; k < WK; k++) {
  const i0 = (w * (WK + 1) + k) * 2;
  whiskIdx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
}
const whiskVao = gl.createVertexArray(); gl.bindVertexArray(whiskVao);
attrib(0, whiskBuf, 3, 40, 0); attrib(1, whiskBuf, 3, 40, 12); attrib(2, whiskBuf, 4, 40, 24);
ibo(new Uint32Array(whiskIdx));
gl.bindVertexArray(null);

// floor
const floorVao = gl.createVertexArray(); gl.bindVertexArray(floorVao);
const FS = 400;
attrib(0, vbo(new Float32Array([-FS, 0, -FS, FS, 0, -FS, FS, 0, FS, -FS, 0, -FS, FS, 0, FS, -FS, 0, FS])), 3, 0, 0);
gl.bindVertexArray(null);
const emptyVao = gl.createVertexArray();

// ------------------------------------------------------------------ scene constants
// optional inspection overrides via the URL, e.g. ?zoom=3&az=0.9 (no UI)
const Q = new URLSearchParams(location.search);
const qn = (k, d) => (Q.has(k) ? parseFloat(Q.get(k)) : d);
const ZOOM = qn('zoom', 1);
const TARGET = ZOOM > 1.2 ? [qn('tx', 4.6), qn('ty', 3.6), qn('tz', 0.6)] : [2.3, 2.9, 0.15];
const CAM_AZ = qn('az', 0.66), CAM_EL = qn('el', 0.19), CAM_DIST = 52, FOVY = 15 / ZOOM * Math.PI / 180;
const EAR_S = 0.88;
const dirFromAngles = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
const L = {
  keyDir: v3.norm(dirFromAngles(1.25, 0.85)), keyCol: [3.2, 3.0, 2.75],
  fillDir: v3.norm(dirFromAngles(0.30, 0.14)), fillCol: [0.62, 0.65, 0.72],
  rimDir: v3.norm(dirFromAngles(3.75, 0.6)), rimCol: [2.6, 2.55, 2.5],
  skyCol: [0.40, 0.41, 0.45], gndCol: [0.50, 0.45, 0.39],
  bgLow: [0.34, 0.30, 0.26], bgHigh: [0.11, 0.105, 0.10], floorCol: [0.36, 0.33, 0.29],
};
const keyRight = v3.norm(v3.cross(L.keyDir, [0, 1, 0]));
const keyUp = v3.cross(keyRight, L.keyDir);

// shadow map
const SHADOW_N = 2048;
const shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_N, SHADOW_N, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
const shadowFbo = fbo(null, shadowTex);
// second view of the same depth map without comparison, for the blocker search
const rawSampler = gl.createSampler();
gl.samplerParameteri(rawSampler, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.samplerParameteri(rawSampler, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
gl.samplerParameteri(rawSampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(rawSampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.samplerParameteri(rawSampler, gl.TEXTURE_COMPARE_MODE, gl.NONE);
const SH_NEAR = 5, SH_FAR = 70;
const shCenter = [0.8, 3.0, 0];
const lightView = m4.lookAt(v3.madd(shCenter, L.keyDir, 35), shCenter, [0, 1, 0]);
const lightVP = m4.mul(m4.ortho(-9.5, 9.5, -9.5, 9.5, SH_NEAR, SH_FAR), lightView);

// ------------------------------------------------------------------ render targets
let W = 0, H = 0, T = null;
function makeTargets() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
  if (w === W && h === H && T) return;
  W = w; H = h; canvas.width = w; canvas.height = h;
  if (T) {
    for (const k of ['color', 'depth', 'dof', 'half', 'q1', 'q2']) gl.deleteTexture(T[k]);
    for (const k of ['msaa', 'resolve', 'dofF', 'halfF', 'q1F', 'q2F']) gl.deleteFramebuffer(T[k]);
    gl.deleteRenderbuffer(T.rbC); gl.deleteRenderbuffer(T.rbD);
  }
  T = {};
  const cfmt = hasFloat ? gl.RGBA16F : gl.RGBA8;
  const ctype = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, cfmt, gl.SAMPLES)[0] || 4);
  T.rbC = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.rbC);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, cfmt, w, h);
  T.rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.rbD);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
  T.msaa = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.msaa);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, T.rbC);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.rbD);
  T.color = tex2D(w, h, cfmt, gl.RGBA, ctype, gl.LINEAR);
  T.depth = tex2D(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
  T.resolve = fbo(T.color, T.depth);
  T.dof = tex2D(w, h, cfmt, gl.RGBA, ctype, gl.LINEAR); T.dofF = fbo(T.dof);
  const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1), qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
  T.half = tex2D(hw, hh, cfmt, gl.RGBA, ctype, gl.LINEAR); T.halfF = fbo(T.half);
  T.q1 = tex2D(qw, qh, cfmt, gl.RGBA, ctype, gl.LINEAR); T.q1F = fbo(T.q1);
  T.q2 = tex2D(qw, qh, cfmt, gl.RGBA, ctype, gl.LINEAR); T.q2F = fbo(T.q2);
  T.hw = hw; T.hh = hh; T.qw = qw; T.qh = qh;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

// ------------------------------------------------------------------ rest frames of attachments
function restFrame(o, Z, upHint) {
  Z = v3.norm(Z);
  let Y = v3.sub(upHint, v3.mul(Z, v3.dot(upHint, Z))); Y = v3.norm(Y);
  return { o, X: v3.cross(Y, Z), Y, Z };
}
const mirrorV = (a) => [a[0], a[1], -a[2]];
const mirrorF = (f) => ({ o: mirrorV(f.o), X: mirrorV(f.X), Y: mirrorV(f.Y), Z: mirrorV(f.Z) });
const eyeRest = restFrame(P.eyeC, P.eyeDir, [0, 1, 0]);
// ear: Y up the ear, Z = where the opening faces
const earRestR = (() => {
  const Y = v3.norm([-0.30, 0.90, 0.30]);
  let Z = v3.norm([1.0, 0.1, 0.42]); Z = v3.norm(v3.sub(Z, v3.mul(Y, v3.dot(Z, Y))));
  return { o: P.earC, X: v3.cross(Y, Z), Y, Z };
})();
function frameFromXY(o, X, Yh) {
  X = v3.norm(X);
  const Y = v3.norm(v3.sub(Yh, v3.mul(X, v3.dot(Yh, X))));
  return { o, X, Y, Z: v3.cross(X, Y) };
}
const footRest = frameFromXY([-0.75, 0.11, 1.68], [1, 0, 0.36], [0, 1, 0]);
const handRest = frameFromXY(P.wristRest, [0.92, -0.36, 0.2], [0.1, 1, 0]);

const def = new HM.Deformer(S);
const anim = new HM.Animator(20251217);
if (Q.has('groom')) anim.next.groom = qn('groom', 1);

function modelOf(f, s) { return m4.fromFrame(f.o, f.X, f.Y, f.Z, s); }
const isMirrored = (f) => v3.dot(v3.cross(f.X, f.Y), f.Z) < 0;

// ------------------------------------------------------------------ per-frame geometry
function buildArm(a, side, shoulder, elbow, wrist, out) {
  const base = a * armVerts;
  const bez = (s) => {
    const u = 1 - s;
    return [u * u * shoulder[0] + 2 * u * s * elbow[0] + s * s * wrist[0],
            u * u * shoulder[1] + 2 * u * s * elbow[1] + s * s * wrist[1],
            u * u * shoulder[2] + 2 * u * s * elbow[2] + s * s * wrist[2]];
  };
  const r0 = 0.40, r1 = 0.19;
  let prevN = null;
  let tEnd = null, pEnd = null, nEnd = null, bEnd = null;
  for (let r = 0; r < armRings; r++) {
    let p, Tg, rad, s;
    if (r <= AR) {
      s = r / AR;
      p = bez(s);
      Tg = v3.norm(v3.sub(bez(Math.min(1, s + 0.01)), bez(Math.max(0, s - 0.01))));
      rad = mix(r0, r1, Math.pow(s, 0.8));
    } else {
      const k = (r - AR) / AC, ph = k * Math.PI / 2;
      s = 1;
      Tg = tEnd; p = v3.madd(pEnd, tEnd, Math.sin(ph) * r1); rad = r1 * Math.cos(ph) + 0.001;
    }
    // parallel-transported frame
    let Nn = prevN || v3.norm(v3.cross(Tg, [0, 0, 1]));
    Nn = v3.norm(v3.sub(Nn, v3.mul(Tg, v3.dot(Nn, Tg))));
    const Bn = v3.cross(Tg, Nn);
    prevN = Nn;
    if (r === AR) { tEnd = Tg; pEnd = p; nEnd = Nn; bEnd = Bn; }
    for (let j = 0; j <= AS; j++) {
      const th = j / AS * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      let nr = v3.add(v3.mul(Nn, c), v3.mul(Bn, sn));
      if (r > AR) { const k = (r - AR) / AC * Math.PI / 2; nr = v3.norm(v3.add(v3.mul(nr, Math.cos(k)), v3.mul(Tg, Math.sin(k)))); }
      const pos = r > AR ? v3.madd(pEnd, nr, r1) : v3.madd(p, nr, rad);
      const comb = v3.mul(v3.norm(v3.sub(Tg, v3.mul(nr, v3.dot(Tg, nr)))), 0.85);
      const o = (base + r * (AS + 1) + j) * 9;
      out[o] = pos[0]; out[o + 1] = pos[1]; out[o + 2] = pos[2];
      out[o + 3] = nr[0]; out[o + 4] = nr[1]; out[o + 5] = nr[2];
      out[o + 6] = comb[0]; out[o + 7] = comb[1]; out[o + 8] = comb[2];
    }
  }
  void nEnd; void bEnd; void side;
}

let pose, frames = {};
function updateGeometry(dt, camPos) {
  pose = anim.update(dt);
  def.setPose(pose);
  def.body(B, bodyDyn);
  gl.bindBuffer(gl.ARRAY_BUFFER, bodyDynBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bodyDyn);

  const headW = [1, 0, 0];
  frames.eyeR = def.frame(eyeRest, headW);
  frames.eyeL = def.frame(mirrorF(eyeRest), headW);
  const earTw = (f, a) => {
    const R = m3.axisAngle(f.X, -a);
    const Y = m3.apply(R, f.Y), Z = m3.apply(R, f.Z);
    return { o: f.o, X: f.X, Y, Z };
  };
  frames.earR = def.frame(earTw(earRestR, pose.earR), headW);
  frames.earL = def.frame(mirrorF(earTw(earRestR, pose.earL)), headW);
  frames.footR = def.frame(footRest, [0, 0, 0]);
  frames.footL = def.frame(mirrorF(footRest), [0, 0, 0]);

  for (const side of [1, -1]) {
    const mir = side < 0 ? mirrorF : (f) => f;
    const fr = def.frame(mir(handRest), [0, 0, 0]);
    frames[side > 0 ? 'handR' : 'handL'] = fr;
    let sh = P.shoulder;
    if (side < 0) sh = mirrorV(sh);
    const shoulder = def.point(sh, [0.25, 0, 0]);
    const wrist = v3.add(v3.madd(fr.o, fr.X, -0.06), v3.mul(fr.Y, 0.05));
    const mid = v3.lerp(shoulder, wrist, 0.5);
    const elbow = v3.add(mid, [-0.45, 0.1, 0.32 * side]);
    buildArm(side > 0 ? 0 : 1, side, shoulder, elbow, wrist, armDyn);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, armDynBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, armDyn);

  // whiskers
  let o = 0;
  for (let w = 0; w < WH.length; w++) {
    const wh = WH[w];
    const ang = (pose.whisk + 0.02 * Math.sin(pose.t * 1.3 + wh.phase)) * wh.side;
    const R = m3.rotY(ang);
    const d = m3.apply(R, wh.dir), cu = m3.apply(R, wh.curl);
    const pts = [];
    for (let k = 0; k <= WK; k++) {
      const s = k / WK;
      const droop = 0.04 * s * s * wh.L;
      const p = v3.add(v3.add(v3.madd(wh.root, d, wh.L * s), v3.mul(cu, wh.k * wh.L * s * s)), [0, -droop, 0]);
      pts.push(def.point(p, [1, 0, 0.25]));
    }
    for (let k = 0; k <= WK; k++) {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(WK, k + 1)];
      const tg = v3.norm(v3.sub(b, a));
      const s = k / WK;
      const width = wh.w0 * (1 - 0.85 * s);
      for (const sd of [-1, 1]) {
        whiskData.set(pts[k], o); whiskData.set(tg, o + 3);
        whiskData[o + 6] = sd; whiskData[o + 7] = width; whiskData[o + 8] = s; whiskData[o + 9] = wh.dark;
        o += 10;
      }
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, whiskBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, whiskData);
  void camPos;
}

// ------------------------------------------------------------------ drawing
function setLights() {
  set('u_keyDir', L.keyDir); set('u_keyCol', L.keyCol);
  set('u_fillDir', L.fillDir); set('u_fillCol', L.fillCol);
  set('u_rimDir', L.rimDir); set('u_rimCol', L.rimCol);
  set('u_skyCol', L.skyCol); set('u_gndCol', L.gndCol);
  set('u_shadowMat', lightVP); set('u_shadowTexel', 1 / SHADOW_N); set('u_shadowDepthPerCm', 1 / (SH_FAR - SH_NEAR));
  tex('u_shadowMap', gl.TEXTURE_2D, shadowTex);
}
function drawMesh(m, model, mirrored) {
  set('u_model', model);
  gl.frontFace(mirrored ? gl.CW : gl.CCW);
  gl.bindVertexArray(m.vao);
  gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0);
  gl.frontFace(gl.CCW);
}

function shadowPass() {
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.viewport(0, 0, SHADOW_N, SHADOW_N);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
  use(progs.shFur); set('u_lightVP', lightVP); set('u_push', 0.5);
  gl.bindVertexArray(bodyVao); gl.drawElements(gl.TRIANGLES, B.idx.length, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(armVao); gl.drawElements(gl.TRIANGLES, armIdx.length, gl.UNSIGNED_INT, 0);
  use(progs.shMesh); set('u_lightVP', lightVP);
  for (const k of ['handR', 'handL']) drawMesh(handMesh, modelOf(frames[k], 1), false);
  for (const k of ['footR', 'footL']) drawMesh(footMesh, modelOf(frames[k], 1), false);
  for (const k of ['earR', 'earL']) drawMesh(earMesh, modelOf(frames[k], EAR_S), false);
  gl.disable(gl.POLYGON_OFFSET_FILL);
}

let viewProj, camPos, focusDist;
function mainPass(time) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.msaa);
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // backdrop
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  use(progs.bg); set('u_bgLow', L.bgLow); set('u_bgHigh', L.bgHigh); set('u_res', [W, H]);
  gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
  // floor
  use(progs.floor); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  set('u_bgLow', L.bgLow); set('u_bgHigh', L.bgHigh); set('u_res', [W, H]); set('u_floorCol', L.floorCol);
  const occ = [];
  const occSrc = [[-1.95, 3.0, 0, 3.7], [0.55, 2.9, 0, 3.3], [4.0, 3.6, 0, 2.3], [-2.0, 1.9, 1.75, 2.2], [-2.0, 1.9, -1.75, 2.2]];
  for (const s of occSrc) { const c = def.point([s[0], s[1], s[2]], S.weights(s)); occ.push(c[0], c[1], c[2], s[3]); }
  set('u_occ', new Float32Array(occ));
  tex('u_shadowRaw', gl.TEXTURE_2D, shadowTex, rawSampler);
  set('u_lightSize', 0.32 / (19 / SHADOW_N));
  gl.bindVertexArray(floorVao); gl.drawArrays(gl.TRIANGLES, 0, 6);
  unbindSamplers();

  gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
  // coat base (skin)
  use(progs.fur); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  tex('u_strand', gl.TEXTURE_3D, strandTex); tex('u_clump', gl.TEXTURE_3D, clumpTex);
  set('u_furScale', FUR_SCALE); set('u_noseTip', P.noseTip); set('u_layers', LAYERS); set('u_hMax', H_MAX); set('u_time', time); set('u_wind', [0, 0, 0]);
  set('u_base', 1);
  gl.bindVertexArray(bodyVao); gl.drawElements(gl.TRIANGLES, B.idx.length, gl.UNSIGNED_INT, 0);
  gl.frontFace(gl.CCW);
  gl.bindVertexArray(armVao); gl.drawElements(gl.TRIANGLES, armIdx.length, gl.UNSIGNED_INT, 0);

  // paws
  use(progs.skin); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  set('u_tint', [0.80, 0.47, 0.42]);
  drawMesh(handMesh, modelOf(frames.handR, 1), isMirrored(frames.handR));
  drawMesh(handMesh, modelOf(frames.handL, 1), isMirrored(frames.handL));
  drawMesh(footMesh, modelOf(frames.footR, 1), isMirrored(frames.footR));
  drawMesh(footMesh, modelOf(frames.footL, 1), isMirrored(frames.footL));

  // eyes
  use(progs.eye); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  set('u_keyUp', keyUp); set('u_keyRight', keyRight); set('u_bgLow', L.bgLow); set('u_bgHigh', L.bgHigh); set('u_floorCol', L.floorCol);
  for (const k of ['eyeR', 'eyeL']) drawMesh(eyeMesh, modelOf(frames[k], P.eyeR), isMirrored(frames[k]));
  use(progs.lid); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos); set('u_furCol', [0.25, 0.125, 0.045]);
  set('u_blink', pose.blinkR); drawMesh(eyeMesh, modelOf(frames.eyeR, P.eyeR * 1.05), isMirrored(frames.eyeR));
  set('u_blink', pose.blinkL); drawMesh(eyeMesh, modelOf(frames.eyeL, P.eyeR * 1.05), isMirrored(frames.eyeL));

  // ears (two-sided)
  gl.disable(gl.CULL_FACE);
  use(progs.ear); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  drawMesh(earMesh, modelOf(frames.earR, EAR_S), isMirrored(frames.earR));
  drawMesh(earMesh, modelOf(frames.earL, EAR_S), isMirrored(frames.earL));
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  gl.enable(gl.CULL_FACE);

  // coat shells
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  use(progs.fur); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  tex('u_strand', gl.TEXTURE_3D, strandTex); tex('u_clump', gl.TEXTURE_3D, clumpTex);
  set('u_furScale', FUR_SCALE); set('u_noseTip', P.noseTip); set('u_layers', LAYERS); set('u_hMax', H_MAX); set('u_base', 0);
  gl.bindVertexArray(bodyVao); gl.drawElementsInstanced(gl.TRIANGLES, B.idx.length, gl.UNSIGNED_INT, 0, LAYERS);
  set('u_layers', 26);
  gl.bindVertexArray(armVao); gl.drawElementsInstanced(gl.TRIANGLES, armIdx.length, gl.UNSIGNED_INT, 0, 26);

  // stray hairs breaking up the outline
  gl.disable(gl.CULL_FACE);
  use(progs.strand); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos);
  set('u_seg', STRAND_SEG); set('u_k', STRAND_K); set('u_hMax', H_MAX); set('u_pxScale', pxScale);
  gl.bindVertexArray(strandVao); gl.drawArraysInstanced(gl.LINES, 0, 2 * STRAND_SEG, B.count * STRAND_K);

  // whiskers
  gl.depthMask(false); gl.disable(gl.CULL_FACE);
  use(progs.whisker); setLights(); set('u_viewProj', viewProj); set('u_camPos', camPos); set('u_res', [W, H]);
  gl.bindVertexArray(whiskVao); gl.drawElements(gl.TRIANGLES, whiskIdx.length, gl.UNSIGNED_INT, 0);
  gl.depthMask(true); gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}

function postPass(time) {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.msaa);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.resolve);
  gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  gl.bindVertexArray(emptyVao);

  gl.bindFramebuffer(gl.FRAMEBUFFER, T.dofF); gl.viewport(0, 0, W, H);
  use(progs.dof); tex('u_color', gl.TEXTURE_2D, T.color); tex('u_depth', gl.TEXTURE_2D, T.depth);
  set('u_texel', [1 / W, 1 / H]); set('u_near', NEAR); set('u_far', FAR); set('u_focus', focusDist);
  const k = H / 1080;
  set('u_cocScale', 44 * k); set('u_maxCoc', 16 * k);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.bindFramebuffer(gl.FRAMEBUFFER, T.halfF); gl.viewport(0, 0, T.hw, T.hh);
  use(progs.down); tex('u_src', gl.TEXTURE_2D, T.dof); set('u_texel', [0.5 / W, 0.5 / H]); set('u_thresh', 0.9);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.q1F); gl.viewport(0, 0, T.qw, T.qh);
  tex('u_src', gl.TEXTURE_2D, T.half); set('u_texel', [0.5 / T.hw, 0.5 / T.hh]); set('u_thresh', 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  use(progs.blur);
  for (let i = 0; i < 2; i++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.q2F); tex('u_src', gl.TEXTURE_2D, T.q1); set('u_dir', [1.5 / T.qw, 0]); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.q1F); tex('u_src', gl.TEXTURE_2D, T.q2); set('u_dir', [0, 1.5 / T.qh]); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  use(progs.final); tex('u_color', gl.TEXTURE_2D, T.dof); tex('u_bloom', gl.TEXTURE_2D, T.q1);
  set('u_exposure', EXPOSURE); set('u_time', time); set('u_res', [W, H]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

const NEAR = 10, FAR = 900, EXPOSURE = 0.66;
let last = performance.now(), fpsAcc = 0, fpsN = 0, pxScale = 0.001;
window.__ham = { stats: {} };
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  makeTargets();
  const aspect = W / H;
  const fovy = aspect < 1 ? 2 * Math.atan(Math.tan(FOVY / 2) / aspect * 0.9) : FOVY;
  camPos = v3.madd(TARGET, dirFromAngles(CAM_AZ, CAM_EL), CAM_DIST);
  const view = m4.lookAt(camPos, TARGET, [0, 1, 0]);
  viewProj = m4.mul(m4.perspective(fovy, aspect, NEAR, FAR), view);
  pxScale = 2 * Math.tan(fovy / 2) / H;

  updateGeometry(dt, camPos);
  const fwd = v3.norm(v3.sub(TARGET, camPos));
  focusDist = v3.dot(v3.sub(frames.eyeR.o, camPos), fwd);

  shadowPass();
  mainPass(now / 1000);
  postPass(now / 1000);

  fpsAcc += dt; fpsN++;
  if (fpsAcc > 1) { window.__ham.stats.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  requestAnimationFrame(frame);
}
msgEl.style.display = 'none';
requestAnimationFrame(frame);
})(window.HM);
