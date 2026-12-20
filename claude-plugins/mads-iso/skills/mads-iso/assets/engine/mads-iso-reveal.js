/*!
 * mads-iso RevealJS bridge: step a mads-iso animation with the slide deck's own keys.
 *
 * For every <iframe data-iso-sync> on a slide, it adds (steps - 1) invisible fragments to that
 * slide, so → / space advance the animation one step at a time, then move on to the next slide.
 * Steps come from data-iso-steps="N" or, failing that, from the animation itself once it loads.
 *
 * Quarto:   format: revealjs: include-after-body: mads-iso-reveal.html   (a <script> wrapping this file)
 */
(function () {
  'use strict';
  function frames(slide) { return slide ? [...slide.querySelectorAll('iframe[data-iso-sync]')] : []; }
  function ensureFragments(slide, iframe, n) {
    if (!n || iframe.dataset.isoFrags) return;
    iframe.dataset.isoFrags = n;
    for (let k = 1; k < n; k++) {
      const s = document.createElement('span');
      s.className = 'fragment mads-iso-frag';
      s.style.display = 'none';
      s.dataset.isoFor = iframe.dataset.isoId || '';
      slide.appendChild(s);
    }
    if (window.Reveal && Reveal.syncFragments) Reveal.syncFragments(slide);
  }
  function desired(slide) { return slide.querySelectorAll('.mads-iso-frag.visible').length + 1; }
  function send(iframe, step) {
    try { iframe.contentWindow.postMessage({ madsIso: 'goto', step }, '*'); } catch (e) { /* not loaded */ }
  }
  function sync() {
    const slide = Reveal.getCurrentSlide();
    frames(slide).forEach((f) => send(f, desired(slide)));
  }
  function setup() {
    document.querySelectorAll('.reveal .slides section').forEach((slide) => {
      frames(slide).forEach((f) => ensureFragments(slide, f, parseInt(f.dataset.isoSteps || '0', 10)));
    });
    Reveal.on('fragmentshown', sync);
    Reveal.on('fragmenthidden', sync);
    Reveal.on('slidechanged', sync);
    // a lazily loaded animation announces itself: give it its step (and its fragments, if unknown)
    window.addEventListener('message', (ev) => {
      const m = ev.data;
      if (!m || m.madsIso !== 'ready') return;
      const f = [...document.querySelectorAll('iframe[data-iso-sync]')].find((x) => x.contentWindow === ev.source);
      if (!f) return;
      const slide = f.closest('section');
      ensureFragments(slide, f, m.count);
      send(f, slide === Reveal.getCurrentSlide() ? desired(slide) : 1);
    });
    sync();
  }
  if (window.Reveal && Reveal.isReady && Reveal.isReady()) setup();
  else if (window.Reveal) Reveal.on('ready', setup);
  else window.addEventListener('load', () => window.Reveal && (Reveal.isReady() ? setup() : Reveal.on('ready', setup)));
})();
