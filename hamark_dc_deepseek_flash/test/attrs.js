const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/mathx.js', 'js/sdf.js', 'js/mesh.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const ham = MESH.buildHamster(0.0145);
const S = ham.stride;
const names = ['pos.x', 'pos.y', 'pos.z', 'nrm.x', 'nrm.y', 'nrm.z', 'flow.x', 'flow.y', 'flow.z',
  'w0.head', 'w0.breath', 'w0.plant', 'w0.ear', 'w1.snout', 'w1.ao', 'w1.furLen', 'w1.skin',
  'c.white', 'c.dorsal', 'c.lip', 'c.gloss', 's.r', 's.g', 's.b'];
for (let k = 0; k < S; k++) {
  let mn = 1e9, mx = -1e9;
  for (let i = 0; i < ham.vertexCount; i++) {
    const v = ham.data[i * S + k];
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  console.log(names[k].padEnd(10), mn.toFixed(4), mx.toFixed(4));
}
// check index range
let maxIdx = 0;
for (let i = 0; i < ham.index.length; i++) if (ham.index[i] > maxIdx) maxIdx = ham.index[i];
console.log('max index', maxIdx, 'vertexCount', ham.vertexCount);
