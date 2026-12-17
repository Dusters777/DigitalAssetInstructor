(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var GLYPHS = 'アイウエオカキクケコサシスセソタチツテト0123456789$₿Ξ';

  /* ---- headline decodes out of the rain on load ---- */
  function decode() {
    var h1 = document.querySelector('.decode');
    if (!h1) return;
    var lines = h1.querySelectorAll('.line');
    var all = [];
    // lay the real letters out first and lock each cell to its final width,
    // so the wider katakana never shove the headline around while scrambling
    lines.forEach(function (line, li) {
      var text = line.getAttribute('data-text');
      line.textContent = '';
      for (var i = 0; i < text.length; i++) {
        var s = document.createElement('span');
        s.className = 'ch';
        s.textContent = text[i];
        line.appendChild(s);
        all.push({ el: s, ch: text[i], settleAt: 250 + li * 260 + i * 70 + Math.random() * 260 });
      }
    });
    all.forEach(function (p) { p.w = p.el.getBoundingClientRect().width; });
    all.forEach(function (p) {
      p.el.style.width = p.w + 'px';
      p.el.classList.add('scrambling');
      p.el.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
    });
    document.documentElement.classList.remove('decode-pending');

    var start = performance.now();
    (function tick(now) {
      var t = now - start, pending = false;
      all.forEach(function (p) {
        if (t >= p.settleAt) {
          if (p.el.classList.contains('scrambling')) {
            p.el.textContent = p.ch;
            p.el.classList.remove('scrambling');
            p.el.style.width = '';
          }
        } else {
          pending = true;
          if (Math.random() < 0.45) p.el.textContent = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
      });
      if (pending) requestAnimationFrame(tick);
    })(start);
  }

  /* ---- panels lean toward the pointer ---- */
  function tilt() {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    document.querySelectorAll('.tilt').forEach(function (el) {
      var max = parseFloat(el.getAttribute('data-tilt')) || 6;
      var frame = 0;
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(function () {
          el.classList.add('is-tilting');
          el.style.setProperty('--ry', ((px - 0.5) * max * 2).toFixed(2) + 'deg');
          el.style.setProperty('--rx', ((0.5 - py) * max * 2).toFixed(2) + 'deg');
          el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
          el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
          var sweep = el.querySelector('.holo-sweep');
          if (sweep) {
            sweep.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
            sweep.style.setProperty('--my', (py * 100).toFixed(1) + '%');
          }
        });
      });
      el.addEventListener('pointerleave', function () {
        cancelAnimationFrame(frame);
        el.classList.remove('is-tilting');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      });
    });
  }

  /* ---- nav turns into a glass bar once the page scrolls ---- */
  var nav = document.querySelector('.nav');
  function onScroll() { if (nav) nav.classList.toggle('is-stuck', window.scrollY > 24); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var root = document.documentElement;
  var opening = root.classList.contains('intro');

  if (!reduceMotion) {
    // measure the headline only once its typeface has arrived, and during the
    // opening wait until the top of the page has zoomed in
    var decoded = false, fontsReady = false, holdForOpening = opening;
    var run = function () {
      if (!decoded && fontsReady && !holdForOpening) { decoded = true; decode(); }
    };
    var fontsDone = function () { fontsReady = true; run(); };
    if (document.fonts && document.fonts.load) {
      document.fonts.load('700 1em "Chakra Petch"').then(fontsDone, fontsDone);
      setTimeout(fontsDone, 900);
    } else {
      fontsDone();
    }

    if (opening) {
      var released = false;
      var endOpening = function () {
        if (released) return;
        released = true;
        holdForOpening = false;
        root.classList.remove('intro');   // the gold appears once this class is gone
        run();
        ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
          window.removeEventListener(ev, endOpening);
        });
      };
      setTimeout(function () { holdForOpening = false; run(); }, 2450);
      setTimeout(endOpening, 3100);
      // a click, key, scroll or tap skips straight to the page
      ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) {
        window.addEventListener(ev, endOpening, { passive: true });
      });
    }
    tilt();
  }
  // never leave the headline hidden
  setTimeout(function () { root.classList.remove('decode-pending'); }, opening ? 3600 : 1200);
})();
