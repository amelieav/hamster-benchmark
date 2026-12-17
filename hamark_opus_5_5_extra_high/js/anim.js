'use strict';
// Behaviour (when things happen) and deformation (how the body bends).
(function (HM) {
const { clamp, mix, smoothstep, v3, m3 } = HM;

function spring(x, w, z) { return { x, v: 0, target: x, w, z }; }
function stepSpring(s, dt) {
  const a = s.w * s.w * (s.target - s.x) - 2 * s.z * s.w * s.v;
  s.v += a * dt; s.x += s.v * dt;
}
const ease = (u) => u * u * (3 - 2 * u);

HM.Animator = class {
  constructor(seed) {
    this.r = HM.rng(seed);
    this.t = 0;
    this.breathPh = 0;
    this.sniffPh = 0;
    this.nibPh = 0; this.groomSide = -1;
    this.s = {
      yaw: spring(0, 6.5, 0.92), pitch: spring(0, 6.5, 0.92), roll: spring(0, 5, 0.95),
      bPitch: spring(0, 1.6, 1), bRoll: spring(0, 1.6, 1), bYaw: spring(0, 1.4, 1),
      shx: spring(0, 1.5, 1), shz: spring(0, 1.5, 1), stretch: spring(0, 4, 0.95),
      sniff: spring(0, 5, 1),
    };
    this.next = { look: 1.2, blink: 1.6, ear: 3.0, shift: 3.5, groom: 11.0, sniff: 2.2 };
    this.blinkT = -1; this.blinkDouble = false; this.blinkDur = 0.2;
    this.earT = [-1, -1];
    this.sniffUntil = 0;
    this.groomT = -1; this.groomDur = 6.0;
  }

  rand(a, b) { return a + (b - a) * this.r(); }

  update(dt) {
    dt = Math.min(dt, 0.05);
    const t = (this.t += dt);
    const S = this.s, N = this.next;
    const grooming = this.groomT >= 0;

    // --- look around
    if (t > N.look && !grooming) {
      const big = this.r() < 0.35;
      S.yaw.target = big ? this.rand(-0.6, 0.4) : clamp(S.yaw.target + this.rand(-0.22, 0.22), -0.6, 0.4);
      S.pitch.target = this.rand(-0.14, 0.16);
      S.roll.target = this.rand(-0.09, 0.09);
      S.stretch.target = this.r() < 0.3 ? this.rand(0.3, 1) : 0;
      N.look = t + this.rand(1.6, 5.5);
      if (this.r() < 0.55) { this.sniffUntil = t + this.rand(0.8, 2.6); }
    }
    // --- posture / weight shifts
    if (t > N.shift) {
      S.bRoll.target = this.rand(-0.045, 0.045);
      S.bPitch.target = this.rand(-0.025, 0.03);
      S.bYaw.target = this.rand(-0.04, 0.04);
      S.shx.target = this.rand(-0.12, 0.12);
      S.shz.target = this.rand(-0.1, 0.1);
      N.shift = t + this.rand(4, 10);
    }
    // --- blink
    if (this.blinkT < 0 && t > N.blink) {
      this.blinkT = 0; this.blinkDouble = this.r() < 0.18; this.blinkDur = this.rand(0.17, 0.26);
      N.blink = t + this.rand(2.5, 8);
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const total = this.blinkDur * (this.blinkDouble ? 2.1 : 1);
      let u = this.blinkT / this.blinkDur;
      if (this.blinkDouble && u > 1.1) u -= 1.1;
      blink = u < 0.35 ? ease(u / 0.35) : u < 0.47 ? 1 : 1 - ease(clamp((u - 0.47) / 0.53, 0, 1));
      if (this.blinkT > total) this.blinkT = -1;
    }
    // --- ear flicks
    if (t > N.ear) {
      const side = this.r() < 0.5 ? 0 : 1;
      this.earT[side] = 0;
      if (this.r() < 0.3) this.earT[1 - side] = -0.05;
      N.ear = t + this.rand(3, 9);
    }
    const ear = [0, 0];
    for (let i = 0; i < 2; i++) {
      if (this.earT[i] > -1) {
        this.earT[i] += dt;
        const u = this.earT[i] / 0.34;
        if (u >= 0) ear[i] = u < 1 ? Math.sin(Math.PI * u) * (u < 0.5 ? 1 : 0.8) * 0.42 * (1 + 0.4 * Math.sin(u * 18) * (1 - u)) : 0;
        if (u > 1) this.earT[i] = -1;
      }
    }
    // --- sniffing
    S.sniff.target = t < this.sniffUntil ? 1 : 0;
    if (t > N.sniff && !grooming) { this.sniffUntil = Math.max(this.sniffUntil, t + this.rand(0.6, 1.8)); N.sniff = t + this.rand(3, 7); }

    // --- grooming bout: the head turns to the shoulder and combs the fur there with quick nibbling bursts
    if (!grooming && t > N.groom) {
      this.groomT = 0; this.groomDur = this.rand(4.5, 6.5);
      this.groomSide = this.r() < 0.75 ? 1 : -1;   // mostly the far shoulder (+1), sometimes the near one
    }
    let groom = 0, nib = 0;
    if (this.groomT >= 0) {
      this.groomT += dt;
      const g = this.groomT, D = this.groomDur;
      groom = ease(clamp(g / 0.8, 0, 1)) * (1 - ease(clamp((g - (D - 0.8)) / 0.8, 0, 1)));
      const burst = smoothstep(0.25, 0.6, 0.5 + 0.5 * Math.sin(g * 2.1 - 1.2)) * smoothstep(0.6, 1.0, g);
      this.nibPh += dt * Math.PI * 2 * (5.2 + 0.8 * HM.noise1(t, 31));
      nib = Math.sin(this.nibPh) * burst;
      if (g > D) { this.groomT = -1; N.groom = t + this.rand(18, 32); N.look = t + 0.6; }
      S.yaw.target = 0.8 * this.groomSide; S.pitch.target = -0.26; S.roll.target = 0.1 * this.groomSide; S.stretch.target = 0;
      this.sniffUntil = 0;
    }

    for (let i = 0; i < 4; i++) for (const k in S) stepSpring(S[k], dt / 4);

    const sn = clamp(S.sniff.x, 0, 1);
    const fS = 7.2 + 1.2 * HM.noise1(t * 0.7, 3);
    this.sniffPh += dt * Math.PI * 2 * fS;
    const breathRate = mix(1.25, 2.6, sn) * (1 + 0.12 * HM.noise1(t * 0.2, 9));
    this.breathPh += dt * Math.PI * 2 * breathRate;
    const bp = this.breathPh % (Math.PI * 2);
    // quicker inhale, slower exhale
    const breath = bp < 2.6 ? 0.5 - 0.5 * Math.cos(bp / 2.6 * Math.PI) : 0.5 + 0.5 * Math.cos((bp - 2.6) / (Math.PI * 2 - 2.6) * Math.PI);

    const micro = (s, k) => HM.noise1(t * s, k);
    const nose = Math.sin(this.sniffPh) * (0.22 + 0.85 * sn) + 0.15 * micro(1.7, 21) + 0.5 * nib;
    const whisk = Math.sin(this.sniffPh - 0.9) * 0.12 * sn + 0.035 * micro(0.5, 22) - 0.06 * groom;
    return {
      t,
      breath: breath * mix(1, 0.55, sn) - 0.5,
      headYaw: S.yaw.x + 0.025 * micro(0.35, 1) + 0.02 * nib,
      headPitch: S.pitch.x + 0.02 * micro(0.3, 2) + 0.05 * sn + 0.035 * nib,
      headRoll: S.roll.x + 0.02 * micro(0.25, 3),
      stretch: S.stretch.x * 0.6 + 0.25 * sn - 0.1 * groom,
      bodyPitch: S.bPitch.x + 0.006 * micro(0.2, 4),
      bodyRoll: S.bRoll.x + 0.008 * micro(0.17, 5) + 0.03 * groom * this.groomSide,
      bodyYaw: S.bYaw.x + 0.06 * groom * this.groomSide,
      shift: [S.shx.x, 0, S.shz.x],
      nose, whisk,
      blinkL: Math.max(blink, 0.55 * groom),
      blinkR: Math.max(blink, 0.55 * groom),
      earL: ear[0] + 0.12 * groom, earR: ear[1] + 0.12 * groom,
      groom,
    };
  }
};

// ------------------------------------------------------------------ deformation
HM.Deformer = class {
  constructor(S) { this.S = S; this.P = S.P; }
  setPose(pose) {
    this.pose = pose;
    this.Rh = m3.mul(m3.rotY(pose.headYaw), m3.mul(m3.rotZ(pose.headPitch), m3.rotX(pose.headRoll)));
    this.Rb = m3.mul(m3.rotY(pose.bodyYaw), m3.mul(m3.rotX(pose.bodyRoll), m3.rotZ(pose.bodyPitch)));
    this.pivot = [-3.0, 0, 0];
    this.neck = this.P.neck;
    this.stretchV = [0.22 * pose.stretch, 0.06 * pose.stretch, 0];
  }
  // deform position p (and optional direction vectors) with weights w=[head, breath, nose]
  point(p, w) { return this._apply(p, null, null, w).p; }
  _apply(p, n, c, w) {
    const pose = this.pose, Rh = this.Rh, Rb = this.Rb;
    let x = p[0], y = p[1], z = p[2];
    if (n) { const b = pose.breath * 0.075 * w[1]; x += n[0] * b; y += n[1] * b; z += n[2] * b; }
    else if (w[1] > 0) { /* attachments don't breathe */ }
    const tw = pose.nose * w[2];
    x += 0.012 * tw; y += 0.028 * tw;
    // head
    let nn = n, cc = c;
    const hw = w[0];
    if (hw > 0) {
      const N = this.neck;
      const dx = x - N[0], dy = y - N[1], dz = z - N[2];
      const rx = Rh[0] * dx + Rh[1] * dy + Rh[2] * dz + N[0] + this.stretchV[0];
      const ry = Rh[3] * dx + Rh[4] * dy + Rh[5] * dz + N[1] + this.stretchV[1];
      const rz = Rh[6] * dx + Rh[7] * dy + Rh[8] * dz + N[2];
      x += (rx - x) * hw; y += (ry - y) * hw; z += (rz - z) * hw;
      if (n) nn = v3.lerp(n, m3.apply(Rh, n), hw);
      if (c) cc = v3.lerp(c, m3.apply(Rh, c), hw);
    }
    // body posture, pinned to the floor
    const bw = smoothstep(0.15, 5.0, y);
    if (bw > 0) {
      const Pv = this.pivot, sh = pose.shift;
      const dx = x - Pv[0], dy = y - Pv[1], dz = z - Pv[2];
      const rx = Rb[0] * dx + Rb[1] * dy + Rb[2] * dz + Pv[0] + sh[0];
      const ry = Rb[3] * dx + Rb[4] * dy + Rb[5] * dz + Pv[1] + sh[1];
      const rz = Rb[6] * dx + Rb[7] * dy + Rb[8] * dz + Pv[2] + sh[2];
      x += (rx - x) * bw; y += (ry - y) * bw; z += (rz - z) * bw;
      if (nn) nn = v3.lerp(nn, m3.apply(Rb, nn), bw);
      if (cc) cc = v3.lerp(cc, m3.apply(Rb, cc), bw);
    }
    return { p: [x, y, z], n: nn, c: cc };
  }
  // deform the whole body mesh into dyn (pos3 nrm3 comb3 interleaved)
  body(B, dyn) {
    const pose = this.pose, Rh = this.Rh, Rb = this.Rb, N = this.neck, Pv = this.pivot, sh = pose.shift, sv = this.stretchV;
    const rest = B.rest, nrm = B.nrm, comb = B.comb, W = B.wts;
    const br = pose.breath * 0.075, nose = pose.nose;
    for (let i = 0, n = B.count; i < n; i++) {
      const i3 = i * 3;
      let nx = nrm[i3], ny = nrm[i3 + 1], nz = nrm[i3 + 2];
      let cx = comb[i3], cy = comb[i3 + 1], cz = comb[i3 + 2];
      const hw = W[i3], bwt = W[i3 + 1], nw = W[i3 + 2];
      const b = br * bwt;
      let x = rest[i3] + nx * b, y = rest[i3 + 1] + ny * b, z = rest[i3 + 2] + nz * b * 1.3;
      x += 0.012 * nose * nw; y += 0.028 * nose * nw;
      if (hw > 0) {
        const dx = x - N[0], dy = y - N[1], dz = z - N[2];
        const rx = Rh[0] * dx + Rh[1] * dy + Rh[2] * dz + N[0] + sv[0];
        const ry = Rh[3] * dx + Rh[4] * dy + Rh[5] * dz + N[1] + sv[1];
        const rz = Rh[6] * dx + Rh[7] * dy + Rh[8] * dz + N[2];
        x += (rx - x) * hw; y += (ry - y) * hw; z += (rz - z) * hw;
        const ax = Rh[0] * nx + Rh[1] * ny + Rh[2] * nz, ay = Rh[3] * nx + Rh[4] * ny + Rh[5] * nz, az = Rh[6] * nx + Rh[7] * ny + Rh[8] * nz;
        nx += (ax - nx) * hw; ny += (ay - ny) * hw; nz += (az - nz) * hw;
        const qx = Rh[0] * cx + Rh[1] * cy + Rh[2] * cz, qy = Rh[3] * cx + Rh[4] * cy + Rh[5] * cz, qz = Rh[6] * cx + Rh[7] * cy + Rh[8] * cz;
        cx += (qx - cx) * hw; cy += (qy - cy) * hw; cz += (qz - cz) * hw;
      }
      let bw = (y - 0.15) / 4.85; bw = bw < 0 ? 0 : bw > 1 ? 1 : bw; bw = bw * bw * (3 - 2 * bw);
      if (bw > 0) {
        const dx = x - Pv[0], dy = y - Pv[1], dz = z - Pv[2];
        const rx = Rb[0] * dx + Rb[1] * dy + Rb[2] * dz + Pv[0] + sh[0];
        const ry = Rb[3] * dx + Rb[4] * dy + Rb[5] * dz + Pv[1] + sh[1];
        const rz = Rb[6] * dx + Rb[7] * dy + Rb[8] * dz + Pv[2] + sh[2];
        x += (rx - x) * bw; y += (ry - y) * bw; z += (rz - z) * bw;
        const ax = Rb[0] * nx + Rb[1] * ny + Rb[2] * nz, ay = Rb[3] * nx + Rb[4] * ny + Rb[5] * nz, az = Rb[6] * nx + Rb[7] * ny + Rb[8] * nz;
        nx += (ax - nx) * bw; ny += (ay - ny) * bw; nz += (az - nz) * bw;
        const qx = Rb[0] * cx + Rb[1] * cy + Rb[2] * cz, qy = Rb[3] * cx + Rb[4] * cy + Rb[5] * cz, qz = Rb[6] * cx + Rb[7] * cy + Rb[8] * cz;
        cx += (qx - cx) * bw; cy += (qy - cy) * bw; cz += (qz - cz) * bw;
      }
      const o = i * 9;
      dyn[o] = x; dyn[o + 1] = y; dyn[o + 2] = z;
      dyn[o + 3] = nx; dyn[o + 4] = ny; dyn[o + 5] = nz;
      dyn[o + 6] = cx; dyn[o + 7] = cy; dyn[o + 8] = cz;
    }
  }
  // rigidly carry a local frame {o, X, Y, Z} (rest space) through the deformation
  frame(f, w) {
    const e = 0.2;
    const o = this.point(f.o, w);
    const px = this.point(v3.madd(f.o, f.X, e), w), py = this.point(v3.madd(f.o, f.Y, e), w), pz = this.point(v3.madd(f.o, f.Z, e), w);
    let Z = v3.norm(v3.sub(pz, o));
    let Y = v3.sub(py, o); Y = v3.norm(v3.sub(Y, v3.mul(Z, v3.dot(Y, Z))));
    const hand = Math.sign(v3.dot(v3.cross(f.Y, f.Z), f.X)) || 1;
    const X = v3.mul(v3.cross(Y, Z), hand);
    void px;
    return { o, X, Y, Z, mirrored: hand < 0 };
  }
};

})(window.HM);
