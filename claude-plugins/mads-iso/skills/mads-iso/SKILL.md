---
name: mads-iso
description: Create step-by-step isometric SVG animations that explain MADS (Multi-Agent Distributed System) concepts, as standalone HTML files embedded by iframe in Quarto HTML pages and RevealJS slides. Use when asked to animate, illustrate or visualize how MADS works (broker, agents, plugins, topics, settings, discovery, logger, federate, dealer/worker...), or to add an animated explainer to the MADS docs or a MADS talk.
---

# MADS isometric animations

An animation here is a short **lesson**: 4–7 steps, each with a scene on an isometric stage
(boxes for agents, pipes for sockets, packets for messages) and a few sentences of text. One
stable layout is edited a little per step and the engine tweens between steps, so the reader sees
the system *change*. Output: one self-contained `.html` per lesson, shipped next to its `.qmd`.

Files in this skill (paths relative to this SKILL.md):

| path | what |
|---|---|
| `references/scene-format.md` | the lesson schema: steps, entities, links, flows, fx, camera. **Read it before writing a lesson.** |
| `references/mads-vocabulary.md` | how each MADS concept is drawn, colour roles, facts that are easy to get wrong. **Read it before writing a lesson.** |
| `references/embedding.md` | iframe snippets for Quarto HTML and RevealJS, URL params, postMessage API |
| `assets/templates/lesson-template.js` | starting point for a new lesson |
| `examples/pubsub.js` | a complete 6-step lesson (broker, settings, publish, subscribe, pipeline, hosts) |
| `scripts/build.mjs` | `lesson.js` → standalone `.html` (engine inlined) |
| `scripts/check.mjs` | static checks + one PNG per step (needs Playwright) |
| `scripts/reveal-include.mjs` | writes `mads-iso-reveal.html` for RevealJS keyboard sync |
| `assets/engine/` | the engine (`mads-iso.js`, `.css`) and the RevealJS bridge; edit only to add a capability |

## Workflow

1. **Pin down the concept and its facts.** Find the page in the MADS docs (`mads-net.github.io`
   repo: `manual/*.qmd`, `guides/*.qmd`) or the source (`MADS` repo: `mads.ini`, `src/`) and read
   it. Every port, key, topic and default you show must come from there, not from memory. If the
   user did not say where the animation goes, ask once: which `.qmd` (page or deck)?
2. **Storyboard in text first**, one line per step: what is on stage, what moves, the one idea.
   Start with only the protagonist, add one element per step, end with the full picture or a
   variation. Show the storyboard to the user if the topic is large or ambiguous; otherwise go on.
3. **Write the lesson** from `assets/templates/lesson-template.js` (or copy `examples/pubsub.js`
   when the topic is pub/sub-shaped). Put shared entities and links in `base`; each step only adds,
   removes (`null`), dims or highlights. Keep the lesson file in the docs repo next to its output
   (e.g. `guides/iframes/src/<id>.js`) so it can be edited later.
4. **Check and look.** `node scripts/check.mjs lesson.js --shots /tmp/<id>-shots` (add
   `--layout slide --width 960 --height 540` for a deck). Fix every ✗, and every ⚠ unless it is
   deliberate. Then **open each PNG** and look for: labels on top of each other, a badge hiding a
   label, a pipe crossing a box it doesn't connect, text cut off, a cramped or empty frame. Move
   things (whole units), re-run, look again. Two or three rounds is normal.
5. **Build** `node scripts/build.mjs lesson.js -o <qmd dir>/iframes/<id>.html`.
6. **Embed** with the snippet from `references/embedding.md`, and add the html to the page's
   `resources:` front matter (Quarto won't copy it otherwise). For RevealJS also run
   `node scripts/reveal-include.mjs <deck dir>` once and add `include-after-body`.
7. Tell the user where the files are, what each step shows, and any fact you could not verify.

Running the scripts: Node ≥ 18, no dependencies for `build.mjs`. `check.mjs` finds Playwright
from the current project or a global install (`NODE_PATH=$(npm root -g)`); `--browser <path>` points
it at another Chromium. Without Playwright it still runs the static checks; say that you could not
screenshot, and don't claim the layout was checked.

## Writing the step text

- Title: a statement, sentence case ("Subscribers get only their topics"), not a label ("Subscribers").
- Body: 1–2 short paragraphs, ≤ 45 words each, present tense, second person where natural.
  **Bold** the one new term; `code` for keys, topics, commands. Describe what the reader sees move.
- `code`: the ini section, command or payload that this step's scene shows. ≤ 5 lines.
- `note`: at most one per lesson or two; for the non-obvious consequence ("the broker never opens
  the payload").
- `short`: one or two words; pills show it for the current step only.
- `kind`: `concept` for the idea, `how` for mechanism, `example` for a concrete run, `warning` for a
  pitfall, `summary` for the recap.

## Scene rules of thumb

- Every pub/sub link ends at the broker. Never draw agent → agent for topics.
- Packet label = topic; packet colour = publisher's role colour.
- One new thing per step; dim the bystanders rather than removing them, so the layout stays put.
- Leave ≥ 1.5 units between captioned boxes; columns of subscribers step by `(+5, +5)`.
- Links bend at mid distance between the two boxes (the default route); don't force bends near one end.
- Boxes keep their rounded corners (the house style); don't set `radius: 0`.
- Use `cam.focus` to zoom on a detail for one step, never for every step.
- Don't add custom entity types for one-offs: compose `box`, `on:` stacking, `label` and `badge`.

## Changing the engine

If a lesson needs something the engine lacks (a new shape, a new fx), add it to
`assets/engine/mads-iso.js`, keep it generic, document it in `references/scene-format.md`, add the
default size to `TYPES` in `scripts/check.mjs`, rebuild `examples/pubsub.js` and check that its
screenshots did not change. Rebuild every lesson that should get the change: built HTML files
embed their own copy of the engine and do not update by themselves.
