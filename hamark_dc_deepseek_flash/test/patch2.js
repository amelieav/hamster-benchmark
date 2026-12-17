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
patch('js/app.js', [
  ['var LIGHT_COL = mulc([1.0, 0.955, 0.895], 2.55);', 'var LIGHT_COL = mulc([1.0, 0.955, 0.895], 1.95);'],
  ['var BG_TOP = srgb([0.845, 0.845, 0.845]);', 'var BG_TOP = srgb([0.74, 0.745, 0.75]);'],
  ['var BG_HORIZON = srgb([0.775, 0.770, 0.760]);', 'var BG_HORIZON = srgb([0.66, 0.655, 0.645]);'],
  ['var BG_BOTTOM = srgb([0.630, 0.615, 0.590]);', 'var BG_BOTTOM = srgb([0.52, 0.505, 0.485]);'],
  ["uF(PROG.post, 'uExposure', 1.0);", "uF(PROG.post, 'uExposure', 0.52);"]
]);
patch('js/shaders.js', [
  ['vec3 albedo = srgb(vec3(0.700, 0.645, 0.565));', 'vec3 albedo = srgb(vec3(0.615, 0.575, 0.520));']
]);
