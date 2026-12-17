// WebGL2 renderer + application bootstrap.
(function () {
  'use strict';

  var canvas = document.getElementById('gl');
  var loadingEl = document.getElementById('loading');
  var errEl = document.getElementById('err');

  function fail(msg) {
    if (errEl) { errEl.style.display = 'block'; errEl.textContent = String(msg); }
    document.body.setAttribute('data-err', String(msg));
    if (window.console) console.error(msg);
  }
  window.addEventListener('error', function (e) { fail(e.message + ' @ line ' + e.lineno); });

  var gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false,
    powerPreference: 'high-performance'
  });
  if (!gl) { fail('WebGL2 is not available in this browser.'); return; }

  // ------------------------------------------------------------ GL helpers
  function compile(type, src, name) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile failed (' + name + '): ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }
  function makeProgram(vsSrc, fsSrc, name) {
    var vs = compile(gl.VERTEX_SHADER, vsSrc, name + '.vs');
    var fs = compile(gl.FRAGMENT_SHADER, fsSrc, name + '.fs');
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Program link failed (' + name + '): ' + gl.getProgramInfoLog(p));
    }
    return { prog: p, locs: {}, name: name };
  }
  function loc(P, n) {
    var l = P.locs[n];
    if (l === undefined) { l = gl.getUniformLocation(P.prog, n); P.locs[n] = l; }
    return l;
  }
  function uF(P, n, v) { gl.uniform1f(loc(P, n), v); }
  function uI(P, n, v) { gl.uniform1i(loc(P, n), v); }
  function uV2(P, n, v) { gl.uniform2f(loc(P, n), v[0], v[1]); }
  function uV3(P, n, v) { gl.uniform3f(loc(P, n), v[0], v[1], v[2]); }
  function uV4(P, n, v) { gl.uniform4f(loc(P, n), v[0], v[1], v[2], v[3]); }
  function uM3(P, n, m) { gl.uniformMatrix3fv(loc(P, n), false, m); }
  function uM4(P, n, m) { gl.uniformMatrix4fv(loc(P, n), false, m); }

  function makeGeo(geo) {
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.data, gl.STATIC_DRAW);
    var off = 0;
    for (var i = 0; i < geo.layout.length; i++) {
      var at = geo.layout[i];
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, at.size, gl.FLOAT, false, geo.stride * 4, off * 4);
      off += at.size;
    }
    if (geo.index) {
      var ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { vao: vao, count: geo.index ? geo.indexCount : geo.vertexCount, indexed: !!geo.index };
  }
  function draw(g) {
    gl.bindVertexArray(g.vao);
    if (g.indexed) gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, g.count);
  }
  function srgb(c) { return [Math.pow(c[0], 2.2), Math.pow(c[1], 2.2), Math.pow(c[2], 2.2)]; }
  function mulc(c, s) { return [c[0] * s, c[1] * s, c[2] * s]; }

  // ------------------------------------------------------------ scene setup
  var PROG = {};
  var GEO = {};
  var identity3 = MX.m3();
  var dummyVAO = null;

  var SHADOW_SIZE = 1024;
  var shadowTex = null, shadowFBO = null, shadowMat = null;

  var W = 0, H = 0;
  var sceneFBO = null, sceneColor = null, sceneDepth = null;
  var useFloat = false;

  var hamster = null;
  var groundY = 0;

  // lights
  var LIGHT_DIR = MX.vnorm([-0.44, 0.76, 0.60]);
  var LIGHT_COL = mulc([1.0, 0.955, 0.895], 1.95);
  var FILL_DIR = MX.vnorm([0.86, 0.24, 0.42]);
  var FILL_COL = mulc([0.62, 0.72, 0.88], 0.62);
  var RIM_DIR = MX.vnorm([0.10, 0.42, -0.92]);
  var RIM_COL = mulc([1.0, 0.92, 0.80], 1.35);
  var SKY_COL = mulc([0.62, 0.70, 0.86], 0.62);
  var GROUND_COL = mulc([0.80, 0.64, 0.46], 0.44);

  var BG_TOP = srgb([0.74, 0.745, 0.75]);
  var BG_HORIZON = srgb([0.66, 0.655, 0.645]);
  var BG_BOTTOM = srgb([0.52, 0.505, 0.485]);

  // camera
  var FOV = 30 * Math.PI / 180;
  var NEAR = 0.05, FAR = 60.0;
  var CAM_TARGET = [-0.08, 0.31, 0.08];
  var CAM_DIR = MX.vnorm([0.50, 0.28, 1.0]);

  // fur shell configuration (auto-tuned at runtime)
  var shellCount = 34;
  var MAX_SHELLS = 44, MIN_SHELLS = 14;
  var SHADOW_SHELLS = [0.18, 0.40, 0.62, 0.82, 1.0];

  var anim = null;
  var lastT = -1;
  var frameAcc = 0, frameN = 0;
  var FREEZE = -1;
  var DEBUG = 0;
  var SKIP = '';
  var EYEPROBE = null;
  var MAX_FRAMES = -1;
  var frameCount = 0;

  // ------------------------------------------------------------ init
  function setupPrograms() {
    PROG.fur = makeProgram(SHADERS.FUR_VS, SHADERS.FUR_FS, 'fur');
    PROG.shadow = makeProgram(SHADERS.SHADOW_VS, SHADERS.SHADOW_FS, 'shadow');
    PROG.eye = makeProgram(SHADERS.EYE_VS, SHADERS.EYE_FS, 'eye');
    PROG.lid = makeProgram(SHADERS.LID_VS, SHADERS.LID_FS, 'lid');
    PROG.whisk = makeProgram(SHADERS.WHISK_VS, SHADERS.WHISK_FS, 'whisker');
    PROG.bg = makeProgram(SHADERS.BG_VS, SHADERS.BG_FS, 'background');
    PROG.ground = makeProgram(SHADERS.GROUND_VS, SHADERS.GROUND_FS, 'ground');
    PROG.post = makeProgram(SHADERS.POST_VS, SHADERS.POST_FS, 'post');
  }

  function setupShadow() {
    shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0,
      gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    var center = [0.0, 0.28, -0.06];
    var eye = MX.vadd(center, MX.vscale(LIGHT_DIR, 3.0));
    var view = MX.m4lookAt(eye, center, [0, 1, 0]);
    var proj = MX.m4ortho(-1.30, 1.30, -1.30, 1.30, 0.6, 6.2);
    shadowMat = MX.m4mul(proj, view);
  }

  function setupSceneTargets() {
    useFloat = !!gl.getExtension('EXT_color_buffer_float');
    if (sceneColor) gl.deleteTexture(sceneColor);
    if (sceneDepth) gl.deleteTexture(sceneDepth);
    if (sceneFBO) gl.deleteFramebuffer(sceneFBO);

    sceneColor = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneColor);
    if (useFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    sceneDepth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneDepth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, W, H, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    sceneFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneColor, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sceneDepth, 0);
    var st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) {
      // fall back to an 8-bit target
      useFloat = false;
      gl.bindTexture(gl.TEXTURE_2D, sceneColor);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (st !== gl.FRAMEBUFFER_COMPLETE) fail('Scene framebuffer incomplete: ' + st);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    var w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    var h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (w === W && h === H) return;
    W = w; H = h;
    canvas.width = W; canvas.height = H;
    setupSceneTargets();
  }

  function buildGeometry() {
    var t0 = performance.now();
    hamster = MESH.buildHamster(0.0145);
    groundY = -hamster.minY;
    GEO.hamster = makeGeo(hamster);
    var sphere = MESH.buildSphere(28, 20);
    GEO.sphere = makeGeo(sphere);
    var capU = MESH.buildCap(1.40, 12, 28);
    GEO.capUpper = makeGeo(capU);
    var capL = MESH.buildCap(0.80, 8, 24);
    GEO.capLower = makeGeo(capL);
    GEO.ground = makeGeo(MESH.buildPlane(40.0, 0.0));
    GEO.whisk = makeGeo(MESH.buildWhiskers());
    dummyVAO = gl.createVertexArray();
    console.log('geometry built in ' + Math.round(performance.now() - t0) + ' ms, verts=' +
      hamster.vertexCount + ' tris=' + (hamster.indexCount / 3));
    document.body.setAttribute('data-verts', hamster.vertexCount);
  }

  // ------------------------------------------------------------ uniforms
  function setSkinUniforms(P, A, viewProj, model) {
    uM4(P, 'uViewProj', viewProj);
    uM4(P, 'uModel', model);
    uM3(P, 'uNormalMat', identity3);
    uM3(P, 'uHeadRot', A.headRot);
    uV3(P, 'uHeadPivot', A.headPivot);
    uM3(P, 'uSwayRot', A.swayRot);
    uV3(P, 'uSwayPivot', A.swayPivot);
    uV3(P, 'uBodyOffset', A.bodyOffset);
    uF(P, 'uBreath', A.breath);
    uV3(P, 'uSnoutVec', A.snoutVec);
    uV2(P, 'uEarAng', A.earAng);
    uF(P, 'uFurScale', 1.0);
  }

  function setLightUniforms(P, camEye) {
    uV3(P, 'uLightDir', LIGHT_DIR);
    uV3(P, 'uLightCol', LIGHT_COL);
    uV3(P, 'uFillDir', FILL_DIR);
    uV3(P, 'uFillCol', FILL_COL);
    uV3(P, 'uRimDir', RIM_DIR);
    uV3(P, 'uRimCol', RIM_COL);
    uV3(P, 'uSkyCol', SKY_COL);
    uV3(P, 'uGroundCol', GROUND_COL);
    uV3(P, 'uCamPos', camEye);
    uM4(P, 'uShadowMat', shadowMat);
    uF(P, 'uShadowTexel', 1.0 / SHADOW_SIZE);
    uI(P, 'uShadowMap', 0);
  }

  function cameraAt(t) {
    var yaw = 0.075 * MX.wobble(t * 0.062, 1.1);
    var vert = 0.028 * MX.wobble(t * 0.087, 2.7);
    var dist = 2.16 + 0.035 * MX.wobble(t * 0.053, 4.3);
    var dir = MX.m3mulv(MX.m3rotY(yaw), CAM_DIR);
    var eye = MX.vadd(CAM_TARGET, MX.vscale(dir, dist));
    eye[1] += vert;
    return eye;
  }

  // ------------------------------------------------------------ frame
  function renderFrame(t, dt) {
    var A = ANIM.update(anim, dt, t);

    var camEye = cameraAt(t);
    var view = MX.m4lookAt(camEye, CAM_TARGET, [0, 1, 0]);
    var proj = MX.m4perspective(FOV, W / H, NEAR, FAR);
    var viewProj = MX.m4mul(proj, view);
    var model = MX.m4translation([0.0, groundY, 0.0]);

    // ---------------- shadow pass ----------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFBO);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.colorMask(false, false, false, false);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(PROG.shadow.prog);
    setSkinUniforms(PROG.shadow, A, shadowMat, model);
    for (var si = 0; si < SHADOW_SHELLS.length; si++) {
      uF(PROG.shadow, 'uShell', SHADOW_SHELLS[si]);
      draw(GEO.hamster);
    }
    gl.colorMask(true, true, true, true);

    // ---------------- scene pass ----------------
    if (SKIP.indexOf("post") >= 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    }
    gl.viewport(0, 0, W, H);
    gl.clearColor(BG_HORIZON[0], BG_HORIZON[1], BG_HORIZON[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(PROG.bg.prog);
    uV3(PROG.bg, 'uBgTop', BG_TOP);
    uV3(PROG.bg, 'uBgHorizon', BG_HORIZON);
    uV3(PROG.bg, 'uBgBottom', BG_BOTTOM);
    gl.bindVertexArray(dummyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);

    // ground
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(PROG.ground.prog);
    uM4(PROG.ground, 'uViewProj', viewProj);
    setLightUniforms(PROG.ground, camEye);
    uV3(PROG.ground, 'uBgHorizon', BG_HORIZON);
    uF(PROG.ground, 'uDebug', DEBUG);
    uV4(PROG.ground, 'uContact', [0.0, 0.03, 0.44, 1.55]);
    draw(GEO.ground);

    // eyes
    var EYE = HAM.EYE;
    if (SKIP.indexOf("eye") < 0) {
      gl.useProgram(PROG.eye.prog);
      if (DEBUG === 7) {
        uM4(PROG.eye, 'uViewProj', viewProj);
        uM4(PROG.eye, 'uModel', model);
        uM3(PROG.eye, 'uNormalMat', identity3);
        uM3(PROG.eye, 'uHeadRot', A.headRot);
        uV3(PROG.eye, 'uHeadPivot', A.headPivot);
        uM3(PROG.eye, 'uSwayRot', A.swayRot);
        uV3(PROG.eye, 'uSwayPivot', A.swayPivot);
        uV3(PROG.eye, 'uBodyOffset', A.bodyOffset);
      } else {
        setSkinUniforms(PROG.eye, A, viewProj, model);
      }
      setLightUniforms(PROG.eye, camEye);
      uF(PROG.eye, 'uDebug', DEBUG);
      uF(PROG.eye, 'uEyeRadius', EYE.r);
      uF(PROG.eye, 'uLidClose', A.lidClose);
      for (var ei = 0; ei < 2; ei++) {
        uM3(PROG.eye, 'uEyeBasis', ei === 0 ? A.eyeBasisR : A.eyeBasisL);
        gl.uniform3f(loc(PROG.eye, 'uEyeCenter'), ei === 0 ? EYE.x : -EYE.x, EYE.y, EYE.z);
        if (EYEPROBE) {
          uM3(PROG.eye, 'uEyeBasis', identity3);
          gl.uniform3f(loc(PROG.eye, 'uEyeCenter'), EYEPROBE[0], EYEPROBE[1], EYEPROBE[2]);
          uF(PROG.eye, 'uEyeRadius', EYEPROBE[3]);
          if (ei === 1) continue;
        }
        draw(GEO.sphere);
      }
      window.__eyeDebug = {
        centerR: [EYE.x, EYE.y, EYE.z], radius: EYE.r,
        basis: Array.from(A.eyeBasisR),
        locs: Object.keys(PROG.eye.locs).length,
        locRadius: String(loc(PROG.eye, 'uEyeRadius')),
        locCenter: String(loc(PROG.eye, 'uEyeCenter')),
        locVP: String(loc(PROG.eye, 'uViewProj')),
        err: gl.getError()
      };
    }
    // eyelids
    if (SKIP.indexOf("lid") < 0) {
      gl.useProgram(PROG.lid.prog);
      setSkinUniforms(PROG.lid, A, viewProj, model);
      setLightUniforms(PROG.lid, camEye);
      uF(PROG.lid, 'uDebug', DEBUG);
      for (var li = 0; li < 2; li++) {
        uM3(PROG.lid, 'uEyeBasis', li === 0 ? A.eyeBasisR : A.eyeBasisL);
        gl.uniform3f(loc(PROG.lid, 'uEyeCenter'), li === 0 ? EYE.x : -EYE.x, EYE.y, EYE.z);
        uF(PROG.lid, 'uLidAngle', A.lidAngleUpper);
        uF(PROG.lid, 'uLidRadius', EYE.r * 1.095);
        draw(GEO.capUpper);
        uF(PROG.lid, 'uLidAngle', A.lidAngleLower);
        uF(PROG.lid, 'uLidRadius', EYE.r * 1.085);
        draw(GEO.capLower);
      }
    }
    // fur
    if (SKIP.indexOf("fur") < 0) {
    gl.useProgram(PROG.fur.prog);
    setSkinUniforms(PROG.fur, A, viewProj, model);
    setLightUniforms(PROG.fur, camEye);
    uF(PROG.fur, 'uDebug', DEBUG);
    for (var i = 0; i < shellCount; i++) {
      var s = shellCount > 1 ? i / (shellCount - 1) : 0;
      if (i === 0) {
        gl.disable(gl.BLEND);
      } else {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      uF(PROG.fur, 'uShell', s);
      draw(GEO.hamster);
    }

    }
    // whiskers
    if (SKIP.indexOf("whisk") < 0) {
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(PROG.whisk.prog);
    uM4(PROG.whisk, 'uViewProj', viewProj);
    uM4(PROG.whisk, 'uModel', model);
    uM3(PROG.whisk, 'uNormalMat', identity3);
    uM3(PROG.whisk, 'uHeadRot', A.headRot);
    uV3(PROG.whisk, 'uHeadPivot', A.headPivot);
    uM3(PROG.whisk, 'uSwayRot', A.swayRot);
    uV3(PROG.whisk, 'uSwayPivot', A.swayPivot);
    uV3(PROG.whisk, 'uBodyOffset', A.bodyOffset);
    uV3(PROG.whisk, 'uCamPos', camEye);
    uF(PROG.whisk, 'uTime', t);
    uV3(PROG.whisk, 'uWhiskSway', A.whiskSway);
    uV3(PROG.whisk, 'uLightDir', LIGHT_DIR);
    uV3(PROG.whisk, 'uLightCol', LIGHT_COL);
    uV3(PROG.whisk, 'uFillDir', FILL_DIR);
    uV3(PROG.whisk, 'uFillCol', FILL_COL);
    uV3(PROG.whisk, 'uSkyCol', SKY_COL);
    draw(GEO.whisk);
    }
    gl.depthMask(true);

    // ---------------- post ----------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    if (SKIP.indexOf("post") >= 0) { gl.bindVertexArray(null); return; }
    gl.useProgram(PROG.post.prog);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, sceneColor);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, sceneDepth);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    uI(PROG.post, 'uScene', 2);
    uI(PROG.post, 'uDepth', 3);
    gl.uniform2f(loc(PROG.post, 'uRes'), W, H);
    uF(PROG.post, 'uNear', NEAR);
    uF(PROG.post, 'uFar', FAR);
    uF(PROG.post, 'uFocus', MX.vlen(MX.vsub(camEye, CAM_TARGET)));
    uF(PROG.post, 'uAperture', 3.2);
    uF(PROG.post, 'uTime', t);
    uF(PROG.post, 'uExposure', 0.52);
    uF(PROG.post, 'uHasDepth', 1.0);
    gl.bindVertexArray(dummyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  var startTime = -1;
  function loop(nowMs) {
    if (frameCount > 0 && (window.__hamsterStop)) return;
    var t = nowMs / 1000;
    if (FREEZE >= 0) t = FREEZE;
    var dt = lastT < 0 ? 0.016 : Math.min(0.05, t - lastT);
    lastT = t;

    try {
      renderFrame(t, dt);
    } catch (e) {
      fail('Render error: ' + (e && e.message ? e.message : e));
      return;
    }

    frameCount++;
    if (MAX_FRAMES > 0 && frameCount >= MAX_FRAMES) {
      document.body.setAttribute('data-done', '1');
      return;
    }

    // adaptive shell count
    if (frameCount > 20) {
      frameAcc += dt; frameN++;
      if (frameN >= 30) {
        var avg = frameAcc / frameN * 1000;
        frameAcc = 0; frameN = 0;
        if (avg > 27 && shellCount > MIN_SHELLS) shellCount = Math.max(MIN_SHELLS, shellCount - 6);
        else if (avg < 12 && shellCount < MAX_SHELLS) shellCount = Math.min(MAX_SHELLS, shellCount + 4);
      }
    }
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ boot
  function parseParams() {
    var m = /[?&]freeze=([0-9.]+)/.exec(location.search);
    if (m) FREEZE = parseFloat(m[1]);
    m = /[?&]frames=(\d+)/.exec(location.search);
    if (m) MAX_FRAMES = parseInt(m[1], 10);
    m = /[?&]eyeprobe=([-0-9.,]+)/.exec(location.search);
    if (m) EYEPROBE = m[1].split(',').map(Number);
    m = /[?&]skip=([a-z,]+)/.exec(location.search);
    if (m) SKIP = m[1];
    m = /[?&]debug=(\d+)/.exec(location.search);
    if (m) DEBUG = parseInt(m[1], 10);
    m = /[?&]shells=(\d+)/.exec(location.search);
    if (m) shellCount = Math.max(0, Math.min(MAX_SHELLS, parseInt(m[1], 10)));
  }

  function boot() {
    parseParams();
    anim = ANIM.create();
    resize();
    setupPrograms();
    setupShadow();
    window.addEventListener('resize', resize);

    // let the loading overlay paint, then build the mesh
    requestAnimationFrame(function () {
      setTimeout(function () {
        try {
          buildGeometry();
        } catch (e) {
          fail('Geometry build failed: ' + (e && e.message ? e.message : e));
          return;
        }
        if (loadingEl) loadingEl.style.display = 'none';
        startTime = performance.now();
        requestAnimationFrame(loop);
      }, 20);
    });
  }

  // diagnostics hook (used by the offline test harness)
  window.__hamsterDebug = function (t) {
    var camEye = cameraAt(t || 0);
    var view = MX.m4lookAt(camEye, CAM_TARGET, [0, 1, 0]);
    var proj = MX.m4perspective(FOV, W / H, NEAR, FAR);
    var vp = MX.m4mul(proj, view);
    function project(p) {
      var x = p[0], y = p[1], z = p[2];
      var cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
      var cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
      var cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      return [cx / cw, cy / cw, cw];
    }
    return JSON.stringify({
      camEye: camEye, target: CAM_TARGET, size: [W, H], vp: Array.from(vp).map(function (v) { return +v.toFixed(5); }),
      nose: project([0, 0.487, 0.83]), rump: project([0, 0.45, -0.7]),
      top: project([0, 0.76, 0.0]), floor: project([0, 0.0, 0.0]),
      eyeR: project([0.125, 0.566, 0.674]), eyeL: project([-0.125, 0.566, 0.674]),
      eyeTopR: project([0.125, 0.602, 0.674]), eyeSideR: project([0.161, 0.566, 0.674]),
      shells: shellCount, verts: hamster ? hamster.vertexCount : 0, groundY: groundY
    });
  };

  boot();
})();
