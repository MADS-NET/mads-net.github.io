# Embedding an animation

Every animation is **one standalone HTML file** (engine, styles and lesson inlined). Ship it next to
the Quarto document that uses it, typically in an `iframes/` or `anim/` folder, and embed it with an
`<iframe>`. Only the Google Fonts link is external; build with `--no-fonts` for fully offline use.

## Quarto HTML page

Quarto does not copy files that only an iframe references: list them under `resources`.

```markdown
---
title: "Message routing"
resources:
  - iframes/pubsub.html
---

<iframe src="iframes/pubsub.html?embed" width="100%" height="640" style="border:0"
        title="How a message travels through MADS" loading="lazy"></iframe>
```

- `?embed` hides the title block (the page already has one) and makes the background transparent.
- Height: 600–680 px for the wide layout (≥ 860 px wide: stage left, text right). Below 860 px the
  player stacks the text under the stage, so on narrow pages give it ~900 px or use `layout=stage`.

## RevealJS slides

```markdown
---
format:
  revealjs:
    include-after-body: mads-iso-reveal.html
resources:
  - anim/pubsub.html
---

## How a message travels

<iframe data-src="anim/pubsub.html?layout=slide&embed" data-iso-sync data-iso-steps="6"
        width="100%" height="560" style="border:0"></iframe>
```

- `layout=slide`: the stage fills the frame, the text sits in a translucent column on the left and
  the camera keeps the scene clear of it. `layout=stage` drops the text entirely (you talk over it).
- `data-iso-sync` + `mads-iso-reveal.html` (made by `scripts/reveal-include.mjs`): the deck's own
  → / space keys walk through the animation's steps (invisible fragments are added for you), then
  move to the next slide; ← walks back. `data-iso-steps` lets the fragments exist before the iframe
  loads; without it they are added when the animation reports its step count.
- Use `data-src` (lazy) rather than `src` so a deck with many animations stays light.
- Full-slide animation: an untitled slide (`## {.nostretch}`) with `height="700"` on a 1050×700
  deck. Avoid `background-iframe`: background frames do not get keyboard sync.

## URL parameters

| param | values | effect |
|---|---|---|
| `step` | 1…n | start at this step |
| `layout` | `auto` (default), `wide`, `stack`, `slide`, `stage` | player layout |
| `embed` | (flag) | no title block, transparent page |
| `chrome` | `1` / `0` | force the title block on or off |
| `nav` | `0` | hide the step bar (drive it from outside) |
| `autoplay` | seconds | advance by itself, looping |
| `theme` | `light`, `dark` | colour theme (use `dark` with dark Reveal themes) |

## Controlling it from the host page

The player listens to `postMessage`:

```js
iframe.contentWindow.postMessage({ madsIso: 'goto', step: 3 }, '*'); // also 'next', 'prev', 'play', 'pause'
```

and announces itself and every step change to its parent:

```js
{ madsIso: 'ready', count: 6, id: 'pubsub' }
{ madsIso: 'step', step: 3, count: 6, id: 'pubsub' }
```

Inside the frame: ← / → change step, space plays/pauses. `prefers-reduced-motion` turns off tweens
and the blinking decorations.
