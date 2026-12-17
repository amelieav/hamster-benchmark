// GLSL. All lighting is linear; the post pass tone-maps.

const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
`;

const GLSL_LIGHT = `
uniform vec3 uCamPos;
uniform vec3 uKeyDir;
uniform mat4 uShadowMat;
uniform sampler2DShadow uShadow;

const vec3 KEY_COL = vec3(1.0, 0.92, 0.80) * 2.25;
const vec3 FILL_DIR = vec3(0.876, 0.243, 0.417);
const vec3 FILL_COL = vec3(0.56, 0.66, 0.86) * 0.62;
const vec3 RIM_DIR = vec3(0.405, 0.486, -0.774);
const vec3 RIM_COL = vec3(1.0, 0.80, 0.55) * 2.3;

float wrapLight(float x, float w) { return max((x + w) / (1.0 + w), 0.0); }
vec3 ambientLight(vec3 n) { return mix(vec3(0.30, 0.215, 0.14), vec3(0.46, 0.49, 0.56), n.y * 0.5 + 0.5); }

float shadowAt(vec3 p, float radius) {
  vec4 q = uShadowMat * vec4(p, 1.0);
  vec3 c = q.xyz / q.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  c.z -= 0.0022;
  float s = 0.0;
  s += texture(uShadow, c + vec3(-0.94, -0.40, 0.0) * radius);
  s += texture(uShadow, c + vec3( 0.95, -0.27, 0.0) * radius);
  s += texture(uShadow, c + vec3(-0.09,  0.93, 0.0) * radius);
  s += texture(uShadow, c + vec3( 0.34,  0.29, 0.0) * radius);
  s += texture(uShadow, c + vec3(-0.38,  0.09, 0.0) * radius);
  s += texture(uShadow, c + vec3( 0.20, -0.78, 0.0) * radius);
  return s / 6.0;
}
`;

const GLSL_NOISE = `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

const GLSL_SKINNING = `
uniform mat4 uBones[12];
uniform float uBreath;
mat4 boneMatrix(vec3 b) {
  return uBones[int(b.x + 0.5)] * b.z + uBones[int(b.y + 0.5)] * (1.0 - b.z);
}
`;

// ---------------------------------------------------------------- skin
const SKIN_VS = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec3 aComb;
layout(location = 4) in vec4 aMisc;  // fur length, bare skin, occlusion, breathing
layout(location = 5) in vec4 aBone;  // bone a, bone b, weight of a, part
uniform mat4 uViewProj;
${GLSL_SKINNING}
out vec3 vWorld, vNormal, vColor, vRest, vRestNormal, vComb;
out vec4 vMisc;
out float vPart;
void main() {
  vec3 p = aPos + aNormal * (uBreath * 0.015 * aMisc.w);
  mat4 m = boneMatrix(aBone.xyz);
  vec4 w = m * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormal = mat3(m) * aNormal;
  vColor = aColor;
  vRest = aPos;
  vRestNormal = aNormal;
  vComb = aComb;
  vMisc = aMisc;
  vPart = aBone.w;
  gl_Position = uViewProj * w;
}
`;

const SKIN_FS = `
in vec3 vWorld, vNormal, vColor, vRest, vRestNormal, vComb;
in vec4 vMisc;
in float vPart;
out vec4 frag;
${GLSL_LIGHT}
${GLSL_NOISE}
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float skin = vMisc.y;
  float ao = vMisc.z;
  vec3 albedo = vColor;
  float gloss = 0.05, shine = 18.0;

  if (vPart < 0.5 && vRest.z > 0.76 && vRest.y > 1.44 && vRest.y < 1.74) {
    // nostrils, split upper lip and mouth
    vec2 q = vRest.xy - vec2(0.0, 1.655);
    float side = sign(q.x);
    vec2 n = vec2(abs(q.x) - 0.033, q.y - 0.001);
    n = mat2(0.80, -0.60, 0.60, 0.80) * n;
    float nostril = smoothstep(1.25, 0.6, length(n / vec2(0.02, 0.0085)));
    float line = segment(vRest.xy, vec2(0.0, 1.636), vec2(0.0, 1.556));
    line = min(line, segment(vec2(abs(vRest.x), vRest.y), vec2(0.0, 1.556), vec2(0.026, 1.528)));
    line = min(line, segment(vec2(abs(vRest.x), vRest.y), vec2(0.026, 1.528), vec2(0.058, 1.522)));
    float crease = smoothstep(0.0085, 0.002, line);
    float lip = smoothstep(0.03, 0.008, length((vRest.xy - vec2(0.0, 1.522)) / vec2(1.6, 1.0)));
    albedo = mix(albedo, vec3(0.42, 0.14, 0.13), lip * 0.8);
    albedo = mix(albedo, vec3(0.085, 0.022, 0.02), crease * 0.9);
    albedo = mix(albedo, vec3(0.02, 0.004, 0.004), nostril);
    ao *= 1.0 - nostril * 0.7;
    vec2 nd = vec2(q.x - side * 0.034, q.y);
    float rimBand = smoothstep(0.034, 0.018, length(nd)) * smoothstep(0.008, 0.018, length(nd));
    N = normalize(N + vec3(nd / max(length(nd), 0.001), 0.0) * rimBand * 0.5);
    albedo *= 1.0 - smoothstep(0.022, 0.0, abs(q.x)) * smoothstep(0.02, -0.02, q.y) * 0.25 * skin;
    gloss = mix(gloss, 0.3, skin);
    shine = mix(shine, 55.0, skin);
  }

  if (skin > 0.05) {
    // fine pebbled skin
    vec3 s = vRest * 95.0;
    vec3 bump = vec3(vnoise(s), vnoise(s + 17.3), vnoise(s + 41.9)) - 0.5;
    N = normalize(N + bump * (vPart > 0.5 && vPart < 1.5 ? 0.22 : 0.85) * skin);
    albedo *= 1.0 + (vnoise(vRest * 46.0) - 0.5) * 0.28 * skin;
  }

  // Under the strands: a soft streaked undercoat so no flat colour shows through.
  vec3 T = normalize(vComb);
  vec3 B = normalize(cross(vRestNormal, T));
  float streak = vnoise(vec3(dot(vRest, T) * 17.0, dot(vRest, B) * 120.0, dot(vRest, vRestNormal) * 120.0));
  albedo *= mix(0.55 + 0.6 * streak, 1.0, skin);

  float sh = shadowAt(vWorld + N * 0.012, 0.0045);
  float nl = dot(N, uKeyDir);
  vec3 sss = mix(vec3(0.0), vec3(0.55, 0.12, 0.07), skin);
  vec3 diffuse = KEY_COL * (vec3(wrapLight(nl, 0.35)) + sss * max(0.0, 0.5 - abs(nl))) * mix(0.25, 1.0, sh);
  diffuse += FILL_COL * wrapLight(dot(N, FILL_DIR), 0.5) + ambientLight(N);
  vec3 col = albedo * diffuse * ao;

  vec3 H = normalize(uKeyDir + V);
  col += KEY_COL * gloss * skin * pow(max(dot(N, H), 0.0), shine) * sh * ao;
  vec3 H2 = normalize(FILL_DIR + V);
  col += FILL_COL * gloss * skin * pow(max(dot(N, H2), 0.0), shine);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  col += albedo * RIM_COL * fres * smoothstep(-0.3, 0.7, dot(N, RIM_DIR)) * 0.6 * ao;

  if (vPart > 0.5 && vPart < 1.5) {
    // light through the thin ear
    float back = max(dot(-N, RIM_DIR), 0.0) + 0.4 * max(dot(-N, uKeyDir), 0.0);
    col += vec3(0.45, 0.17, 0.10) * back * 0.24 * ao;
  }
  frag = vec4(col, 1.0);
}
`;

const DEPTH_FS = `
out vec4 frag;
void main() { frag = vec4(1.0); }
`;

// ---------------------------------------------------------------- fur
const FUR_SEGMENTS = 5;
const FUR_VS = `
layout(location = 0) in vec3 aRoot;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aComb;
layout(location = 3) in vec3 aTip;
layout(location = 4) in vec4 aColor;  // rgb, random
layout(location = 5) in vec4 aDim;    // length, width, occlusion, breathing
layout(location = 6) in vec3 aBone;
uniform mat4 uViewProj;
uniform float uPixel;
uniform float uWidth;
uniform float uTime;
uniform float uBlink;
${GLSL_SKINNING}
#ifndef SHADOW_PASS
${GLSL_LIGHT}
out vec4 vColor;
#else
uniform vec3 uCamPos;
#endif

void main() {
  float t = float(gl_VertexID / 2) / ${FUR_SEGMENTS}.0;
  float side = (gl_VertexID % 2 == 0) ? -0.5 : 0.5;

  mat4 m = boneMatrix(aBone);
  mat3 r = mat3(m);
  float sink = aDim.w < 0.0 ? -uBlink * 0.005 : uBreath * 0.015 * aDim.w;
  vec3 root = (m * vec4(aRoot + aNormal * sink, 1.0)).xyz;
  vec3 N = normalize(r * aNormal);
  if (aDim.w < 0.0) N = normalize(mix(N, r * vec3(sign(aRoot.x) * 0.7, 0.1, 0.71), uBlink * 0.6));
  vec3 C = r * aComb;
  float len = aDim.x;
  float lidAt = -aDim.w - 1.0;
  float shown = aDim.w < 0.0 ? smoothstep(lidAt, lidAt + 0.07, uBlink) : 1.0;
  len *= shown;
  float rnd = aColor.a;
  vec3 jit = fract(vec3(rnd * 13.7, rnd * 71.3, rnd * 231.1)) - 0.5;

  // quadratic Bezier: leaves the skin, then lies along the groom direction
  float lift = 0.22 + 0.62 * rnd * rnd;
  vec3 p1 = root + len * (N * lift * 0.72 + C * 0.34 + jit.zxy * 0.2);
  vec3 p2 = root + len * (N * lift * 0.58 + C * 0.94 + jit * 0.34 + vec3(0.0, -0.11, 0.0)) + r * aTip;
  p2 += vec3(sin(uTime * 1.7 + rnd * 40.0), 0.0, cos(uTime * 1.3 + rnd * 23.0)) * len * 0.012;
  vec3 P = mix(mix(root, p1, t), mix(p1, p2, t), t);
  vec3 T = normalize(mix(p1 - root, p2 - p1, t));

  vec3 toCam = uCamPos - P;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float px = dist * uPixel;
  float w = aDim.y * uWidth * (1.0 - t * 0.86) * shown;
  vec3 S = normalize(cross(T, V));
  vec3 pos = P + S * side * max(w, px) * step(0.001, shown);
  gl_Position = uViewProj * vec4(pos, 1.0);

#ifndef SHADOW_PASS
  float sh = shadowAt(P + uKeyDir * 0.035, 0.0035);
  vec3 base = aColor.rgb * mix(0.72, 1.2, t);
  float depthAO = mix(0.5, 1.0, smoothstep(0.0, 0.7, t)) * aDim.z;

  float kk = sqrt(max(0.0, 1.0 - pow(dot(T, uKeyDir), 2.0)));
  float nl = dot(N, uKeyDir);
  vec3 light = KEY_COL * wrapLight(nl, 0.5) * mix(0.55, 1.05, kk) * mix(0.22, 1.0, sh);
  light += FILL_COL * wrapLight(dot(N, FILL_DIR), 0.6);
  light += ambientLight(N) * 1.05;
  vec3 col = base * light * depthAO;

  vec3 H = normalize(uKeyDir + V);
  float th1 = dot(normalize(T + N * 0.14), H);
  float th2 = dot(normalize(T - N * 0.28), H);
  float vis = smoothstep(-0.25, 0.5, nl) * sh * depthAO * t;
  col += KEY_COL * vis * (pow(max(0.0, 1.0 - th1 * th1), 45.0) * 0.038 + base * pow(max(0.0, 1.0 - th2 * th2), 12.0) * 0.2);

  // back light catching the silhouette
  float edge = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);
  float facing = smoothstep(-0.35, 0.65, dot(N, RIM_DIR));
  col += RIM_COL * edge * facing * t * (base * 0.75 + 0.045) * aDim.z;
  float edgeFill = pow(1.0 - abs(dot(N, V)), 3.0) * t;
  col += base * vec3(0.20, 0.18, 0.16) * edgeFill;

  float cover = min(1.0, w / px) * (1.0 - smoothstep(0.6, 1.0, t) * 0.55);
  vColor = vec4(col, cover);
#endif
}
`;

const FUR_FS = `
in vec4 vColor;
out vec4 frag;
void main() { frag = vColor; }
`;

// ---------------------------------------------------------------- whiskers
const WHISKER_VS = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aInfo;  // coverage, shade
uniform mat4 uViewProj;
out vec4 vColor;
void main() {
  vec3 white = vec3(1.15, 1.08, 0.98);
  vec3 dark = vec3(0.16, 0.10, 0.07);
  vColor = vec4(mix(dark, white, smoothstep(0.3, 0.9, aInfo.y)), aInfo.x * 0.92);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

// ---------------------------------------------------------------- eyes
const EYE_VS = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aLocal;
uniform mat4 uViewProj;
uniform mat4 uBones[12];
uniform float uBlink;
out vec3 vWorld, vNormal, vLocal;
void main() {
  vec4 w = uBones[1] * vec4(aPos - aNormal * (uBlink * 0.005), 1.0);
  vWorld = w.xyz;
  vNormal = mat3(uBones[1]) * aNormal;
  vLocal = aLocal;
  gl_Position = uViewProj * w;
}
`;

const EYE_FS = `
in vec3 vWorld, vNormal, vLocal;
out vec4 frag;
uniform float uBlink;
${GLSL_LIGHT}
${GLSL_NOISE}

// A soft rectangular light source seen in the wet cornea.
float softbox(vec3 R, vec3 dir, vec2 size, float soft) {
  vec3 a = normalize(cross(vec3(0.0, 1.0, 0.0), dir));
  vec3 b = cross(dir, a);
  if (dot(R, dir) < 0.0) return 0.0;
  vec2 q = vec2(dot(R, a), dot(R, b));
  vec2 d = smoothstep(size + soft, size - soft, abs(q));
  return d.x * d.y;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float x = vLocal.x, y = vLocal.y;

  float top = mix(0.80, -0.16, uBlink) - 0.24 * x * x;
  float bottom = mix(-0.80, -0.20, uBlink) + 0.22 * x * x;
  float open = min(min(top - y, y - bottom), mix(0.91, 1.3, uBlink) - length(vec2(x * 0.96, y * 1.06)));
  if (vLocal.z < 0.0) open = -1.0;

  float sh = shadowAt(vWorld + N * 0.02, 0.003);
  vec3 lightIn = KEY_COL * wrapLight(dot(N, uKeyDir), 0.3) * mix(0.3, 1.0, sh) + ambientLight(N);

  // eyelid and the dark rim around the opening
  float grain = vnoise(vLocal * vec3(70.0, 26.0, 46.0));
  vec3 flatN = normalize(vec3(sign(vWorld.x) * 0.7, 0.1, 0.71));
  lightIn = KEY_COL * wrapLight(dot(normalize(mix(N, flatN, uBlink * 0.65)), uKeyDir), 0.4) * mix(0.45, 1.0, sh) + ambientLight(N);
  float fibre = grain * 0.6 + 0.4 * vnoise(vLocal * vec3(150.0, 45.0, 90.0));
  vec3 lidFur = mix(vec3(0.075, 0.040, 0.024), vec3(0.245, 0.122, 0.052), smoothstep(0.1, 0.6, uBlink)) * (0.1 + 1.8 * fibre);
  vec3 lidSkin = mix(vec3(0.016, 0.009, 0.007), lidFur, smoothstep(0.03, 0.22, -open));
  vec3 lid = lidSkin * lightIn * 0.75;
  float crease = smoothstep(0.035, 0.0, abs(y - top + 0.005)) * step(0.2, uBlink);
  lid *= 1.0 - crease * 0.6;
  lid *= mix(0.3, 1.0, smoothstep(0.0, 0.11, -open)); // dark lash margin

  // eyeball: near-black, a faint brown iris, strong mirror reflections
  float r = length(vec2(x, y));
  vec3 iris = mix(vec3(0.0022, 0.0014, 0.0012), vec3(0.012, 0.0050, 0.0028), smoothstep(0.36, 0.56, r) * smoothstep(0.82, 0.68, r));
  vec3 ball = iris * lightIn;
  float glow = pow(max(dot(N, normalize(V - uKeyDir * 0.55 + vec3(0.0, -0.25, 0.0))), 0.0), 9.0);
  ball += vec3(0.028, 0.012, 0.005) * glow;

  vec3 R = reflect(-V, N);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.028 + 0.97 * pow(1.0 - nv, 5.0);
  vec3 env = mix(vec3(0.22, 0.13, 0.07), vec3(0.55, 0.62, 0.78), smoothstep(-0.12, 0.45, R.y));
  env *= 0.85 + 0.3 * vnoise(R * 5.0);
  float lidShade = smoothstep(-0.02, 0.3, top - y);
  ball += env * (F + 0.012) * mix(0.25, 1.0, lidShade);
  vec3 win = normalize(uKeyDir + vec3(0.30, -0.30, 0.20));
  ball += vec3(3.4, 3.35, 3.2) * softbox(R, win, vec2(0.12, 0.09), 0.05) * mix(0.35, 1.0, lidShade);
  ball += vec3(0.55, 0.65, 0.85) * softbox(R, FILL_DIR, vec2(0.06, 0.16), 0.08) * 0.7;
  ball += vec3(1.0, 0.75, 0.5) * softbox(R, normalize(vec3(0.3, -0.35, 0.89)), vec2(0.2, 0.07), 0.14) * 0.09;

  // wet line along the lower lid
  ball += vec3(0.10, 0.085, 0.075) * smoothstep(0.06, 0.015, y - bottom) * smoothstep(0.0, 0.015, y - bottom) * (0.5 + grain);

  vec3 col = mix(lid, ball, smoothstep(-0.018, 0.018, open));
  float slit = smoothstep(0.045, 0.012, abs(y + 0.18 + (x * x - 0.3) * 0.16)) * smoothstep(0.82, 0.6, abs(x));
  col = mix(col, vec3(0.006, 0.003, 0.002), slit * smoothstep(0.7, 0.92, uBlink) * step(0.0, vLocal.z));
  frag = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- backdrop and table
const GLSL_BACKDROP = `
uniform vec2 uRes;
vec3 backdrop(vec2 uv) {
  float aspect = uRes.x / uRes.y;
  vec3 c = mix(vec3(0.145, 0.092, 0.058), vec3(0.205, 0.158, 0.118), smoothstep(0.38, 0.68, uv.y));
  c = mix(c, vec3(0.040, 0.032, 0.030), smoothstep(0.66, 1.08, uv.y));
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);
  // warm window glow and a cool shadow side
  c += vec3(0.30, 0.20, 0.11) * exp(-dot(p - vec2(0.55, 0.82), p - vec2(0.55, 0.82)) * 5.0);
  c += vec3(0.05, 0.06, 0.075) * exp(-dot(p - vec2(-0.62, 0.62), p - vec2(-0.62, 0.62)) * 6.0);
  for (int i = 0; i < 22; i++) {
    float f = float(i);
    vec3 h = fract(sin(vec3(f * 12.9898, f * 78.233, f * 37.719)) * 43758.5453);
    vec2 o = vec2((h.x - 0.5) * 2.0, 0.56 + h.y * 0.44);
    float rad = 0.025 + h.z * 0.07;
    float d = length(p - o);
    float disc = smoothstep(rad, rad * 0.45, d);
    vec3 tint = mix(vec3(0.16, 0.095, 0.045), vec3(0.075, 0.09, 0.08), step(0.72, fract(h.z * 7.3)));
    c += tint * disc * (0.12 + 0.5 * fract(h.x * 9.7)) * smoothstep(-0.7, 0.5, p.x);
  }
  return c;
}
`;

const BACK_VS = `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.99999, 1.0);
}
`;

const BACK_FS = `
in vec2 vUv;
out vec4 frag;
${GLSL_BACKDROP}
void main() { frag = vec4(backdrop(vUv), 1.0); }
`;

const GROUND_VS = `
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vec2 p = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vWorld = vec3(p.x * 30.0, 0.0, p.y * 30.0);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
`;

const GROUND_FS = `
in vec3 vWorld;
out vec4 frag;
${GLSL_LIGHT}
${GLSL_NOISE}
${GLSL_BACKDROP}

float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(vec3(p, 1.7)); p *= 2.03; a *= 0.5; }
  return s;
}

// Occlusion of the sky by one of the hamster's rounded parts.
float blob(vec3 p, vec3 c, float r) {
  vec3 d = c - p;
  float l2 = max(dot(d, d), r * r);
  return 1.0 - clamp(d.y / sqrt(l2), 0.0, 1.0) * r * r / l2;
}

void main() {
  vec2 p = mat2(0.93, 0.37, -0.37, 0.93) * vWorld.xz;
  float plank = floor(p.y / 2.1 + 0.3);
  float off = hash13(vec3(plank, 3.0, 9.0));
  vec2 g = vec2(p.x * 0.42 + off * 13.0, p.y * 1.25 + off * 4.0);
  float warp = fbm(g * vec2(0.9, 1.3));
  float ring = fract((g.y + warp * 1.25) * 2.6);
  float late = smoothstep(0.45, 0.92, ring) * smoothstep(1.0, 0.93, ring);
  float fine = vnoise(vec3(p.x * 5.0, p.y * 85.0, off));
  float pore = smoothstep(0.68, 0.9, vnoise(vec3(p.x * 16.0, p.y * 115.0, 4.0)));
  vec3 wood = mix(vec3(0.355, 0.200, 0.096), vec3(0.165, 0.080, 0.035), late * 0.85);
  wood *= 0.84 + 0.32 * fbm(g * vec2(1.6, 5.0));
  wood *= 0.9 + 0.2 * fine;
  wood *= 1.0 - pore * 0.28;
  float seam = abs(fract(p.y / 2.1 + 0.3) - 0.5) * 2.1;
  wood *= mix(0.35, 1.0, smoothstep(1.03, 1.045, 2.1 - seam));

  float ao = 1.0;
  ao *= blob(vWorld, vec3(0.0, 0.55, -0.36), 0.66);
  ao *= blob(vWorld, vec3(0.0, 0.62, 0.02), 0.56);
  ao *= blob(vWorld, vec3(0.55, 0.36, -0.03), 0.36);
  ao *= blob(vWorld, vec3(-0.55, 0.36, -0.03), 0.36);
  ao *= blob(vWorld, vec3(0.0, 1.7, 0.2), 0.5);
  ao *= blob(vWorld, vec3(0.49, 0.05, 0.62), 0.1);
  ao *= blob(vWorld, vec3(-0.49, 0.05, 0.62), 0.1);
  float contact = smoothstep(0.35, 1.0, length((vWorld.xz - vec2(0.0, -0.22)) / vec2(0.8, 0.82)));
  ao *= mix(0.45, 1.0, contact);

  vec3 N = normalize(vec3((fine - 0.5) * 0.07, 1.0, (vnoise(vec3(p * 30.0, 2.0)) - 0.5) * 0.07));
  vec3 V = normalize(uCamPos - vWorld);
  float sh = shadowAt(vWorld + vec3(0.0, 0.004, 0.0), 0.011);
  vec3 light = KEY_COL * max(dot(N, uKeyDir), 0.0) * mix(0.16, 1.0, sh) * mix(0.6, 1.0, ao);
  light += (ambientLight(N) + FILL_COL * max(dot(N, FILL_DIR), 0.0)) * ao;
  vec3 col = wood * light;
  vec3 H = normalize(uKeyDir + V);
  col += KEY_COL * pow(max(dot(N, H), 0.0), 36.0) * 0.045 * sh * ao * (1.0 - pore);
  float fres = 0.03 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  col += backdrop(vec2(gl_FragCoord.x / uRes.x, 0.62)) * fres * ao * 0.8;

  float away = smoothstep(3.6, 9.0, length(vWorld.xz));
  col = mix(col, backdrop(gl_FragCoord.xy / uRes), away);
  frag = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- depth of field + tone map
const POST_FS = `
in vec2 vUv;
out vec4 frag;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec2 uTexel;
uniform float uFocus, uNear, uFar, uMaxBlur, uTime;

float blurAt(vec2 uv, out float z) {
  float d = texture(uDepth, uv).r;
  z = d >= 0.99999 ? uFar : (2.0 * uNear * uFar) / (uFar + uNear - (d * 2.0 - 1.0) * (uFar - uNear));
  float off = z - uFocus;
  return uMaxBlur * (off > 0.0 ? smoothstep(0.55, 4.5, off) : smoothstep(0.55, 2.2, -off) * 0.8);
}

void main() {
  float z0;
  float r0 = blurAt(vUv, z0);
  vec3 sum = texture(uColor, vUv).rgb;
  if (r0 > 0.6 && z0 < uFar) {
    float total = 1.0, angle = 0.0;
    const int N = 40;
    for (int i = 1; i <= N; i++) {
      angle += 2.39996323;
      float rr = sqrt(float(i) / float(N)) * uMaxBlur;
      vec2 uv = vUv + vec2(cos(angle), sin(angle)) * uTexel * rr;
      float z;
      float r = blurAt(uv, z);
      if (z > z0) r = min(r, r0 * 2.0);
      float m = smoothstep(rr - 1.0, rr + 1.0, r);
      sum += mix(sum / total, texture(uColor, uv).rgb, m);
      total += 1.0;
    }
    sum /= total;
  }

  vec3 x = sum * 0.86;
  vec3 mapped = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
  vec2 q = vUv - 0.5;
  srgb *= 1.0 - dot(q, q) * 0.42;
  float grain = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  srgb += grain * 0.022;
  frag = vec4(srgb, 1.0);
}
`;
