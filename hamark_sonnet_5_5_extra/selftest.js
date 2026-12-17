// Run: node selftest.js  — builds the hamster without a GPU and simulates a minute of behaviour.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const src = ['math.js', 'sculpt.js', 'anim.js'].map((f) => fs.readFileSync(path.join(__dirname, 'js', f), 'utf8')).join('\n');
const check = `
const meshes = buildBody();
const skin = packMeshes(meshes);
assert(skin.data.length > 0 && skin.index.length > 0, 'mesh is empty');
assert(skin.data.every(Number.isFinite), 'non-finite vertex attribute');
const fur = growFur(meshes, 20000);
assert(fur.count > 18000, 'too few hairs');
assert(fur.data.every(Number.isFinite), 'non-finite hair attribute');
assert(eyeMesh().data.every(Number.isFinite), 'non-finite eye');

// grooming paws must actually reach their targets (arm long enough)
for (const s of [1, -1]) {
  const sh = [SHOULDER[0] * s, SHOULDER[1], SHOULDER[2]];
  const w = REST_HAND(s).wrist;
  assert(V.len(V.sub(solveArm(s, sh, w, [0, -1, 0], [0, 0, 1]).wrist, w)) < 1e-6, 'resting paw out of reach');
}

const b = makeBehaviour();
const whiskers = makeWhiskers();
const buf = new Float32Array(whiskers.length * WHISKER_POINTS * 2 * WHISKER_FLOATS);
const seen = new Set();
for (let i = 0; i < 60 * 30; i++) {
  const pose = b.update(1 / 30);
  writeWhiskers(whiskers, pose, [3, 2, 6], 0.0005, buf);
  assert(pose.bones.every(Number.isFinite) && buf.every(Number.isFinite), 'non-finite pose at frame ' + i);
  assert(pose.blink >= 0 && pose.blink <= 1.001, 'blink out of range');
  if (b.state.action) seen.add(b.state.action);
}
assert(seen.has('groom') && seen.has('rear'), 'actions never ran');
console.log('ok:', skin.data.length / VERT_FLOATS, 'vertices,', fur.count, 'test hairs,', whiskers.length, 'whiskers');
`;
new Function('assert', src + check)(assert);
