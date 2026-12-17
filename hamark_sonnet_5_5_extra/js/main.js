// WebGL2 setup and the frame loop.
(function () {
  const canvas = document.getElementById('view');
  const status = document.getElementById('status');
  const fail = (msg) => {
    status.textContent = msg;
    status.hidden = false;
  };
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
    fail('This scene needs WebGL 2 with floating-point render targets.');
    return;
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail('The graphics context was lost. Reload the page.');
  });

  const KEY_DIR = V.norm([-0.46, 0.74, 0.5]);
  const STRANDS = 340000;
  const cam = { yaw: 0.56, pitch: 0.15, dist: 7.35, fov: (24 * Math.PI) / 180, target: [0, 1.17, 0.05] };
  const near = 0.5, far = 60;

  function program(vs, fs, defines = '') {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, GLSL_HEAD + defines + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  function buffer(data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  }

  // layout: [size, ...] tightly packed floats at locations 0..n
  function vao(vbo, layout, divisor = 0, ibo = null, base = 0) {
    const a = gl.createVertexArray();
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = layout.reduce((s, n) => s + n, 0) * 4;
    let offset = base;
    layout.forEach((size, loc) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(loc, divisor);
      offset += size * 4;
    });
    if (ibo) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bindVertexArray(null);
    return a;
  }

  function texture(w, h, internal, filter) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function init() {
    const prog = {
      skin: program(SKIN_VS, SKIN_FS),
      skinDepth: program(SKIN_VS, DEPTH_FS),
      fur: program(FUR_VS, FUR_FS),
      furDepth: program(FUR_VS, DEPTH_FS, '#define SHADOW_PASS\n'),
      eye: program(EYE_VS, EYE_FS),
      eyeDepth: program(EYE_VS, DEPTH_FS),
      whisker: program(WHISKER_VS, FUR_FS),
      back: program(BACK_VS, BACK_FS),
      ground: program(GROUND_VS, GROUND_FS),
      post: program(BACK_VS, POST_FS),
    };

    const t0 = performance.now();
    const meshes = buildBody();
    const skin = packMeshes(meshes);
    const fur = growFur(meshes, STRANDS);
    const eyes = eyeMesh();
    const whiskers = makeWhiskers();
    console.log(`hamster built in ${Math.round(performance.now() - t0)} ms: ${skin.data.length / VERT_FLOATS} vertices, ${fur.count} hairs`);

    const skinVao = vao(buffer(skin.data), [3, 3, 3, 3, 4, 4], 0, buffer(skin.index, gl.ELEMENT_ARRAY_BUFFER));
    const furBuffer = buffer(fur.data);
    const furVao = vao(furBuffer, [3, 3, 3, 3, 4, 4, 3], 1);
    const lidVao = vao(furBuffer, [3, 3, 3, 3, 4, 4, 3], 1, null, fur.count * STRAND_FLOATS * 4);
    const eyeVao = vao(buffer(eyes.data), [3, 3, 3], 0, buffer(eyes.index, gl.ELEMENT_ARRAY_BUFFER));

    const whiskerData = new Float32Array(whiskers.length * WHISKER_POINTS * 2 * WHISKER_FLOATS);
    const whiskerIndex = [];
    for (let w = 0; w < whiskers.length; w++) {
      for (let i = 0; i < WHISKER_POINTS - 1; i++) {
        const a = w * WHISKER_POINTS * 2 + i * 2;
        whiskerIndex.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
    const whiskerVbo = buffer(whiskerData.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    const whiskerVao = vao(whiskerVbo, [3, 2], 0, buffer(new Uint16Array(whiskerIndex), gl.ELEMENT_ARRAY_BUFFER));
    const empty = gl.createVertexArray();

    // shadow map
    const SHADOW = 2048;
    const shadowTex = texture(SHADOW, SHADOW, gl.DEPTH_COMPONENT24, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    const shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const centre = [0, 1.05, -0.05];
    const lightView = M4.lookAt(V.add(centre, V.scale(KEY_DIR, 6)), centre, [0, 1, 0]);
    const shadowMat = M4.mul(M4.ortho(2.2, 2, 11), lightView);

    let targets = null;
    let renderScale = 1;
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * renderScale;
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (targets && targets.w === w && targets.h === h) return;
      if (targets) targets.dispose();
      canvas.width = w;
      canvas.height = h;
      const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
      const msaa = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaa);
      const rbs = [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([fmt, at]) => {
        const rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb);
        return rb;
      });
      const color = texture(w, h, gl.RGBA16F, gl.LINEAR);
      const depth = texture(w, h, gl.DEPTH_COMPONENT24, gl.NEAREST);
      const resolve = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, resolve);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
      targets = {
        w, h, msaa, resolve, color, depth,
        dispose() {
          rbs.forEach((r) => gl.deleteRenderbuffer(r));
          gl.deleteTexture(color);
          gl.deleteTexture(depth);
          gl.deleteFramebuffer(msaa);
          gl.deleteFramebuffer(resolve);
        },
      };
    }

    const behaviour = makeBehaviour();
    let strandFraction = 1;

    function setCommon(pr, pose, viewProj, camPos, pixel) {
      gl.useProgram(pr.p);
      const u = pr.u;
      if (u.uViewProj) gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
      if (u.uBones) gl.uniformMatrix4fv(u.uBones, false, pose.bones);
      if (u.uBreath) gl.uniform1f(u.uBreath, pose.breath);
      if (u.uBlink) gl.uniform1f(u.uBlink, pose.blink);
      if (u.uCamPos) gl.uniform3fv(u.uCamPos, camPos);
      if (u.uKeyDir) gl.uniform3fv(u.uKeyDir, KEY_DIR);
      if (u.uShadowMat) gl.uniformMatrix4fv(u.uShadowMat, false, shadowMat);
      if (u.uShadow) gl.uniform1i(u.uShadow, 0);
      if (u.uPixel) gl.uniform1f(u.uPixel, pixel);
      if (u.uTime) gl.uniform1f(u.uTime, pose.time);
      if (u.uRes) gl.uniform2f(u.uRes, targets.w, targets.h);
    }

    function render(dt) {
      resize();
      const pose = behaviour.update(dt);
      const { w, h } = targets;
      const aspect = w / h;
      const dist = cam.dist * Math.max(1, 0.92 / aspect);
      const cp = Math.cos(cam.pitch);
      const camPos = V.add(cam.target, [Math.sin(cam.yaw) * cp * dist, Math.sin(cam.pitch) * dist, Math.cos(cam.yaw) * cp * dist]);
      const viewProj = M4.mul(M4.perspective(cam.fov, aspect, near, far), M4.lookAt(camPos, cam.target, [0, 1, 0]));
      const pixel = (2 * Math.tan(cam.fov / 2)) / h;
      const hairs = Math.floor(fur.count * strandFraction);
      const widen = 1 / Math.sqrt(strandFraction);

      // 1. shadow map (the sampler must not point at the texture being written)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const sun = V.add(centre, V.scale(KEY_DIR, 40));
      setCommon(prog.skinDepth, pose, shadowMat, sun, 0);
      gl.bindVertexArray(skinVao);
      gl.drawElements(gl.TRIANGLES, skin.index.length, gl.UNSIGNED_INT, 0);
      setCommon(prog.eyeDepth, pose, shadowMat, sun, 0);
      gl.bindVertexArray(eyeVao);
      gl.drawElements(gl.TRIANGLES, eyes.index.length, gl.UNSIGNED_INT, 0);
      setCommon(prog.furDepth, pose, shadowMat, sun, 0);
      gl.uniform1f(prog.furDepth.u.uWidth, 2.2);
      gl.bindVertexArray(furVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (FUR_SEGMENTS + 1) * 2, Math.floor(hairs / 7));

      // 2. scene
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.msaa);
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.depthMask(false);
      setCommon(prog.back, pose, viewProj, camPos, pixel);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);

      setCommon(prog.ground, pose, viewProj, camPos, pixel);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      setCommon(prog.skin, pose, viewProj, camPos, pixel);
      gl.bindVertexArray(skinVao);
      gl.drawElements(gl.TRIANGLES, skin.index.length, gl.UNSIGNED_INT, 0);

      setCommon(prog.eye, pose, viewProj, camPos, pixel);
      gl.bindVertexArray(eyeVao);
      gl.drawElements(gl.TRIANGLES, eyes.index.length, gl.UNSIGNED_INT, 0);

      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      setCommon(prog.fur, pose, viewProj, camPos, pixel);
      gl.uniform1f(prog.fur.u.uWidth, widen);
      gl.bindVertexArray(furVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (FUR_SEGMENTS + 1) * 2, hairs);
      if (pose.blink > 0.05) {
        gl.uniform1f(prog.fur.u.uWidth, 1);
        gl.bindVertexArray(lidVao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (FUR_SEGMENTS + 1) * 2, fur.lidCount);
      }

      const verts = writeWhiskers(whiskers, pose, camPos, pixel, whiskerData);
      gl.bindBuffer(gl.ARRAY_BUFFER, whiskerVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, whiskerData);
      setCommon(prog.whisker, pose, viewProj, camPos, pixel);
      gl.bindVertexArray(whiskerVao);
      gl.drawElements(gl.TRIANGLES, verts ? whiskerIndex.length : 0, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

      // 3. resolve, depth of field, tone map
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.msaa);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.resolve);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      setCommon(prog.post, pose, viewProj, camPos, pixel);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, targets.color);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, targets.depth);
      const u = prog.post.u;
      gl.uniform1i(u.uColor, 1);
      gl.uniform1i(u.uDepth, 2);
      gl.uniform2f(u.uTexel, 1 / w, 1 / h);
      // focus on the near eye
      gl.uniform1f(u.uFocus, V.len(V.sub(camPos, [0.36, 1.82, 0.52])));
      gl.uniform1f(u.uNear, near);
      gl.uniform1f(u.uFar, far);
      gl.uniform1f(u.uMaxBlur, h * 0.014);
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // leave no render target bound to a sampler for the next frame
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    // Drop hair count first, then resolution, if the GPU cannot keep up.
    // shortcut: quality never climbs back after a slow spell; reload restores it.
    let last = performance.now(), acc = 0, frames = 0, settle = 0;
    function frame(now) {
      const raw = (now - last) / 1000;
      last = now;
      render(clamp(raw, 0, 0.05));
      if (raw < 0.9 && ++settle > 20) {
        acc += raw;
        frames++;
        if (acc > 1.5) {
          const ms = (acc / frames) * 1000;
          if (ms > 26) {
            if (strandFraction > 0.4) strandFraction = Math.max(0.4, strandFraction * 0.8);
            else renderScale = Math.max(0.55, renderScale * 0.85);
          }
          api.stats = { ms: Math.round(ms * 10) / 10, strandFraction, renderScale };
          acc = 0;
          frames = 0;
        }
      }
      if (!api.paused) requestAnimationFrame(frame);
    }

    // Handle for inspecting the scene from the developer console.
    const api = {
      cam, behaviour, stats: null, paused: false,
      step(seconds) {
        for (let t = 0; t < seconds; t += 1 / 30) behaviour.update(1 / 30);
        render(1 / 30);
      },
      resume() {
        api.paused = false;
        last = performance.now();
        requestAnimationFrame(frame);
      },
    };
    window.hamster = api;
    status.hidden = true;
    requestAnimationFrame(frame);
  }

  // Let the loading message paint before the (synchronous) build.
  setTimeout(() => {
    try {
      init();
    } catch (err) {
      console.error(err);
      fail('Could not start the scene: ' + err.message);
    }
  }, 40);
})();
