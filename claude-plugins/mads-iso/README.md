# mads-iso — isometric animations for the MADS docs

A Claude Code plugin with one skill, `mads-iso`, that writes step-by-step isometric animations
explaining MADS concepts. Each animation is a single self-contained HTML file that you ship next to
a Quarto page or RevealJS deck and embed with an `<iframe>`.

## Install

```sh
claude plugin marketplace add MADS-NET/mads-net.github.io
claude plugin install mads-iso@mads-net
```

or, from a clone, `claude --plugin-dir claude-plugins/mads-iso`.

Then ask, for example: *"Animate how `mads federate` bridges two networks, for manual/federate.qmd"*,
or invoke it explicitly with `/mads-iso:mads-iso`.

## By hand

```sh
S=claude-plugins/mads-iso/skills/mads-iso
node $S/scripts/check.mjs $S/examples/pubsub.js --shots /tmp/shots   # checks + one PNG per step
node $S/scripts/build.mjs $S/examples/pubsub.js -o guides/iframes/pubsub.html
node $S/scripts/reveal-include.mjs presentations/               # RevealJS keyboard sync
```

`build.mjs` needs only Node ≥ 18. `check.mjs` needs Playwright for the screenshots.
See `skills/mads-iso/references/` for the lesson format, the MADS visual vocabulary and the
embedding snippets.
