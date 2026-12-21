# Lesson file format (mads-iso)

A lesson is one plain JavaScript file that calls `MadsIso.lesson({...})` once. It is plain JS on
purpose: use constants, spreads and small helper functions to avoid repeating positions.

```js
MadsIso.lesson({
  id: 'pubsub',                      // used in postMessage events
  title: 'How a message travels through MADS',
  summary: 'One sentence, **markdown-lite** allowed.',
  theme: 'light',                    // default; ?theme=dark overrides
  base: { entities: {...}, links: {...} },   // shared by every step
  steps: [ step, step, ... ],        // 4–7 steps reads best
});
```

## Step

| key | meaning |
|---|---|
| `short` | label on the step pill, ≤ 18 characters ("Settings", "Publish") |
| `kind` | chip in the text panel: `concept`, `how`, `example`, `warning`, `try`, `summary` |
| `title` | heading of the panel |
| `body` | string or array of paragraphs. Markdown-lite: `**bold**`, `*em*`, `` `code` ``, `[link](url)` |
| `code` | `'text'` or `{ lang, text }`: a dark code block under the body (ini, sh, json, C++) |
| `note` | one callout under the code; `noteTone: 'warning'` makes its bar pink |
| `scene` | what the stage shows (below) |

## Scene

```js
scene: {
  entities: { id: {...} | null },   // merged onto base.entities, per id (partial objects are fine)
  links:    { id: {...} | null },   // merged onto base.links
  flows:    [ ... ],                // packets for this step only
  fx:       [ ... ],                // pulses, broadcasts, floating labels for this step only
  cam:      { focus: ['id', ...], pad: 0.1, maxZoom: 1.6 },
  replace:  false,                  // true: ignore base entirely for this step
}
```

Merging: `src: { highlight: true }` keeps everything `base.entities.src` had and adds a highlight.
`src: null` (or `{ hide: true }`) removes it for this step. Between steps, entities that persist
**tween** (position, height, opacity), new ones drop in, removed ones fade out, and the camera
re-frames. Design steps as small edits of one stable layout: that is what makes it feel animated.

## Coordinates

World units on an isometric grid, 26 px per unit. `at: [x, y]` is the entity's **min corner** on
the floor; `z` lifts it. On screen, **+x runs down-right** and **+y runs down-left**; so:

- left of the screen = small x, large y; right = large x, small y
- a row that reads left→right on screen: step along `(+1, -1)`
- a column that reads top→bottom on screen: step along `(+1, +1)`
- things with larger `x + y` are in front

Leave ≥ 1.5 units between boxes that carry captions, ≥ 3 units where badges stack vertically.
`check.mjs` warns about overlaps on screen; trust its warnings and the screenshots over intuition.

`on: 'parentId'` stacks an entity on top of another: its `at` becomes relative to the parent's corner
and its z starts at the parent's top. Without `at` it is centred on the parent. Use it for a plugin
cartridge inside an agent, things on a deck, a device on a host.

## Entity types

Common keys: `type`, `at`, `z`, `w`, `d`, `h` (size along x, y, z), `color` (palette name or hex),
`label` (on the top face), `side` (on the front-left face), `caption` (pill under the entity, use it
for the command: `mads logger`), `badge` + `badgeColor` (pill above it, use it for topics:
`sub: ""`), `highlight` (`true` or a colour: pulsing outline and ring), `dim` (fade to 28%),
`opacity`, `along: 'x'|'y'` (top-label direction), `labelSize`, `noShadow`,
`radius` (corner radius in world units: every box has rounded vertical edges, by default
`min(0.26, 0.16 × the shorter side)`; `0` gives sharp corners — keep the default unless asked).

| type | default size w×d×h | what it is | own keys |
|---|---|---|---|
| `broker` | 3.2×3.2×1.4, orange | the MADS broker, with port plates on its front | `ports` (default `['9090','9091','9092']`; `[]` hides them) |
| `agent` | 2.2×2.2×1.1 | any agent; colour comes from `role` | `role`: `source`, `filter`, `sink`, `broker`, `neutral`; `led` (true or colour: blinking status light). The role is printed on the side unless `side` says otherwise |
| `plugin` | 1.5×0.34×1.0, amber | a `.plugin` cartridge; put it `on` an agent | `label` (mono, on its face) |
| `box` | 2×2×1 | generic block (a machine, a device, a buffer) | — |
| `db` | 2×2×1.6, green | a database cylinder (MongoDB, HDF5 file store) | — |
| `doc` | 2.8×0.14×2.6, white | a standing file, e.g. `mads.ini` | `lines`: up to 6 short strings; lines starting with `[` are orange |
| `screen` | 2.4×1.4×2.0, dark | a monitor/terminal (feedback, dashboard, TUI) | `lines` (green mono text), `glow` (screen colour), `ink` |
| `sensor` | 1.4×1.4×0.6 | a field device with a moving gauge | — |
| `deck` | 6×4×0.35, white | low platform under a group (floor layer) | `label` (engraved on top), `labelAt`, `side` |
| `host` | 9×7×0.12, dashed | a computer / network boundary (floor layer, translucent) | `label` (e.g. `LAB PC`), `labelAt: [x, y]` local position of the label |
| `label` | — | floating text (top layer) | `text`, `style: 'chip'`, `color`, `size` |

Palette names: `broker` (MADS orange), `source` (blue), `filter` (green), `sink` (purple),
`db` (green), `warn` (amber), `danger` (pink), `ice` (blue-grey), `neutral`, `paper`, `ink`, `dark`.
Keep the role colours consistent across all lessons; readers learn them.

Custom types: `MadsIso.type('name', { defaults, draw(g, e), layer?, hull? })` before
`MadsIso.lesson(...)`, drawing with `MadsIso.prism(g, w, d, h, color)` and
`MadsIso.faceText(g, face, cx, cy, cz, text, opts)`. Add the default size to `TYPES` in
`check.mjs` too. Prefer composing existing types (`on:` stacking) first.

## Links

```js
links: { 'l-src': { from: 'src', to: 'broker', color: 'source', style: 'pipe', label: 'tcp' } }
```

| key | meaning |
|---|---|
| `from`, `to` | entity ids. The line is clipped at both footprints |
| `route` | `'auto'` (default): a Z-shaped path whose long run follows the axis with the wider gap between the boxes, with **both bends halfway across that gap**; straight when the boxes face each other. Others: `'xyx'` / `'yxy'` (force the axis; bends still at mid distance), `'xy'` / `'yx'` (one bend, at the target's centre line), `'direct'` (diagonal on screen: avoid), or `via: [[x,y], ...]` |
| `mid` | override the world coordinate of the middle leg. Rarely needed: bends belong at mid distance; don't pull them next to one end |
| `a`, `b` | `[dx, dy]` offsets of the start/end from the entity centres |
| `z`, `za`, `zb` | height of the line (default 0.25 above each entity's base) |
| `style` | `pipe` (default, a ZeroMQ socket connection), `wire` (thin, physical cable/serial), `dash` (anything else: logical relation, UDP broadcast, ipc) |
| `color` | palette name or hex |
| `label` | pill at the middle of the longest leg |

## Flows (packets)

```js
flows: [
  { route: ['l-src', 'l-fb'], label: 'sensors', color: 'source', every: 3, delay: 0 },
  { route: ['l-src', { link: 'l-flt', reject: 0.25 }], label: 'sensors', every: 3 },
  { route: [{ link: '-l-src', label: '[thermo]?', color: 'ink' }, { link: 'l-src', label: 'settings', color: 'warn' }] },
]
```

A flow is one packet (a small cube with a label) that walks the links of `route` in order and repeats.

- `'-id'` walks a link backwards.
- a hop object overrides `label`/`color` for that hop; `reject: true | 0..1` stops the packet at
  that fraction of the hop and shows a red ✕ (a filtered or refused message).
- `every` (s) is the repeat period, `delay` (s) the start offset; flows with the same `every` and
  staggered `delay` make request/response and pipelines read in order.
- `speed` (units/s, default 7), `gap` (s between hops, 0.15), `once: true` (no repeat).
- Fan-out = several flows with the same route prefix and the same timing.

## Fx

```js
fx: [
  { kind: 'pulse', at: 'broker', every: 2, color: 'broker' },      // ring on the floor around it
  { kind: 'broadcast', at: 'broker', every: 1.6, radius: 9 },      // 3 dashed rings spreading out
  { kind: 'label', at: 'src', text: 'restart', color: 'danger', dx: 0, dy: 0 },  // bobbing pill above
]
```

## Camera

By default the camera fits everything visible, with room for labels, and never zooms in more than
`maxZoom` (1.6). `cam.focus` frames only some ids (the rest stays visible around them, cropped);
use it to zoom into a detail, then zoom out again in the next step.
