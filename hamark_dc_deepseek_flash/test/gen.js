// Node sanity check for the CPU geometry pipeline (no GL).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/mathx.js', 'js/sdf.js', 'js/mesh.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const t0 = Date.now();
const ham = MESH.buildHamster(0.0145);
const t1 = Date.now();
console.log('build time', t1 - t0, 'ms');
console.log('vertices', ham.vertexCount, 'triangles', ham.indexCount / 3);
console.log('bounds', ham.bounds.map(v => v.toFixed(3)).join(', '));
console.log('minY', ham.minY.toFixed(4));

// attribute sanity
let minF = 1e9, maxF = -1e9, minAO = 1e9, maxAO = -1e9, skinVerts = 0, earVerts = 0;
const S = ham.stride;
for (let i = 0; i < ham.vertexCount; i++) {
  const o = i * S;
  const furLen = ham.data[o + 15], ao = ham.data[o + 14], skin = ham.data[o + 16];
  if (furLen < minF) minF = furLen;
  if (furLen > maxF) maxF = furLen;
  if (ao < minAO) minAO = ao;
  if (ao > maxAO) maxAO = ao;
  if (skin > 0.5) skinVerts++;
  if (Math.abs(ham.data[o + 12]) > 0.3) earVerts++;
  // NaN check
  for (let k = 0; k < S; k++) {
    if (!isFinite(ham.data[o + k])) { console.log('NaN at vertex', i, 'k', k); process.exit(1); }
  }
}
console.log('furLen range', minF.toFixed(4), maxF.toFixed(4));
console.log('ao range', minAO.toFixed(3), maxAO.toFixed(3));
console.log('skin verts', skinVerts, 'ear verts', earVerts);

// histograms of fur length for region check
const hist = {};
for (let i = 0; i < ham.vertexCount; i++) {
  const o = i * S;
  const L = ham.data[o + 15];
  const key = L < 0.01 ? '<1cm' : L < 0.03 ? '1-3cm' : L < 0.055 ? '3-5.5' : L < 0.075 ? '5.5-7.5' : '>7.5';
  hist[key] = (hist[key] || 0) + 1;
}
console.log('fur length histogram', hist);

const w = MESH.buildWhiskers();
console.log('whisker verts', w.vertexCount, 'tris', w.indexCount / 3);
const sp = MESH.buildSphere(28, 20);
console.log('sphere', sp.vertexCount, sp.indexCount / 3);
const cap = MESH.buildCap(1.4, 12, 28);
console.log('cap', cap.vertexCount, cap.indexCount / 3);
