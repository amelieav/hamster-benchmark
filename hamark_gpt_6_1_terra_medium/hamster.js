(() => {
  'use strict';
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const W = 1400, H = 900;
  let seed = 73192;
  const rand = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  const between = (a, b) => a + (b - a) * rand();
  const layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const path = (c, points) => {
    c.beginPath(); c.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) c.bezierCurveTo(...points[i]);
    c.closePath();
  };
  const ellipse = (c, x, y, rx, ry, fill, rotation = 0) => {
    c.beginPath(); c.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); c.fillStyle = fill; c.fill();
  };
  const gradient = (c, x, y, r, stops) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(s => g.addColorStop(s[0], s[1])); return g;
  };
  const bodyShape = [[270, 571], [240, 462, 292, 347, 409, 298], [510, 256, 685, 266, 786, 311], [874, 350, 908, 450, 883, 553], [864, 642, 798, 690, 688, 697], [537, 713, 376, 696, 309, 650], [283, 632, 272, 600, 270, 571]];
  const headShape = [[690, 430], [703, 360, 772, 320, 856, 331], [932, 337, 985, 382, 1001, 439], [1010, 468, 1045, 484, 1072, 509], [1101, 534, 1104, 588, 1075, 616], [1037, 654, 963, 666, 883, 665], [785, 667, 716, 632, 695, 567], [679, 521, 677, 473, 690, 430]];
  const body = layer(), bc = body.getContext('2d');
  path(bc, bodyShape);
  let g = bc.createLinearGradient(0, 280, 0, 710);
  g.addColorStop(0, '#a6612d'); g.addColorStop(.25, '#c38a4b'); g.addColorStop(.55, '#bd8b56'); g.addColorStop(.76, '#dfc8a2'); g.addColorStop(1, '#8a735d');
  bc.fillStyle = g; bc.fill();
  bc.save(); path(bc, bodyShape); bc.clip();
  ellipse(bc, 475, 390, 300, 155, gradient(bc, 475, 390, 300, [[0, 'rgba(232,176,98,.48)'], [1, 'rgba(232,176,98,0)']]));
  ellipse(bc, 610, 618, 340, 140, gradient(bc, 610, 618, 340, [[0, 'rgba(246,230,197,.75)'], [1, 'rgba(246,230,197,0)']]));
  // Thousands of translucent, overlapping tapered hairs break up the painted undercoat.
  for (let i = 0; i < 27000; i++) {
    const x = between(250, 910), y = between(280, 710);
    const pale = y > 557 + 15 * Math.sin(x * .016) || (x > 730 && y > 470);
    const colors = pale ? ['228,210,179', '255,239,209', '150,122,93', '194,173,142'] : ['92,53,29', '238,188,118', '170,104,50', '248,202,137', '123,73,36'];
    const color = colors[Math.floor(rand() * colors.length)];
    const len = between(5, 23), a = between(.08, .35);
    bc.strokeStyle = `rgba(${color},${a})`; bc.lineWidth = between(.35, 1.05); bc.beginPath();
    bc.moveTo(x, y); bc.quadraticCurveTo(x - len * .35, y + len * .28, x - len * .55, y + len * .75); bc.stroke();
  }
  bc.restore();
  // A fringe of fine guard hairs softens the backlit outline.
  for (let i = 0; i < 1700; i++) {
    const t = between(Math.PI * 1.02, Math.PI * 1.91), x = 584 + 314 * Math.cos(t), y = 489 + 209 * Math.sin(t);
    bc.strokeStyle = `rgba(205,157,98,${between(.08,.32)})`; bc.lineWidth = between(.35,.85); bc.beginPath(); bc.moveTo(x, y + 4); bc.lineTo(x + Math.cos(t) * between(3, 11) - 3, y + Math.sin(t) * between(4, 12)); bc.stroke();
  }

  const head = layer(), hc = head.getContext('2d');
  // Far ear, partially hidden by the crown.
  ellipse(hc, 749, 343, 48, 63, '#a77a53', -.32);
  ellipse(hc, 750, 341, 36, 50, '#b4927f', -.32);
  ellipse(hc, 752, 344, 26, 39, '#7e6056', -.32);
  // Near ear: thin rim, translucent inner skin, and fine edge hairs.
  ellipse(hc, 872, 336, 55, 72, '#b98d65', .2);
  ellipse(hc, 875, 335, 44, 60, '#dac1a4', .2);
  ellipse(hc, 879, 337, 35, 49, gradient(hc, 872, 325, 70, [[0, '#9f7770'], [.7, '#b48b7d'], [1, '#d0b096']]), .2);
  for (let i = 0; i < 380; i++) {
    const a = between(3.2, 6.25), x = 872 + Math.cos(a) * 53, y = 336 + Math.sin(a) * 70;
    hc.strokeStyle = `rgba(238,215,181,${between(.12,.45)})`; hc.lineWidth = .6; hc.beginPath(); hc.moveTo(x, y); hc.lineTo(x + Math.cos(a) * between(2,7), y + Math.sin(a) * between(3,9)); hc.stroke();
  }
  path(hc, headShape); g = hc.createLinearGradient(0, 335, 0, 665);
  g.addColorStop(0, '#a96d37'); g.addColorStop(.3, '#c48a4e'); g.addColorStop(.56, '#dfbb89'); g.addColorStop(.8, '#e8d6b6'); g.addColorStop(1, '#ae977c'); hc.fillStyle = g; hc.fill();
  hc.save(); path(hc, headShape); hc.clip();
  ellipse(hc, 823, 527, 152, 125, gradient(hc, 823, 527, 152, [[0, 'rgba(246,222,185,.85)'], [1, 'rgba(246,222,185,0)']]));
  ellipse(hc, 1008, 541, 105, 96, gradient(hc, 1008, 541, 105, [[0, 'rgba(245,227,197,.8)'], [1, 'rgba(245,227,197,0)']]));
  // Characteristic darker cheek flashes beneath the ears.
  hc.save(); hc.translate(755, 473); hc.rotate(-.38); ellipse(hc, 0, 0, 44, 94, gradient(hc, 0, 0, 100, [[0, 'rgba(91,54,34,.6)'], [1, 'rgba(91,54,34,0)']])); hc.restore();
  for (let i = 0; i < 21000; i++) {
    const x = between(675, 1100), y = between(330, 665);
    const light = y > 485 || x > 965;
    const colors = light ? ['255,240,213', '229,207,173', '174,145,111', '250,229,192', '132,102,77'] : ['112,67,35', '226,174,111', '245,196,131', '167,101,48'];
    const color = colors[Math.floor(rand() * colors.length)], len = between(3, 15);
    hc.strokeStyle = `rgba(${color},${between(.09,.38)})`; hc.lineWidth = between(.35,.9); hc.beginPath(); hc.moveTo(x, y);
    hc.quadraticCurveTo(x + len * .3, y + len * .2, x + len * .65, y + len * .55); hc.stroke();
  }
  hc.restore();
  // Short, delicate hairs around the muzzle.
  for (let i = 0; i < 350; i++) {
    const a = between(-.8, 1.15), x = 1039 + Math.cos(a) * 55, y = 557 + Math.sin(a) * 73;
    hc.strokeStyle = `rgba(245,228,200,${between(.1,.45)})`; hc.lineWidth = .55; hc.beginPath(); hc.moveTo(x - 4, y - 2); hc.lineTo(x + between(2,8), y + between(-2,4)); hc.stroke();
  }

  const background = layer(), bg = background.getContext('2d');
  g = bg.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#e8e3d7'); g.addColorStop(.68, '#d7cfbd'); g.addColorStop(1, '#b8aa94'); bg.fillStyle = g; bg.fillRect(0,0,W,H);
  bg.fillStyle = gradient(bg, 725, 310, 800, [[0, 'rgba(255,252,241,.55)'], [1, 'rgba(255,252,241,0)']]); bg.fillRect(0,0,W,H);
  g = bg.createLinearGradient(0, 665, 0, 900); g.addColorStop(0, 'rgba(183,171,150,0)'); g.addColorStop(.35, 'rgba(164,150,128,.24)'); g.addColorStop(1, 'rgba(113,99,81,.2)'); bg.fillStyle = g; bg.fillRect(0, 630, W, 270);
  // Restrained grain makes the ground feel less digital.
  for (let i = 0; i < 8000; i++) { const x = between(0,W), y = between(0,H); bg.fillStyle = `rgba(92,78,60,${between(.008,.025)})`; bg.fillRect(x,y,between(.5,1.5),between(.5,1.5)); }

  function paw(c, x, y, scale, rotation) {
    c.save(); c.translate(x,y); c.rotate(rotation); c.scale(scale,scale);
    ellipse(c, 0, 0, 48, 20, '#aa907a'); ellipse(c, 7, -4, 41, 16, '#cfb39f');
    for (let i = 0; i < 4; i++) { const xx = 25 + i * 8, yy = -10 + i * 6; ellipse(c, xx, yy, 15 - i, 4.4, '#d6b8a6', -.1); ellipse(c, xx + 11 - i, yy - 1, 3, 1.2, '#eee0cc', -.15); }
    c.restore();
  }
  function face(c, t) {
    // Dark eye socket and wet, glassy eye, with two softbox reflections.
    ellipse(c, 932, 451, 29, 31, gradient(c, 930, 448, 34, [[0, '#39281e'], [.7, '#664733'], [1, 'rgba(106,65,39,0)']]));
    const blinkPhase = t % 9.7, blink = blinkPhase > 9.40 && blinkPhase < 9.58 ? Math.max(.08, Math.abs(blinkPhase - 9.49) / .09) : 1;
    c.save(); c.translate(933, 449); c.scale(1, blink);
    ellipse(c, 0, 0, 20, 22, '#251b16');
    ellipse(c, 1, -1, 17, 19, gradient(c, -4, -7, 31, [[0, '#4b3a30'], [.37, '#17120f'], [.8, '#080807'], [1, '#30241c']]));
    ellipse(c, -6, -9, 5.2, 4.1, 'rgba(255,255,244,.9)', -.4); ellipse(c, 6, 5, 2, 2.5, 'rgba(205,218,209,.4)'); c.restore();
    // Muzzle cleft and moist nose.
    c.strokeStyle = 'rgba(109,75,63,.55)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(1080, 576); c.quadraticCurveTo(1077, 591, 1064, 594); c.moveTo(1080, 591); c.quadraticCurveTo(1087, 596, 1092, 589); c.stroke();
    ellipse(c, 1090, 562, 13, 9, '#a87970', -.2); ellipse(c, 1092, 559, 8, 5, '#c99a8d', -.2); ellipse(c, 1094, 557, 3, 1.5, 'rgba(255,221,204,.65)');
    for (let i = 0; i < 15; i++) { const x = 1017 + (i % 5) * 10, y = 555 + Math.floor(i / 5) * 10; ellipse(c, x, y, 1, .8, 'rgba(104,78,62,.45)'); }
    // Whiskers are curved, fine, slightly asymmetric and move almost imperceptibly.
    const twitch = Math.sin(t * 4.1) * 1.2 + Math.sin(t * 1.7) * 1.2;
    for (let i = 0; i < 12; i++) {
      const sy = 561 + i * 3.1, endY = 497 + i * 15 + twitch;
      c.strokeStyle = i % 3 === 0 ? 'rgba(98,79,67,.38)' : 'rgba(248,240,221,.72)'; c.lineWidth = i % 3 === 0 ? .8 : .65;
      c.beginPath(); c.moveTo(1044 + (i % 3) * 7, sy); c.quadraticCurveTo(1110, sy - 12 + i * 2, 1190 + (i % 4) * 19, endY); c.stroke();
    }
  }
  function render(ms) {
    const t = ms / 1000;
    ctx.clearRect(0, 0, W, H); ctx.drawImage(background, 0, 0);
    ctx.save(); ctx.filter = 'blur(20px)'; ellipse(ctx, 661, 705, 410, 39, 'rgba(66,54,42,.3)'); ctx.restore();
    ellipse(ctx, 650, 701, 330, 20, 'rgba(77,61,46,.12)');
    paw(ctx, 386, 681, .9, .08);
    const breath = Math.sin(t * 1.35) * .004 + Math.sin(t * .47) * .002;
    ctx.save(); ctx.translate(580, 690); ctx.scale(1 + breath * .35, 1 + breath); ctx.translate(-580, -690); ctx.drawImage(body, 0, 0); ctx.restore();
    paw(ctx, 745, 682, .85, -.06);
    ctx.save(); ctx.translate(783, 570); ctx.rotate(Math.sin(t * .55) * .003); ctx.translate(-783, -570); ctx.drawImage(head, 0, 0); face(ctx, t); ctx.restore();
    paw(ctx, 872, 670, .72, .02);
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
})();
