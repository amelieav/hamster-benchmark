// Behaviour: breathing, blinking, sniffing, whisking, looking around, grooming.

// Critically damped spring, stable at any frame rate we allow.
function springStep(s, target, omega, dt) {
  const x = s.x - target;
  const e = Math.exp(-omega * dt);
  const t = (s.v + omega * x) * dt;
  s.v = (s.v - omega * t) * e;
  s.x = target + (x + t) * e;
  return s.x;
}

// Smooth attack / release envelope for an action lasting `dur` seconds.
const envelope = (t, dur, attack, release) => smoothstep(0, attack, t) * (1 - smoothstep(dur - release, dur, t));

function makeBehaviour(seed = 3) {
  const rng = makeRng(seed);
  const rand = (a, b) => a + rng() * (b - a);
  const spring = () => ({ x: 0, v: 0 });

  const S = {
    t: 0,
    breathPhase: 0,
    action: null, actionT: 0, actionDur: 0, nextAction: 5,
    blinkT: 1, blinkDur: 0.16, nextBlink: 2,
    nextLook: 1.5, look: [0, 0, 0], yaw: spring(), pitch: spring(), roll: spring(),
    nextShift: 4, shift: [0, 0, 0], sx: spring(), sroll: spring(), slean: spring(),
    groom: spring(), sniff: spring(), whisk: spring(),
    nextSniff: 2.5, sniffUntil: 0,
    ears: [{ t: 9, next: 3 }, { t: 9, next: 5.5 }],
  };

  const bones = new Float32Array(12 * 16);
  const out = { bones, breath: 0, blink: 0, matrices: [] };

  function start(name) {
    S.action = name;
    S.actionT = 0;
    S.actionDur = name === 'groom' ? rand(5, 6.5) : rand(1.8, 2.8);
  }

  function update(dt) {
    S.t += dt;
    const t = S.t;

    // --- actions
    if (S.action) {
      S.actionT += dt;
      if (S.actionT > S.actionDur) {
        const was = S.action;
        S.action = null;
        S.nextAction = t + rand(5, 10);
        if (was === 'groom') S.sniffUntil = t + 1.2;
      }
    } else if (t > S.nextAction) {
      start(S.groomedLast ? 'rear' : 'groom');
      S.groomedLast = !S.groomedLast;
    }
    const grooming = S.action === 'groom';
    const rearing = S.action === 'rear';
    const g = springStep(S.groom, grooming && S.actionT < S.actionDur - 0.55 ? 1 : 0, 10, dt);
    const rear = rearing ? envelope(S.actionT, S.actionDur, 0.45, 0.7) : 0;

    // --- sniffing and whisking come in bursts
    if (t > S.nextSniff) {
      S.sniffUntil = t + rand(0.5, 1.8);
      S.nextSniff = S.sniffUntil + rand(0.6, 2.8);
    }
    const sniffing = (t < S.sniffUntil || rearing) && !grooming;
    const sniff = springStep(S.sniff, sniffing ? 1 : 0, 14, dt);
    const whisk = springStep(S.whisk, sniffing ? 1 : 0.12, 8, dt);

    // --- breathing: a little faster when active; inhale quicker than exhale
    const rate = 1.35 + sniff * 0.75 + g * 0.5;
    S.breathPhase += dt * rate * Math.PI * 2;
    out.breath = Math.sin(S.breathPhase + 0.45 * Math.sin(S.breathPhase));

    // --- blinking
    if (t > S.nextBlink) {
      S.blinkT = 0;
      S.blinkDur = rng() < 0.12 ? rand(0.3, 0.5) : rand(0.13, 0.19);
      S.nextBlink = t + (rng() < 0.15 ? 0.35 : rand(2, 6.5));
    }
    S.blinkT += dt;
    const bp = S.blinkT / S.blinkDur;
    const blink = bp >= 1 ? 0 : bp < 0.38 ? smoothstep(0, 0.38, bp) : 1 - smoothstep(0.5, 1, bp);
    out.blink = Math.max(blink, g * 0.9);

    // --- looking around: quick turns, then stillness
    if (t > S.nextLook) {
      const home = rng() < 0.4;
      S.look = home ? [rand(-0.06, 0.06), rand(-0.03, 0.03), rand(-0.02, 0.02)] : [rand(-0.34, 0.3), rand(-0.13, 0.1), rand(-0.09, 0.09)];
      S.nextLook = t + rand(0.9, 3.4);
    }
    const free = 1 - clamp(g, 0, 1);
    const yaw = springStep(S.yaw, S.look[0] * free, 11, dt);
    const pitch = springStep(S.pitch, S.look[1] * free, 10, dt);
    const roll = springStep(S.roll, S.look[2] * free, 8, dt);

    // --- posture shifts
    if (t > S.nextShift) {
      S.shift = [rand(-0.02, 0.02), rand(-0.025, 0.025), rand(-0.02, 0.028)];
      S.nextShift = t + rand(3, 8);
    }
    const sx = springStep(S.sx, S.shift[0], 3.5, dt);
    const sroll = springStep(S.sroll, S.shift[1], 3.5, dt);
    const slean = springStep(S.slean, S.shift[2] + g * 0.035 - rear * 0.07, 4, dt);

    // --- grooming strokes: paws sweep from behind the eyes down over the nose
    const u = (S.actionT * 2.6) % 1;
    const stroke = grooming ? 0.5 - 0.5 * Math.cos(u * Math.PI * 2) : 0;
    const reach = grooming ? smoothstep(1.1, 2.2, S.actionT) : 0; // licks first, then bigger sweeps

    // --- bone matrices
    const body = M4.mul(M4.translate(sx, 0, 0), M4.rotateAbout([0, 0.2, -0.2], 0, slean, sroll));
    const sniffBob = sniff * Math.sin(t * Math.PI * 2 * 4.3) * 0.009;
    const headPitch = pitch + g * (0.2 + stroke * 0.09 * reach) - rear * 0.24 + sniffBob - out.breath * 0.004;
    const head = M4.mul(body, M4.mul(M4.translate(0, rear * 0.07, rear * 0.02), M4.rotateAbout(NECK, yaw, headPitch, roll)));

    const tw = sniff * Math.sin(t * Math.PI * 2 * 8.5);
    const chew = g * Math.sin(t * Math.PI * 2 * 7) * 0.006;
    const muzzle = M4.mul(head, M4.translate(0, tw * 0.0085 + chew, tw * 0.003));

    const list = [body, head, muzzle];
    S.ears.forEach((ear, i) => {
      const s = i === 0 ? 1 : -1;
      ear.t += dt;
      if (t > ear.next) {
        ear.t = 0;
        ear.next = t + rand(1.8, 7);
      }
      const flick = ear.t < 0.45 ? Math.sin(ear.t * 38) * Math.exp(-ear.t * 11) : 0;
      const base = [EAR_BASE[0] * s, EAR_BASE[1], EAR_BASE[2]];
      const back = -flick * 0.3 - g * 0.3 + rear * 0.08;
      list.push(M4.mul(head, M4.rotateAbout(base, s * (flick * 0.32 - yaw * 0.15), back, -s * (flick * 0.1 + g * 0.2))));
    });

    for (const s of [1, -1]) {
      const rest = REST_HAND(s);
      const shoulder = M4.point(body, [SHOULDER[0] * s, SHOULDER[1], SHOULDER[2] + 0.14 * clamp(g, 0, 1)]);
      const fidget = noise3(t * 0.45, s * 4.2, 1.5);
      let wrist = M4.point(body, V.add(rest.wrist, [0, fidget * 0.012 + out.breath * 0.004, fidget * 0.008]));
      let dir = M4.dir(body, rest.dir);
      let up = M4.dir(body, rest.up);
      if (g > 0.001) {
        // Targets live in head space so the paws stay on the face.
        const high = [0.37 * s, 1.63, 0.84];
        const low = [0.15 * s, 1.36, 1.0];
        const mouth = [0.105 * s, 1.36, 0.99 + Math.sin(S.actionT * 17) * 0.012];
        const sweep = V.lerp(low, high, stroke);
        sweep[0] += s * Math.sin(u * Math.PI * 2) * 0.035;
        sweep[2] += Math.sin(u * Math.PI * 2) * 0.03;
        const target = M4.point(head, V.lerp(mouth, sweep, reach));
        const gdir = V.norm(M4.dir(head, [-0.3 * s, 0.9, -0.12 - 0.25 * stroke * reach]));
        const gup = V.norm(M4.dir(head, [0.35 * s, 0.1, 1]));
        const k = clamp(g, 0, 1);
        wrist = V.lerp(wrist, target, k);
        wrist[2] += Math.sin(k * Math.PI) * 0.07; // swing out, not through the chest
        dir = V.norm(V.lerp(dir, gdir, k));
        up = V.norm(V.lerp(up, gup, k));
      }
      const arm = solveArm(s, shoulder, wrist, dir, up);
      list.push(arm.upper, arm.fore, arm.hand);
    }
    list.push(M4.identity());

    out.matrices = list;
    list.forEach((m, i) => bones.set(m, i * 16));
    out.whisk = whisk;
    out.time = t;
    return out;
  }

  return { update, start, state: S };
}

// Whiskers are few enough to rebuild on the CPU each frame as camera-facing ribbons.
const WHISKER_POINTS = 14;
const WHISKER_FLOATS = 5; // position, coverage, shade

function writeWhiskers(list, pose, camPos, pixelScale, out) {
  let o = 0;
  const swing = Math.sin(pose.time * Math.PI * 2 * 9);
  for (const w of list) {
    const m = pose.matrices[w.bone];
    const amp = w.bone === BONE.muzzle ? pose.whisk * 0.13 : 0.008;
    const a = (swing * Math.cos(w.phase * 0.12) + noise3(pose.time * 1.3, w.phase, 0) * 0.35) * amp;
    const c = Math.cos(a * w.s), s = Math.sin(a * w.s);
    const spin = (v) => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    const dir = spin(w.dir), bend = spin(w.bend);
    const pts = [];
    for (let i = 0; i < WHISKER_POINTS; i++) {
      const t = i / (WHISKER_POINTS - 1);
      pts.push(M4.point(m, [
        w.root[0] + dir[0] * w.len * t + bend[0] * t * t,
        w.root[1] + dir[1] * w.len * t + bend[1] * t * t,
        w.root[2] + dir[2] * w.len * t + bend[2] * t * t,
      ]));
    }
    for (let i = 0; i < WHISKER_POINTS; i++) {
      const t = i / (WHISKER_POINTS - 1);
      const p = pts[i];
      const tan = V.sub(pts[Math.min(i + 1, WHISKER_POINTS - 1)], pts[Math.max(i - 1, 0)]);
      const view = V.sub(camPos, p);
      const side = V.norm(V.cross(tan, view));
      const px = V.len(view) * pixelScale;
      const real = w.width * 1.3 * (1 - t * 0.82);
      const half = Math.max(real, px) * 0.5;
      const cover = Math.min(1, real / px) * (1 - t * 0.35);
      for (const k of [-1, 1]) {
        out[o++] = p[0] + side[0] * half * k;
        out[o++] = p[1] + side[1] * half * k;
        out[o++] = p[2] + side[2] * half * k;
        out[o++] = cover;
        out[o++] = w.shade;
      }
    }
  }
  return o / WHISKER_FLOATS;
}
