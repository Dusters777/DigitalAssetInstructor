/*
 * Digital Asset Instructor — 3D digital rain
 *
 * Thousands of glyph streams placed through a real 3D volume and rendered
 * with WebGL2 instancing. The camera drifts forward through the rain, leans
 * toward the pointer, and flies deeper as the page scrolls. Glyphs near the
 * lens go soft and bloom (depth of field); distant ones fade into fog.
 *
 * Falls back to a layered 2D canvas when WebGL2 is unavailable, and holds a
 * still frame when the visitor prefers reduced motion.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('matrix-bg');
  if (!canvas) return;

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CHARS = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789ABCDEFZ$₿Ξ';
  var GRID = 10;            // atlas is GRID x GRID cells
  var CELL = 96;            // pixels per atlas cell

  /* ---------- glyph atlas: R = crisp glyph, G = soft glow ---------- */
  function buildAtlas() {
    var size = GRID * CELL;
    var crisp = document.createElement('canvas');
    crisp.width = crisp.height = size;
    var c = crisp.getContext('2d');
    c.fillStyle = '#000';
    c.fillRect(0, 0, size, size);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '600 ' + Math.round(CELL * 0.52) + 'px "MS Gothic", "Hiragino Kaku Gothic Pro", "Noto Sans JP", "Yu Gothic", monospace';
    c.fillStyle = '#fff';
    for (var i = 0; i < CHARS.length && i < GRID * GRID; i++) {
      var cx = (i % GRID) * CELL + CELL / 2;
      var cy = Math.floor(i / GRID) * CELL + CELL / 2;
      c.save();
      c.translate(cx, cy);
      if (i < 46) c.scale(-1, 1);      // mirrored katakana, as in the classic rain
      c.fillText(CHARS[i], 0, 0);
      c.restore();
    }

    var glow = document.createElement('canvas');
    glow.width = glow.height = size;
    var g = glow.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.filter = 'blur(' + Math.round(CELL * 0.09) + 'px)';
    g.drawImage(crisp, 0, 0);
    g.filter = 'none';
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.6;
    g.filter = 'blur(' + Math.round(CELL * 0.03) + 'px)';
    g.drawImage(crisp, 0, 0);

    // pack: R = crisp, G = glow
    var out = document.createElement('canvas');
    out.width = out.height = size;
    var o = out.getContext('2d');
    var a = c.getImageData(0, 0, size, size);
    var b = g.getImageData(0, 0, size, size);
    for (var p = 0; p < a.data.length; p += 4) {
      a.data[p + 1] = b.data[p];
      a.data[p + 2] = 0;
      a.data[p + 3] = 255;
    }
    o.putImageData(a, 0, 0);
    return out;
  }

  /* ---------- tiny matrix helpers ---------- */
  function perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function lookAt(e, t, up) {
    var zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    var l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]),
      -(yx * e[0] + yy * e[1] + yz * e[2]),
      -(zx * e[0] + zy * e[1] + zz * e[2]), 1
    ]);
  }

  /* ---------- shaders ---------- */
  var VS = [
    '#version 300 es',
    'precision highp float;',
    'layout(location=0) in vec2 aCorner;',
    'layout(location=1) in vec4 aStream;', // x (-1..1), base depth, speed (cells/s), phase
    'layout(location=2) in vec4 aGlyph;',  // j (index from head), length, seed, flicker rate
    'uniform mat4 uProj, uView;',
    'uniform float uTime, uTravel, uCamZ, uAspect, uTanHalf;',
    'uniform float uRange, uNear, uFocus, uGrid, uCharCount;',
    'out vec2 vUv; out float vBright; out float vHead; out float vBlur; out float vFade;',
    'float hash(float n){ return fract(sin(n*127.1)*43758.5453); }',
    'void main(){',
    '  float depth = mod(aStream.y + uTravel, uRange);',
    '  float dist = uNear + depth;',
    '  float z = uCamZ - dist;',
    '  float halfW = (uNear + uRange) * uTanHalf * uAspect * 0.95;',
    '  float x = aStream.x * halfW;',
    '  float d0 = uNear + aStream.y;',
    '  float halfH = d0 * uTanHalf * 1.08 + 2.0;',
    '  float cells = floor(2.0 * halfH) + aGlyph.y;',
    '  float headCell = mod(uTime * aStream.z + aStream.w, cells);',
    '  float k = floor(headCell) - aGlyph.x;',
    '  float alive = step(0.0, k) * step(aGlyph.x, aGlyph.y - 1.0);',
    '  float y = halfH - k;',
    '  float t = aGlyph.x / aGlyph.y;',
    '  float frac = fract(headCell);',
    '  vBright = pow(clamp(1.0 - (aGlyph.x + frac) / aGlyph.y, 0.0, 1.0), 1.7);',
    '  vHead = 1.0 - step(0.5, aGlyph.x);',
    '  float tick = aGlyph.x < 0.5 ? floor(uTime * 14.0) : floor(uTime * aGlyph.w + hash(k + aGlyph.z) * 9.0);',
    '  float ch = floor(hash(aGlyph.z * 13.7 + k * 1.31 + tick * 7.17) * uCharCount);',
    '  vec2 cell = vec2(mod(ch, uGrid), floor(ch / uGrid));',
    '  vUv = (cell + aCorner + 0.5) / uGrid;',
    '  vBlur = clamp((uFocus - dist) / (uFocus - uNear), 0.0, 1.0);',
    '  vFade = smoothstep(0.0, 3.0, depth) * (1.0 - smoothstep(uRange * 0.45, uRange, depth));',
    '  float size = 1.05 * (1.0 + vBlur * 0.35);',
    '  vec4 world = vec4(x + aCorner.x * size, y + aCorner.y * size, z, 1.0);',
    '  gl_Position = uProj * uView * world;',
    '  gl_Position *= alive;',
    '}'
  ].join('\n');

  var FS = [
    '#version 300 es',
    'precision mediump float;',
    'uniform sampler2D uAtlas;',
    'in vec2 vUv; in float vBright; in float vHead; in float vBlur; in float vFade;',
    'out vec4 outColor;',
    'void main(){',
    '  vec2 s = texture(uAtlas, vUv).rg;',
    '  float crisp = mix(s.r, s.g * 0.9, vBlur);',
    '  float glow = s.g;',
    '  vec3 tail = vec3(0.03, 0.62, 0.30);',
    '  vec3 mid  = vec3(0.18, 1.00, 0.55);',
    '  vec3 head = vec3(0.86, 1.00, 0.92);',
    '  vec3 col = mix(tail, mid, smoothstep(0.35, 0.95, vBright));',
    '  col = mix(col, head, vHead);',
    '  float a = (crisp * (0.55 + 0.45 * vBright) + glow * (0.35 + 0.9 * vHead)) * vBright * vFade;',
    '  outColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  function startWebGL() {
    var gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (err) {
      if (window.console) console.warn('Rain shader failed, using 2D fallback', err);
      return false;
    }
    gl.useProgram(prog);

    var RANGE = 90, NEAR = 1.2, MAXL = 34, FOV = 55 * Math.PI / 180;
    var area = window.innerWidth * window.innerHeight;
    var STREAMS = Math.round(Math.min(1400, Math.max(450, area / 1100)));
    var N = STREAMS * MAXL;

    var streamData = new Float32Array(N * 4);
    var glyphData = new Float32Array(N * 4);
    for (var s = 0; s < STREAMS; s++) {
      var sx = Math.random() * 2 - 1;
      var depth = Math.pow(Math.random(), 0.8) * RANGE;
      var speed = 6 + Math.random() * 12;
      var phase = Math.random() * 400;
      var len = 8 + Math.floor(Math.random() * (MAXL - 8));
      var seed = Math.random() * 1000;
      var flick = 0.3 + Math.random() * 1.4;
      for (var j = 0; j < MAXL; j++) {
        var i = (s * MAXL + j) * 4;
        streamData[i] = sx; streamData[i + 1] = depth; streamData[i + 2] = speed; streamData[i + 3] = phase;
        glyphData[i] = j; glyphData[i + 1] = len; glyphData[i + 2] = seed; glyphData[i + 3] = flick;
      }
    }

    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    function buffer(data, loc, size, divisor) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(loc, divisor);
    }
    buffer(new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), 0, 2, 0);
    buffer(streamData, 1, 4, 1);
    buffer(glyphData, 2, 4, 1);

    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buildAtlas());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    var U = {};
    ['uProj', 'uView', 'uTime', 'uTravel', 'uCamZ', 'uAspect', 'uTanHalf', 'uRange', 'uNear', 'uFocus', 'uGrid', 'uCharCount', 'uAtlas']
      .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform1f(U.uRange, RANGE);
    gl.uniform1f(U.uNear, NEAR);
    gl.uniform1f(U.uFocus, 9.0);
    gl.uniform1f(U.uGrid, GRID);
    gl.uniform1f(U.uCharCount, Math.min(CHARS.length, GRID * GRID));
    gl.uniform1f(U.uTanHalf, Math.tan(FOV / 2));
    gl.uniform1i(U.uAtlas, 0);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);   // additive light

    var aspect = 1, proj;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      aspect = canvas.width / canvas.height;
      proj = perspective(FOV, aspect, 0.1, 200);
      gl.uniformMatrix4fv(U.uProj, false, proj);
      gl.uniform1f(U.uAspect, aspect);
    }
    resize();
    window.addEventListener('resize', resize);

    var pointer = { x: 0, y: 0 }, lean = { x: 0, y: 0 };
    window.addEventListener('pointermove', function (e) {
      pointer.x = e.clientX / window.innerWidth * 2 - 1;
      pointer.y = e.clientY / window.innerHeight * 2 - 1;
    }, { passive: true });

    var openingShot = document.documentElement.classList.contains('intro');
    var scrollTravel = 0, drift = 0, last = performance.now(), start = last;
    function frame(now) {
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      var t = (now - start) / 1000 + 40;

      // intro: the camera eases in from deep inside the rain during the first seconds.
      // With the page's opening shot it rushes forward through the code instead,
      // slowing down as the top of the page zooms in.
      var introPush;
      if (openingShot) {
        var ip = Math.min(1, (now - start) / 3200);
        introPush = -(1 - Math.pow(1 - ip, 3)) * 44;
      } else {
        var intro = Math.min(1, (now - start) / 2600);
        introPush = (1 - Math.pow(1 - intro, 3)) * 14;
      }

      drift += dt * 0.6;
      var targetScroll = window.scrollY * 0.018;
      scrollTravel += (targetScroll - scrollTravel) * Math.min(1, dt * 4);
      lean.x += (pointer.x - lean.x) * Math.min(1, dt * 2.2);
      lean.y += (pointer.y - lean.y) * Math.min(1, dt * 2.2);

      var eye = [lean.x * 2.4, -lean.y * 1.4, 0];
      var target = [lean.x * -3, -lean.y * -1.6, -40];
      gl.uniformMatrix4fv(U.uView, false, lookAt(eye, target, [Math.sin(lean.x * 0.08), 1, 0]));
      gl.uniform1f(U.uCamZ, 0);
      gl.uniform1f(U.uTravel, drift + scrollTravel + introPush);
      gl.uniform1f(U.uTime, t);

      gl.clearColor(0.0, 0.012, 0.006, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);

      if (!reduceMotion) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    if (reduceMotion) {
      window.addEventListener('resize', function () { requestAnimationFrame(frame); });
    }
    document.documentElement.classList.add('rain-3d');
    return true;
  }

  /* ---------- 2D fallback: three parallax layers of classic rain ---------- */
  function start2D() {
    var ctx = canvas.getContext('2d');
    var layers = [
      { size: 10, alpha: 0.35, speed: 0.5 },
      { size: 14, alpha: 0.6, speed: 0.8 },
      { size: 22, alpha: 1.0, speed: 1.2 }
    ];
    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      layers.forEach(function (l) {
        l.drops = [];
        for (var i = 0; i < canvas.width / l.size; i++) l.drops[i] = Math.random() * -80;
      });
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    resize();
    window.addEventListener('resize', resize);
    function draw() {
      ctx.fillStyle = 'rgba(0, 3, 2, 0.08)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      layers.forEach(function (l) {
        ctx.font = l.size + 'px monospace';
        for (var i = 0; i < l.drops.length; i++) {
          var ch = CHARS[Math.floor(Math.random() * CHARS.length)];
          ctx.fillStyle = 'rgba(60, 255, 140,' + l.alpha + ')';
          ctx.fillText(ch, i * l.size, l.drops[i] * l.size);
          if (l.drops[i] * l.size > canvas.height && Math.random() > 0.975) l.drops[i] = 0;
          l.drops[i] += l.speed;
        }
      });
    }
    if (reduceMotion) { for (var f = 0; f < 120; f++) draw(); return; }
    setInterval(draw, 40);
  }

  function boot() {
    var ok = false;
    try { ok = startWebGL(); } catch (e) { ok = false; }
    if (!ok) start2D();
  }

  // let web fonts settle so the atlas uses the best available Japanese face
  if (document.fonts && document.fonts.ready) {
    var started = false;
    var go = function () { if (!started) { started = true; boot(); } };
    document.fonts.ready.then(go);
    setTimeout(go, 600);
  } else {
    boot();
  }
})();
