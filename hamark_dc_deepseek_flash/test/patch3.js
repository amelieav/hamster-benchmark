const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
function patch(file, pairs) {
  const p = path.join(root, file);
  let s = fs.readFileSync(p, 'utf8');
  for (const [a, b] of pairs) {
    if (s.indexOf(a) < 0) { console.log('NOT FOUND in ' + file + ': ' + a.slice(0, 70)); continue; }
    s = s.split(a).join(b);
  }
  fs.writeFileSync(p, s);
  console.log('patched ' + file);
}
patch('js/shaders.js', [
  ['  if (uDebug > 0.5) { fragColor = vec4(0.9, 0.05, 0.9, 1.0); return; }',
    '  if (uDebug > 1.5) { fragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }\n  if (uDebug > 0.5) { fragColor = vec4(0.9, 0.05, 0.9, 1.0); return; }'],
  ['  if (uDebug > 0.5) {\n    vec3 p0 = vWorldPos;',
    '  if (uDebug > 1.5) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }\n  if (uDebug > 0.5) {\n    vec3 p0 = vWorldPos;'],
  ['  if (uDebug > 0.5) {\n    float d = length(vUV - vec2(0.5, 0.5));',
    '  if (uDebug > 0.5) {\n    float d = length(vUV - vec2(0.5, 0.5));']
]);
