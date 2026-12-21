# Drawing MADS: a visual vocabulary

One picture language for every MADS animation, so a reader who has seen one can read the next.
The facts below were checked against the MADS manual (mads-net.github.io/manual) in December 2026.
**Re-check any fact you put in a step against the current docs or source before you use it**:
ports, key names and defaults change between versions. Grep the docs repo or the MADS repo
(`mads.ini`, `src/`) rather than trusting this page or your memory.

## Who is who

| MADS thing | entity | colour | notes |
|---|---|---|---|
| broker (`mads broker`) | `broker` | `broker` (orange) | one per network, always in the middle of the scene; ports 9090 frontend (XSUB), 9091 backend (XPUB), 9092 settings |
| source agent | `agent`, `role: 'source'` | blue | `label` = the agent's name (its ini section), `caption` = the command (`mads source`, `mads perf_assess`) |
| filter agent | `agent`, `role: 'filter'` | green | subscribes and republishes |
| sink agent | `agent`, `role: 'sink'` | purple | feedback, logger, dashboards, actuators |
| plugin | `plugin` `on:` the agent | amber | label = plugin name without `.plugin`; the agent is the generic loader (`mads source/filter/sink`, Rust: `mads rsource/…`) |
| monolithic agent (C++ `Mads::Agent`, Python) | `agent` with no plugin, `side: 'C++'` / `'python'` | by role | |
| `mads.ini` | `doc` near the broker | white | the broker owns it and serves sections; lines starting `[` are sections |
| MongoDB / storage | `db` | green | `mads logger` writes to it; `replay.plugin` reads it back |
| a computer | `host` under its agents | `ice`, or another tint per machine | label in capitals: `LAB PC`, `RASPBERRY PI` |
| field device / sensor | `sensor`, linked with `style: 'wire'` | neutral | cable = serial/USB/fieldbus, not ZeroMQ |
| console output, TUI, dashboard | `screen` with `lines` | dark | |
| second network (federate) | a second `broker` on its own `host` | orange | `mads federate` is an agent with links to *both* brokers |
| dealer / workers | `agent`s; PUSH/PULL as `pipe` links with `label: 'push :9093'` | filter green | dealer subscribes like any agent and round-robins to workers |

## Links mean sockets

- `style: 'pipe'` = a ZeroMQ connection to the broker. Colour it by who publishes on it when that
  helps (`source` blue for the source's link), else leave it neutral.
- `style: 'dash'` = not a data socket: UDP discovery, ipc shortcuts, "reads its section", a relation.
- `style: 'wire'` = a physical cable to hardware.
- Agents **never** link to each other in pub/sub: every data link ends at the broker. The only
  agent-to-agent links are dealer→worker (PUSH/PULL) and hardware wires. Drawing a source→sink
  arrow directly is the most common mistake: it teaches the wrong model.

## Packets mean messages

- `label` = the **topic** (`sensors`), not the payload. Show the payload in the step's code block.
- Colour = the publisher's role colour, so a reader can follow a message through a filter as it
  changes colour (blue `sensors` in, green `smooth` out).
- Settings traffic: request in `ink`, reply in `warn` (amber), labelled `[section]?` / `settings`.
- A subscriber that does not match: `reject` near the broker end (0.2–0.3), because the broker's
  XPUB socket does the filtering; the message never reaches that agent.
- Badges carry subscriptions and publications: `badge: 'sub: ""'`, `'pub: sensors'`,
  `'sensors → smooth'` (on the plugin, when a plugin sticks out of the agent).

## Facts that are easy to get wrong

- Topic filtering is ZeroMQ **prefix** matching: `""` matches everything, `sens` matches `sensors`.
- The broker is **payload-opaque**: it never parses or rewrites payloads (JSON, MsgPack, Snappy all
  pass through unchanged).
- Reserved topics start with `:` (`:control`, `:agent_event`, `:clocksync`, `:subscriptions`).
- Settings come from the broker's settings socket; with `-r [room]` the agent finds the broker by
  its UDP broadcast on port **39092**, once per second (MADS's own protocol, not mDNS/Zeroconf).
- Agents on the broker's host switch to `ipc://` endpoints automatically; remote agents use tcp.
- The loop pace is `time_step` (ms) or `time_step_us`; there is no `period` key for generic agents.
- `mads logger` subscribes to every topic; `mads federate` is the only bridge between two brokers.

## Layout conventions

- Data flows left → right on screen: sources on the left (small x, large y), broker in the
  middle, subscribers on the right, storage at the far right/bottom.
- Fan-out subscribers stand in a screen column: step `(+5, +5)` between them and leave `route` on
  its default, so every link bends halfway between the broker and its subscriber.
- Direction changes in a link always happen at mid distance along the orthogonal run, never right
  next to one box. The default route does this; check it in the screenshots after any `mid`/`via`.
- Keep one stable layout for the whole lesson (`base`) and change it a little per step: dim what is
  not being discussed (`dim: true`), highlight what is (`highlight`), add one new element at a time.
- Step 1 shows only the protagonist (usually the broker) and builds the scene from there.
