#!/usr/bin/env node
// Write mads-iso-reveal.html: the RevealJS bridge wrapped in a <script>, ready for
//   format: revealjs: include-after-body: mads-iso-reveal.html
//
//   node reveal-include.mjs [out-dir-or-file]      (default: ./mads-iso-reveal.html)
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let out = resolve(process.argv[2] || '.');
try { if (statSync(out).isDirectory()) out = join(out, 'mads-iso-reveal.html'); } catch (e) { /* a file path */ }
const js = readFileSync(resolve(here, '../assets/engine/mads-iso-reveal.js'), 'utf8');
writeFileSync(out, `<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>\n`);
console.log('wrote ' + out);
