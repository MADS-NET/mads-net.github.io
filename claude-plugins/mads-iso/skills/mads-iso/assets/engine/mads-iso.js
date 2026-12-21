/*!
 * mads-iso — a small isometric SVG engine for step-by-step MADS animations.
 * No dependencies. One lesson per page; the page is meant to be embedded as an
 * <iframe> in Quarto HTML pages and RevealJS slides.
 *
 *   MadsIso.lesson({ title, summary, base:{entities,links}, steps:[...] })
 *
 * See references/scene-format.md in the mads-iso skill for the full schema.
 * Licence: same as the MADS documentation (BY-NC-SA 4.0).
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------- geometry
  const COS = Math.cos(Math.PI / 6);
  const K = 26; // pixels per world unit
  const P = (x, y, z = 0) => [(x - y) * COS * K, (x + y) * 0.5 * K - z * K];
  const r2 = (n) => Math.round(n * 100) / 100;
  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const poly = (pts) => 'M' + pts.map((p) => r2(p[0]) + ' ' + r2(p[1])).join('L') + 'Z';
  const line = (pts) => 'M' + pts.map((p) => r2(p[0]) + ' ' + r2(p[1])).join('L');

  // ------------------------------------------------------------------ colour
  const PALETTE = {
    broker: '#DA6A15', source: '#3D7DD6', filter: '#2E9C78', sink: '#8B5CC9',
    neutral: '#D9D0C6', paper: '#FFFFFF', db: '#4E9A3F', danger: '#E8336E',
    warn: '#E3A323', ice: '#9DB6C4', ink: '#2A2522', dark: '#3A3431',
  };
  const DARK_OVERRIDES = { neutral: '#6A625B', paper: '#4A4440', ink: '#F1ECE6' };
  let theme = 'light';
  function col(c) {
    if (!c) c = 'neutral';
    if (theme === 'dark' && DARK_OVERRIDES[c]) return DARK_OVERRIDES[c];
    return PALETTE[c] || c;
  }
  function rgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16));
  }
  function mix(a, b, t) {
    const A = rgb(a), B = rgb(b);
    return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
  }
  function shades(base) {
    const c = col(base);
    return {
      top: mix(c, '#ffffff', 0.38), left: mix(c, '#ffffff', 0.12), right: mix(c, '#000000', 0.1),
      stroke: mix(c, '#000000', 0.42), ink: luminance(mix(c, '#ffffff', 0.38)) > 0.55 ? '#2A2522' : '#ffffff', base: c,
    };
  }
  function luminance(h) {
    const [r, g, b] = rgb(h).map((v) => v / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // ----------------------------------------------------- prism + face text
  // Boxes have rounded vertical edges: the footprint is a rounded rectangle, extruded.
  // `r` is the corner radius in world units; null means "pick one from the size".
  let RADIUS = null; // per-entity override (e.radius), set while an entity draws
  const autoR = (w, d) => Math.min(0.26, Math.min(w, d) * 0.16);
  function radiusFor(w, d, r) {
    if (r == null) r = RADIUS != null ? RADIUS : autoR(w, d);
    return clamp(r, 0, Math.min(w, d) / 2);
  }
  // footprint outline (world x,y) from (x0,y0) to (x1,y1), with outward normals, going around +x, +y, -x, -y
  function roundFoot(x0, y0, x1, y1, r, n = 6) {
    const out = [];
    const corner = (cx, cy, a0) => {
      for (let i = 0; i <= n; i++) {
        const a = a0 + (i / n) * (Math.PI / 2);
        out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) });
      }
    };
    if (r <= 0.001) return [
      { x: x1, y: y0, nx: 0.7, ny: -0.7 }, { x: x1, y: y1, nx: 0.7, ny: 0.7 }, { x: x0, y: y1, nx: -0.7, ny: 0.7 }, { x: x0, y: y0, nx: -0.7, ny: -0.7 },
    ];
    corner(x1 - r, y0 + r, -Math.PI / 2);
    corner(x1 - r, y1 - r, 0);
    corner(x0 + r, y1 - r, Math.PI / 2);
    corner(x0 + r, y0 + r, Math.PI);
    return out;
  }
  // a flat rounded rectangle at height z, projected (lids, plates, host floors)
  function roundRect(x0, y0, x1, y1, z, r) {
    return roundFoot(x0, y0, x1, y1, clamp(r, 0, Math.min(x1 - x0, y1 - y0) / 2)).map((q) => P(q.x, q.y, z));
  }
  function convexHull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.slice().reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  function prismPts(w, d, h, r) {
    r = radiusFor(w, d, r);
    const foot = roundFoot(0, 0, w, d, r);
    const top = foot.map((q) => P(q.x, q.y, h));
    return {
      r, foot, top,
      right: [P(w, 0, 0), P(w, d, 0), P(w, d, h), P(w, 0, h)], // +x face (flat part, for text)
      left: [P(0, d, 0), P(w, d, 0), P(w, d, h), P(0, d, h)], // +y face
      hull: convexHull(top.concat(foot.map((q) => P(q.x, q.y, 0)))),
    };
  }
  function prism(g, w, d, h, color, o = {}) {
    const s = shades(color);
    const pts = prismPts(w, d, h, o.r);
    const sw = o.strokeWidth || 1.1;
    const so = o.strokeOpacity ?? 0.55;
    const common = { stroke: s.stroke, 'stroke-width': sw, 'stroke-linejoin': 'round', 'stroke-opacity': so };
    if (h > 0) {
      // the side wall: every footprint segment that faces the viewer (+x/+y), shaded by its normal
      const left = o.leftFill || s.left, right = o.rightFill || s.right;
      const f = pts.foot, N = f.length, wall = el('g', { 'fill-opacity': o.alpha }, g);
      const vis = [];
      for (let i = 0; i < N; i++) {
        const a = f[i], b = f[(i + 1) % N];
        const nx = (a.nx + b.nx) / 2, ny = (a.ny + b.ny) / 2;
        if (nx + ny <= 0.001) { vis.push(false); continue; }
        vis.push(true);
        const t = clamp((nx - ny + 1) / 2, 0, 1);
        const c = t <= 0.02 ? left : t >= 0.98 ? right : mix(left, right, t);
        el('path', { d: poly([P(a.x, a.y, 0), P(b.x, b.y, 0), P(b.x, b.y, h), P(a.x, a.y, h)]), fill: c, stroke: c, 'stroke-width': 0.6, 'stroke-linejoin': 'round' }, wall);
      }
      // outline: the visible bottom edge and the two silhouette verticals
      const start = vis.findIndex((v, i) => v && !vis[(i - 1 + N) % N]);
      if (start >= 0) {
        const bottom = [];
        let i = start;
        while (vis[i]) { bottom.push(f[i]); i = (i + 1) % N; if (i === start) break; }
        bottom.push(f[i]);
        const first = bottom[0], last = bottom[bottom.length - 1];
        el('path', { d: line([P(first.x, first.y, h), ...bottom.map((q) => P(q.x, q.y, 0)), P(last.x, last.y, h)]), fill: 'none', ...common }, g);
      }
    }
    el('path', { d: poly(pts.top), fill: o.topFill || s.top, 'fill-opacity': o.alpha, ...common, 'stroke-dasharray': o.dash }, g);
    return { s, pts };
  }
  // text lying on a face; (u,v) = centre of the text in that face's 2D frame (world units)
  const FACE = {
    top: (cx, cy, z, along) => along === 'y'
      ? { m: [COS, -0.5, COS, 0.5], p: P(cx, cy, z) }
      : { m: [COS, 0.5, -COS, 0.5], p: P(cx, cy, z) },
    left: (cx, cy, z) => ({ m: [COS, 0.5, 0, 1], p: P(cx, cy, z) }), // +y face, text runs along +x
    right: (cx, cy, z) => ({ m: [COS, -0.5, 0, 1], p: P(cx, cy, z) }), // +x face, text runs along -y
  };
  function faceText(g, face, cx, cy, cz, text, o = {}) {
    if (text == null || text === '') return null;
    const f = FACE[face](cx, cy, cz, o.along);
    const tg = el('g', { transform: `matrix(${f.m.map(r2).join(' ')} ${r2(f.p[0])} ${r2(f.p[1])})` }, g);
    const size = o.size || 13;
    const t = el('text', {
      'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': size,
      'font-family': o.mono ? 'var(--miso-mono)' : 'var(--miso-head)', 'font-weight': o.weight || 500,
      fill: o.fill || '#2A2522', 'letter-spacing': o.spacing,
    }, tg);
    t.textContent = String(text);
    if (o.maxWidth) fitText(t, size, o.maxWidth);
    return t;
  }
  function fitText(t, size, maxW) {
    let w = 0;
    try { w = t.getComputedTextLength(); } catch (e) { /* not laid out */ }
    if (!w) w = t.textContent.length * size * 0.58;
    if (w > maxW) t.setAttribute('font-size', r2(Math.max(6, (size * maxW) / w)));
  }

  // ------------------------------------------------------------ entity types
  // size(e) -> {w,d,h}; draw(g, e, over) draws at the local origin (min corner, ground level)
  const TYPES = {};
  function type(name, def) { TYPES[name] = def; }

  function labelSide(g, e, w, d, h, s) {
    if (e.side) faceText(g, 'left', w / 2, d, h / 2, e.side, { size: e.sideSize || 11, fill: s.ink === '#ffffff' ? '#fff' : mix(s.base, '#000', 0.55), maxWidth: w * K * 0.86, weight: 600, spacing: '0.04em' });
  }
  function labelTop(g, e, w, d, h, s, size) {
    const along = e.along || (d > w * 1.2 ? 'y' : 'x');
    const span = (along === 'y' ? d : w) * K * 0.82;
    if (e.label) faceText(g, 'top', w / 2, d / 2, h, e.label, { size: e.labelSize || size || 15, fill: s.ink, maxWidth: span, along, weight: 600 });
  }

  type('box', {
    defaults: { w: 2, d: 2, h: 1, color: 'neutral' },
    draw(g, e) {
      const { s } = prism(g, e.w, e.d, e.h, e.color);
      labelTop(g, e, e.w, e.d, e.h, s);
      labelSide(g, e, e.w, e.d, e.h, s);
    },
  });

  type('agent', {
    defaults: { w: 2.2, d: 2.2, h: 1.1, role: 'neutral' },
    draw(g, e) {
      const color = e.color || e.role;
      const { s } = prism(g, e.w, e.d, e.h, color);
      // a lighter plate on top, like a labelled lid
      const i = 0.22;
      el('path', { d: poly(roundRect(i, i, e.w - i, e.d - i, e.h, radiusFor(e.w, e.d) * 0.8)), fill: mix(s.top, '#ffffff', 0.45), stroke: s.stroke, 'stroke-opacity': 0.25, 'stroke-width': 0.8 }, g);
      labelTop(g, { ...e }, e.w, e.d, e.h, { ...s, ink: '#2A2522' });
      const kind = e.side ?? (['source', 'filter', 'sink', 'broker'].includes(e.role) ? e.role : null);
      labelSide(g, { ...e, side: kind }, e.w, e.d, e.h, s);
      if (e.led) {
        const c = P(e.w - 0.25, e.d, e.h * 0.55);
        el('ellipse', { cx: r2(c[0]), cy: r2(c[1]), rx: 2.6, ry: 2.6, fill: col(e.led === true ? 'filter' : e.led), class: 'miso-led' }, g);
      }
    },
  });

  type('broker', {
    defaults: { w: 3.2, d: 3.2, h: 1.4, color: 'broker', label: 'BROKER', ports: ['9090', '9091', '9092'] },
    draw(g, e) {
      const { s } = prism(g, e.w, e.d, e.h, e.color);
      const i = 0.3;
      el('path', { d: poly(roundRect(i, i, e.w - i, e.d - i, e.h, radiusFor(e.w, e.d) * 0.8)), fill: mix(s.top, '#ffffff', 0.5), stroke: s.stroke, 'stroke-opacity': 0.25, 'stroke-width': 0.8 }, g);
      labelTop(g, { ...e, labelSize: e.labelSize || 16 }, e.w, e.d, e.h, { ...s, ink: '#2A2522' });
      const n = (e.ports || []).length;
      (e.ports || []).forEach((p, k) => {
        const x = ((k + 0.5) * e.w) / n;
        const a = P(x - 0.38, e.d, e.h * 0.72), b = P(x + 0.38, e.d, e.h * 0.72), c = P(x + 0.38, e.d, e.h * 0.28), dd = P(x - 0.38, e.d, e.h * 0.28);
        el('path', { d: poly([a, b, c, dd]), fill: mix(s.base, '#000', 0.45), stroke: 'none' }, g);
        faceText(g, 'left', x, e.d, e.h * 0.5, p, { size: 7.5, fill: '#fff', mono: true, weight: 500 });
      });
    },
  });

  type('plugin', {
    defaults: { w: 1.5, d: 0.34, h: 1.0, color: 'warn' },
    draw(g, e) {
      const { s } = prism(g, e.w, e.d, e.h, e.color);
      // contact pins along the bottom edge
      for (let k = 0; k < 5; k++) {
        const x = 0.2 + (k * (e.w - 0.4)) / 4;
        el('path', { d: line([P(x, e.d, 0.06), P(x, e.d, 0.22)]), stroke: mix(s.base, '#000', 0.5), 'stroke-width': 1.6, 'stroke-linecap': 'round' }, g);
      }
      if (e.label) faceText(g, 'left', e.w / 2, e.d, e.h * 0.58, e.label, { size: e.labelSize || 9, fill: s.ink === '#ffffff' ? '#fff' : '#3a2a10', mono: true, maxWidth: e.w * K * 0.92, weight: 500 });
    },
  });

  type('deck', {
    layer: 'floor',
    defaults: { w: 6, d: 4, h: 0.35, color: 'paper' },
    draw(g, e) {
      const { s } = prism(g, e.w, e.d, e.h, e.color, { strokeOpacity: 0.35 });
      if (e.side) faceText(g, 'left', e.w / 2, e.d, e.h / 2, e.side, { size: 10, fill: mix(s.base, '#000', 0.6), weight: 600, spacing: '0.08em', maxWidth: e.w * K * 0.9 });
      if (e.label) faceText(g, 'top', e.labelAt ? e.labelAt[0] : 0.9, e.labelAt ? e.labelAt[1] : e.d - 0.45, e.h, e.label, { size: 10, fill: mix(s.base, '#000', 0.55), weight: 600, spacing: '0.12em', along: 'x' }).setAttribute('text-anchor', 'start');
    },
  });

  type('host', {
    layer: 'floor',
    defaults: { w: 9, d: 7, h: 0.12, color: 'ice' },
    draw(g, e) {
      const s = shades(e.color);
      const top = roundRect(0, 0, e.w, e.d, e.h, e.radius ?? 0.5);
      el('path', { d: poly(top), fill: s.top, 'fill-opacity': 0.35, stroke: s.stroke, 'stroke-opacity': 0.6, 'stroke-width': 1.3, 'stroke-dasharray': '6 5' }, g);
      if (e.label) {
        const [lx, ly] = e.labelAt || [0.5, e.d - 0.55];
        const t = faceText(g, 'top', lx, ly, e.h, e.label, { size: 12, fill: mix(s.base, '#000', 0.55), weight: 600, spacing: '0.14em', along: 'x' });
        t.setAttribute('text-anchor', 'start');
      }
    },
  });

  type('db', {
    defaults: { w: 2, d: 2, h: 1.6, color: 'db' },
    draw(g, e) {
      const s = shades(e.color);
      const r = e.w / 2;
      const c0 = P(r, r, 0), c1 = P(r, r, e.h);
      const rx = r * K * COS * Math.SQRT2, ry = r * K * 0.5 * Math.SQRT2;
      el('path', {
        d: `M${r2(c0[0] - rx)} ${r2(c1[1])}L${r2(c0[0] - rx)} ${r2(c0[1])}A${r2(rx)} ${r2(ry)} 0 0 0 ${r2(c0[0] + rx)} ${r2(c0[1])}L${r2(c0[0] + rx)} ${r2(c1[1])}Z`,
        fill: s.left, stroke: s.stroke, 'stroke-opacity': 0.55, 'stroke-width': 1.1,
      }, g);
      for (let k = 1; k < 3; k++) {
        const y = c0[1] - (e.h * K * k) / 3;
        el('path', { d: `M${r2(c0[0] - rx)} ${r2(y)}A${r2(rx)} ${r2(ry)} 0 0 0 ${r2(c0[0] + rx)} ${r2(y)}`, fill: 'none', stroke: s.stroke, 'stroke-opacity': 0.35, 'stroke-width': 1 }, g);
      }
      el('ellipse', { cx: r2(c1[0]), cy: r2(c1[1]), rx: r2(rx), ry: r2(ry), fill: s.top, stroke: s.stroke, 'stroke-opacity': 0.55, 'stroke-width': 1.1 }, g);
      if (e.label) faceText(g, 'top', r, r, e.h, e.label, { size: e.labelSize || 11, fill: s.ink, weight: 600, maxWidth: rx * 1.5 });
    },
    hull(e) {
      const r = e.w / 2, c0 = P(r, r, 0), c1 = P(r, r, e.h), rx = r * K * COS * Math.SQRT2, ry = r * K * 0.5 * Math.SQRT2;
      return [[c1[0] - rx, c1[1] - ry], [c1[0] + rx, c1[1] - ry], [c0[0] + rx, c0[1] + ry], [c0[0] - rx, c0[1] + ry]];
    },
  });

  type('doc', {
    defaults: { w: 2.8, d: 0.14, h: 2.6, color: 'paper' },
    draw(g, e) {
      const { s } = prism(g, e.w, e.d, e.h, e.color, { strokeOpacity: 0.45 });
      const lines = e.lines || ['[agents]', 'period = 100', '[broker]', 'ipc = true'];
      lines.slice(0, 6).forEach((ln, k) => {
        const z = e.h - 0.4 - k * 0.4;
        if (z < 0.2) return;
        const t = faceText(g, 'left', 0.2, e.d, z, ln, { size: 8.6, maxWidth: (e.w - 0.35) * K, mono: true, fill: ln.startsWith('[') ? col('broker') : '#5a524c', weight: 500 });
        t.setAttribute('text-anchor', 'start');
      });
    },
  });

  type('screen', {
    defaults: { w: 2.4, d: 1.4, h: 2.0, color: 'dark' },
    draw(g, e) {
      const at = (x, y, z) => { const p = P(x, y, z); return el('g', { transform: `translate(${r2(p[0])} ${r2(p[1])})` }, g); };
      prism(at(e.w * 0.25, e.d * 0.2, 0), e.w * 0.5, e.d * 0.6, 0.12, e.color); // foot
      prism(at(e.w * 0.47, e.d * 0.45, 0.12), 0.12, 0.12, 0.5, e.color); // post
      const pan = at(0, e.d * 0.55, 0.55);
      const pd = 0.14, ph = e.h - 0.55;
      prism(pan, e.w, pd, ph, e.color);
      const scr = [P(0.12, pd, ph - 0.12), P(e.w - 0.12, pd, ph - 0.12), P(e.w - 0.12, pd, 0.12), P(0.12, pd, 0.12)];
      el('path', { d: poly(scr), fill: e.glow || '#17201C', stroke: 'none' }, pan);
      const lines = e.lines || [];
      lines.slice(0, 7).forEach((ln, k) => {
        const z = ph - 0.3 - k * 0.2;
        if (z < 0.2) return;
        const t = faceText(pan, 'left', 0.22, pd, z, ln, { size: 5.6, mono: true, fill: e.ink || '#8EE0A8', weight: 500 });
        t.setAttribute('text-anchor', 'start');
      });
    },
  });

  type('sensor', {
    defaults: { w: 1.4, d: 1.4, h: 0.6, color: 'neutral' },
    draw(g, e) {
      const { s } = prism(g, e.w, e.d, e.h, e.color);
      const c = P(e.w / 2, e.d / 2, e.h);
      const rx = e.w * 0.32 * K * COS * Math.SQRT2, ry = e.w * 0.32 * K * 0.5 * Math.SQRT2;
      el('ellipse', { cx: r2(c[0]), cy: r2(c[1]), rx: r2(rx), ry: r2(ry), fill: '#fff', stroke: s.stroke, 'stroke-opacity': 0.5 }, g);
      el('path', { d: line([c, [c[0] + rx * 0.7, c[1] - ry * 0.3]]), stroke: col('danger'), 'stroke-width': 1.6, 'stroke-linecap': 'round', class: 'miso-needle' }, g);
      labelSide(g, e, e.w, e.d, e.h, s);
    },
  });

  type('label', {
    layer: 'top',
    defaults: { w: 0, d: 0, h: 0 },
    draw(g, e) {
      const [x, y] = [0, 0];
      const t = el('text', { x, y, 'text-anchor': e.anchor || 'middle', 'dominant-baseline': 'central', class: 'miso-label' + (e.style ? ' miso-label--' + e.style : ''), 'font-size': e.size || 12 }, g);
      t.textContent = e.text || e.label || '';
      if (e.style === 'chip') chipBehind(g, t, e.color);
    },
    hull() { return [[-40, -10], [40, 10]]; },
  });

  function chipBehind(g, t, color) {
    let bb;
    try { bb = t.getBBox(); } catch (err) { bb = null; }
    if (!bb || !bb.width) { const n = t.textContent.length * 6.6; bb = { x: -n / 2, y: -8, width: n, height: 16 }; }
    const r = el('rect', { x: r2(bb.x - 7), y: r2(bb.y - 3), width: r2(bb.width + 14), height: r2(bb.height + 6), rx: r2((bb.height + 6) / 2), fill: color ? col(color) : 'var(--miso-card)', stroke: color ? 'none' : 'var(--miso-line)' }, null);
    g.insertBefore(r, t);
    if (color) t.setAttribute('fill', luminance(col(color)) > 0.55 ? '#2A2522' : '#fff');
  }

  // ---------------------------------------------------------------- stage
  const ENT_STATIC_SKIP = new Set(['at', 'z', 'opacity', 'dim', 'hide']);
  const staticKey = (e) => JSON.stringify(Object.keys(e).filter((k) => !ENT_STATIC_SKIP.has(k)).sort().map((k) => [k, e[k]]));

  class Stage {
    constructor(host) {
      this.host = host;
      this.svg = el('svg', { class: 'miso-svg', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
      const gw = r2(2 * COS * K * 2), gh = K * 2;
      this.svg.innerHTML = `
        <defs>
          <pattern id="miso-grid" patternUnits="userSpaceOnUse" width="${gw}" height="${gh}">
            <path d="M0 0L${gw} ${gh}M${gw} 0L0 ${gh}" stroke="var(--miso-grid)" stroke-width="1" fill="none"/>
          </pattern>
          <radialGradient id="miso-fade" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="620">
            <stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.6" stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
          </radialGradient>
          <mask id="miso-mask" maskUnits="userSpaceOnUse" x="-6000" y="-6000" width="12000" height="12000"><rect x="-6000" y="-6000" width="12000" height="12000" fill="url(#miso-fade)"/></mask>
          <filter id="miso-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
        </defs>
        <rect class="miso-grid" x="-6000" y="-6000" width="12000" height="12000" fill="url(#miso-grid)" mask="url(#miso-mask)"/>
        <g class="miso-shadow"></g><g class="miso-floor"></g><g class="miso-links"></g><g class="miso-fxlow"></g>
        <g class="miso-scene"></g><g class="miso-top"></g><g class="miso-fx"></g>`;
      host.appendChild(this.svg);
      const q = (c) => this.svg.querySelector('.' + c);
      this.L = { shadow: q('miso-shadow'), floor: q('miso-floor'), links: q('miso-links'), fxlow: q('miso-fxlow'), scene: q('miso-scene'), top: q('miso-top'), fx: q('miso-fx') };
      this.fadeGrad = this.svg.querySelector('#miso-fade');
      this.ents = new Map();
      this.links = new Map();
      this.flows = [];
      this.fxs = [];
      this.cam = { x: -400, y: -260, w: 800, h: 520 };
      this.camSpec = {};
      this.camFrom = null; this.camTo = null; this.camT = 1;
      this.clock = 0;
      this.tween = 1;
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.visible = true;
      new ResizeObserver(() => this.fitCam(true)).observe(host);
      // text is measured to fit faces: measure again once web fonts arrive
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
        for (const e of this.ents.values()) this.draw(e);
        for (const l of this.links.values()) l.drawn = null;
        this.drawLinks();
      });
      if ('IntersectionObserver' in window) new IntersectionObserver((es) => { this.visible = es[0].isIntersecting; }).observe(host);
      let last = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (this.visible && !document.hidden) this.tick(dt);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }

    // resolve world positions (handles `on: parent` stacking)
    resolve(defs) {
      const out = {};
      const get = (id, seen = new Set()) => {
        if (out[id]) return out[id];
        const e = defs[id];
        const T = TYPES[e.type] || TYPES.box;
        const d = { ...T.defaults, ...e };
        let [x, y] = d.at || [0, 0];
        let z = d.z || 0;
        if (d.on && defs[d.on] && !seen.has(d.on)) {
          seen.add(id);
          const p = get(d.on, seen);
          if (!d.at) { x = (p.w - d.w) / 2; y = (p.d - d.d) / 2; }
          x += p.x; y += p.y; z += p.z + p.h;
        }
        return (out[id] = { ...d, x, y, z, depth: d.on ? (get(d.on).depth + 1) : 0, parentKey: d.on || null });
      };
      Object.keys(defs).forEach((id) => get(id));
      return out;
    }

    setScene(scene, instant) {
      const defs = scene.entities || {};
      const R = this.resolve(defs);
      const dur = instant || this.reduced ? 0 : 1;
      // existing entities: tween or remove
      for (const [id, ent] of this.ents) {
        if (!R[id]) { ent.from = { ...ent.cur }; ent.to = { ...ent.cur, o: 0 }; ent.dying = true; }
      }
      for (const id of Object.keys(R)) {
        const d = R[id];
        const target = { x: d.x, y: d.y, z: d.z, o: d.dim ? 0.28 : (d.opacity ?? 1) };
        let ent = this.ents.get(id);
        if (!ent || ent.dying) {
          if (ent) this.destroy(id);
          const T = TYPES[d.type] || TYPES.box;
          const layer = d.layer || T.layer || 'scene';
          ent = { id, layer, def: d, key: null, g: el('g', { 'data-id': id, class: 'miso-ent' }, this.L[layer]), over: el('g', { class: 'miso-over' }, this.L.top), shadow: el('g', {}, this.L.shadow) };
          ent.cur = { ...target, z: target.z + (layer === 'scene' && dur ? 1.4 : 0), o: dur ? 0 : target.o };
          this.ents.set(id, ent);
        }
        ent.def = d;
        ent.from = { ...ent.cur };
        ent.to = target;
        ent.dying = false;
        const k = staticKey(d);
        if (k !== ent.key) { ent.key = k; this.draw(ent); }
      }
      // links
      const ldefs = scene.links || {};
      for (const [id, l] of this.links) if (!ldefs[id] || JSON.stringify(ldefs[id]) !== l.key) { l.g.remove(); this.links.delete(id); }
      for (const id of Object.keys(ldefs)) {
        if (this.links.has(id)) continue;
        const g = el('g', { class: 'miso-link', 'data-id': id }, this.L.links);
        g.style.opacity = 0;
        requestAnimationFrame(() => requestAnimationFrame(() => { g.style.opacity = 1; }));
        this.links.set(id, { id, def: ldefs[id], key: JSON.stringify(ldefs[id]), g });
      }
      // flows and fx restart with the step
      this.flows.forEach((f) => f.g.remove());
      this.fxs.forEach((f) => f.g.remove());
      this.flows = (scene.flows || []).map((f) => ({ def: f, g: el('g', { class: 'miso-packet' }, this.L.fx) }));
      this.fxs = (scene.fx || []).map((f) => ({ def: f, g: el('g', { class: 'miso-fxg' }, f.kind === 'label' ? this.L.fx : this.L.fxlow) }));
      Object.keys(R).forEach((id) => { if (R[id].highlight) this.fxs.push({ def: { kind: 'pulse', at: id, every: 1.6, color: R[id].highlight === true ? 'broker' : R[id].highlight, auto: true }, g: el('g', {}, this.L.fxlow) }); });
      this.clock = 0;
      this.tween = dur ? 0 : 1;
      this.camSpec = scene.cam || {};
      this.apply(dur ? 0 : 1);
      this.fitCam(!dur);
    }

    destroy(id) {
      const e = this.ents.get(id);
      if (!e) return;
      e.g.remove(); e.over.remove(); e.shadow.remove();
      this.ents.delete(id);
    }

    draw(ent) {
      const d = ent.def;
      const T = TYPES[d.type] || TYPES.box;
      ent.g.innerHTML = ''; ent.over.innerHTML = ''; ent.shadow.innerHTML = '';
      const body = el('g', {}, ent.g);
      RADIUS = d.radius ?? null;
      try { T.draw(body, d, ent.over); } finally { RADIUS = null; }
      if (d.highlight) {
        const hull = T.hull ? T.hull(d) : prismPts(d.w, d.d, d.h, d.radius).hull;
        el('path', { d: poly(hull), fill: 'none', stroke: col(d.highlight === true ? 'broker' : d.highlight), 'stroke-width': 2.4, 'stroke-linejoin': 'round', class: 'miso-hl' }, ent.g);
      }
      if (ent.layer === 'scene' && !d.noShadow) {
        const sh = roundRect(-0.1, -0.1, d.w + 0.35, d.d + 0.45, 0, 0.4);
        el('path', { d: poly(sh), fill: '#5a3a20', opacity: 0.12, filter: 'url(#miso-blur)' }, ent.shadow);
      }
      if (d.caption) {
        const c = P(d.w / 2, d.d, 0);
        const cg = el('g', { transform: `translate(${r2(c[0])} ${r2(c[1] + 16)})` }, ent.over);
        const t = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'miso-caption' }, cg);
        t.textContent = d.caption;
        chipBehind(cg, t, d.captionColor);
      }
      if (d.badge) {
        const c = P(d.w / 2, d.d / 2, d.h), top = P(0, 0, d.h);
        const cg = el('g', { transform: `translate(${r2(c[0])} ${r2(top[1] - 14)})`, class: 'miso-badge' }, ent.over);
        const t = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'miso-caption miso-mono' }, cg);
        t.textContent = d.badge;
        chipBehind(cg, t, d.badgeColor || 'ink');
      }
    }

    apply(t) {
      const k = ease(clamp(t, 0, 1));
      for (const ent of this.ents.values()) {
        const c = ent.cur;
        for (const p of ['x', 'y', 'z', 'o']) c[p] = lerp(ent.from[p], ent.to[p], k);
        const [sx, sy] = P(c.x, c.y, c.z);
        const tr = `translate(${r2(sx)} ${r2(sy)})`;
        ent.g.setAttribute('transform', tr); ent.over.setAttribute('transform', tr);
        const g0 = P(c.x, c.y, 0);
        ent.shadow.setAttribute('transform', `translate(${r2(g0[0])} ${r2(g0[1])})`);
        const op = r2(clamp(c.o, 0, 1));
        ent.g.setAttribute('opacity', op); ent.over.setAttribute('opacity', op);
        ent.shadow.setAttribute('opacity', r2(op * clamp(1 - (c.z - ent.to.z) / 2, 0, 1)));
      }
      if (t >= 1) for (const [id, e] of [...this.ents]) if (e.dying) this.destroy(id);
      this.sortScene();
      this.drawLinks();
    }

    sortScene() {
      const list = [...this.ents.values()].filter((e) => e.layer === 'scene' && !e.dying);
      const key = (e) => {
        let root = e, chain = 0;
        while (root.def.parentKey && this.ents.get(root.def.parentKey)) { root = this.ents.get(root.def.parentKey); chain++; }
        const r = root.cur, rd = root.def;
        return (r.x + rd.w / 2 + r.y + rd.d / 2) * 10 + chain * 0.01 + (e.cur.x + e.cur.y) * 0.0001;
      };
      list.sort((a, b) => key(a) - key(b));
      const order = list.map((e) => e.id).join(',');
      if (order !== this.order) { this.order = order; list.forEach((e) => this.L.scene.appendChild(e.g)); }
    }

    // footprint (world) of an entity, current position
    foot(id) {
      const e = this.ents.get(id);
      if (!e) return null;
      return { x: e.cur.x, y: e.cur.y, z: e.cur.z, w: e.def.w, d: e.def.d, h: e.def.h };
    }

    linkPath(def) {
      const a = this.foot(def.from), b = this.foot(def.to);
      if (!a || !b) return null;
      const z = def.z ?? 0.25;
      const oa = def.a || [0, 0], ob = def.b || [0, 0];
      const A = [a.x + a.w / 2 + oa[0], a.y + a.d / 2 + oa[1], (def.za ?? (a.z + z))];
      const B = [b.x + b.w / 2 + ob[0], b.y + b.d / 2 + ob[1], (def.zb ?? (b.z + z))];
      let pts;
      // every bend sits halfway along its leg: between the two boxes' facing edges, so a
      // Z-shaped link turns at mid distance rather than right next to one end
      const gapMid = (k) => {
        const lo = k ? 'y' : 'x', sz = k ? 'd' : 'w';
        if (a[lo] + a[sz] <= b[lo]) return (a[lo] + a[sz] + b[lo]) / 2;
        if (b[lo] + b[sz] <= a[lo]) return (b[lo] + b[sz] + a[lo]) / 2;
        return (A[k] + B[k]) / 2;
      };
      const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), gapY = Math.max(b.y - (a.y + a.d), a.y - (b.y + b.d));
      let route = def.route || 'auto';
      // auto: the long run goes along the axis with the wider gap, so its bend lands in open floor
      if (route === 'auto') route = gapX < 0 && gapY < 0 ? 'direct' : gapX >= gapY ? 'xyx' : 'yxy';
      if (route === 'direct') pts = [A, B];
      else if (route === 'yx') pts = [A, [A[0], B[1], A[2]], [B[0], B[1], A[2]], B];
      else if (route === 'xy') pts = [A, [B[0], A[1], A[2]], [B[0], B[1], A[2]], B];
      else if (route === 'xyx') { const m = def.mid ?? gapMid(0); pts = [A, [m, A[1], A[2]], [m, B[1], A[2]], [B[0], B[1], A[2]], B]; }
      else { const m = def.mid ?? gapMid(1); pts = [A, [A[0], m, A[2]], [B[0], m, A[2]], [B[0], B[1], A[2]], B]; } // yxy
      if (def.via) pts = [A, ...def.via.map((v) => [v[0], v[1], v[2] ?? A[2]]), B];
      // clip both ends to the entity footprints, so the line starts at the box edge
      return clipEnds(pts, a, b);
    }

    drawLinks() {
      for (const l of this.links.values()) {
        const pts = this.linkPath(l.def);
        l.pts = pts;
        const key = pts ? pts.map((p) => p.map(r2).join(',')).join(';') : '';
        if (key === l.drawn) continue;
        l.drawn = key;
        l.g.innerHTML = '';
        if (!pts) continue;
        const sp = pts.map((p) => P(...p));
        const color = col(l.def.color || 'neutral');
        const style = l.def.style || 'pipe';
        if (style === 'pipe') {
          el('path', { d: line(sp), fill: 'none', stroke: mix(color, '#000', 0.25), 'stroke-opacity': 0.35, 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, l.g);
          el('path', { d: line(sp), fill: 'none', stroke: mix(color, '#fff', 0.35), 'stroke-width': 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, l.g);
        } else if (style === 'wire') {
          el('path', { d: line(sp), fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, l.g);
        } else { // dashed: radio / logical relation
          el('path', { d: line(sp), fill: 'none', stroke: color, 'stroke-width': 1.8, 'stroke-dasharray': '5 5', class: 'miso-dash', 'stroke-linecap': 'round' }, l.g);
        }
        if (l.def.label) {
          const m = midpoint(pts);
          const s = P(...m);
          const cg = el('g', { transform: `translate(${r2(s[0])} ${r2(s[1] - 12)})` }, l.g);
          const t = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'miso-caption miso-mono' }, cg);
          t.textContent = l.def.label;
          chipBehind(cg, t, null);
        }
      }
    }

    tick(dt) {
      if (this.tween < 1) { this.tween = Math.min(1, this.tween + dt / 0.85); this.apply(this.tween); }
      if (this.camT < 1) {
        this.camT = Math.min(1, this.camT + dt / 0.85);
        const k = ease(this.camT);
        for (const p of ['x', 'y', 'w', 'h']) this.cam[p] = lerp(this.camFrom[p], this.camTo[p], k);
        this.setViewBox();
      }
      if (this.paused) return;
      this.clock += dt;
      this.flows.forEach((f) => this.drawFlow(f));
      this.fxs.forEach((f) => this.drawFx(f));
      // gentle needle wobble for sensors
      const wob = Math.sin(this.clock * 2.2) * 18;
      this.svg.querySelectorAll('.miso-needle').forEach((n) => {
        const d = n.getAttribute('d').match(/M([-\d.]+) ([-\d.]+)/);
        if (d) n.setAttribute('transform', `rotate(${r2(wob)} ${d[1]} ${d[2]})`);
      });
    }

    // ---- flows: packets travelling along a route of links
    hops(f) {
      const out = [];
      for (const h0 of f.def.route || []) {
        const h = typeof h0 === 'string' ? { link: h0 } : h0;
        let id = h.link, rev = false;
        if (id.startsWith('-')) { id = id.slice(1); rev = true; }
        const l = this.links.get(id);
        if (!l || !l.pts) continue;
        let pts = l.pts.slice();
        if (rev) pts = pts.reverse();
        out.push({ ...h, pts, len: polyLen(pts) });
      }
      return out;
    }
    drawFlow(f) {
      const def = f.def;
      const hops = this.hops(f);
      if (!hops.length) { f.g.innerHTML = ''; return; }
      const speed = def.speed || 7; // world units per second
      const gap = def.gap ?? 0.15;
      const durs = hops.map((h) => Math.max(0.35, h.len / speed));
      const total = durs.reduce((a, b) => a + b, 0) + gap * (hops.length - 1);
      const period = Math.max(def.every || total + 0.8, total + 0.1);
      const t = this.clock - (def.delay || 0);
      if (t < 0 || (def.once && t > total)) { f.g.style.display = 'none'; return; }
      const tc = t % period;
      if (tc > total) { f.g.style.display = 'none'; return; }
      let acc = 0, hi = 0;
      for (; hi < hops.length; hi++) { if (tc <= acc + durs[hi]) break; acc += durs[hi] + gap; }
      if (hi >= hops.length) { f.g.style.display = 'none'; return; }
      const hop = hops[hi];
      let u = clamp((tc - acc) / durs[hi], 0, 1);
      const reject = hop.reject;
      const stopAt = reject ? (typeof reject === 'number' ? reject : 0.55) : 1;
      const pathU = reject ? stopAt * ease(clamp(u / 0.6, 0, 1)) : ease(u);
      const showX = !!reject && u > 0.6;
      const pos = along(hop.pts, pathU);
      const color = col(hop.color || def.color || 'broker');
      const label = hop.label ?? def.label;
      const k = `${hi}|${color}|${label}|${showX ? 'x' : ''}`;
      if (f.k !== k) {
        f.k = k; f.g.innerHTML = '';
        const cube = el('g', { class: 'miso-cube' }, f.g);
        const s = 0.5;
        const c0 = el('g', { transform: `translate(${r2(P(-s / 2, -s / 2)[0])} ${r2(P(-s / 2, -s / 2)[1])})` }, cube);
        prism(c0, s, s, s, color, { strokeOpacity: 0.7 });
        if (label) {
          const lg = el('g', { transform: 'translate(0 -24)' }, f.g);
          const tt = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'miso-caption miso-mono miso-packet-label' }, lg);
          tt.textContent = label;
          chipBehind(lg, tt, null);
        }
        if (showX) {
          const xg = el('g', { transform: 'translate(0 -6)' }, f.g);
          el('circle', { r: 8, fill: col('danger') }, xg);
          el('path', { d: 'M-3.5 -3.5L3.5 3.5M3.5 -3.5L-3.5 3.5', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' }, xg);
        }
      }
      const sp = P(pos[0], pos[1], pos[2] + 0.15);
      f.g.style.display = '';
      const fadeIn = clamp(u * 8, 0, 1), fadeOut = reject ? clamp((1 - u) * 3, 0, 1) : clamp((1 - u) * 8, 0, 1);
      const edge = (hi === 0 ? fadeIn : 1) * (hi === hops.length - 1 || reject ? fadeOut : 1);
      f.g.setAttribute('transform', `translate(${r2(sp[0])} ${r2(sp[1])})`);
      f.g.setAttribute('opacity', r2(edge));
    }

    // ---- fx: pulses, broadcast rings, floating labels
    drawFx(f) {
      const d = f.def;
      const fp = d.at ? this.foot(d.at) : null;
      const t = this.clock - (d.delay || 0);
      if (!fp || t < 0) { f.g.innerHTML = ''; return; }
      const cx = fp.x + fp.w / 2, cy = fp.y + fp.d / 2;
      const c = P(cx, cy, fp.z + (d.kind === 'pulse' ? 0.02 : 0.05));
      const color = col(d.color || 'broker');
      if (d.kind === 'pulse' || d.kind === 'broadcast') {
        const every = d.every || (d.kind === 'broadcast' ? 1 : 2);
        const rings = d.kind === 'broadcast' ? 3 : 1;
        const R0 = Math.max(fp.w, fp.d) * 0.72;
        const R1 = d.radius || (d.kind === 'broadcast' ? R0 + 7 : R0 + 1.6);
        if (!f.ring) {
          f.g.innerHTML = '';
          f.ring = [];
          for (let i = 0; i < rings; i++) f.ring.push(el('ellipse', { fill: 'none', stroke: color, 'stroke-width': d.kind === 'broadcast' ? 1.6 : 2.2, 'stroke-dasharray': d.kind === 'broadcast' ? '7 6' : null }, f.g));
        }
        f.ring.forEach((r, i) => {
          const ph = ((t / every) + i / rings) % 1;
          const R = lerp(R0, R1, ph);
          r.setAttribute('cx', r2(c[0])); r.setAttribute('cy', r2(c[1]));
          r.setAttribute('rx', r2(R * K * COS * Math.SQRT2)); r.setAttribute('ry', r2(R * K * 0.5 * Math.SQRT2));
          r.setAttribute('opacity', r2((1 - ph) * (d.kind === 'broadcast' ? 0.75 : 0.9)));
        });
      } else if (d.kind === 'label') {
        if (!f.lab) {
          f.g.innerHTML = '';
          f.lab = el('g', {}, f.g);
          const tt = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'miso-caption' }, f.lab);
          tt.textContent = d.text;
          chipBehind(f.lab, tt, d.color);
        }
        const top = P(cx, cy, fp.z + fp.h);
        const bob = Math.sin(t * 2.4) * 2;
        f.lab.setAttribute('transform', `translate(${r2(top[0] + (d.dx || 0))} ${r2(top[1] - 34 + bob + (d.dy || 0))})`);
      }
    }

    // ---- camera: fit the visible entities (or cam.focus) into the stage
    bounds() {
      const ids = this.camSpec.focus || [...this.ents.keys()].filter((id) => !this.ents.get(id).dying);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const id of ids) {
        const e = this.ents.get(id);
        if (!e) continue;
        const d = e.def;
        const T = TYPES[d.type] || TYPES.box;
        const hull = (T.hull ? T.hull(d) : prismPts(d.w, d.d, d.h, d.radius).hull);
        const o = P(e.to.x, e.to.y, e.to.z);
        for (const p of hull) {
          x0 = Math.min(x0, p[0] + o[0]); x1 = Math.max(x1, p[0] + o[0]);
          y0 = Math.min(y0, p[1] + o[1]); y1 = Math.max(y1, p[1] + o[1]);
        }
        if (d.caption) y1 = Math.max(y1, o[1] + P(d.w / 2, d.d, 0)[1] + 28);
        if (d.badge) y0 = Math.min(y0, o[1] + P(0, 0, d.h)[1] - 28);
      }
      if (!isFinite(x0)) return { x: -300, y: -200, w: 600, h: 400 };
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    fitCam(animate) {
      // the scene must stay clear of overlays (slide layout): fit it in the area left after the insets
      const W0 = this.host.clientWidth || 800, H0 = this.host.clientHeight || 500;
      const ins = this.inset || { left: 0, bottom: 0 };
      const il = clamp(ins.left, 0, W0 * 0.6), ib = clamp(ins.bottom, 0, H0 * 0.6);
      const W = W0 - il, H = H0 - ib;
      const b = this.bounds();
      const pad = this.camSpec.pad ?? 0.1;
      let w = b.w * (1 + pad * 2) + 40, h = b.h * (1 + pad * 2) + 70; // room for packet labels
      const zoomMax = this.camSpec.maxZoom || 1.6;
      w = Math.max(w, W / zoomMax); h = Math.max(h, H / zoomMax);
      const ar = W / H;
      if (w / h > ar) h = w / ar; else w = h * ar;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2 - 12;
      const sc = W / w; // px per svg unit
      const to = { x: cx - w / 2 - il / sc, y: cy - h / 2, w: W0 / sc, h: H0 / sc };
      if (animate && !this.reduced && this.hasCam) { this.camFrom = { ...this.cam }; this.camTo = to; this.camT = 0; }
      else { this.cam = to; this.camT = 1; this.setViewBox(); }
      this.hasCam = true;
      this.fadeGrad.setAttribute('cx', r2(cx)); this.fadeGrad.setAttribute('cy', r2(cy));
      this.fadeGrad.setAttribute('r', r2(Math.max(w, h) * 0.62));
    }
    setViewBox() {
      const c = this.cam;
      this.svg.setAttribute('viewBox', `${r2(c.x)} ${r2(c.y)} ${r2(c.w)} ${r2(c.h)}`);
    }
  }

  // ---- polyline helpers (world coords)
  function polyLen(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); return s; }
  function along(pts, u) {
    const L = polyLen(pts) * u;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const s = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (acc + s >= L || i === pts.length - 1) { const k = s ? clamp((L - acc) / s, 0, 1) : 0; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
      acc += s;
    }
    return pts[pts.length - 1];
  }
  function midpoint(pts) {
    // the middle of the longest segment reads best
    let best = 1, bl = -1;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (l > bl) { bl = l; best = i; } }
    const a = pts[best - 1], b = pts[best];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  }
  const inside = (p, f, m = 0.08) => p[0] > f.x - m && p[0] < f.x + f.w + m && p[1] > f.y - m && p[1] < f.y + f.d + m;
  function clipEnds(pts, a, b) {
    const N = 240, L = polyLen(pts);
    if (!L) return pts;
    let u0 = 0, u1 = 1;
    for (let i = 0; i <= N; i++) { const u = i / N; if (!inside(along(pts, u), a)) { u0 = u; break; } }
    for (let i = N; i >= 0; i--) { const u = i / N; if (!inside(along(pts, u), b)) { u1 = u; break; } }
    if (u1 <= u0) return pts;
    // rebuild polyline between u0 and u1 keeping the corners
    const out = [along(pts, u0)];
    let acc = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      const u = acc / L;
      if (u > u0 && u < u1) out.push(pts[i]);
    }
    out.push(along(pts, u1));
    return out;
  }

  // --------------------------------------------------------------- player UI
  const KIND = { concept: 'Concept', how: 'How it works', example: 'Example', warning: 'Watch out', try: 'Try it', summary: 'Recap' };

  function md(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_top">$1</a>');
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function mergeDefs(base = {}, over = {}) {
    const out = {};
    for (const k of Object.keys(base)) out[k] = { ...base[k] };
    for (const k of Object.keys(over)) {
      if (over[k] === null || (over[k] && over[k].hide)) { delete out[k]; continue; }
      out[k] = out[k] ? { ...out[k], ...over[k] } : { ...over[k] };
    }
    return out;
  }

  function params() {
    const q = new URLSearchParams(location.search);
    const g = (k, d) => (q.has(k) ? q.get(k) || '1' : d);
    return {
      layout: g('layout', 'auto'), chrome: g('chrome', null), step: parseInt(g('step', '1'), 10) || 1,
      autoplay: parseFloat(g('autoplay', '0')) || 0, theme: g('theme', null), nav: g('nav', '1') !== '0',
      embed: q.has('embed'),
    };
  }

  class Player {
    constructor(root, lesson, opts) {
      this.lesson = lesson;
      this.opts = opts;
      this.i = -1;
      const showHead = opts.chrome === '1' || (opts.chrome == null && !opts.embed && opts.layout !== 'slide' && opts.layout !== 'stage');
      root.classList.add('miso');
      root.innerHTML = `
        ${showHead ? `<header class="miso-head"><h1>${esc(lesson.title || '')}</h1>${lesson.summary ? `<p>${md(lesson.summary)}</p>` : ''}</header>` : ''}
        <div class="miso-main">
          <div class="miso-stage" tabindex="0" aria-label="Animation"></div>
          <aside class="miso-panel" aria-live="polite"></aside>
        </div>
        ${opts.nav ? `<nav class="miso-nav">
          <button class="miso-btn miso-prev" aria-label="Previous step">&#8249;</button>
          <div class="miso-steps"></div>
          <button class="miso-btn miso-play" aria-label="Play">&#9654;</button>
          <button class="miso-btn miso-next" aria-label="Next step">&#8250;</button>
        </nav>` : ''}`;
      this.root = root;
      this.panel = root.querySelector('.miso-panel');
      this.stage = new Stage(root.querySelector('.miso-stage'));
      const steps = root.querySelector('.miso-steps');
      if (steps) {
        lesson.steps.forEach((s, k) => {
          const b = document.createElement('button');
          b.className = 'miso-pill';
          b.innerHTML = `<span class="n">${k + 1}</span><span class="t">${esc(s.short || s.title || '')}</span>`;
          b.title = s.title || '';
          b.onclick = () => { this.stop(); this.go(k); };
          steps.appendChild(b);
        });
        root.querySelector('.miso-prev').onclick = () => { this.stop(); this.go(this.i - 1); };
        root.querySelector('.miso-next').onclick = () => { this.stop(); this.go(this.i + 1); };
        this.playBtn = root.querySelector('.miso-play');
        this.playBtn.onclick = () => (this.timer ? this.stop() : this.play(opts.autoplay || 7));
      }
      addEventListener('keydown', (ev) => {
        if (ev.target.closest && ev.target.closest('input,textarea')) return;
        if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { this.stop(); this.go(this.i + 1); ev.preventDefault(); }
        else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { this.stop(); this.go(this.i - 1); ev.preventDefault(); }
        else if (ev.key === ' ') { this.timer ? this.stop() : this.play(opts.autoplay || 7); ev.preventDefault(); }
      });
      // parent page control (RevealJS bridge or any host page)
      addEventListener('message', (ev) => {
        const m = ev.data;
        if (!m || typeof m !== 'object' || !m.madsIso) return;
        if (m.madsIso === 'goto') this.go((m.step | 0) - 1);
        else if (m.madsIso === 'next') this.go(this.i + 1);
        else if (m.madsIso === 'prev') this.go(this.i - 1);
        else if (m.madsIso === 'play') this.play(m.every || opts.autoplay || 7);
        else if (m.madsIso === 'pause') this.stop();
      });
      this.layout();
      new ResizeObserver(() => this.layout()).observe(root);
      this.go(clamp(opts.step - 1, 0, lesson.steps.length - 1), true);
      if (opts.autoplay) this.play(opts.autoplay);
      window.__misoReady = true;
      try { parent.postMessage({ madsIso: 'ready', count: lesson.steps.length, id: lesson.id }, '*'); } catch (e) { /* cross-origin */ }
    }
    layout() {
      let L = this.opts.layout;
      if (L === 'auto') L = this.root.clientWidth >= 860 ? 'wide' : 'stack';
      this.root.dataset.layout = L;
      if (this.stage) this.fitSlide();
    }
    go(k, instant) {
      const n = this.lesson.steps.length;
      if (k < 0 || k >= n || k === this.i) return;
      this.i = k;
      const s = this.lesson.steps[k];
      const base = this.lesson.base || {};
      const sc = s.scene || {};
      const scene = {
        ...sc,
        entities: mergeDefs(sc.replace ? {} : base.entities, sc.entities),
        links: mergeDefs(sc.replace ? {} : base.links, sc.links),
      };
      this.stage.setScene(scene, instant);
      this.renderPanel(s, k, n, instant);
      this.root.querySelectorAll('.miso-pill').forEach((b, j) => { b.classList.toggle('on', j === k); b.classList.toggle('done', j < k); });
      const p = this.root.querySelector('.miso-prev'), q = this.root.querySelector('.miso-next');
      if (p) p.disabled = k === 0;
      if (q) q.disabled = k === n - 1;
      try { parent.postMessage({ madsIso: 'step', step: k + 1, count: n, id: this.lesson.id }, '*'); } catch (e) { /* cross-origin */ }
    }
    renderPanel(s, k, n, instant) {
      const body = [].concat(s.body || []).map((p) => `<p>${md(p)}</p>`).join('');
      let code = '';
      if (s.code) {
        const c = typeof s.code === 'string' ? { text: s.code } : s.code;
        code = `<pre class="miso-code"${c.lang ? ` data-lang="${esc(c.lang)}"` : ''}><code>${esc(c.text)}</code></pre>`;
      }
      const note = s.note ? `<div class="miso-note miso-note--${esc(s.noteTone || 'insight')}">${md(s.note)}</div>` : '';
      const kind = s.kind ? `<span class="miso-kind miso-kind--${esc(s.kind)}">${esc(KIND[s.kind] || s.kind)}</span>` : '';
      this.panel.innerHTML = `<div class="miso-meta"><span>Step ${k + 1} of ${n}</span>${kind}</div><h2>${md(s.title || '')}</h2><div class="miso-body">${body}</div>${code}${note}`;
      this.panel.scrollTop = 0;
      this.fitSlide(!instant);
    }
    fitSlide(animate) {
      const slide = this.root.dataset.layout === 'slide';
      const nav = this.root.querySelector('.miso-nav');
      const v = slide ? { left: this.panel.offsetWidth + 20, bottom: nav ? nav.offsetHeight + 16 : 0 } : { left: 0, bottom: 0 };
      const o = this.stage.inset || {};
      if (v.left !== o.left || v.bottom !== o.bottom) { this.stage.inset = v; this.stage.fitCam(animate); }
    }
    play(every) {
      this.stop();
      this.root.classList.add('playing');
      if (this.playBtn) this.playBtn.innerHTML = '&#10073;&#10073;';
      this.timer = setInterval(() => {
        if (this.i >= this.lesson.steps.length - 1) this.go(0); else this.go(this.i + 1);
      }, every * 1000);
    }
    stop() {
      if (!this.timer) return;
      clearInterval(this.timer); this.timer = null;
      this.root.classList.remove('playing');
      if (this.playBtn) this.playBtn.innerHTML = '&#9654;';
    }
  }

  // ------------------------------------------------------------------ public
  const MadsIso = {
    TYPES, PALETTE, P, K, prism, faceText,
    type, // register a custom entity type
    lesson(def) {
      const start = () => {
        const opts = params();
        theme = opts.theme || def.theme || 'light';
        document.documentElement.dataset.misoTheme = theme;
        if (opts.embed) document.documentElement.classList.add('miso-embed');
        let root = document.getElementById('miso');
        if (!root) { root = document.createElement('div'); root.id = 'miso'; document.body.appendChild(root); }
        MadsIso.player = new Player(root, def, opts);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    },
  };
  window.MadsIso = MadsIso;
})();
