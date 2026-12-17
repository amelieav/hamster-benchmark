const canvas = document.getElementById("dust");
const ctx = canvas.getContext("2d");
let width = 0;
let height = 0;
let motes = [];

function resize() {
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  motes = Array.from({ length: Math.max(18, Math.floor(width / 38)) }, (_, i) => ({
    x: (i * 97.31) % width,
    y: 8 + ((i * 53.17) % Math.max(40, height * .7)),
    r: .3 + ((i * 13) % 9) / 10,
    a: .025 + ((i * 7) % 20) / 700,
    phase: i * .77
  }));
}

function draw(time) {
  ctx.clearRect(0, 0, width, height);
  const t = time * .00008;
  for (const mote of motes) {
    const drift = Math.sin(t * 8 + mote.phase) * 3;
    ctx.beginPath();
    ctx.arc(mote.x + drift, mote.y + Math.sin(t * 4 + mote.phase) * 2, mote.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(238, 218, 169, ${mote.a})`;
    ctx.fill();
  }
  requestAnimationFrame(draw);
}

window.addEventListener("resize", resize);
resize();
requestAnimationFrame(draw);
