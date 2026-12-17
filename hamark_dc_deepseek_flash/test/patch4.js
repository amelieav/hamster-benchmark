const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
function patch(file, pairs) {
  const p = path.join(root, file);
  let s = fs.readFileSync(p, 'utf8');
  for (const [a, b] of pairs) {
    if (s.indexOf(a) < 0) { console.log('NOT FOUND in ' + file + ': ' + JSON.stringify(a.slice(0, 70))); continue; }
    s = s.split(a).join(b);
  }
  fs.writeFileSync(p, s);
  console.log('patched ' + file);
}
patch('js/shaders.js', [
  [
    `  vec3 cGolden = srgb(vec3(0.690, 0.455, 0.205));
  vec3 cCream  = srgb(vec3(0.855, 0.735, 0.535));
  vec3 cWhite  = srgb(vec3(0.925, 0.905, 0.855));
  vec3 cDark   = srgb(vec3(0.135, 0.085, 0.050));
  vec3 cRoot   = srgb(vec3(0.300, 0.255, 0.215));`,
    `  vec3 cGolden = srgb(vec3(0.740, 0.510, 0.240));
  vec3 cCream  = srgb(vec3(0.845, 0.735, 0.545));
  vec3 cWhite  = srgb(vec3(0.790, 0.770, 0.730));
  vec3 cDark   = srgb(vec3(0.250, 0.150, 0.072));
  vec3 cRoot   = srgb(vec3(0.405, 0.325, 0.245));`
  ],
  [
    `  base = mix(base, base * srgb(vec3(0.58, 0.50, 0.40)) * 1.05, dorsalW * 0.8);`,
    `  base = mix(base, base * srgb(vec3(0.82, 0.76, 0.68)), dorsalW * 0.85);`
  ],
  [
    `  vec3 rootC = mix(cRoot, cWhite * 0.78, smoothstep(0.30, 0.90, whiteW));
  rootC = mix(rootC, rootC * 0.72, dorsalW);
  vec3 tipC = mix(cDark, cWhite * 0.93, smoothstep(0.35, 0.80, whiteW));
  tipC = mix(tipC, cDark * 0.75, dorsalW * 0.45);

  float vv = clamp(shell / max(topH, 0.05), 0.0, 1.0);
  vec3 albedo = mix(rootC, base, smoothstep(0.0, 0.40, vv));
  albedo = mix(albedo, tipC, smoothstep(0.55, 1.0, vv));`,
    `  vec3 rootC = mix(cRoot, cWhite * 0.80, smoothstep(0.30, 0.90, whiteW));
  rootC = mix(rootC, rootC * 0.75, dorsalW);
  vec3 tipC = mix(cDark, cWhite * 0.92, smoothstep(0.35, 0.80, whiteW));
  tipC = mix(tipC, cDark * 0.85, dorsalW * 0.5);

  float vv = clamp(shell / max(topH, 0.05), 0.0, 1.0);
  vec3 albedo = mix(rootC, base, smoothstep(0.0, 0.38, vv));
  albedo = mix(albedo, tipC, smoothstep(0.72, 1.0, vv));`
  ]
]);
