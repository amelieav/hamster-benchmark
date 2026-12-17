// Procedural behaviour: breathing, blinking, sniffing, head/eye motion,
// posture shifts, ear flicks and whisker sway.
var ANIM = (function () {
  'use strict';

  var clamp = MX.clamp, mix = MX.mix, smoothstep = MX.smoothstep;

  var HEAD_PIVOT = [0.0, 0.500, 0.430];
  var SWAY_PIVOT = [0.0, 0.020, -0.120];

  var GAZE = [0.699, 0.279, 0.659];
  var GAZE_L = [-0.699, 0.279, 0.659];

  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function eyeBasis(gaze, yaw, pitch) {
    var d = MX.m3mulv(MX.m3mul(MX.m3rotY(yaw), MX.m3rotX(pitch)), gaze);
    d = MX.vnorm(d);
    var x = MX.vnorm(MX.vcross([0, 1, 0], d));
    var y = MX.vcross(d, x);
    return MX.m3fromBasis(x, y, d);
  }

  function create() {
    var r = rng(20240617);
    return {
      rnd: r,
      t: 0,
      breathPhase: 0.0,
      breath: 0.0,
      headYaw: 0, headPitch: 0, headRoll: 0,
      tYaw: 0, tPitch: 0, tRoll: 0,
      lookNext: 1.0,
      sniffAmp: 0, sniffStart: -10, sniffDur: 0, sniffNext: 0.8, sniffPhase: 0,
      blinkStart: -10, blinkNext: 2.0, blink: 0, blinkDouble: false, blink2At: -1,
      earStart: -10, earNext: 1.5, earSel: 0, earCount: 1, earL: 0, earR: 0,
      swayYaw: 0, swayRoll: 0, tSwayYaw: 0, tSwayRoll: 0, swayNext: 1.5,
      eyeYaw: 0, eyePitch: 0, tEyeYaw: 0, tEyePitch: 0, eyeNext: 0.6,
      pad: 0, padPhase: 0,
      // outputs
      out: {
        headRot: MX.m3(), headPivot: HEAD_PIVOT,
        swayRot: MX.m3(), swayPivot: SWAY_PIVOT,
        bodyOffset: [0, 0, 0],
        breath: 0, snoutVec: [0, 0, 0], earAng: [0, 0],
        eyeBasisL: MX.m3(), eyeBasisR: MX.m3(),
        lidAngleUpper: -0.30, lidAngleLower: 2.78, lidClose: 0,
        whiskSway: [0, 0, 0]
      }
    };
  }

  function pulse(t, t0, rise, hold, fall) {
    var u = t - t0;
    if (u < 0) return 0;
    if (u < rise) return smoothstep(0, 1, u / rise);
    if (u < rise + hold) return 1;
    if (u < rise + hold + fall) return 1 - smoothstep(0, 1, (u - rise - hold) / fall);
    return 0;
  }

  function update(a, dt, t) {
    dt = Math.min(dt, 0.05);
    a.t = t;
    var r = a.rnd;

    // ---------------- breathing ----------------
    a.breathPhase += dt * (2 * Math.PI / 1.15);
    var slow = 0.88 + 0.12 * Math.sin(t * 0.31 + 1.3);
    a.breath = Math.sin(a.breathPhase) * slow;

    // ---------------- posture sway ----------------
    if (t > a.swayNext) {
      a.tSwayYaw = (r() - 0.5) * 0.055;
      a.tSwayRoll = (r() - 0.5) * 0.070;
      a.swayNext = t + 2.5 + r() * 3.5;
    }
    var ks = 1 - Math.exp(-dt * 1.4);
    a.swayYaw += (a.tSwayYaw - a.swayYaw) * ks;
    a.swayRoll += (a.tSwayRoll - a.swayRoll) * ks;
    var swayYaw = a.swayYaw + 0.010 * MX.wobble(t * 0.45, 1.7);
    var swayRoll = a.swayRoll + 0.012 * MX.wobble(t * 0.38, 4.2);

    // ---------------- head pose ----------------
    if (t > a.lookNext) {
      a.tYaw = (r() - 0.5) * 0.36;
      a.tPitch = (r() - 0.5) * 0.20;
      a.tRoll = (r() - 0.5) * 0.14;
      a.lookNext = t + 1.4 + r() * 3.0;
    }
    var kh = 1 - Math.exp(-dt * 3.2);
    a.headYaw += (a.tYaw - a.headYaw) * kh;
    a.headPitch += (a.tPitch - a.headPitch) * kh;
    a.headRoll += (a.tRoll - a.headRoll) * kh;

    // ---------------- sniffing ----------------
    if (t > a.sniffNext) {
      a.sniffStart = t;
      a.sniffDur = 0.7 + r() * 1.6;
      a.sniffNext = t + a.sniffDur + 0.9 + r() * 3.2;
    }
    var sT = t - a.sniffStart;
    var amp = 0;
    if (sT >= 0 && sT < a.sniffDur) {
      amp = Math.min(smoothstep(0, 1, sT / 0.10), 1 - smoothstep(0, 1, Math.max(0, (sT - (a.sniffDur - 0.22)) / 0.22)));
      amp *= 0.75 + 0.25 * Math.sin(t * 5.3);
    }
    a.sniffAmp += (amp - a.sniffAmp) * (1 - Math.exp(-dt * 12));
    a.sniffPhase += dt * 2 * Math.PI * 8.6;
    var wig = Math.sin(a.sniffPhase) * a.sniffAmp;

    // ---------------- blinking ----------------
    if (t > a.blinkNext) {
      a.blinkStart = t;
      a.blinkNext = t + 1.6 + r() * 4.6;
      a.blinkDouble = r() < 0.22;
      a.blink2At = a.blinkDouble ? t + 0.30 : -1;
    }
    var bl = pulse(t, a.blinkStart, 0.055, 0.030, 0.115);
    if (a.blink2At > 0) bl = Math.max(bl, pulse(t, a.blink2At, 0.055, 0.025, 0.12));
    a.blink = bl;

    // ---------------- ears ----------------
    if (t > a.earNext) {
      a.earStart = t;
      a.earSel = r() < 0.5 ? 0 : 1;
      a.earCount = r() < 0.3 ? 2 : 1;
      a.earNext = t + 1.4 + r() * 5.0;
    }
    var earFlick = 0;
    for (var k = 0; k < a.earCount; k++) {
      earFlick = Math.max(earFlick, pulse(t, a.earStart + k * 0.17, 0.035, 0.02, 0.11));
    }
    var earAmp = 0.30 * earFlick;
    a.earL = a.earSel === 0 ? earAmp : 0;
    a.earR = a.earSel === 1 ? earAmp : 0;

    // ---------------- eyes ----------------
    if (t > a.eyeNext) {
      a.tEyeYaw = (r() - 0.5) * 0.16;
      a.tEyePitch = (r() - 0.5) * 0.10;
      a.eyeNext = t + 0.5 + r() * 1.9;
    }
    var ke = 1 - Math.exp(-dt * 14);
    a.eyeYaw += (a.tEyeYaw - a.eyeYaw) * ke;
    a.eyePitch += (a.tEyePitch - a.eyePitch) * ke;

    // ---------------- assemble ----------------
    var o = a.out;
    var hy = a.headYaw + 0.016 * MX.wobble(t * 0.95, 2.3) + 0.012 * wig;
    var hp = a.headPitch + 0.012 * MX.wobble(t * 1.10, 5.9) + 0.055 * a.sniffAmp + 0.010 * a.breath;
    var hr = a.headRoll + 0.010 * MX.wobble(t * 0.80, 8.1);

    o.headRot = MX.m3euler(hp, hy, hr);
    o.swayRot = MX.m3euler(0.010 * MX.wobble(t * 0.42, 12.1) + 0.004 * a.breath, swayYaw, swayRoll);
    o.breath = a.breath;
    o.snoutVec = [0.0, wig * 0.0042 + 0.0006 * a.breath, wig * 0.0026];
    o.earAng = [a.earL, a.earR];
    o.eyeBasisR = eyeBasis(GAZE, a.eyeYaw, a.eyePitch);
    o.eyeBasisL = eyeBasis(GAZE_L, a.eyeYaw, a.eyePitch);

    // eyelids: upper lid closes over the eye, lower lid rises slightly
    o.lidClose = a.blink;
    o.lidAngleUpper = mix(-0.32, 1.36, a.blink);
    o.lidAngleLower = mix(2.76, 2.42, a.blink);

    // whiskers
    o.whiskSway = [
      MX.wobble(t * 0.85, 3.1) * 0.0055 + wig * 0.0035,
      MX.wobble(t * 0.95, 7.3) * 0.0035 + wig * 0.0015,
      MX.wobble(t * 0.75, 11.9) * 0.0045
    ];

    // tiny vertical settle with breathing
    o.bodyOffset = [0.0015 * MX.wobble(t * 0.33, 15.2), 0.0012 * a.breath, 0.0010 * MX.wobble(t * 0.29, 19.4)];
    return o;
  }

  return { create: create, update: update, HEAD_PIVOT: HEAD_PIVOT, SWAY_PIVOT: SWAY_PIVOT };
})();
