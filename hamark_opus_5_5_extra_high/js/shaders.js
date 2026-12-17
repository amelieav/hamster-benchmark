'use strict';
// GLSL sources. Units are centimetres; lighting is linear HDR, tone-mapped at the end.
(function (HM) {

const LIGHTS = `
uniform vec3 u_camPos;
uniform vec3 u_keyDir, u_keyCol, u_fillDir, u_fillCol, u_rimDir, u_rimCol, u_skyCol, u_gndCol;
vec3 hemi(vec3 n){ return mix(u_gndCol, u_skyCol, clamp(n.y*0.5+0.5, 0.0, 1.0)); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p3){ p3 = fract(p3*0.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1,0,0)), f.x), mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), f.x), mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), f.x), f.y), f.z);
}
float D_GGX(float NoH, float a){ float a2 = a*a; float d = NoH*NoH*(a2-1.0)+1.0; return a2/(3.14159*d*d); }
`;

const SHADOW = `
uniform mat4 u_shadowMat;
uniform highp sampler2DShadow u_shadowMap;
uniform float u_shadowTexel, u_shadowDepthPerCm;
float shadowAt(vec3 wp, float biasCm, float radius, float rot){
  vec4 sp = u_shadowMat*vec4(wp,1.0);
  vec3 s = sp.xyz*0.5+0.5;
  if (s.x<0.0||s.y<0.0||s.x>1.0||s.y>1.0||s.z>1.0) return 1.0;
  float ref = s.z - biasCm*u_shadowDepthPerCm;
  float acc = 0.0;
  for (int i=0;i<16;i++){
    float r = sqrt((float(i)+0.5)/16.0);
    float a = float(i)*2.39996323 + rot;
    acc += texture(u_shadowMap, vec3(s.xy + vec2(cos(a), sin(a))*r*radius*u_shadowTexel, ref));
  }
  return acc/16.0;
}
`;
// contact-hardening soft shadow for the floor (blocker search + receiver-plane bias)
const PCSS = `
uniform highp sampler2D u_shadowRaw;
uniform float u_lightSize;   // penumbra growth, texels per cm of occluder distance
float shadowSoft(vec3 wp, float rot){
  vec4 sp = u_shadowMat*vec4(wp,1.0);
  vec3 s = sp.xyz*0.5+0.5;
  if (s.x<0.0||s.y<0.0||s.x>1.0||s.y>1.0||s.z>1.0) return 1.0;
  vec3 dx = dFdx(s), dy = dFdy(s);
  float det = dx.x*dy.y - dx.y*dy.x;
  vec2 dz = abs(det) > 1e-12 ? vec2(dy.y*dx.z - dx.y*dy.z, dx.x*dy.z - dy.x*dx.z)/det : vec2(0.0);
  float bias = 0.03*u_shadowDepthPerCm;
  // blocker search
  float sum = 0.0, cnt = 0.0;
  const float SEARCH = 110.0;
  for (int i=0;i<20;i++){
    float r = sqrt((float(i)+0.5)/20.0);
    float a = float(i)*2.39996323 + rot;
    vec2 o = vec2(cos(a), sin(a))*r*SEARCH*u_shadowTexel;
    float d = texture(u_shadowRaw, s.xy + o).r;
    float ref = s.z + dot(dz, o) - bias;
    if (d < ref) { sum += d; cnt += 1.0; }
  }
  if (cnt < 0.5) return 1.0;
  float distCm = (s.z - sum/cnt)/u_shadowDepthPerCm;
  float rad = clamp(distCm*u_lightSize, 1.5, 100.0);
  float acc = 0.0;
  for (int i=0;i<32;i++){
    float r = sqrt((float(i)+0.5)/32.0);
    float a = float(i)*2.39996323 + rot*1.7;
    vec2 o = vec2(cos(a), sin(a))*r*rad*u_shadowTexel;
    acc += texture(u_shadowMap, vec3(s.xy + o, s.z + dot(dz, o) - bias));
  }
  return acc/32.0;
}
`;

const HAIR = `
vec3 furPalette(float t, float ventral, float stripe, float tone, float guard, vec3 ids){
  vec3 root = mix(vec3(0.13,0.12,0.115), vec3(0.34,0.33,0.31), ventral);
  vec3 band = mix(vec3(0.43,0.205,0.062), vec3(0.74,0.70,0.62), ventral);
  band = mix(band, vec3(0.22,0.13,0.07), stripe);
  vec3 c = mix(root, band, smoothstep(0.04, 0.36, t));
  // agouti ticking: a few guard hairs end in a darker brown tip
  float tick = guard * step(0.5, ids.y) * (1.0 - ventral) * (1.0 - stripe);
  c = mix(c, c*vec3(0.34, 0.26, 0.21), tick*smoothstep(0.6, 0.9, t));
  // paler, sun-bleached tips on some underfur
  return c * tone * (0.84 + 0.32*ids.z);
}

vec3 hairLight(vec3 alb, vec3 T, vec3 N, vec3 V, vec3 L, vec3 Lc, float sh, float occ){
  float NL = dot(N, L);
  float wrap = clamp((NL + 0.55)/1.55, 0.0, 1.0);
  float TL = dot(T, L);
  float kk = sqrt(max(0.0, 1.0 - TL*TL));
  float diff = wrap * mix(1.0, kk, 0.45);
  vec3 H = normalize(L + V);
  vec3 T1 = normalize(T + N*0.12), T2 = normalize(T - N*0.22);
  float a1 = dot(T1, H), a2 = dot(T2, H);
  float s1 = pow(sqrt(max(0.0, 1.0 - a1*a1)), 110.0);
  float s2 = pow(sqrt(max(0.0, 1.0 - a2*a2)), 28.0);
  float mask = smoothstep(-0.25, 0.35, NL);
  vec3 spec = (vec3(0.13)*s1 + alb*0.55*s2) * mask;
  return Lc * sh * (alb*diff + spec) * occ;
}
`;

// ------------------------------------------------------------------ fur (body + arms)
HM.SRC = {};
HM.SRC.furVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec3 a_comb;
layout(location=3) in vec3 a_rest;
layout(location=4) in vec4 a_fur;
layout(location=5) in vec4 a_aux;
layout(location=6) in vec3 a_rcomb;
uniform mat4 u_viewProj;
uniform float u_layers, u_base, u_time, u_hMax;
uniform vec3 u_wind;
${SHADOW}
out vec3 v_wp; out vec3 v_rest; out vec3 v_T; out vec3 v_N; out vec4 v_fur; out vec4 v_aux; out float v_h; out float v_sh; out vec3 v_rc;
void main(){
  float h = u_base > 0.5 ? 0.0 : (float(gl_InstanceID)+1.0)/u_layers*u_hMax;
  v_rc = a_rcomb*a_fur.x;
  float len = a_fur.x;
  vec3 N = normalize(a_nrm);
  vec3 C = a_comb;
  vec3 grav = vec3(0.0,-0.10,0.0) + u_wind;
  float hb = pow(h, 1.35);
  vec3 P = a_pos + len*(N*h*0.8 + C*hb*1.2 + grav*h*h);
  vec3 T = normalize(N*0.8 + C*1.62*pow(max(h,0.02),0.35) + grav*2.0*h);
  // hair pressed against the floor splays outward instead of passing through it
  float minY = 0.02 + 0.22*h*len;
  if (P.y < minY) {
    vec2 out2 = N.xz/max(length(N.xz), 1e-3);
    P.xz += out2*(minY - P.y)*0.9;
    P.y = minY;
    T = normalize(vec3(out2.x, 0.15, out2.y) + T*0.3);
  }
  v_wp = P; v_rest = a_rest; v_T = T; v_N = N; v_fur = a_fur; v_aux = a_aux; v_h = h;
  v_sh = shadowAt(P, 0.12 + len*0.55, 14.0, 0.0);
  gl_Position = u_viewProj*vec4(P,1.0);
}`;

HM.SRC.furFS = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec3 v_wp; in vec3 v_rest; in vec3 v_T; in vec3 v_N; in vec4 v_fur; in vec4 v_aux; in float v_h; in float v_sh; in vec3 v_rc;
${LIGHTS}
uniform sampler3D u_strand;
uniform sampler3D u_clump;
uniform vec4 u_furScale;   // guard scale, underfur scale, clump scale, clump cells per tile
uniform float u_base;
uniform vec3 u_noseTip;
uniform float u_kind;      // 0 body, 1 limb
out vec4 o;

${HAIR}
void main(){
  vec3 V = normalize(u_camPos - v_wp);
  vec3 N = normalize(v_N);
  float len = v_fur.x, ventral = v_fur.y, stripe = v_fur.z, tone = v_fur.w;
  float ao = v_aux.x, skin = v_aux.y;
  float h = v_h;

  if (u_base > 0.5) {
    // ---------------- skin under the coat / bare nose
    vec3 root = mix(vec3(0.13,0.12,0.115), vec3(0.34,0.33,0.31), ventral);
    vec3 band = mix(vec3(0.43,0.205,0.062), vec3(0.74,0.70,0.62), ventral);
    band = mix(band, vec3(0.22,0.13,0.07), stripe) * tone;
    float shortF = 1.0 - smoothstep(0.12, 0.6, len);
    vec3 alb = mix(mix(root, band*0.45, 0.45), band*0.6, shortF);
    float rough = 0.6, specI = 0.0;
    if (skin > 0.001) {
      vec3 nl = v_rest - u_noseTip;
      float az = abs(nl.z);
      vec3 nose = vec3(0.42, 0.25, 0.22);
      // fine cobbled texture of the rhinarium, darker in the creases
      float cob = vnoise(v_rest*140.0);
      nose *= 0.78 + 0.3*cob + 0.12*vnoise(v_rest*45.0);
      nose = mix(nose*0.7, nose, smoothstep(0.25, 0.6, cob));
      // comma-shaped nostrils on the front of the pad
      vec2 q = vec2(az - 0.105, nl.y + 0.005);
      float ang = 0.75;
      q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang))*q;
      float nostril = 1.0 - smoothstep(0.7, 1.0, length(q/vec2(0.072, 0.026)));
      nostril *= smoothstep(-0.25, -0.05, nl.x);
      // central groove running down to the split lip
      float groove = (1.0 - smoothstep(0.006, 0.022, az)) * smoothstep(0.06, -0.06, nl.y);
      vec3 nc = mix(nose, vec3(0.05,0.018,0.016), clamp(nostril + groove*0.7, 0.0, 1.0));
      alb = mix(alb, nc, skin);
      rough = mix(rough, 0.34 + 0.12*(1.0 - cob), skin);
      specI = skin * (1.0 - nostril);
    }
    vec3 col = vec3(0.0);
    vec3 Ls[3] = vec3[3](u_keyDir, u_fillDir, u_rimDir);
    vec3 Cs[3] = vec3[3](u_keyCol*v_sh, u_fillCol, u_rimCol);
    for (int i=0;i<3;i++){
      vec3 L = Ls[i];
      float NL = dot(N, L);
      vec3 w = vec3(0.35, 0.18, 0.12)*skin;
      vec3 d = clamp((vec3(NL) + w)/(1.0 + w), 0.0, 1.0);
      vec3 H = normalize(L + V);
      float sp = D_GGX(max(dot(N,H),0.0), rough*rough) * 0.04 * specI * max(NL,0.0);
      col += Cs[i] * (alb*d + sp);
    }
    col += hemi(N) * alb * mix(0.5, 1.0, ao);
    col *= mix(1.0, ao, 0.35);
    // what is seen between the hairs lies at the bottom of the coat: little light gets there
    col *= mix(1.0, 0.32, smoothstep(0.35, 0.85, len)*(1.0 - skin));
    o = vec4(col, 1.0);
    return;
  }

  if (len < 0.012) discard;
  vec3 q = v_rest;
  // ---------------- clumping: strands converge toward clump centres near their tips
  vec4 cl = texture(u_clump, q*u_furScale.z);
  vec3 toC = (cl.rgb*2.0 - 1.0)*1.5/(u_furScale.z*u_furScale.w);
  float cd = length(cl.rgb*2.0 - 1.0)*1.5;               // distance to the lock centre, in cells
  float k = clamp(pow(h, 1.15)*0.86*v_aux.z, 0.0, 0.86);
  vec3 qs = q - toC*(k/(1.0 - k));
  // locks differ in length and the hairs at a lock's rim end a little shorter
  // flow streaks: tone and length vary in bands stretched along the direction the hair lies
  vec3 cdir = v_rc/max(length(v_rc), 1e-4);
  float along = dot(q, cdir);
  vec3 across = q - cdir*along;
  float flow = (vnoise(across*10.0 + cdir*along*2.2) - 0.5)*0.34 + (vnoise(across*26.0 + cdir*along*5.0 + 5.0) - 0.5)*0.18;
  float lockLen = mix(0.74, 1.0, fract(cl.a*7.31)) * (1.0 - 0.22*v_aux.z*smoothstep(0.35, 0.95, cd)) * (1.0 + flow*0.5);
  float hh = h/lockLen;
  float coat = hh <= 1.0 ? 1.0 : 0.0;
  float lockTone = (0.85 + 0.30*fract(cl.a*13.7)) * (1.0 + flow);

  // ---------------- awns: sparse guard hairs that stand more upright and poke out of the coat
  vec3 qe = q + v_rc*pow(h, 1.35)*0.72;
  // mip bias -2: averaged distance fields would erase the thin strands at normal viewing distance
  vec4 e = texture(u_strand, qe*u_furScale.x*0.8 + vec3(0.71, 0.29, 0.47), -2.0);
  float eLen = mix(0.8, 1.2, e.g);
  float et = h/eLen;
  float eR = 0.2*(1.0 - et*0.75);
  float eA = (et < 1.0 && e.b > 0.62) ? clamp((eR - e.r)/max(fwidth(e.r), 0.03) + 0.5, 0.0, 1.0) : 0.0;

  // ---------------- guard hairs (long, fine, sparse) and underfur (dense, short, crimped)
  vec4 g = texture(u_strand, qs*u_furScale.x, -2.0);
  float gLen = mix(0.55, 1.0, g.g);
  float gt = hh/gLen;
  float gR = 0.29*(1.0 - pow(gt, 2.0)*0.85);
  float gw = max(fwidth(g.r), 0.03);
  float gA = gt < 1.0 ? clamp((gR - g.r)/gw + 0.5, 0.0, 1.0) : 0.0;
  gA *= 1.0 - 0.25*smoothstep(0.6, 1.0, gt);

  vec3 qc = qs + vec3(sin(h*31.0 + cl.a*40.0), cos(h*27.0 + cl.a*30.0), sin(h*23.0))*0.008;
  vec4 u = texture(u_strand, qc*u_furScale.y + vec3(0.37, 0.61, 0.13), -2.0);
  float uLen = mix(0.35, 0.75, u.g);
  float ut = hh/uLen;
  float uR = 0.45*(1.0 - pow(ut, 1.5)*0.75);
  float uw = max(fwidth(u.r), 0.03);
  float uA = ut < 1.0 ? clamp((uR - u.r)/uw + 0.5, 0.0, 1.0) : 0.0;
  uA *= 1.0 - 0.35*smoothstep(0.5, 1.0, ut);
  gA *= coat; uA *= coat;
  // strands smaller than a pixel: converge to their expected coverage instead of aliasing away
  float fpG = length(fwidth(q*u_furScale.x));
  float mG = smoothstep(0.3, 0.9, fpG), mU = smoothstep(0.3, 0.9, fpG*u_furScale.y/u_furScale.x);
  float rG = 0.29*(1.0 - pow(hh/0.78, 2.0)*0.85), rU = 0.45*(1.0 - pow(hh/0.55, 1.5)*0.75);
  gA = mix(gA, (1.0 - exp(-4.19*rG*rG*rG))*clamp((1.0 - hh)/0.45, 0.0, 1.0)*coat, mG);
  uA = mix(uA, (1.0 - exp(-4.19*rU*rU*rU))*clamp((0.75 - hh)/0.4, 0.0, 1.0)*coat, mU);
  eA = mix(eA, 0.38*(1.0 - exp(-4.19*0.004))*clamp((1.2 - h)/0.4, 0.0, 1.0), smoothstep(0.3, 0.9, fpG*0.8));

  float alpha = max(max(gA, uA), eA);
  // seen edge-on, the outer shells would stack into a solid rim: thin them (strand lines take over there)
  alpha *= mix(1.0, mix(0.3, 1.0, smoothstep(0.0, 0.4, abs(dot(N, V)))), smoothstep(0.3, 0.9, h));
  if (alpha < 0.02) discard;
  bool isE = eA > max(gA, uA);
  bool isG = gA >= uA;
  float t = isE ? et : isG ? gt : ut;
  vec3 ids = isE ? e.gba : isG ? g.gba : u.gba;
  vec3 alb = furPalette(t, ventral, stripe, tone, (isG || isE) ? 1.0 : 0.0, ids) * (isE ? 1.0 : lockTone);

  vec3 T = normalize(v_T);
  if (isE) T = normalize(mix(T, N, 0.6));
  // self-shadowing inside the coat: light reaching the roots is attenuated by the hair above
  float depthOcc = mix(0.22, 1.0, pow(min(h, 1.0), 0.7));
  float aoS = mix(0.5, 1.0, ao) * mix(0.62, 1.0, smoothstep(0.0, 1.1, v_wp.y));
  // the gaps between locks are deeper and darker
  depthOcc *= mix(1.0, 0.7, smoothstep(0.45, 1.0, cd)*min(h, 1.0)*v_aux.z);
  float occ = depthOcc * aoS;
  // each lock is a rounded bundle: tilt the shading normal away from its centre
  vec3 away = -toC/max(length(toC), 1e-5);
  vec3 Nl = normalize(N + away*0.55*smoothstep(0.15, 1.0, cd)*v_aux.z*min(h*1.6, 1.0));
  vec3 col = hairLight(alb, T, Nl, V, u_keyDir, u_keyCol, v_sh, occ)
           + hairLight(alb, T, Nl, V, u_fillDir, u_fillCol, 1.0, occ)
           + hairLight(alb, T, Nl, V, u_rimDir, u_rimCol, 1.0, occ);
  col += hemi(Nl) * alb * aoS * depthOcc;
  // light scattered through the fuzz on silhouettes (back/rim light)
  float edge = 1.0 - abs(dot(N, V));
  float back = pow(clamp(dot(-V, u_rimDir)*0.5 + 0.5, 0.0, 1.0), 2.0);
  col += u_rimCol * alb * pow(edge, 2.0) * sqrt(h) * back * 1.5;
  float backK = pow(clamp(dot(-V, u_keyDir)*0.5 + 0.5, 0.0, 1.0), 3.0);
  col += u_keyCol * alb * pow(edge, 3.0) * h * backK * 0.6 * v_sh;
  o = vec4(col, alpha);
}`;

// ------------------------------------------------------------------ stray hairs as sub-pixel lines (outline fuzz)
HM.SRC.strandVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec3 a_comb;
layout(location=4) in vec4 a_fur;
layout(location=5) in vec4 a_aux;
uniform mat4 u_viewProj;
uniform vec3 u_camPos;
uniform float u_seg, u_k, u_hMax, u_pxScale;
${SHADOW}
out vec3 v_wp; out vec3 v_T; out vec3 v_N; out vec4 v_fur; out float v_t; out float v_a; out float v_sh; out float v_ao; out vec3 v_ids;
float hsh(float n){ return fract(sin(n)*43758.5453); }
void main(){
  float id = float(gl_InstanceID);
  float j = mod(id, u_k);
  float r1 = hsh(id*1.37 + 0.11), r2 = hsh(id*2.71 + 0.53), r3 = hsh(id*3.17 + 0.91), r4 = hsh(id*0.73 + 0.27);
  vec3 N = normalize(a_nrm);
  vec3 V = normalize(u_camPos - a_pos);
  float len = a_fur.x;
  float edge = 1.0 - abs(dot(N, V));
  float vis = smoothstep(0.72, 0.93, edge) * smoothstep(0.08, 0.25, len) * (1.0 - a_aux.y);
  if (vis < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 t1 = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0,1,0) : vec3(1,0,0)));
  vec3 t2 = cross(N, t1);
  vec3 root = a_pos + (t1*(r1 - 0.5) + t2*(r2 - 0.5))*0.1 - N*0.02;
  vec3 C = a_comb + (t1*(r3 - 0.5) + t2*(r4 - 0.5))*0.45;
  float erect = mix(0.65, 1.0, r2);
  float hEnd = u_hMax*mix(0.45, 0.95, r1*0.5 + r3*0.5);
  float k = float(gl_VertexID/2 + gl_VertexID%2);
  float t = k/u_seg;
  float h = t*hEnd;
  vec3 grav = vec3(0.0, -0.10, 0.0);
  vec3 P = root + len*(N*h*erect + C*pow(h, 1.35)*1.2 + grav*h*h);
  vec3 T = normalize(N*erect + C*1.62*pow(max(h,0.02),0.35) + grav*2.0*h);
  float minY = 0.02 + 0.22*h*len;
  if (P.y < minY) {
    vec2 out2 = N.xz/max(length(N.xz), 1e-3);
    P.xz += out2*(minY - P.y)*0.9;
    P.y = minY;
    T = normalize(vec3(out2.x, 0.15, out2.y) + T*0.3);
  }
  // a guard hair is ~0.004 cm across: coverage of the 1-px line
  float dist = length(u_camPos - P);
  float cov = clamp(0.0035/(dist*u_pxScale), 0.06, 0.6);
  v_a = vis * cov * (1.0 - 0.6*t*t);
  v_wp = P; v_T = T; v_N = N; v_fur = a_fur; v_t = t; v_ao = a_aux.x;
  v_ids = vec3(r1, r3, r4);
  v_sh = shadowAt(P, 0.12 + len*0.55, 14.0, 0.0);
  gl_Position = u_viewProj*vec4(P, 1.0);
}`;

HM.SRC.strandFS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_T; in vec3 v_N; in vec4 v_fur; in float v_t; in float v_a; in float v_sh; in float v_ao; in vec3 v_ids;
${LIGHTS}
${HAIR}
out vec4 o;
void main(){
  vec3 V = normalize(u_camPos - v_wp);
  vec3 N = normalize(v_N), T = normalize(v_T);
  vec3 alb = furPalette(v_t, v_fur.y, v_fur.z, v_fur.w, 1.0, v_ids);
  float occ = mix(0.3, 1.0, smoothstep(0.0, 0.6, v_t)) * mix(0.6, 1.0, v_ao);
  vec3 col = hairLight(alb, T, N, V, u_keyDir, u_keyCol, v_sh, occ)
           + hairLight(alb, T, N, V, u_fillDir, u_fillCol, 1.0, occ)
           + hairLight(alb, T, N, V, u_rimDir, u_rimCol, 1.0, occ);
  col += hemi(N) * alb * occ;
  o = vec4(col, v_a);
}`;

// ------------------------------------------------------------------ shadow depth
HM.SRC.shadowFurVS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=4) in vec4 a_fur;
uniform mat4 u_lightVP;
uniform float u_push;
void main(){ gl_Position = u_lightVP*vec4(a_pos + normalize(a_nrm)*a_fur.x*u_push, 1.0); }`;
HM.SRC.shadowMeshVS = `#version 300 es
layout(location=0) in vec3 a_pos;
uniform mat4 u_lightVP, u_model;
void main(){ gl_Position = u_lightVP*u_model*vec4(a_pos,1.0); }`;
HM.SRC.shadowFS = `#version 300 es
precision mediump float;
void main(){}`;

// ------------------------------------------------------------------ rigid meshes
HM.SRC.meshVS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec3 a_ex;
uniform mat4 u_viewProj, u_model;
out vec3 v_wp; out vec3 v_N; out vec3 v_lp; out vec3 v_ex;
void main(){
  vec4 w = u_model*vec4(a_pos,1.0);
  v_wp = w.xyz; v_N = normalize(mat3(u_model)*a_nrm); v_lp = a_pos; v_ex = a_ex;
  gl_Position = u_viewProj*w;
}`;

// pink paws
HM.SRC.skinFS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_N; in vec3 v_lp; in vec3 v_ex;
${LIGHTS}
${SHADOW}
uniform vec3 u_tint;
out vec4 o;
void main(){
  vec3 N = normalize(v_N); vec3 V = normalize(u_camPos - v_wp);
  if (!gl_FrontFacing) N = -N;
  float ao = v_ex.x, claw = v_ex.y, furry = v_ex.z;
  vec3 alb = u_tint * (0.9 + 0.2*vnoise(v_lp*60.0));
  // fine creases on the digits
  float crease = smoothstep(0.55, 0.9, vnoise(v_lp*vec3(140.0, 40.0, 40.0)));
  alb *= 1.0 - 0.18*crease;
  alb = mix(alb, vec3(0.78, 0.70, 0.58), claw);
  alb = mix(alb, vec3(0.62, 0.58, 0.5), furry*0.6);
  float rough = mix(0.5, 0.25, claw);
  float sh = shadowAt(v_wp, 0.06, 7.0, hash12(gl_FragCoord.xy)*6.28);
  vec3 col = vec3(0.0);
  vec3 Ls[3] = vec3[3](u_keyDir, u_fillDir, u_rimDir);
  vec3 Cs[3] = vec3[3](u_keyCol*sh, u_fillCol, u_rimCol);
  for (int i=0;i<3;i++){
    vec3 L = Ls[i];
    float NL = dot(N, L);
    vec3 w = vec3(0.5, 0.28, 0.2);
    vec3 d = clamp((vec3(NL) + w)/(1.0 + w), 0.0, 1.0);
    vec3 H = normalize(L + V);
    float sp = D_GGX(max(dot(N,H),0.0), rough*rough) * 0.035 * max(NL, 0.0);
    col += Cs[i]*(alb*d + sp);
    // translucency of the thin digits
    col += Cs[i]*u_tint*vec3(0.9,0.35,0.25)*pow(clamp(dot(V, -L), 0.0, 1.0), 3.0)*0.35;
  }
  col += hemi(N)*alb*ao;
  col *= ao;
  o = vec4(col, 1.0);
}`;

// eyeball: black, glossy, with the studio reflected in the cornea
HM.SRC.eyeFS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_N; in vec3 v_lp; in vec3 v_ex;
${LIGHTS}
uniform vec3 u_keyUp, u_keyRight;
uniform vec3 u_bgLow, u_bgHigh, u_floorCol;
out vec4 o;
float box(vec3 R, vec3 C, vec3 U, vec3 Rt, vec2 size, float soft){
  float c = dot(R, C); if (c <= 0.0) return 0.0;
  vec2 p = vec2(dot(R, Rt), dot(R, U))/c;
  vec2 d = abs(p) - size;
  return 1.0 - smoothstep(-soft, soft, max(d.x, d.y));
}
vec3 env(vec3 R){
  vec3 c = mix(u_floorCol*0.6, mix(u_bgLow, u_bgHigh, clamp(R.y*1.5, 0.0, 1.0)), smoothstep(-0.08, 0.06, R.y));
  c += u_keyCol*2.6*box(R, u_keyDir, u_keyUp, u_keyRight, vec2(0.28, 0.36), 0.04);
  c += u_fillCol*2.0*box(R, u_fillDir, vec3(0,1,0), normalize(cross(u_fillDir, vec3(0,1,0))), vec2(0.35, 0.25), 0.08);
  c += u_rimCol*1.4*box(R, u_rimDir, vec3(0,1,0), normalize(cross(u_rimDir, vec3(0,1,0))), vec2(0.2, 0.3), 0.06);
  return c;
}
void main(){
  vec3 N = normalize(v_N); vec3 V = normalize(u_camPos - v_wp);
  vec3 lp = normalize(v_lp);
  float NV = max(dot(N, V), 0.0);
  float F = 0.035 + 0.965*pow(1.0 - NV, 5.0);
  vec3 R = reflect(-V, N);
  // deep, almost black eye with a faint brown iris ring under the cornea
  float c = lp.z;
  float iris = smoothstep(0.50, 0.72, c) * (1.0 - smoothstep(0.88, 0.95, c));
  vec3 base = mix(vec3(0.004,0.003,0.003), vec3(0.011,0.005,0.003), iris*(0.6+0.4*vnoise(v_lp*30.0)));
  float NL = max(dot(N, u_keyDir), 0.0);
  vec3 col = base*(u_keyCol*NL + hemi(N));
  col += env(R)*F*1.15;
  o = vec4(col, 1.0);
}`;

// eyelids: a shell around the eyeball with an almond opening that closes when blinking
HM.SRC.lidFS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_N; in vec3 v_lp; in vec3 v_ex;
${LIGHTS}
${SHADOW}
uniform float u_blink;
uniform vec3 u_furCol;
out vec4 o;
void main(){
  vec3 d = normalize(v_lp);         // +z forward (look direction), +y up
  float b = d.x, a = d.y;
  float sp = sqrt(max(0.0, 1.0 - (b/0.93)*(b/0.93)));
  float mid = -0.12;
  float up = mid + (0.86 - mid)*(1.0 - u_blink)*sp;
  float lo = mid - (0.80 + mid)*(1.0 - u_blink)*sp;
  float inside = step(0.0, d.z) * step(lo, a) * step(a, up);
  if (inside > 0.5) discard;
  float edgeDist = min(abs(a - up), abs(a - lo));
  if (d.z < 0.0) edgeDist = 1.0;
  vec3 N = normalize(v_N); vec3 V = normalize(u_camPos - v_wp);
  float margin = 1.0 - smoothstep(0.05, 0.2, edgeDist);
  float hair = vnoise(v_lp*vec3(260.0, 60.0, 260.0));
  vec3 alb = mix(u_furCol*(0.55 + 0.6*hair), vec3(0.018, 0.012, 0.01), margin);
  float sh = shadowAt(v_wp, 0.05, 6.0, 0.0);
  float NL = dot(N, u_keyDir);
  vec3 col = alb*(u_keyCol*sh*clamp((NL+0.4)/1.4,0.0,1.0) + u_fillCol*max(dot(N,u_fillDir),0.0) + hemi(N));
  // wet glint along the lid margin
  vec3 H = normalize(u_keyDir + V);
  col += u_keyCol*sh*margin*0.15*pow(max(dot(N,H),0.0), 60.0);
  o = vec4(col, 1.0);
}`;

// ears: thin, two-sided, translucent pinkish-grey skin with velvet hair on the back
HM.SRC.earFS = `#version 300 es
precision highp float;
in vec3 v_wp; in vec3 v_N; in vec3 v_lp; in vec3 v_ex;
${LIGHTS}
${SHADOW}
out vec4 o;
void main(){
  vec3 N = normalize(v_N); vec3 V = normalize(u_camPos - v_wp);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  float u = v_ex.x, ang = v_ex.y;
  // fine hairs radiate from the base toward the rim
  float hair = vnoise(vec3(ang*520.0, u*9.0, 0.5));
  float hair2 = vnoise(vec3(ang*1100.0, u*16.0, 3.5));
  float strands = smoothstep(0.45, 0.85, hair)*0.6 + smoothstep(0.5, 0.9, hair2)*0.4;
  // the rim is a fringe of short hairs, not a cut edge (alpha goes to coverage)
  float fringe = vnoise(vec3(ang*900.0, 0.0, 1.5))*0.75 + vnoise(vec3(ang*2300.0, 0.0, 6.5))*0.25;
  float alpha = 1.0 - smoothstep(0.0, 0.08, (u - 0.9) - 0.085*fringe);
  if (alpha < 0.01) discard;
  // thin skin: faint radial ridges and wrinkles, as a screen-space bump
  float hgt = (vnoise(vec3(ang*60.0, u*5.0, 2.0)) + 0.5*vnoise(vec3(ang*150.0, u*14.0, 9.0)))*0.006 + strands*0.0015;
  vec3 dpdx = dFdx(v_wp), dpdy = dFdy(v_wp);
  vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
  float det = dot(dpdx, r1);
  N = normalize(abs(det)*N - sign(det)*(dFdx(hgt)*r1 + dFdy(hgt)*r2));
  float vein = smoothstep(0.03, 0.0, abs(vnoise(vec3(ang*14.0, u*3.0, 7.0)) - 0.5)) * (1.0 - u) * 0.6;
  vec3 inner = vec3(0.16, 0.125, 0.115)*(0.88 + 0.24*vnoise(v_lp*35.0));
  inner = mix(inner, vec3(0.24, 0.10, 0.09), vein);
  inner = mix(inner, inner*0.45, smoothstep(0.5, 1.0, 1.0-u));                // deep bowl shade
  vec3 rimHair = vec3(0.10, 0.07, 0.055);
  inner = mix(inner, rimHair*(0.7 + 0.6*strands), smoothstep(0.62, 0.95, u)*0.85); // haired rim
  inner *= 0.86 + 0.3*strands*u;
  vec3 outer = mix(vec3(0.06, 0.045, 0.036), vec3(0.15, 0.095, 0.06), strands);
  vec3 alb = front ? inner : outer;
  float sh = shadowAt(v_wp, 0.04, 6.0, 0.0);
  vec3 col = vec3(0.0);
  vec3 Ls[3] = vec3[3](u_keyDir, u_fillDir, u_rimDir);
  vec3 Cs[3] = vec3[3](u_keyCol*sh, u_fillCol, u_rimCol);
  float thin = mix(1.0, 0.35, smoothstep(0.0, 0.6, 1.0 - u));
  for (int i=0;i<3;i++){
    vec3 L = Ls[i];
    float NL = dot(N, L);
    col += Cs[i]*alb*clamp((NL+0.3)/1.3, 0.0, 1.0);
    // light passing through the ear membrane
    float tr = clamp(-NL, 0.0, 1.0);
    col += Cs[i]*vec3(0.80, 0.30, 0.18)*tr*thin*0.18;
    vec3 H = normalize(L + V);
    col += Cs[i]*(front ? 0.03 : 0.015)*pow(max(dot(N,H),0.0), front ? 30.0 : 10.0)*max(NL,0.0);
  }
  col += hemi(N)*alb*mix(0.5, 1.0, u);
  o = vec4(col, alpha);
}`;

// ------------------------------------------------------------------ whiskers (screen-space ribbons)
HM.SRC.whiskerVS = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_tan;
layout(location=2) in vec4 a_info;   // side, width(cm), along(0..1), dark
uniform mat4 u_viewProj;
uniform vec2 u_res;
out float v_cov; out float v_side; out float v_along; out float v_dark; out vec3 v_wp; out vec3 v_T;
void main(){
  vec4 c0 = u_viewProj*vec4(a_pos,1.0);
  vec4 c1 = u_viewProj*vec4(a_pos + a_tan*0.05,1.0);
  vec2 s0 = c0.xy/c0.w*0.5*u_res, s1 = c1.xy/c1.w*0.5*u_res;
  vec2 dir = normalize(s1 - s0 + 1e-6);
  vec2 perp = vec2(-dir.y, dir.x);
  // width in pixels: project world width at this depth
  vec4 cw = u_viewProj*vec4(a_pos + vec3(0.0, a_info.y, 0.0), 1.0);
  float wpx = length(cw.xy/cw.w*0.5*u_res - s0);
  float drawW = max(wpx, 1.3);
  v_cov = clamp(wpx/drawW, 0.0, 1.0);
  vec2 off = perp*a_info.x*drawW*0.5;
  gl_Position = vec4((s0 + off)/(0.5*u_res)*c0.w, c0.z, c0.w);
  v_side = a_info.x; v_along = a_info.z; v_dark = a_info.w; v_wp = a_pos; v_T = a_tan;
}`;
HM.SRC.whiskerFS = `#version 300 es
precision highp float;
in float v_cov; in float v_side; in float v_along; in float v_dark; in vec3 v_wp; in vec3 v_T;
${LIGHTS}
out vec4 o;
void main(){
  float prof = 1.0 - v_side*v_side;
  vec3 T = normalize(v_T); vec3 V = normalize(u_camPos - v_wp);
  vec3 alb = mix(vec3(0.50, 0.47, 0.42), vec3(0.05, 0.035, 0.03), v_dark*(1.0 - smoothstep(0.2, 0.85, v_along)));
  vec3 col = vec3(0.0);
  vec3 Ls[3] = vec3[3](u_keyDir, u_fillDir, u_rimDir);
  vec3 Cs[3] = vec3[3](u_keyCol, u_fillCol, u_rimCol);
  for (int i=0;i<3;i++){
    vec3 L = Ls[i]; vec3 H = normalize(L+V);
    float TL = dot(T,L), TH = dot(T,H);
    float diff = sqrt(max(0.0,1.0-TL*TL));
    float spec = pow(sqrt(max(0.0,1.0-TH*TH)), 60.0);
    col += Cs[i]*(alb*diff*0.5 + vec3(0.22)*spec);
    // keratin is translucent: glows when backlit
    col += Cs[i]*alb*pow(clamp(dot(-V,L),0.0,1.0),4.0)*0.8;
  }
  col += u_skyCol*alb*0.5;
  float a = v_cov*prof*(1.0 - smoothstep(0.7, 1.0, v_along))*0.8;
  o = vec4(col, a);
}`;

// ------------------------------------------------------------------ floor & background
HM.SRC.floorVS = `#version 300 es
layout(location=0) in vec3 a_pos;
uniform mat4 u_viewProj;
out vec3 v_wp;
void main(){ v_wp = a_pos; gl_Position = u_viewProj*vec4(a_pos,1.0); }`;
const BG = `
uniform vec3 u_bgLow, u_bgHigh;
uniform vec2 u_res;
vec3 backdrop(vec2 fc){
  vec2 uv = fc/u_res;
  vec3 c = mix(u_bgLow, u_bgHigh, smoothstep(0.2, 1.0, uv.y));
  float spot = exp(-dot((uv - vec2(0.42, 0.62))*vec2(1.0, 1.4), (uv - vec2(0.42, 0.62))*vec2(1.0,1.4))*3.0);
  return c*(0.8 + 0.35*spot);
}`;
HM.SRC.floorFS = `#version 300 es
precision highp float;
in vec3 v_wp;
${LIGHTS}
${SHADOW}
${PCSS}
${BG}
uniform vec4 u_occ[5];
uniform vec3 u_floorCol;
out vec4 o;
void main(){
  vec3 p = v_wp; vec3 N = vec3(0,1,0); vec3 V = normalize(u_camPos - p);
  // fine paper/linen fibres
  float n1 = vnoise(p*vec3(9.0, 1.0, 9.0)), n2 = vnoise(p*vec3(38.0,1.0,38.0)), n3 = vnoise(p*vec3(3.0,1.0,1.2));
  vec3 alb = u_floorCol*(0.92 + 0.06*n1 + 0.05*n2 + 0.05*n3);
  float occ = 0.0;
  for (int i=0;i<5;i++){
    vec3 d = u_occ[i].xyz - p; float l = length(d); float r = u_occ[i].w;
    occ += clamp(r*r*d.y/(l*l*l), 0.0, 1.0);
  }
  float ao = clamp(1.0 - occ*0.75, 0.0, 1.0);
  ao = mix(ao, 1.0, 0.0);
  float sh = shadowSoft(p, hash12(gl_FragCoord.xy)*6.28);
  vec3 col = alb*(u_keyCol*sh*max(dot(N,u_keyDir),0.0) + u_fillCol*max(dot(N,u_fillDir),0.0)*ao + u_rimCol*max(dot(N,u_rimDir),0.0)*ao*0.6 + hemi(N)*ao);
  float dist = length(p.xz - vec2(1.0, 0.0));
  col = mix(col, backdrop(gl_FragCoord.xy), smoothstep(26.0, 120.0, dist));
  o = vec4(col, 1.0);
}`;
HM.SRC.fsTriVS = `#version 300 es
out vec2 v_uv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); v_uv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
HM.SRC.bgFS = `#version 300 es
precision highp float;
in vec2 v_uv;
${BG}
out vec4 o;
void main(){ o = vec4(backdrop(gl_FragCoord.xy), 1.0); }`;

// ------------------------------------------------------------------ post
HM.SRC.dofFS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_color, u_depth;
uniform vec2 u_texel;
uniform float u_near, u_far, u_focus, u_cocScale, u_maxCoc;
out vec4 o;
float lin(float d){ float z = d*2.0-1.0; return 2.0*u_near*u_far/(u_far + u_near - z*(u_far - u_near)); }
float coc(float z){ return min(abs(z - u_focus)/z*u_cocScale, u_maxCoc); }
void main(){
  vec3 c0 = texture(u_color, v_uv).rgb;
  float z0 = lin(texture(u_depth, v_uv).r);
  float s0 = coc(z0);
  if (s0 < 0.5) { o = vec4(c0, 1.0); return; }
  vec3 acc = c0; float tot = 1.0;
  float r = 0.75;
  for (int i=0; i<220; i++){
    if (r >= s0) break;
    float ang = float(i)*2.39996323;
    vec2 tc = v_uv + vec2(cos(ang), sin(ang))*u_texel*r;
    vec3 sc = texture(u_color, tc).rgb;
    float sz = lin(texture(u_depth, tc).r);
    float ss = coc(sz);
    if (sz > z0) ss = min(ss, s0*2.0);
    float m = smoothstep(r - 0.5, r + 0.5, ss);
    acc += mix(acc/tot, sc, m); tot += 1.0;
    r += 0.75/r;
  }
  o = vec4(acc/tot, 1.0);
}`;
HM.SRC.finalFS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_color;
uniform sampler2D u_bloom;
uniform float u_exposure, u_time;
uniform vec2 u_res;
out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
void main(){
  vec2 uv = v_uv;
  vec2 dc = uv - 0.5;
  // very slight lateral chromatic aberration toward the frame edges
  float ca = dot(dc, dc)*0.0025;
  vec3 c;
  c.r = texture(u_color, uv - dc*ca).r;
  c.g = texture(u_color, uv).g;
  c.b = texture(u_color, uv + dc*ca).b;
  c += texture(u_bloom, uv).rgb*0.06;
  c *= u_exposure;
  // filmic curve, partly applied to luminance only so saturated golds don't drift toward yellow
  float lw = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 cl = c*(aces(vec3(lw)).x/max(lw, 1e-5));
  c = mix(aces(c), cl, 0.55);
  c = clamp(c, 0.0, 1.0);
  float vig = 1.0 - 0.32*pow(length(dc*vec2(1.0, 0.85))*1.25, 2.2);
  c *= vig;
  c = pow(c, vec3(1.0/2.2));
  float g = h12(gl_FragCoord.xy + fract(u_time)*1000.0) - 0.5;
  c += g*0.018;
  o = vec4(c, 1.0);
}`;
HM.SRC.downFS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_src; uniform vec2 u_texel; uniform float u_thresh;
out vec4 o;
void main(){
  vec3 c = vec3(0.0);
  c += texture(u_src, v_uv + u_texel*vec2(-1,-1)).rgb;
  c += texture(u_src, v_uv + u_texel*vec2( 1,-1)).rgb;
  c += texture(u_src, v_uv + u_texel*vec2(-1, 1)).rgb;
  c += texture(u_src, v_uv + u_texel*vec2( 1, 1)).rgb;
  c *= 0.25;
  if (u_thresh > 0.0) c = max(c - u_thresh, 0.0);
  o = vec4(c, 1.0);
}`;
HM.SRC.blurFS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_src; uniform vec2 u_dir;
out vec4 o;
void main(){
  vec3 c = texture(u_src, v_uv).rgb*0.227;
  c += (texture(u_src, v_uv + u_dir*1.385).rgb + texture(u_src, v_uv - u_dir*1.385).rgb)*0.316;
  c += (texture(u_src, v_uv + u_dir*3.231).rgb + texture(u_src, v_uv - u_dir*3.231).rgb)*0.070;
  o = vec4(c, 1.0);
}`;

})(window.HM);
