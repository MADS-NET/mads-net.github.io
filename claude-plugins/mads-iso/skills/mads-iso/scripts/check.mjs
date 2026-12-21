#!/usr/bin/env node
// Check a lesson and (optionally) screenshot every step of its built HTML.
//
//   node check.mjs lesson.js                      # static checks only
//   node check.mjs lesson.js --shots out_dir      # + build, open headless, one PNG per step
//        [--width 1280 --height 720] [--layout wide|stack|slide|stage] [--browser /path/to/chromium]
//
// Static checks: unknown entity types, `on`/link/flow references to missing ids, footprint
// overlaps between floor-standing entities, steps without title/body.
// Screenshots need Playwright (`npm i -D playwright` or a global install). Look at the PNGs:
// they are the only way to see overlaps of labels, cramped layouts and camera framing.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
if (!args[0]) { console.log('usage: node check.mjs lesson.js [--shots dir]'); process.exit(1); }
const src = resolve(args[0]);

// ---- load the lesson with a stub engine
const TYPES = {
  box: [2, 2, 1], agent: [2.2, 2.2, 1.1], broker: [3.2, 3.2, 1.4], plugin: [1.5, 0.34, 1], deck: [6, 4, 0.35],
  host: [9, 7, 0.12], db: [2, 2, 1.6], doc: [2.8, 0.14, 2.6], screen: [2.4, 1.4, 2], sensor: [1.4, 1.4, 0.6], label: [0, 0, 0],
};
const FLOOR = new Set(['deck', 'host', 'label']);
let def = null;
const custom = new Set();
const sandbox = { MadsIso: { lesson: (d) => { def = d; }, type: (n) => custom.add(n), P: () => [0, 0], prism() {}, faceText() {}, K: 26, TYPES: {}, PALETTE: {} }, console };
sandbox.window = sandbox;
vm.runInNewContext(readFileSync(src, 'utf8'), sandbox, { filename: src });
if (!def) { console.error('✗ the file never calls MadsIso.lesson({...})'); process.exit(2); }

const errors = [], warns = [];
const merge = (base = {}, over = {}) => {
  const out = {};
  for (const k of Object.keys(base)) out[k] = { ...base[k] };
  for (const k of Object.keys(over)) { if (over[k] === null || over[k]?.hide) delete out[k]; else out[k] = { ...(out[k] || {}), ...over[k] }; }
  return out;
};
if (!def.title) warns.push('lesson has no title');
if (!Array.isArray(def.steps) || !def.steps.length) errors.push('lesson has no steps');
(def.steps || []).forEach((s, i) => {
  const tag = `step ${i + 1}${s.short ? ` (${s.short})` : ''}`;
  if (!s.title) warns.push(`${tag}: no title`);
  if (!s.body) warns.push(`${tag}: no body text`);
  if (s.short && s.short.length > 18) warns.push(`${tag}: short label "${s.short}" is long for a step pill (≤ 18 chars reads best)`);
  const sc = s.scene || {};
  const ents = merge(sc.replace ? {} : def.base?.entities, sc.entities);
  const links = merge(sc.replace ? {} : def.base?.links, sc.links);
  if (!Object.keys(ents).length) warns.push(`${tag}: empty scene`);
  const pos = {};
  const resolveE = (id, seen = new Set()) => {
    if (pos[id]) return pos[id];
    const e = ents[id];
    const t = e.type || 'box';
    if (!TYPES[t] && !custom.has(t)) errors.push(`${tag}: entity "${id}" has unknown type "${t}"`);
    const [w0, d0, h0] = TYPES[t] || [2, 2, 1];
    const w = e.w ?? w0, d = e.d ?? d0, h = e.h ?? h0;
    let [x, y] = e.at || [0, 0], z = e.z || 0;
    if (e.on) {
      if (!ents[e.on]) errors.push(`${tag}: "${id}" sits on missing entity "${e.on}"`);
      else if (seen.has(e.on)) errors.push(`${tag}: "${id}" has a circular "on" chain`);
      else { seen.add(id); const p = resolveE(e.on, seen); if (!e.at) { x = (p.w - w) / 2; y = (p.d - d) / 2; } x += p.x; y += p.y; z += p.z + p.h; }
    }
    return (pos[id] = { x, y, z, w, d, h, t, on: e.on });
  };
  Object.keys(ents).forEach((id) => resolveE(id));
  // overlaps: in world space (boxes inside each other) and on screen (silhouette + caption/badge)
  const solid = Object.entries(pos).filter(([, p]) => !FLOOR.has(p.t) && !p.on);
  for (let a = 0; a < solid.length; a++) for (let b = a + 1; b < solid.length; b++) {
    const [ia, A] = solid[a], [ib, B] = solid[b];
    const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
    const oy = Math.min(A.y + A.d, B.y + B.d) - Math.max(A.y, B.y);
    const oz = Math.min(A.z + A.h, B.z + B.h) - Math.max(A.z, B.z);
    if (ox > 0.01 && oy > 0.01 && oz > 0.01) { warns.push(`${tag}: "${ia}" and "${ib}" overlap in space`); continue; }
    const sa = silhouette(A, ents[ia]), sb = silhouette(B, ents[ib]);
    if (sa.some((pa) => sb.some((pb) => convexOverlap(pa, pb)))) warns.push(`${tag}: "${ia}" and "${ib}" overlap on screen (body, caption or badge) — move them apart`);
  }
  for (const [id, l] of Object.entries(links)) {
    if (!ents[l.from]) errors.push(`${tag}: link "${id}" starts at missing entity "${l.from}"`);
    if (!ents[l.to]) errors.push(`${tag}: link "${id}" ends at missing entity "${l.to}"`);
  }
  (sc.flows || []).forEach((f, k) => {
    if (!f.route || !f.route.length) errors.push(`${tag}: flow #${k + 1} has no route`);
    for (const h of f.route || []) {
      const id = (typeof h === 'string' ? h : h.link || '').replace(/^-/, '');
      if (!links[id]) errors.push(`${tag}: flow #${k + 1} uses missing link "${id}"`);
    }
  });
  (sc.fx || []).forEach((f, k) => {
    if (!['pulse', 'broadcast', 'label'].includes(f.kind)) errors.push(`${tag}: fx #${k + 1} has unknown kind "${f.kind}"`);
    if (f.at && !ents[f.at]) errors.push(`${tag}: fx #${k + 1} points at missing entity "${f.at}"`);
  });
  if (sc.cam?.focus) sc.cam.focus.forEach((id) => { if (!ents[id]) errors.push(`${tag}: cam.focus names missing entity "${id}"`); });
});

// ---- screen-space helpers (same projection as the engine: 26 px per unit)
function proj(x, y, z) { const C = Math.cos(Math.PI / 6), K = 26; return [(x - y) * C * K, (x + y) * 0.5 * K - z * K]; }
function silhouette(p, e) {
  const { x, y, z, w, d, h } = p;
  const hull = [proj(x, y, z + h), proj(x + w, y, z + h), proj(x + w, y, z), proj(x + w, y + d, z), proj(x, y + d, z), proj(x, y + d, z + h)];
  const out = [hull];
  const rect = (cx, cy, hw, hh) => [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]];
  if (e.caption) { const c = proj(x + w / 2, y + d, z); out.push(rect(c[0], c[1] + 16, e.caption.length * 3.2 + 6, 10)); }
  if (e.badge) { const c = proj(x + w / 2, y + d / 2, z + h), t = proj(x, y, z + h); out.push(rect(c[0], t[1] - 14, e.badge.length * 3.2 + 6, 10)); }
  return out;
}
function convexOverlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length];
    const nx = y2 - y1, ny = x1 - x2;
    const pa = A.map(([x, y]) => x * nx + y * ny), pb = B.map(([x, y]) => x * nx + y * ny);
    if (Math.max(...pa) <= Math.min(...pb) + 1 || Math.max(...pb) <= Math.min(...pa) + 1) return false;
  }
  return true;
}

warns.forEach((w) => console.log('⚠ ' + w));
errors.forEach((e) => console.log('✗ ' + e));
console.log(errors.length ? `✗ ${errors.length} error(s), ${warns.length} warning(s)` : `✓ static checks passed (${def.steps.length} steps, ${warns.length} warning(s))`);
if (errors.length) process.exit(2);

// ---- screenshots
const shots = opt('--shots');
if (!shots) process.exit(0);
const outDir = resolve(shots);
mkdirSync(outDir, { recursive: true });
const html = join(outDir, '_preview.html');
execFileSync(process.execPath, [join(here, 'build.mjs'), src, '-o', html, '--no-fonts'], { stdio: 'inherit' });

let chromium;
const req = createRequire(join(process.cwd(), 'noop.js'));
for (const name of ['playwright', 'playwright-core', '@playwright/test']) {
  try { ({ chromium } = req(name)); break; } catch (e) { /* next */ }
  try { ({ chromium } = createRequire(import.meta.url)(name)); break; } catch (e) { /* next */ }
}
if (!chromium) { console.log('! Playwright not found: static checks only. Install it with `npm i -D playwright` to get screenshots.'); process.exit(0); }
const W = +opt('--width', 1280), H = +opt('--height', 720), layout = opt('--layout', 'auto');
const launch = {};
if (opt('--browser')) launch.executablePath = opt('--browser');
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const problems = [];
page.on('pageerror', (e) => problems.push('page error: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
const n = def.steps.length;
for (let i = 1; i <= n; i++) {
  await page.goto(pathToFileURL(html).href + `?step=${i}&layout=${layout}`);
  await page.waitForFunction(() => window.__misoReady === true);
  await page.waitForTimeout(+opt('--wait', 1400));
  const f = join(outDir, `step-${String(i).padStart(2, '0')}.png`);
  await page.screenshot({ path: f });
  console.log('  shot ' + f);
}
await browser.close();
problems.forEach((p) => console.log('✗ ' + p));
writeFileSync(join(outDir, 'report.txt'), [...warns.map((w) => 'warn: ' + w), ...problems].join('\n') + '\n');
process.exit(problems.length ? 3 : 0);
