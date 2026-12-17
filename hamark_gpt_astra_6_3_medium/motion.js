// Photograph: Jpbarrass, Pearl Winter White Russian Dwarf Hamster - Front.
// Embedded to permit texture upload even on file:// origins. See CREDIT.md.
'use strict';
const canvas = document.querySelector('#portrait');
const hairs = document.querySelector('#whiskers');
const ink = hairs.getContext('2d');
const image = new Image();
image.src = photo;
const gl = canvas.getContext('webgl', {alpha:false, antialias:false});

// Work in coordinates of the original photograph, independent of the crop.
const fragment = `
precision highp float;
uniform sampler2D plate;
uniform vec4 view, pose, detail, face;
varying vec2 uv;
const vec2 size = vec2(2052.,1128.);
float hill(vec2 p, vec2 center, vec2 radius) {
  vec2 d=(p-center)/radius;
  return 1.-smoothstep(.06,1.,dot(d,d));
}
vec3 samplePlate(vec2 p){return texture2D(plate,p/size).rgb;}
void main(){
  vec2 p=uv*view.zw+view.xy;
  float border=max(max(-p.y,p.y-size.y),max(-p.x,p.x-size.x));
  // The base of the body stays planted as the ribcage expands.
  float rib=hill(p,vec2(577,568),vec2(605,425));
  float torso=hill(p,vec2(810,606),vec2(923,445));
  vec2 skull=(p-vec2(1170,497))/vec2(577,434);
  float head=1.-smoothstep(.39,1.,dot(skull,skull));
  // Pin the distant horizontal background on either side of the ears.
  head*=1.-smoothstep(1190.,1370.,p.x)*(1.-smoothstep(320.,468.,p.y));
  float nose=hill(p,vec2(1462,628),vec2(205,153));
  vec2 offset=vec2(pose.x*.022*(p.x-725.),-pose.x*9.)*rib;
  offset+=vec2(pose.y,-abs(pose.y)*.21)*torso;
  offset+=head*(pose.zw+face.x*vec2(548.-p.y,p.x-966.));
  offset+=hill(p,vec2(832,328),vec2(180,131))*vec2(-8.,7.)*detail.z;
  offset+=hill(p,vec2(1151,277),vec2(97,89))*vec2(6.,4.)*detail.w;
  offset+=nose*detail.xy;
  p-=offset;
  // Lid axes follow the diagonally tilted eye. Compress the visible cornea
  // and draw adjacent fur in over it, leaving a narrow dark lash line.
  mat2 tilt=mat2(.921,.39,-.39,.921);
  vec2 e=tilt*(p-vec2(1163,457));
  float blink=face.y;
  float orbit=1.-smoothstep(62.,98.,abs(e.x));
  float edge=49.*sqrt(max(.065,1.-e.x*e.x/4400.));
  float line=7.*blink;
  float opening=max(1.35,edge*(1.-blink));
  float y=e.y-line;
  float lid=abs(y)<opening ? y*edge/opening : sign(y)*(abs(y)+edge-opening);
  e.y=mix(e.y,lid,orbit*(1.-smoothstep(51.,112.,abs(y))));
  e-=face.zw*(1.-smoothstep(21.,55.,length(e)));
  p=vec2(1163,457)+e*tilt;
  // Extend only the defocused margins, never mirror the animal on narrow screens.
  vec2 inset=max(max(-p,p-size),vec2(0.));
  vec2 margin=vec2(80.)*(1.-exp(-inset/80.));
  p=clamp(p,margin,size-margin);
  vec3 c=samplePlate(p);
  float focus=hill(p,vec2(1160,508),vec2(570,398));
  vec2 blur=vec2(1.65+smoothstep(-5.,80.,border)*13.,0.);
  vec3 soft=.25*(samplePlate(p+blur)+samplePlate(p-blur)+samplePlate(p+blur.yx)+samplePlate(p-blur.yx));
  c+=(c-soft)*(.36*focus-.73*smoothstep(-5.,75.,border));
  // Cool the amber bounce light in the shadows, retain warm ivory highlights.
  float light=dot(c,vec3(.28,.58,.14));
  c=mix(vec3(light),c,.71+.32*nose);
  c=vec3(.019,.027,.034)+c*vec3(.982,.962,.927);
  c+=vec3(-.032,-.012,.012)*4.*light*(1.-light)*(1.-focus);
  vec2 v=(uv-.5)*vec2(1.,.91);
  c*=1.-.52*dot(v,v)-.14*smoothstep(0.,190.,border);
  gl_FragColor=vec4(c,1.);
}`;

function renderer() {
  const program=gl.createProgram();
  function attach(type,source) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  attach(gl.VERTEX_SHADER,`attribute vec2 point; varying vec2 uv;
    void main(){gl_Position=vec4(point,0.,1.);uv=.5+point*vec2(.5,-.5);}`);
  attach(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const point=gl.getAttribLocation(program,'point');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
  const uniforms=['view','pose','detail','face'].map(name=>gl.getUniformLocation(program,name));
  return (...values)=>{
    gl.viewport(0,0,canvas.width,canvas.height);
    uniforms.forEach((loc,i)=>gl.uniform4fv(loc,values[i]));
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}

const {sin,cos,exp,random,min,max}=Math;
const smooth=x=>{ x=max(0,min(1,x));return x*x*(3-2*x); };
// Independent intervals prevent sniffs, postural changes and blinks locking together.
function event(start,rest,spread,action) {
  return t=>{
    if(t<start) return 0;
    const value=action(t-start);
    if(value===undefined){start=t+rest+random()*spread;return 0;}
    return value;
  };
}
const blink=event(3.7,4,9,t=>t<.23?smooth(t/.078)*smooth((.23-t)/.143):undefined);
const listen=event(1.5,3,6,t=>t<.41?sin(t*25)*exp(-t*9)*1.65:undefined);
const perk=event(4.7,4,8,t=>t<.3?sin(t*24)*exp(-t*10)*1.7:undefined);
const lift=event(.55,2,5,t=>t<2.9?smooth(t/.5)*smooth((2.9-t)/1.2):undefined);
const dip=event(5.4,4,6,t=>t<1.75?smooth(t/.68)*smooth((1.75-t)/.77):undefined);
const gaze=event(2.3,2,4,t=>t<1.9?smooth(t/.12)*smooth((1.9-t)/.4):undefined);

// Base x,y, length, rise, curvature, opacity. Taper from follicle to tip.
const filaments=[
  [1360,586,258,-186,-69,.34],[1382,610,336,-129,-81,.48],
  [1381,626,292,-63,-47,.37],[1352,612,244,-131,-31,.32],
  [1390,650,326,34,-62,.46],[1376,666,259,92,-45,.38],
  [1401,645,287,119,-21,.3],[1350,679,210,135,-19,.41],
  [1370,655,325,3,-21,.32],[1367,602,173,-202,-43,.32],
  [1360,651,-185,169,-66,.55],[1351,641,-254,87,-61,.52],
  [1338,616,-216,-21,-50,.38],[1346,668,-116,171,-44,.47]
];
function whiskers(t,dx,dy,sweep,angle){
  for(const [i,[x,y,w,h,b,a]] of filaments.entries()){
    const X=x+dx, Y=y+dy;
    const tip=Y+h+w*angle+sweep*(14+8*sin(i*2))+2*sin(t*13+i);
    const color=ink.createLinearGradient(X,Y,X+w,tip);
    color.addColorStop(0,'rgba(255,244,220,0)');
    color.addColorStop(.23,`rgba(255,249,232,${a})`);
    color.addColorStop(1,'rgba(255,255,250,0)');
    ink.fillStyle=color;
    ink.beginPath();ink.moveTo(X,Y);
    ink.quadraticCurveTo(X+w*.61,(tip+Y)/2+b,X+w,tip);
    ink.quadraticCurveTo(X+w*.61+1,(tip+Y)/2+b+2.6,X,Y+1.4);ink.fill();
  }
}

let draw, time=0, previous=0;
function frame(now){
  time+=min(.08,(now-previous)/1000); previous=now;
  const t=time, aspect=innerWidth/innerHeight;
  const scale=min(devicePixelRatio,1.7,Math.sqrt(2700000/(innerWidth*innerHeight)));
  const W=Math.round(innerWidth*scale), H=Math.round(innerHeight*scale);
  if(W!==canvas.width || H!==canvas.height){
    canvas.width=hairs.width=W; canvas.height=hairs.height=H;
  }
  const height=max(940,min(1128,1900/aspect),705/aspect);
  const width=height*aspect;
  const left=1190-180*smooth((width-800)/1040)-width/2;
  const top=582-height/2;
  const breath=9.3*t+.6*sin(2.7*t)+.41*sin(1.61*t);
  const inhale=(sin(breath)+.16*sin(2*breath))*(.71+.22*cos(t*2.2));
  const up=lift(t),down=dip(t),look=gaze(t);
  const energy=.23+.57*smooth(.45+.59*sin(t*3.6)+.18*cos(t*6.45))+.29*up;
  const sniff=31*t+1.3*sin(3*t)+.39*cos(7.3*t);
  const nx=energy*3.8*cos(sniff), ny=energy*(5.6*sin(sniff)+1.3*sin(2*sniff));
  const shift=6*sin(t*.91)+3*sin(t*1.84)+6*up-5*down;
  const angle=.009*sin(2.3*t)-.047*up+.034*down;
  const hx=4.4*sin(1.64*t)+7*up-4*down+energy*sin(sniff-.9);
  const hy=-2.1*inhale+3*sin(2.15*t)-10*up+6*down;
  draw([left,top,width,height],[inhale,shift,hx,hy],[nx,ny,listen(t),perk(t)],[angle,blink(t),1.85*look-1.2*up,-1.3*up+.4*inhale]);
  ink.setTransform(W/width,0,0,H/height,-left*W/width,-top*H/height);
  ink.clearRect(left,top,width,height);
  whiskers(t,.71*shift+hx-85*angle+nx*.87,hy+400*angle+ny*.87,energy*sin(sniff-.68)+.36*sin(t*6.1),angle);
  requestAnimationFrame(frame);
}
image.decode().then(()=>{
  if(gl) draw=renderer();
  else {
    const ctx=canvas.getContext('2d');
    draw=([x,y,w,h],[breath,shift,hx,hy])=>{
      ctx.drawImage(image,x-shift*.48-hx*.36,y-hy*.48,w,h+breath*3,0,0,canvas.width,canvas.height);
    };
  }
  requestAnimationFrame(frame);
});
