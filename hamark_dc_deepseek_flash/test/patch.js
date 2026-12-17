// one-off source patcher (dev tool)
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, '..', 'js', 'app.js');
let s = fs.readFileSync(p, 'utf8');
const repl = (a, b) => {
  if (s.indexOf(a) < 0) throw new Error('not found: ' + a.slice(0, 60));
  s = s.replace(a, b);
};
repl('    m = /[?&]debug=(\\d+)/.exec(location.search);',
  '    m = /[?&]skip=([a-z,]+)/.exec(location.search);\n    if (m) SKIP = m[1];\n    m = /[?&]debug=(\\d+)/.exec(location.search);');
repl('    // eyes + eyelids\n    gl.useProgram(PROG.eye.prog);',
  '    // eyes + eyelids\n    if (SKIP.indexOf("eye") < 0) {\n    gl.useProgram(PROG.eye.prog);');
repl('    // fur\n    gl.useProgram(PROG.fur.prog);',
  '    }\n    // fur\n    if (SKIP.indexOf("fur") < 0) {\n    gl.useProgram(PROG.fur.prog);');
repl('    // whiskers\n    gl.enable(gl.BLEND);',
  '    }\n    // whiskers\n    if (SKIP.indexOf("whisk") < 0) {\n    gl.enable(gl.BLEND);');
repl('    draw(GEO.whisk);\n    gl.depthMask(true);',
  '    draw(GEO.whisk);\n    }\n    gl.depthMask(true);');
fs.writeFileSync(p, s);
console.log('patched');
