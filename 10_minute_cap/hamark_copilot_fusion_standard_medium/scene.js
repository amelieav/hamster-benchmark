const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

function ellipse(x,y,rx,ry,rotation=0) {
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,rotation,0,Math.PI*2);
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rand = seededRandom(46182);
const dust = Array.from({length: 95}, () => ({
  x: rand(), y: rand(), r: 0.3 + rand() * 1.2, a: 0.08 + rand() * 0.18
}));

function drawBackground(t) {
  const bg = ctx.createLinearGradient(0,0,0,H);
  bg.addColorStop(0, '#17201f');
  bg.addColorStop(0.58, '#27302d');
  bg.addColorStop(1, '#111412');
  ctx.fillStyle = bg;
  ctx.fillRect(0,0,W,H);

  // soft moonlit wall glow
  const glow = ctx.createRadialGradient(W*.52,H*.34,30,W*.52,H*.34,H*.62);
  glow.addColorStop(0,'rgba(199,213,196,.13)');
  glow.addColorStop(.55,'rgba(93,116,108,.045)');
  glow.addColorStop(1,'rgba(0,0,0,.22)');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,W,H);

  // floor plane
  ctx.fillStyle = '#171713';
  ctx.beginPath();
  ctx.moveTo(0,H*.66);
  ctx.quadraticCurveTo(W*.5,H*.61,W,H*.66);
  ctx.lineTo(W,H);
  ctx.lineTo(0,H);
  ctx.closePath();
  ctx.fill();

  // fine wood/soil speckle
  for (const p of dust) {
    ctx.globalAlpha=p.a;
    ctx.fillStyle='#dbd2b4';
    ctx.beginPath();
    ctx.arc(p.x*W,p.y*H*.36+H*.66,p.r,0,Math.PI*2);
    ctx.fill();
  }
  ctx.globalAlpha=1;

  // very soft bokeh
  ctx.fillStyle='rgba(205,207,177,.06)';
  for(let i=0;i<18;i++){
    const x=(i*137.5)%W;
    const y=H*(.08+(i*73%100)/185);
    ctx.beginPath();ctx.arc(x,y,1+(i%4),0,Math.PI*2);ctx.fill();
  }
}

function drawShadow(cx, cy, rx, ry) {
  ctx.save();
  ctx.filter='blur(18px)';
  ctx.fillStyle='rgba(0,0,0,.72)';
  ellipse(cx,cy,rx,ry);
  ctx.fill();
  ctx.restore();
}

function furCap(cx,cy,rx,ry,base,light,dark,seed,count=900) {
  const r=seededRandom(seed);
  ctx.save();
  ellipse(cx,cy,rx,ry);
  ctx.clip();
  const grad=ctx.createRadialGradient(cx-rx*.28,cy-ry*.42,rx*.05,cx,cy,rx);
  grad.addColorStop(0,light);
  grad.addColorStop(.42,base);
  grad.addColorStop(.82,dark);
  grad.addColorStop(1,'#4a2818');
  ctx.fillStyle=grad;
  ctx.fillRect(cx-rx,cy-ry,rx*2,ry*2);

  for(let i=0;i<count;i++){
    const ang=r()*Math.PI*2;
    const rad=Math.sqrt(r());
    const x=cx+Math.cos(ang)*rx*rad;
    const y=cy+Math.sin(ang)*ry*rad;
    const len=3+r()*9;
    const shade=r();
    ctx.strokeStyle=shade>.68?'rgba(230,181,122,.32)':shade>.3?'rgba(116,70,38,.30)':'rgba(42,25,17,.34)';
    ctx.lineWidth=.45+r()*1.15;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+len*.25,y-len*.2,x+len*(r()-.5)*1.7,y-len*(.55+r()*.45));
    ctx.stroke();
  }
  ctx.restore();
}

function drawHamster(t) {
  const breath = Math.sin(t*1.7)*2.2;
  const headNod = Math.sin(t*.63)*1.2 + Math.sin(t*.23)*.7;
  const scale=Math.min(W/1450,H/860);
  const s=Math.max(.58,Math.min(scale,1.48));
  const cx=W*.50, ground=H*.80;
  ctx.save();
  ctx.translate(cx,ground);
  ctx.scale(s,s);

  drawShadow(0,48,245,38);

  // back haunch
  furCap(-118,-15,155,125,'#a66f43','#c89a61','#62401f',21,760);

  // torso
  furCap(-8,-40,205,150,'#9a6037','#c18b54','#50351f',31,1550);

  // warm cream belly
  ctx.save();
  ellipse(-18,42,112,80);
  ctx.clip();
  const belly=ctx.createRadialGradient(-25,-5,10,-18,35,130);
  belly.addColorStop(0,'#f1dfb5');
  belly.addColorStop(.7,'#d9c49a');
  belly.addColorStop(1,'#a9916b');
  ctx.fillStyle=belly;
  ctx.fillRect(-145,-55,260,165);
  ctx.restore();

  // haunch silhouette highlights
  furCap(-150,-3,85,96,'#986139','#bd8452','#55361f',42,400);

  // rear feet
  ctx.save();
  ctx.translate(0,0);
  ctx.fillStyle='#d0a48a';
  ellipse(-142,92,72,34,-.12);ctx.fill();
  ellipse(112,95,68,33,.12);ctx.fill();
  ctx.strokeStyle='rgba(95,55,43,.35)';
  ctx.lineWidth=1;
  for(let i=-2;i<=2;i++){
    ctx.beginPath();ctx.moveTo(-145+i*18,105);ctx.quadraticCurveTo(-145+i*20,118,-140+i*22,123);ctx.stroke();
  }
  ctx.restore();

  // head
  ctx.save();
  ctx.translate(25+Math.sin(t*.18)*1.2,-145+headNod+breath*.15);

  // ears behind face
  ctx.save();ctx.rotate(-.12);
  ellipse(-92,-65,42,49,-.15);ctx.fillStyle='#75502f';ctx.fill();
  ellipse(-92,-62,29,36,-.15);ctx.fillStyle='#bd7a65';ctx.fill();
  ellipse(-92,-62,20,27,-.15);ctx.fillStyle='#df9a82';ctx.fill();
  ctx.restore();
  ctx.save();ctx.rotate(.12);
  ellipse(92,-65,42,49,.15);ctx.fillStyle='#75502f';ctx.fill();
  ellipse(92,-62,29,36,.15);ctx.fillStyle='#bd7a65';ctx.fill();
  ellipse(92,-62,20,27,.15);ctx.fillStyle='#df9a82';ctx.fill();
  ctx.restore();

  furCap(0,-5,142,137,'#a96d40','#cf9a60','#5b3b22',77,1450);

  // darker dorsal blaze
  ctx.save();
  ellipse(0,-105,37,82);
  ctx.clip();
  const blaze=ctx.createLinearGradient(-20,-170,20,-30);
  blaze.addColorStop(0,'#7d4b2a');
  blaze.addColorStop(.5,'#b77a45');
  blaze.addColorStop(1,'rgba(190,137,79,0)');
  ctx.fillStyle=blaze;ctx.fillRect(-60,-190,120,180);
  ctx.restore();

  // cheek pouches
  ellipse(-95,38,78,66,-.12);ctx.fillStyle='#d39b65';ctx.fill();
  ellipse(95,38,78,66,.12);ctx.fillStyle='#d39b65';ctx.fill();

  // cheek fur highlights
  const cheekRand=seededRandom(9);
  ctx.save();
  ctx.beginPath();ctx.ellipse(-95,38,74,62,-.12,0,Math.PI*2);ctx.clip();
  for(let i=0;i<260;i++){
    const x=-160+cheekRand()*130,y=-15+cheekRand()*105;
    ctx.strokeStyle='rgba(245,205,151,.18)';ctx.lineWidth=.6;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+4+cheekRand()*8,y+4+cheekRand()*9);ctx.stroke();
  }
  ctx.restore();

  // muzzle
  ellipse(-48,67,64,46,-.18);ctx.fillStyle='#d9c09a';ctx.fill();
  ellipse(48,67,64,46,.18);ctx.fillStyle='#d9c09a';ctx.fill();
  ellipse(0,81,58,38);ctx.fillStyle='#e0cca5';ctx.fill();

  // eyes
  function eye(ex, blinkScale) {
    ctx.save();ctx.translate(ex,0);
    ctx.scale(1,blinkScale);
    ellipse(0,-18,27,30);ctx.fillStyle='#090909';ctx.fill();
    const eg=ctx.createRadialGradient(-8,-29,2,-1,-15,27);
    eg.addColorStop(0,'#6a4b20');eg.addColorStop(.25,'#24160b');eg.addColorStop(.8,'#050505');eg.addColorStop(1,'#000');
    ellipse(0,-18,23,26);ctx.fillStyle=eg;ctx.fill();
    ellipse(-7,-27,7,9);ctx.fillStyle='rgba(255,255,255,.92)';ctx.fill();
    ellipse(9,-9,3.2,4.2);ctx.fillStyle='rgba(255,220,175,.34)';ctx.fill();
    ctx.restore();
  }
  const blinkPhase=(t%5.4);
  const blink=blinkPhase>5.18?Math.max(.08,1-Math.sin((blinkPhase-5.18)/.22*Math.PI)*.92):1;
  eye(-70,blink);eye(70,blink);

  // nose and philtrum
  ctx.fillStyle='#5d3d36';
  ellipse(0,42,16,13);ctx.fill();
  ellipse(-5,40,5,4);ctx.fillStyle='rgba(255,255,255,.13)';ctx.fill();
  ctx.strokeStyle='#8c6860';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(-1,54);ctx.quadraticCurveTo(-7,67,-19,71);ctx.moveTo(1,54);ctx.quadraticCurveTo(7,67,19,71);ctx.stroke();

  // mouth
  ctx.strokeStyle='#71544a';ctx.lineWidth=1.2;
  ctx.beginPath();ctx.moveTo(-18,72);ctx.quadraticCurveTo(-11,77,-4,73);ctx.moveTo(18,72);ctx.quadraticCurveTo(11,77,4,73);ctx.stroke();

  // tiny buck teeth
  ctx.fillStyle='#eadca9';
  ctx.beginPath();ctx.moveTo(-7,75);ctx.quadraticCurveTo(-5,84,-1,88);ctx.quadraticCurveTo(0,80,0,75);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(7,75);ctx.quadraticCurveTo(5,84,1,88);ctx.quadraticCurveTo(0,80,0,75);ctx.closePath();ctx.fill();

  // whiskers
  ctx.lineCap='round';
  const whisk=t=>Math.sin(t*1.05)*2;
  ctx.strokeStyle='rgba(237,225,205,.82)';
  ctx.lineWidth=.8;
  for(let side=-1;side<=1;side+=2){
    for(let i=-2;i<=2;i++){
      const y=50+i*7;
      ctx.beginPath();
      ctx.moveTo(side*-11+0, y);
      ctx.bezierCurveTo(side*(-55), y-10+i*1.5, side*(-125), y-32+i*5+whisk(t), side*(-175), y-48+i*8+whisk(t));
      ctx.stroke();
    }
  }

  // front paws
  ctx.fillStyle='#d7b38f';
  ctx.beginPath();
  ctx.ellipse(-88,146,55,25,-.18,0,Math.PI*2);ctx.fill();
  ctx.beginPath();
  ctx.ellipse(78,148,54,24,.18,0,Math.PI*2);ctx.fill();

  // paw toes
  ctx.strokeStyle='rgba(121,79,58,.55)';ctx.lineWidth=1;
  for(let i=-2;i<=2;i++){
    ctx.beginPath();ctx.moveTo(-96+i*15,154);ctx.quadraticCurveTo(-96+i*17,166,-91+i*18,170);ctx.stroke();
    ctx.beginPath();ctx.moveTo(68+i*15,156);ctx.quadraticCurveTo(68+i*17,168,72+i*18,172);ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function animate(ms) {
  const t=ms/1000;
  drawBackground(t);
  drawHamster(t);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
