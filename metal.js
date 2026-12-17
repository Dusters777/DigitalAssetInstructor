/* Liquid gold: a ray-marched metal form that follows the page.
   It lives on one fixed canvas above the digital rain and flies between the
   [data-stage] anchors, changing shape for each course. Its studio lighting
   includes streaks of green rain, so the gold reflects the Matrix around it.
   WebGL2; falls back to a CSS gold disc. */
(function () {
  'use strict';
  var canvas = document.getElementById('metal');
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var gl = canvas && canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true });
  if (!gl) { root.classList.add('no-metal'); return; }

  var VS = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var FS = [
    '#version 300 es',
    'precision highp float;',
    'out vec4 o;',
    'uniform vec2 uRes,uCenter,uMouse,uRot;',
    'uniform float uR,uTime,uShape,uSplash,uWobble;',
    'float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}',
    'float sq(float x){return x*x;}',
    'mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}',
    'float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}',
    'float sdRCyl(vec3 p,float r,float h,float rr){vec2 d=vec2(length(p.xz)-r+rr,abs(p.y)-h+rr);return min(max(d.x,d.y),0.)+length(max(d,0.))-rr;}',
    'float sdRBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}',
    'float sdTorus(vec3 p,vec2 t){vec2 q=vec2(length(p.xz)-t.x,p.y);return length(q)-t.y;}',
    // 0 and 6: liquid blob, with a droplet pulled toward the pointer (view space)
    'float blob(vec3 p,vec3 pv){float t=uTime*.55;',
    ' float d=length(p)-.64;',
    ' d=smin(d,length(p-vec3(.55*sin(t),.36*cos(t*1.3),.3*sin(t*.7)))-.38,.42);',
    ' d=smin(d,length(p-vec3(-.52*cos(t*.8),-.4*sin(t*1.1),.25*cos(t)))-.34,.42);',
    ' d=smin(d,length(p-vec3(.22*sin(t*1.7),.58*sin(t*.9+1.),-.3*cos(t*1.2)))-.27,.38);',
    ' vec3 m=vec3(uMouse,.25);',
    ' d=smin(d,length(pv-m)-.2,.5);',
    ' return d;}',
    // 1: a stack of coins (compound growth)
    'float coins(vec3 p){float d=1e9;',
    ' for(int i=0;i<5;i++){float fi=float(i);',
    '  vec3 q=p-vec3(.06*sin(fi*2.3),fi*.19-.38,.06*cos(fi*1.7));',
    '  float c=sdRCyl(q,.7,.07,.028);',
    '  d=min(d,c);}',
    ' return d;}',
    // 2: a gold bar
    'float ingot(vec3 p){float k=1.-.28*clamp(p.y/.28*.5+.5,0.,1.);vec3 q=p;q.xz/=k;',
    ' float d=sdRBox(q,vec3(1.,.28,.44),.06)*k*.9;',
    ' return d;}',
    // 3: a crystal (crypto)
    'float crystal(vec3 p){vec3 q=abs(p);q.y*=.86;',
    ' float d=(q.x+q.y+q.z-.9)*.57735;',
    ' d=max(d,(max(q.x,q.z)-.58));',
    ' return d-.012;}',
    // 4: a rising bar chart (tracker)
    'float bars(vec3 p){float d=sdRBox(p-vec3(0.,-.62,0.),vec3(.8,.045,.34),.03);',
    ' d=min(d,sdRBox(p-vec3(-.56,-.34,0.),vec3(.17,.24,.17),.05));',
    ' d=min(d,sdRBox(p-vec3(0.,-.12,0.),vec3(.17,.46,.17),.05));',
    ' d=min(d,sdRBox(p-vec3(.56,.13,0.),vec3(.17,.71,.17),.05));',
    ' return d;}',
    // 5: two linked rings (the bundle)
    'float rings(vec3 p){float a=sdTorus((p-vec3(-.3,0.,0.)).xzy,vec2(.56,.13));',
    ' float b=sdTorus(p-vec3(.3,0.,0.),vec2(.56,.13));',
    ' return min(a,b);}',
    'float shapeD(int i,vec3 p,vec3 pv){',
    ' if(i==1)return coins(p);',
    ' if(i==2)return ingot(p);',
    ' if(i==3)return crystal(p);',
    ' if(i==4)return bars(p);',
    ' if(i==5)return rings(p);',
    ' return blob(p,pv);}',
    'float map(vec3 pv){',
    ' vec3 p=pv;p.yz*=rot(uRot.y);p.xz*=rot(uRot.x);',
    ' float s=clamp(uShape,0.,6.);float fl=floor(s);int i=int(fl);float f=s-fl;f=f*f*(3.-2.*f);',
    ' float d=shapeD(i,p,pv);',
    ' if(f>.002&&i<6){d=mix(d,shapeD(i+1,p,pv),f);}',
    ' float w=f*(1.-f)*.5+uSplash*.09+uWobble*.05;',
    ' if(w>.001)d+=w*sin(pv.x*6.+uTime*3.1)*sin(pv.y*5.-uTime*2.7)*sin(pv.z*6.+uTime*2.2);',
    ' return d;}',
    'vec3 nrm(vec3 p){vec2 e=vec2(.0015,-.0015);',
    ' return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}',
    // studio environment: dark cyclorama, big top softbox, two strip lights, warm floor bounce
    'vec3 env(vec3 d){float y=d.y;float az=atan(d.x,-d.z);',
    ' vec3 c=mix(vec3(.012,.02,.016),vec3(.11,.14,.12),ss(-.1,.95,y));',
    ' c+=vec3(.36,.3,.22)*ss(-.12,-.75,y);',
    ' c+=vec3(1.8,1.75,1.7)*exp(-sq((y+.02)/.035))*ss(.95,.2,abs(d.z));',
    ' c+=vec3(.7)*exp(-sq((y-.42)/.02))*ss(.3,.6,abs(d.x));',
    ' c+=vec3(5.)*ss(.72,.8,y)*ss(.62,.45,abs(d.x));',
    ' c+=vec3(2.6,2.7,2.9)*ss(.13,.05,abs(az-1.95))*ss(.75,.45,abs(y-.05));',
    ' c+=vec3(2.6,2.1,1.5)*ss(.16,.07,abs(az+1.7))*ss(.7,.4,abs(y-.1));',
    ' c+=vec3(.9)*ss(.55,.95,d.z)*ss(.3,-.2,abs(d.x+.35))*ss(-.1,.4,y);',
    ' c+=vec3(1.6,1.5,1.4)*ss(.07,.02,abs(az))*ss(.4,.15,abs(y-.25));',
    ' float k=az*9.;float cl=floor(k);float fx=fract(k)-.5;',
    ' float hh=fract(sin(cl*91.7)*43758.5);',
    ' float st=fract(y*1.1+uTime*(.22+.3*hh)+hh*7.);',
    ' float rn=ss(.2,.02,abs(fx))*sq(st*st*st)*ss(.95,.15,abs(y));',
    ' c+=vec3(.22,1.,.5)*rn*1.8;',
    ' return c;}',
    'vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}',
    'void main(){',
    ' vec2 uv=(gl_FragCoord.xy-uCenter)/uR;',
    ' vec3 ro=vec3(0.,0.,5.);vec3 rd=normalize(vec3(uv,0.)-ro);',
    ' float sh=exp(-sq(uv.x/.95)*2.4-sq((uv.y+1.18)/.11))*.42;',
    ' float ga=exp(-sq(uv.x/1.25)*1.6-sq((uv.y+1.2)/.22))*.16;',
    ' vec4 outc=vec4(vec3(1.,.74,.34)*ga,ga+sh*(1.-ga));',
    ' float b=dot(ro,rd);float c=dot(ro,ro)-2.25;float h=b*b-c;',
    ' if(h<0.){o=outc;return;}',
    ' h=sqrt(h);float t=-b-h;float tf=-b+h;bool hit=false;',
    ' float px=1.6/uR;float md=1e9;float mt=t;',
    ' for(int k=0;k<110;k++){vec3 p=ro+rd*t;float d=map(p);',
    '  if(d<md){md=d;mt=t;}',
    '  if(d<.0008){hit=true;break;}',
    '  t+=d*.72;if(t>tf)break;}',
    ' float cov=1.;',
    ' if(!hit){if(md>px){o=outc;return;}cov=1.-md/px;t=mt;}',
    ' vec3 p=ro+rd*t;vec3 n=nrm(p);vec3 v=-rd;vec3 r=reflect(rd,n);',
    ' float ndv=clamp(dot(n,v),0.,1.);',
    ' vec3 F0=vec3(1.,.72,.29);',
    ' vec3 F=F0+(1.-F0)*pow(1.-ndv,5.);',
    ' float ao=0.;float sc=1.;',
    ' for(int k=1;k<5;k++){float hh=.04*float(k);ao+=(hh-map(p+n*hh))*sc;sc*=.6;}',
    ' ao=clamp(1.-3.*ao,0.,1.);',
    ' vec3 col=env(r)*F*mix(.35,1.,ao);',
    ' vec3 L=normalize(vec3(-.45,.85,.55));',
    ' col+=F*pow(max(dot(r,L),0.),220.)*8.;',
    ' col+=vec3(.05,.035,.012)*ao;',
    ' col=aces(col*1.05);col=pow(col,vec3(1./2.2));',
    ' o=vec4(col,1.)*cov+outc*(1.-cov);}'
  ].join('\n');

  function sh(type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  var vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) { root.classList.add('no-metal'); return; }
  var prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { root.classList.add('no-metal'); return; }
  gl.useProgram(prog);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var U = {};
  ['uRes', 'uCenter', 'uMouse', 'uRot', 'uR', 'uTime', 'uShape', 'uSplash', 'uWobble'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
  gl.clearColor(0, 0, 0, 0);

  // ---- sizing, with an adaptive resolution scale ----
  var small = window.matchMedia('(max-width: 900px)').matches;
  var quality = small ? 0.7 : 0.92;
  var scale = 1, W = 0, H = 0;
  function resize() {
    scale = Math.min(window.devicePixelRatio || 1, 2) * quality;
    W = Math.max(1, Math.round(window.innerWidth * scale));
    H = Math.max(1, Math.round(window.innerHeight * scale));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H);
  }
  resize();
  window.addEventListener('resize', resize);

  // ---- anchors: which [data-stage] element the metal should sit in ----
  var stages = [].slice.call(document.querySelectorAll('[data-stage]'));
  var courses = [].slice.call(document.querySelectorAll('.course-slot'));
  var caption = document.getElementById('stage-name');
  var lastCaption = '';
  function coursesShape() {
    var mid = window.innerHeight * 0.5;
    for (var i = 0; i < courses.length; i++) {
      var r = courses[i].getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) {
        var f = (mid - r.top) / r.height;
        var base = +courses[i].dataset.shape;
        var next = i < courses.length - 1 ? 1 : 0;
        setCaption(f > 0.85 && next ? courses[i + 1].dataset.name : courses[i].dataset.name);
        return base + next * smooth(0.72, 1, f);
      }
    }
    if (courses.length && courses[0].getBoundingClientRect().top > mid) { setCaption(courses[0].dataset.name); return 1; }
    return 5;
  }
  function setCaption(name) {
    if (!caption || name === lastCaption) return;
    lastCaption = name;
    var wrap = caption.parentNode;
    wrap.classList.add('swap');
    setTimeout(function () { caption.textContent = name; wrap.classList.remove('swap'); }, 200);
  }
  function smooth(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

  var target = { x: W * 0.7, y: H * 0.5, r: 100, s: 0 };
  function pickTarget() {
    var vh = window.innerHeight, best = null, bestD = 1e9, bestRect = null;
    for (var i = 0; i < stages.length; i++) {
      var el = stages[i];
      if (!el.offsetWidth) continue;
      var r = el.getBoundingClientRect();
      var d = Math.abs(r.top + r.height / 2 - vh / 2);
      if (d < bestD) { bestD = d; best = el; bestRect = r; }
    }
    if (!best) return;
    target.x = (bestRect.left + bestRect.width / 2) * scale;
    target.y = (vh - (bestRect.top + bestRect.height / 2)) * scale;
    target.r = bestRect.width / 2 / 1.25 * scale;
    var s = best.dataset.stage;
    target.s = s === 'courses' ? coursesShape() : +s;
    if (typeof window.__metalShape === 'number') target.s = window.__metalShape;
  }

  // ---- pointer ----
  var ptr = { x: -1e4, y: -1e4, has: false };
  window.addEventListener('pointermove', function (e) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.has = true; }, { passive: true });
  document.addEventListener('pointerleave', function () { ptr.has = false; });
  var splash = reduce ? 0 : 1;
  window.addEventListener('pointerdown', function (e) {
    if (reduce) return;
    var dx = e.clientX * scale - cur.x, dy = (window.innerHeight - e.clientY) * scale - cur.y;
    if (Math.sqrt(dx * dx + dy * dy) < cur.r * 1.5) splash = 1;
  }, { passive: true });

  // ---- animation state (springs) ----
  pickTarget();
  var cur = { x: target.x, y: target.y, r: 0, s: target.s }, vel = { x: 0, y: 0 };
  var mouse = { x: 0, y: 0 }, intro = reduce ? 1 : 0;
  var t0 = performance.now(), last = t0, slow = 0, frames = 0;

  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    pickTarget();
    if (reduce) {
      cur.x = target.x; cur.y = target.y; cur.r = target.r; cur.s = Math.round(target.s);
    } else {
      // spring the position so the metal visibly travels between anchors
      var k = 70, damp = 2 * Math.sqrt(k) * 0.82;
      vel.x += ((target.x - cur.x) * k - vel.x * damp) * dt;
      vel.y += ((target.y - cur.y) * k - vel.y * damp) * dt;
      cur.x += vel.x * dt; cur.y += vel.y * dt;
      if (root.classList.contains('intro')) { intro = 0; splash = 1; }
      else intro = Math.min(1, intro + dt * 0.7);
      var e = 1 - Math.pow(1 - intro, 3);
      var over = 1 + Math.sin(intro * Math.PI) * 0.08;
      cur.r += (target.r * e * over - cur.r) * Math.min(1, dt * 9);
      cur.s += (target.s - cur.s) * Math.min(1, dt * 4.5);
      splash *= Math.pow(0.25, dt);
    }
    var speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y) / Math.max(1, cur.r);
    var mx = 0, my = 0;
    if (ptr.has && cur.r > 1) {
      mx = (ptr.x * scale - cur.x) / cur.r; my = ((window.innerHeight - ptr.y) * scale - cur.y) / cur.r;
      var l = Math.sqrt(mx * mx + my * my), lim = 1.05;
      if (l > lim) { mx *= lim / l; my *= lim / l; }
      if (l > 3.2) { mx = 0; my = 0; }
    }
    mouse.x += (mx - mouse.x) * Math.min(1, dt * 6);
    mouse.y += (my - mouse.y) * Math.min(1, dt * 6);
    var time = reduce ? 2.0 : (now - t0) / 1000;

    gl.clear(gl.COLOR_BUFFER_BIT);
    if (cur.r > 1 && cur.y > -cur.r * 2.2 && cur.y < H + cur.r * 2.2) {
      gl.uniform2f(U.uRes, W, H);
      gl.uniform2f(U.uCenter, cur.x, cur.y);
      gl.uniform1f(U.uR, cur.r);
      gl.uniform1f(U.uTime, time);
      gl.uniform1f(U.uShape, cur.s);
      gl.uniform2f(U.uMouse, mouse.x, mouse.y);
      gl.uniform2f(U.uRot, time * 0.35 + mouse.x * 0.6, 0.38 - mouse.y * 0.3);
      gl.uniform1f(U.uSplash, splash);
      gl.uniform1f(U.uWobble, Math.min(1, speed * 0.25));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // drop resolution once if the device is struggling
    frames++;
    if (dt > 0.03) slow++;
    if (frames === 90 && slow > 45 && quality > 0.45) { quality *= 0.7; resize(); }

    if (!reduce) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  if (reduce) {
    var redraw = function () { requestAnimationFrame(frame); };
    window.addEventListener('scroll', redraw, { passive: true });
    window.addEventListener('resize', redraw);
  }
})();
