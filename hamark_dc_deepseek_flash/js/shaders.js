// All GLSL sources. WebGL2 / GLSL ES 3.00.
var SHADERS = (function () {
  'use strict';

  var HASH_NOISE = `
float h31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
`;

  // ---------------------------------------------------------------- skinning
  var SKIN_UNIFORMS = `
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform mat3 uHeadRot;
uniform vec3 uHeadPivot;
uniform mat3 uSwayRot;
uniform vec3 uSwayPivot;
uniform vec3 uBodyOffset;
uniform float uBreath;
uniform vec3 uSnoutVec;
uniform vec2 uEarAng;
uniform float uFurScale;
uniform float uShell;
`;

  var SKIN_FN = `
void skinBody(vec3 aPos, vec3 aNrm, vec3 aFlow, vec4 aW0, vec4 aW1, out vec3 p, out vec3 n, out vec3 fl) {
  p = aPos;
  n = normalize(aNrm);
  fl = aFlow;
  float headW = aW0.x, breathW = aW0.y, plantW = aW0.z, earW = aW0.w;

  vec3 rp = uHeadRot * (p - uHeadPivot) + uHeadPivot;
  p = mix(p, rp, headW);
  n = normalize(mix(n, uHeadRot * n, headW));
  fl = mix(fl, uHeadRot * fl, headW);

  p += uSnoutVec * aW1.x;

  if (abs(earW) > 0.0005) {
    float sgn = (earW < 0.0) ? -1.0 : 1.0;
    float ang = ((earW < 0.0) ? uEarAng.x : uEarAng.y) * abs(earW);
    vec3 pivot = vec3(0.128 * sgn, 0.632, 0.512);
    float ca = cos(ang), sa = sin(ang);
    mat3 Rz = mat3(ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0);
    p = Rz * (p - pivot) + pivot;
    n = Rz * n;
    fl = Rz * fl;
  }

  p += n * (uBreath * breathW * 0.014);

  vec3 sp = uSwayRot * (p - uSwayPivot) + uSwayPivot;
  p = mix(p, sp, plantW);
  n = normalize(mix(n, uSwayRot * n, plantW));
  fl = mix(fl, uSwayRot * fl, plantW);

  p += uBodyOffset;
  n = normalize(n);
  vec3 t = fl - n * dot(n, fl);
  float tl = length(t);
  fl = tl > 1e-4 ? t / tl : normalize(cross(n, vec3(0.0, 1.0, 0.0)) + vec3(0.0, 0.0, 0.001));
}

vec3 furShellPos(vec3 p, vec3 n, vec3 fl, float h, float s) {
  return p + n * (h * s * (1.0 - 0.18 * s))
           + fl * (h * 0.42 * s * s)
           + vec3(0.0, -1.0, 0.0) * (h * 0.16 * s * s);
}
`;

  // ---------------------------------------------------------------- fur
  var FUR_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aFlow;
layout(location=3) in vec4 aW0;
layout(location=4) in vec4 aW1;
layout(location=5) in vec4 aCoat;
layout(location=6) in vec3 aSkin;
` + SKIN_UNIFORMS + SKIN_FN + `
out vec3 vWorldPos;
out vec4 vNrmW;
out vec4 vRest;
out vec4 vRestN;
out vec4 vFlowRest;
out vec3 vFlowW;
out vec4 vCoat;
out vec3 vSkinCol;

void main() {
  vec3 p, n, fl;
  skinBody(aPos, aNrm, aFlow, aW0, aW1, p, n, fl);
  float h = aW1.z * uFurScale;
  float s = uShell;
  vec3 fp = furShellPos(p, n, fl, h, s);
  vec4 wp = uModel * vec4(fp, 1.0);

  vWorldPos = wp.xyz;
  vNrmW = vec4(normalize(uNormalMat * n), aW1.w);
  vRest = vec4(aPos, h);
  vRestN = vec4(aNrm, aW1.y);
  vFlowRest = vec4(aFlow, s);
  vFlowW = normalize(uNormalMat * fl);
  vCoat = aCoat;
  vSkinCol = aSkin;
  gl_Position = uViewProj * wp;
}
`;

  var FUR_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec4 vNrmW;
in vec4 vRest;
in vec4 vRestN;
in vec4 vFlowRest;
in vec3 vFlowW;
in vec4 vCoat;
in vec3 vSkinCol;

uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec3 uRimDir;
uniform vec3 uRimCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMat;
uniform float uShadowTexel;
uniform float uDebug;

out vec4 fragColor;
` + HASH_NOISE + `

float shadowPCF(vec3 wp, float bias) {
  vec4 sp = uShadowMat * vec4(wp, 1.0);
  vec3 sc = sp.xyz / sp.w * 0.5 + 0.5;
  if (sc.x < 0.003 || sc.x > 0.997 || sc.y < 0.003 || sc.y > 0.997 || sc.z > 1.0) return 1.0;
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float d = texture(uShadowMap, sc.xy + vec2(float(x), float(y)) * uShadowTexel).r;
      sum += step(sc.z - bias, d);
    }
  }
  return sum / 9.0;
}

void main() {
  float skinW = vNrmW.w;
  float shell = vFlowRest.w;
  if (uDebug > 1.5) { fragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
  if (uDebug > 0.5) { fragColor = vec4(0.9, 0.05, 0.9, 1.0); return; }
  if (shell > 0.02 && skinW > 0.55) discard;

  vec3 N = normalize(vNrmW.xyz);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 Trest = normalize(vFlowRest.xyz);

  // ---------------- fibre pattern ----------------
  vec3 q = vRest.xyz - Trest * dot(vRest.xyz, Trest);
  float warp = vnoise3(vRest.xyz * 11.0);
  q += (warp - 0.5) * 0.014;

  float n1 = vnoise3(q * 150.0);
  float n2 = vnoise3(q * 52.0 + 3.7);
  float n3 = vnoise3(q * 360.0 + 1.3);

  float topH = 0.42 + 0.40 * n1 + 0.20 * n2 + 0.11 * n3;
  float guard = smoothstep(0.90, 0.97, n2);
  topH = mix(topH, 1.0, guard * 0.85);
  topH = clamp(topH, 0.26, 1.0);

  float alpha = smoothstep(topH + 0.035, topH - 0.035, shell);
  if (alpha < 0.012) discard;

  // ---------------- coat colour ----------------
  float whiteW = vCoat.x, dorsalW = vCoat.y, lipW = vCoat.z, glossW = vCoat.w;
  float AOv = vRestN.w;

  vec3 cGolden = srgb(vec3(0.690, 0.455, 0.205));
  vec3 cCream  = srgb(vec3(0.855, 0.735, 0.535));
  vec3 cWhite  = srgb(vec3(0.925, 0.905, 0.855));
  vec3 cDark   = srgb(vec3(0.135, 0.085, 0.050));
  vec3 cRoot   = srgb(vec3(0.300, 0.255, 0.215));

  float varn = vnoise3(q * 150.0 + 71.0);
  float hueN = vnoise3(vRest.xyz * 17.0 + 5.0);

  vec3 base = mix(cGolden, cCream, smoothstep(0.20, 0.68, whiteW));
  base = mix(base, cWhite, smoothstep(0.60, 0.95, whiteW));
  base = mix(base, base * srgb(vec3(0.82, 0.76, 0.68)), dorsalW * 0.85);
  base *= 0.88 + 0.24 * hueN;
  base *= 0.84 + 0.32 * varn;

  vec3 rootC = mix(cRoot, cWhite * 0.78, smoothstep(0.30, 0.90, whiteW));
  rootC = mix(rootC, rootC * 0.72, dorsalW);
  vec3 tipC = mix(cDark, cWhite * 0.93, smoothstep(0.35, 0.80, whiteW));
  tipC = mix(tipC, cDark * 0.75, dorsalW * 0.45);

  float vv = clamp(shell / max(topH, 0.05), 0.0, 1.0);
  vec3 albedo = mix(rootC, base, smoothstep(0.0, 0.40, vv));
  albedo = mix(albedo, tipC, smoothstep(0.55, 1.0, vv));

  albedo = mix(albedo, srgb(vec3(0.20, 0.13, 0.10)), lipW * 0.7);

  float wet = 0.0;
  if (skinW > 0.01) {
    vec3 sc = srgb(vSkinCol) * (0.85 + 0.30 * hueN);
    albedo = mix(albedo, sc, skinW);
    wet = glossW * skinW;
  }

  // ---------------- lighting ----------------
  vec3 L = normalize(uLightDir);
  vec3 Hh = normalize(L + V);
  float ndl = dot(N, L);
  float wrap = clamp((ndl + 0.42) / 1.42, 0.0, 1.0);

  float bias = 0.0014 + 0.0035 * shell;
  float sh = shadowPCF(vWorldPos + N * (0.006 + shell * vRest.w * 0.35), bias);

  vec3 T = normalize(vFlowW);
  float TdH = dot(T, Hh);
  float sinTH = sqrt(max(1.0 - TdH * TdH, 0.0));
  float khSpec = (pow(sinTH, 90.0) * 0.30 + pow(sinTH, 18.0) * 0.055) * (0.35 + 0.65 * sh);

  float ndh = max(dot(N, Hh), 0.0);
  float wetSpec = (pow(ndh, 160.0) * 1.8 + pow(ndh, 24.0) * 0.22) * wet * (0.3 + 0.7 * sh);

  vec3 direct = uLightCol * wrap * sh;
  float ndlF = clamp((dot(N, uFillDir) + 0.5) / 1.5, 0.0, 1.0);
  vec3 fill = uFillCol * ndlF;
  float ndlR = clamp((dot(N, uRimDir) + 0.45) / 1.45, 0.0, 1.0);
  vec3 rim = uRimCol * ndlR;

  float ao = AOv * mix(0.38, 1.0, shell);
  vec3 amb = mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5) * ao;

  float back = pow(clamp(dot(-L, V), 0.0, 1.0), 2.0);
  float trans = back * (0.25 + 0.75 * shell) * (0.35 + 0.65 * AOv) * (1.0 - 0.7 * wet);

  vec3 col = albedo * (direct + fill + rim + amb * (1.0 - 0.45 * wet));
  col += uLightCol * khSpec * 0.55;
  col += uLightCol * wetSpec;
  col += albedo * (uRimCol + uLightCol * 0.25) * trans * 1.6;

  fragColor = vec4(col, alpha);
}
`;

  // ---------------------------------------------------------------- shadow pass
  var SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec3 aFlow;
layout(location=3) in vec4 aW0;
layout(location=4) in vec4 aW1;
layout(location=5) in vec4 aCoat;
layout(location=6) in vec3 aSkin;
` + SKIN_UNIFORMS + SKIN_FN + `
void main() {
  vec3 p, n, fl;
  skinBody(aPos, aNrm, aFlow, aW0, aW1, p, n, fl);
  float h = aW1.z * uFurScale;
  vec3 fp = furShellPos(p, n, fl, h, uShell);
  gl_Position = uViewProj * uModel * vec4(fp, 1.0);
}
`;

  var SHADOW_FS = `#version 300 es
precision highp float;
void main() { }
`;

  // ---------------------------------------------------------------- eyes
  var EYE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform mat3 uHeadRot;
uniform vec3 uHeadPivot;
uniform mat3 uSwayRot;
uniform vec3 uSwayPivot;
uniform vec3 uBodyOffset;
uniform mat3 uEyeBasis;
uniform vec3 uEyeCenter;
uniform float uEyeRadius;
uniform float uDebug;
out vec3 vWorldPos;
out vec3 vNrmW;
out vec3 vLocal;

vec3 headXf(vec3 p) {
  p = uHeadRot * (p - uHeadPivot) + uHeadPivot;
  p = uSwayRot * (p - uSwayPivot) + uSwayPivot;
  return p + uBodyOffset;
}
vec3 headRot3(vec3 n) {
  return uSwayRot * (uHeadRot * n);
}

void main() {
  vLocal = aPos;
  vec3 lp = uEyeBasis * aPos;
  vec3 ln = uEyeBasis * aNrm;
  vec3 p = uEyeCenter + lp * uEyeRadius;
  vec3 n = normalize(uNormalMat * headRot3(ln));
  vec4 wp = uModel * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNrmW = n;
  gl_Position = uViewProj * wp;
}
`;

  var EYE_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNrmW;
in vec3 vLocal;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec3 uRimDir;
uniform vec3 uRimCol;
uniform vec3 uSkyCol;
uniform float uLidClose;
uniform float uDebug;
out vec4 fragColor;
` + HASH_NOISE + `

vec3 environment(vec3 d) {
  vec3 sky = srgb(vec3(0.90, 0.92, 0.96));
  vec3 gnd = srgb(vec3(0.40, 0.34, 0.28));
  vec3 c = mix(gnd, sky, smoothstep(-0.4, 0.4, d.y)) * 1.1;
  c += vec3(16.0) * pow(max(dot(d, uLightDir), 0.0), 260.0);
  c += vec3(3.2) * pow(max(dot(d, uLightDir), 0.0), 22.0);
  c += vec3(2.4) * pow(max(dot(d, uFillDir), 0.0), 30.0);
  c += vec3(2.0) * pow(max(dot(d, uRimDir), 0.0), 40.0);
  return c;
}

void main() {
  if (uDebug > 0.5) { fragColor = vec4(0.9, 0.1, 0.1, 1.0); return; }
  vec3 N = normalize(vNrmW);
  vec3 V = normalize(uCamPos - vWorldPos);
  float r = length(vLocal.xy);

  vec3 iris = srgb(vec3(0.045, 0.028, 0.015));
  vec3 pupil = vec3(0.0035, 0.0030, 0.0030);
  vec3 base = mix(iris, pupil, smoothstep(0.34, 0.52, r));
  base *= mix(1.0, 0.25, smoothstep(0.80, 1.0, r));

  vec3 R = reflect(-V, N);
  vec3 env = environment(R);
  float fres = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0);

  vec3 L = normalize(uLightDir);
  vec3 col = base * (uSkyCol * 0.8 + uLightCol * 0.25 * max(dot(N, L), 0.0));
  col += env * fres;

  vec3 Hh = normalize(L + V);
  col += uLightCol * pow(max(dot(N, Hh), 0.0), 1400.0) * 9.0;

  // eyelid shadow / occlusion
  col *= 1.0 - 0.35 * smoothstep(0.35, 0.95, vLocal.y) * (1.0 - 0.5 * uLidClose);

  fragColor = vec4(col, 1.0);
}
`;

  // ---------------------------------------------------------------- eyelids
  var LID_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform mat3 uHeadRot;
uniform vec3 uHeadPivot;
uniform mat3 uSwayRot;
uniform vec3 uSwayPivot;
uniform vec3 uBodyOffset;
uniform mat3 uEyeBasis;
uniform vec3 uEyeCenter;
uniform float uLidAngle;
uniform float uLidRadius;
out vec3 vWorldPos;
out vec3 vNrmW;
out vec3 vLocal;

void main() {
  float ca = cos(uLidAngle), sa = sin(uLidAngle);
  mat3 R = mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca);
  vec3 lp = R * aPos;
  vec3 ln = R * aNrm;
  vLocal = lp;
  lp = uEyeBasis * lp;
  ln = uEyeBasis * ln;
  vec3 p = uEyeCenter + lp * uLidRadius;
  p = uHeadRot * (p - uHeadPivot) + uHeadPivot;
  p = uSwayRot * (p - uSwayPivot) + uSwayPivot;
  p += uBodyOffset;
  vec3 n = normalize(uNormalMat * (uSwayRot * (uHeadRot * ln)));
  vec4 wp = uModel * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vNrmW = n;
  gl_Position = uViewProj * wp;
}
`;

  var LID_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNrmW;
in vec3 vLocal;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec3 uRimDir;
uniform vec3 uRimCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform float uDebug;
out vec4 fragColor;
` + HASH_NOISE + `

void main() {
  if (uDebug > 0.5) { fragColor = vec4(0.1, 0.9, 0.1, 1.0); return; }
  vec3 N = normalize(vNrmW);
  vec3 V = normalize(uCamPos - vWorldPos);
  float g = vnoise3(vLocal * 220.0);
  float g2 = vnoise3(vLocal * 60.0);
  vec3 albedo = srgb(vec3(0.155, 0.115, 0.092)) * (0.75 + 0.5 * g) * (0.85 + 0.3 * g2);

  vec3 L = normalize(uLightDir);
  vec3 Hh = normalize(L + V);
  float wrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
  vec3 direct = uLightCol * wrap;
  vec3 amb = mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5) * 0.7;
  float ndlF = clamp((dot(N, uFillDir) + 0.5) / 1.5, 0.0, 1.0);
  vec3 fill = uFillCol * ndlF;
  float ndlR = clamp((dot(N, uRimDir) + 0.45) / 1.45, 0.0, 1.0);
  vec3 rim = uRimCol * ndlR;

  float spec = pow(max(dot(N, Hh), 0.0), 30.0) * 0.08;
  vec3 col = albedo * (direct + fill + rim + amb) + uLightCol * spec;
  fragColor = vec4(col, 1.0);
}
`;

  // ---------------------------------------------------------------- whiskers
  var WHISK_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aRoot;
layout(location=1) in vec3 aDir;
layout(location=2) in vec3 aBend;
layout(location=3) in vec4 aPar;
layout(location=4) in float aT;
layout(location=5) in float aSide;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform mat3 uHeadRot;
uniform vec3 uHeadPivot;
uniform mat3 uSwayRot;
uniform vec3 uSwayPivot;
uniform vec3 uBodyOffset;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uWhiskSway;

out vec3 vWorldPos;
out float vT;
out float vSide;
out vec3 vNrmW;

vec3 headXf(vec3 p) {
  p = uHeadRot * (p - uHeadPivot) + uHeadPivot;
  p = uSwayRot * (p - uSwayPivot) + uSwayPivot;
  return p + uBodyOffset;
}
vec3 headRot3(vec3 n) { return uSwayRot * (uHeadRot * n); }

void main() {
  float t = aT;
  float len = aPar.x;
  vec3 dir = normalize(aDir);

  // whisker spine
  vec3 rootO = headXf(aRoot);
  vec3 dirO = normalize(headRot3(dir));
  vec3 bendO = normalize(headRot3(aBend));
  vec3 spine = rootO + dirO * (len * t) + bendO * (len * 0.34 * t * t);

  // gentle sway (stronger toward the tip)
  float ph = aPar.z;
  float sw = sin(uTime * 2.3 + ph) * 0.5 + sin(uTime * 5.1 + ph * 2.7) * 0.3 + sin(uTime * 9.7 + ph * 4.1) * 0.2;
  spine += uWhiskSway * (aPar.w * t * t) * (0.35 + 0.65 * sw);

  // tapered camera-facing ribbon
  float w = aPar.y * (1.0 - 0.78 * t);
  vec3 viewDir = normalize(uCamPos - (uModel * vec4(spine, 1.0)).xyz);
  vec3 tangent = normalize(dirO + bendO * (0.68 * t));
  vec3 side = normalize(cross(tangent, viewDir));
  vec3 p = spine + side * (aSide * w);

  vec4 wp = uModel * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  vT = t;
  vSide = aSide;
  vNrmW = normalize(uNormalMat * cross(side, tangent));
  gl_Position = uViewProj * wp;
}
`;

  var WHISK_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in float vT;
in float vSide;
in vec3 vNrmW;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec3 uSkyCol;
out vec4 fragColor;
` + HASH_NOISE + `

void main() {
  float edge = 1.0 - smoothstep(0.55, 1.0, abs(vSide));
  if (edge < 0.02) discard;
  vec3 N = normalize(vNrmW);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uLightDir);
  vec3 cRoot = srgb(vec3(0.28, 0.22, 0.17));
  vec3 cTip = srgb(vec3(0.88, 0.86, 0.80));
  vec3 albedo = mix(cRoot, cTip, smoothstep(0.0, 0.55, vT));
  float wrap = clamp((dot(N, L) + 0.6) / 1.6, 0.0, 1.0);
  float back = pow(clamp(dot(-L, V), 0.0, 1.0), 1.5);
  vec3 amb = uSkyCol * 0.9;
  vec3 col = albedo * (uLightCol * wrap + uFillCol * 0.5 + amb + uLightCol * back * 1.4);
  // cheap self-shadow near the head
  col *= 0.55 + 0.45 * smoothstep(0.0, 0.25, vT);
  fragColor = vec4(col, edge * (0.55 + 0.45 * smoothstep(0.0, 0.2, vT)));
}
`;

  // ---------------------------------------------------------------- background
  var BG_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}
`;

  var BG_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform vec3 uBgTop;
uniform vec3 uBgBottom;
uniform vec3 uBgHorizon;
uniform float uDebug;
out vec4 fragColor;
void main() {
  if (uDebug > 0.5) {
    float d = length(vUV - vec2(0.5, 0.5));
    fragColor = vec4(d < 0.08 ? 1.0 : (d < 0.16 ? 0.5 : 0.0));
    return;
  }
  float t = vUV.y;
  vec3 hi = mix(uBgHorizon, uBgTop, smoothstep(0.42, 1.0, t));
  vec3 lo = mix(uBgBottom, uBgHorizon, smoothstep(0.0, 0.42, t));
  vec3 c = mix(lo, hi, step(0.42, t));
  fragColor = vec4(c, 1.0);
}
`;

  // ---------------------------------------------------------------- ground
  var GROUND_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorldPos;
void main() {
  vWorldPos = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

  var GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uFillDir;
uniform vec3 uFillCol;
uniform vec3 uSkyCol;
uniform vec3 uGroundCol;
uniform vec3 uBgHorizon;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMat;
uniform float uShadowTexel;
uniform vec4 uContact;   // x, z, radius, aspect
uniform float uDebug;
out vec4 fragColor;
` + HASH_NOISE + `

float shadowSoft(vec3 wp, float bias) {
  vec4 sp = uShadowMat * vec4(wp, 1.0);
  vec3 sc = sp.xyz / sp.w * 0.5 + 0.5;
  if (sc.x < 0.003 || sc.x > 0.997 || sc.y < 0.003 || sc.y > 0.997 || sc.z > 1.0) return 1.0;
  float sum = 0.0;
  const int R = 2;
  for (int y = -R; y <= R; y++) {
    for (int x = -R; x <= R; x++) {
      float d = texture(uShadowMap, sc.xy + vec2(float(x), float(y)) * uShadowTexel * 1.35).r;
      sum += smoothstep(0.0, 1.0, (d - (sc.z - bias)) * 600.0 + 0.5);
    }
  }
  return sum / 25.0;
}

void main() {
  if (uDebug > 0.5) {
    vec3 p0 = vWorldPos;
    vec2 q = p0.xz - uContact.xy;
    bool marker = abs(q.x) < 0.06 && abs(q.y) < 0.06;
    fragColor = marker ? vec4(0.9, 0.9, 0.1, 1.0) : vec4(0.05, 0.15, 0.9, 1.0);
    return;
  }
  vec3 p = vWorldPos;
  float g1 = vnoise3(vec3(p.x, 0.0, p.z) * 2.6);
  float g2 = vnoise3(vec3(p.x, 0.0, p.z) * 27.0);
  float g3 = vnoise3(vec3(p.x, 0.0, p.z) * 190.0);

  vec3 albedo = srgb(vec3(0.615, 0.575, 0.520));
  albedo *= 0.88 + 0.16 * g1 + 0.07 * g2 + 0.04 * g3;

  float sh = shadowSoft(p, 0.004);

  // contact occlusion under the animal
  vec2 d = (p.xz - uContact.xy) / vec2(uContact.z, uContact.z * uContact.w);
  float cd = length(d);
  float contact = mix(0.30, 1.0, smoothstep(0.55, 1.75, cd));

  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 L = normalize(uLightDir);
  float nl = max(L.y, 0.0);
  vec3 direct = uLightCol * nl * sh;
  vec3 amb = mix(uGroundCol * 0.45, uSkyCol, 0.55) * contact;
  vec3 col = albedo * (direct + amb);

  // distance fog into the backdrop
  float dist = length(p - uCamPos);
  float f = smoothstep(2.0, 12.0, dist);
  col = mix(col, uBgHorizon, f);

  fragColor = vec4(col, 1.0);
}
`;

  // ---------------------------------------------------------------- post
  var POST_VS = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}
`;

  var POST_FS = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uAperture;
uniform float uTime;
uniform float uExposure;
uniform float uHasDepth;
out vec4 fragColor;

float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}
float hash12(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 texel = 1.0 / uRes;
  float rawDepth = texture(uDepth, vUV).r;
  float d = linDepth(rawDepth);

  float radius = 0.0;
  if (uHasDepth > 0.5) {
    radius = clamp(abs(d - uFocus) / max(d, 0.05) * uAperture, 0.0, 6.0);
  }

  vec3 col = texture(uScene, vUV).rgb;
  if (radius > 0.5) {
    vec3 sum = col;
    float wsum = 1.0;
    for (int i = 0; i < 14; i++) {
      float ang = float(i) * 2.39996323;
      float r = sqrt((float(i) + 0.5) / 14.0) * radius;
      vec2 off = vec2(cos(ang), sin(ang)) * r * texel;
      sum += texture(uScene, vUV + off).rgb;
      wsum += 1.0;
    }
    col = sum / wsum;
  }

  col *= uExposure;
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));

  vec2 q = vUV - 0.5;
  float vig = 1.0 - dot(q, q) * 0.55;
  col *= vig;

  float g = hash12(vUV * uRes + fract(uTime * 0.7) * 137.0);
  col += (g - 0.5) * 0.016;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  return {
    FUR_VS: FUR_VS, FUR_FS: FUR_FS,
    SHADOW_VS: SHADOW_VS, SHADOW_FS: SHADOW_FS,
    EYE_VS: EYE_VS, EYE_FS: EYE_FS,
    LID_VS: LID_VS, LID_FS: LID_FS,
    WHISK_VS: WHISK_VS, WHISK_FS: WHISK_FS,
    BG_VS: BG_VS, BG_FS: BG_FS,
    GROUND_VS: GROUND_VS, GROUND_FS: GROUND_FS,
    POST_VS: POST_VS, POST_FS: POST_FS
  };
})();
