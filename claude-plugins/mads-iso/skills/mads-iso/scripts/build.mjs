#!/usr/bin/env node
// Build one standalone, self-contained HTML animation from a lesson file.
//
//   node build.mjs path/to/lesson.js [-o path/to/out.html] [--no-fonts]
//
// The output inlines the engine (JS + CSS) and the lesson, so it can be copied next to any
// Quarto page or RevealJS deck and embedded with an <iframe>. Only the Google Fonts link is
// external (drop it with --no-fonts; system fonts are used then).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const engineDir = resolve(here, '../assets/engine');
const args = process.argv.slice(2);
if (!args.length || args.includes('-h') || args.includes('--help')) {
  console.log('usage: node build.mjs lesson.js [-o out.html] [--no-fonts]');
  process.exit(args.length ? 0 : 1);
}
const src = resolve(args[0]);
const oi = args.indexOf('-o');
const out = oi > 0 ? resolve(args[oi + 1]) : src.replace(/\.(m?js)$/, '') + '.html';
const fonts = !args.includes('--no-fonts');

const lesson = readFileSync(src, 'utf8');
const js = readFileSync(join(engineDir, 'mads-iso.js'), 'utf8');
const css = readFileSync(join(engineDir, 'mads-iso.css'), 'utf8');
const title = (lesson.match(/title\s*:\s*['"`]([^'"`]+)['"`]/) || [, basename(src)])[1];
const noClose = (s) => s.replace(/<\/script/gi, '<\\/script');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title.replace(/</g, '&lt;')}</title>
<meta name="generator" content="mads-iso">
${fonts ? `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500&family=Open+Sans:wght@400;600&family=Rubik:wght@400;500;600&display=swap" rel="stylesheet">` : ''}
<style>
${css}
</style>
</head>
<body>
<div id="miso"></div>
<script>
${noClose(js)}
</script>
<script>
${noClose(lesson)}
</script>
</body>
</html>
`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`built ${out} (${(html.length / 1024).toFixed(1)} KiB)`);
