(() => {
  const canvas = document.getElementById('hamster');
  const ctx = canvas.getContext('2d');
  const W = 1000, H = 700;
  let seed = 28491;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const mix = (a,b,t) => a + (b-a)*t;

  function fit(){
    const box=canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(box.width*dpr); canvas.height=Math.round(box.height*dpr);
    ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
  }
  new ResizeObserver(fit).observe(canvas); fit();

  function ellipseFill(x,y,rx,ry,stops,rotation=0){
    ctx.save();ctx.translate(x,y);ctx.rotate(rotation);
    const g=ctx.createRadialGradient(-rx*.35,-ry*.42,rx*.03,rx*.05,ry*.12,Math.max(rx,ry)*1.15);
    stops.forEach(([p,c])=>g.addColorStop(p,c));ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function furInEllipse(cx,cy,rx,ry,count,palette,minLen,maxLen,angleFn){
    ctx.save();ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,0,0,Math.PI*2);ctx.clip();
    for(let i=0;i<count;i++){
      const a=rand()*Math.PI*2,r=Math.sqrt(rand()),x=cx+Math.cos(a)*rx*r,y=cy+Math.sin(a)*ry*r;
      const ang=angleFn?angleFn(x,y):Math.atan2(y-cy,(x-cx)*1.8)+Math.PI/2;
      const len=minLen+rand()*(maxLen-minLen), bend=(rand()-.5)*.13;
      ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+Math.cos(ang+bend)*len*.55,y+Math.sin(ang+bend)*len*.55,x+Math.cos(ang)*len,y+Math.sin(ang)*len);
      ctx.strokeStyle=palette[(rand()*palette.length)|0];ctx.lineWidth=.45+rand()*.75;ctx.lineCap='round';ctx.stroke();
    }
    ctx.restore();
  }
  function pathBody(){ctx.beginPath();ctx.moveTo(270,430);ctx.bezierCurveTo(257,342,328,269,438,263);ctx.bezierCurveTo(535,235,668,284,716,365);ctx.bezierCurveTo(755,435,696,510,609,526);ctx.bezierCurveTo(497,548,351,523,294,486);ctx.bezierCurveTo(276,474,264,453,270,430);ctx.closePath()}
  function pathHead(){ctx.beginPath();ctx.moveTo(527,381);ctx.bezierCurveTo(526,305,584,259,668,267);ctx.bezierCurveTo(741,273,785,321,776,383);ctx.bezierCurveTo(772,444,725,483,661,477);ctx.bezierCurveTo(593,474,542,443,527,381);ctx.closePath()}
  function draw(now){
    // Keep the coat's individual fibers fixed between frames; only the animal moves.
    seed = 28491;
    const t=now/1000, breath=Math.sin(t*1.45)*2.6, sway=Math.sin(t*.57)*2.2;
    ctx.clearRect(0,0,W,H);
    // Grounded, soft contact shadow.
    const sh=ctx.createRadialGradient(500,539,14,500,539,252);sh.addColorStop(0,'#74634d30');sh.addColorStop(1,'#74634d00');ctx.fillStyle=sh;ctx.beginPath();ctx.ellipse(500,539,252,46,0,0,Math.PI*2);ctx.fill();
    ctx.save();ctx.translate(sway,0);
    // Back ear, softly translucent at the rim.
    ellipseFill(628,274,48,55,[[0,'#d29b7d'],[.48,'#9b684e'],[.77,'#eed0b4'],[1,'#ae795b']],-.2);
    ellipseFill(630,276,34,40,[[0,'#bd8066'],[.7,'#d9a38a'],[1,'#edc9ad']],-.2);
    // Broad pear-shaped body with the characteristic warm saddle and pale belly.
    pathBody();const bg=ctx.createLinearGradient(330,280,640,520);bg.addColorStop(0,'#b7793f');bg.addColorStop(.26,'#d69c5d');bg.addColorStop(.48,'#edc78e');bg.addColorStop(.7,'#f0dfbd');bg.addColorStop(1,'#d8c4a3');ctx.fillStyle=bg;ctx.fill();
    ctx.save();pathBody();ctx.clip();
    const saddle=ctx.createRadialGradient(422,320,12,440,357,190);saddle.addColorStop(0,'#a96636c9');saddle.addColorStop(.55,'#ba7944a8');saddle.addColorStop(1,'#d49d6500');ctx.fillStyle=saddle;ctx.fillRect(260,240,480,330);
    const belly=ctx.createRadialGradient(450,472,12,463,458,153);belly.addColorStop(0,'#f7ecd5de');belly.addColorStop(1,'#ead8b700');ctx.fillStyle=belly;ctx.fillRect(270,330,470,220);ctx.restore();
    furInEllipse(490,395,230,138,1850,['#fff0d5a0','#754b2b30','#fff9e8b5','#b578432d','#5f432b20'],5,18,(x,y)=>Math.atan2(y-393,(x-492)*1.5)+Math.PI/2);
    // Near shoulder and cheek are distinct, plush volumes rather than a single blob.
    ellipseFill(620,398,118,99,[[0,'#f7e8cd'],[.42,'#e9d1a9'],[.77,'#d4aa74'],[1,'#ba814b']],-.11);
    furInEllipse(620,399,116,95,850,['#fff3dfbd','#a66d3d2d','#fff9ecb0','#c28a552c'],4,14,(x,y)=>Math.atan2(y-400,(x-620)*1.4)+Math.PI/2);
    // Head, golden cap and a cream blaze around the muzzle.
    ctx.save();ctx.translate(0,-breath*.35);pathHead();const hg=ctx.createLinearGradient(560,275,763,462);hg.addColorStop(0,'#b97740');hg.addColorStop(.25,'#dfa463');hg.addColorStop(.5,'#f0cc91');hg.addColorStop(.78,'#f4e4c8');hg.addColorStop(1,'#d9ba91');ctx.fillStyle=hg;ctx.fill();
    ctx.save();pathHead();ctx.clip();const cap=ctx.createRadialGradient(615,302,5,652,317,130);cap.addColorStop(0,'#a96434e0');cap.addColorStop(.7,'#c58349b0');cap.addColorStop(1,'#dfad6c00');ctx.fillStyle=cap;ctx.fillRect(520,250,280,240);ctx.restore();
    ellipseFill(700,410,72,56,[[0,'#fff5e4'],[.58,'#f0e0c4'],[1,'#d5b58d']],-.18);
    furInEllipse(667,367,105,99,1150,['#fff4e2b8','#89572c29','#fff8edb5','#cb925a35'],3,12,(x,y)=>Math.atan2(y-365,(x-668)*1.3)+Math.PI/2);
    furInEllipse(704,411,68,50,480,['#fff8e9bb','#c79a692c','#fffdf4c0'],3,10,(x,y)=>Math.atan2(y-411,x-704)+Math.PI/2);
    // Far eye, then near eye with wet corneal shine and eyelid contour.
    const blink=blinkAmount(t);
    eye(614,356,8,blink,.72); eye(704,359,13,blink,1);
    // Fine warm eyelid and brow fur.
    ctx.strokeStyle='#98643f77';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(704,357,16,12,-.12,Math.PI*1.05,Math.PI*1.93);ctx.stroke();
    // Muzzle pads, nose leather, tiny mouth and whiskers.
    ellipseFill(686,420,24,18,[[0,'#fff9ed'],[1,'#e4c9a9']],-.2);ellipseFill(721,420,25,18,[[0,'#fff9ed'],[1,'#e4c9a9']],.2);
    const twitch=Math.sin(t*5.2)*1.2;
    ctx.save();ctx.translate(0,twitch);ellipseFill(704,414,10,7,[[0,'#e7a695'],[.52,'#bd7468'],[1,'#82504c']],-.1);ctx.fillStyle='#f8d5c4';ctx.beginPath();ctx.ellipse(700,411,2.5,1.1,-.3,0,Math.PI*2);ctx.fill();ctx.restore();
    ctx.strokeStyle='#684c40';ctx.lineWidth=1.5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(704,422);ctx.quadraticCurveTo(705,430,700,431);ctx.moveTo(700,431);ctx.quadraticCurveTo(694,437,689,432);ctx.moveTo(700,431);ctx.quadraticCurveTo(707,437,712,432);ctx.stroke();
    // Rooted whiskers, translucent and gently responsive to breathing.
    ctx.lineWidth=1;for(let side of [-1,1])for(let i=0;i<5;i++){
      const y=418+i*5, x=side<0?686:720, reach=74+(i%3)*9;
      ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+side*22,y-13+Math.sin(t*2+i)*1.6,x+side*reach*.62,y-22+i*11,x+side*reach,y-28+i*15+Math.sin(t*1.8+i)*1.4);
      ctx.strokeStyle=`rgba(83,73,62,${.22+(i%2)*.08})`;ctx.stroke();
    }
    ctx.restore();
    // Folded forepaws: toes and tiny nail glints, partially nested in chest fur.
    paw(555,501,-.15);paw(632,501,.13);
    // A few long guard hairs catch the key light on the silhouette.
    ctx.globalAlpha=.24;ctx.strokeStyle='#fff8e8';ctx.lineWidth=1;for(let i=0;i<34;i++){let x=335+rand()*300,y=300+rand()*180;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+rand()*5-2,y-8,x+rand()*7,y-14);ctx.stroke()}ctx.globalAlpha=1;
    ctx.restore();
    requestAnimationFrame(draw);
  }
  function eye(x,y,r,blink,opacity){
    ctx.save();ctx.translate(x,y);ctx.scale(1,Math.max(.055,1-blink));
    ctx.fillStyle='#d8b590';ctx.beginPath();ctx.ellipse(0,0,r+3,r+3,0,0,Math.PI*2);ctx.fill();
    const g=ctx.createRadialGradient(-r*.35,-r*.4,1,0,1,r*1.25);g.addColorStop(0,'#452f27');g.addColorStop(.4,'#171717');g.addColorStop(.82,'#07090a');g.addColorStop(1,'#302019');ctx.fillStyle=g;ctx.globalAlpha=opacity;ctx.beginPath();ctx.ellipse(0,0,r,r*1.08,-.1,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=1;ctx.fillStyle='#fff';ctx.beginPath();ctx.ellipse(-r*.3,-r*.34,r*.29,r*.2,-.45,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ffffffa8';ctx.beginPath();ctx.arc(r*.32,r*.25,r*.1,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function blinkAmount(t){
    const phase=(t%5.4);const b=(start)=>Math.max(0,1-Math.abs(phase-start)/.105);return Math.min(1,b(2.8)+b(2.94));
  }
  function paw(x,y,r){
    ctx.save();ctx.translate(x,y);ctx.rotate(r);ellipseFill(0,0,34,17,[[0,'#f4dfc2'],[.75,'#dbbd99'],[1,'#bd9872']]);
    for(let i=0;i<4;i++){const tx=-20+i*13;ctx.beginPath();ctx.ellipse(tx,-5-Math.sin(i/3*Math.PI)*2,5,8,.2,0,Math.PI*2);ctx.fillStyle=['#e7c9ad','#f2dfca','#d9b899','#efdbc4'][i];ctx.fill();ctx.fillStyle='#9a7660aa';ctx.beginPath();ctx.arc(tx,-10-Math.sin(i/3*Math.PI)*2,1.5,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }
  requestAnimationFrame(draw);
})();
