(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nav = document.querySelector('.nav');
  var title = document.querySelector('.hero-title');

  requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.add('loaded'); }); });

  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var y = window.scrollY;
      nav.classList.toggle('scrolled', y > 24);
      if (!reduce && title) {
        // the headline condenses as you leave the hero
        var p = Math.min(1, y / (window.innerHeight * 0.8));
        title.style.setProperty('--wdth', (100 - p * 25).toFixed(1));
      }
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // covers lean toward the pointer, like a print held to the light
  if (!reduce && window.matchMedia('(hover: hover)').matches) {
    [].forEach.call(document.querySelectorAll('.cover'), function (el) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty('--ry', (x * 14).toFixed(2) + 'deg');
        el.style.setProperty('--rx', (-y * 14).toFixed(2) + 'deg');
      });
      el.addEventListener('pointerleave', function () {
        el.style.setProperty('--ry', '0deg'); el.style.setProperty('--rx', '0deg');
      });
    });
  }
})();
