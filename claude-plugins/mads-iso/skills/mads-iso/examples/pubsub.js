// How a message travels through a MADS network: broker, settings, publish/subscribe, topics.
// Build: node scripts/build.mjs examples/pubsub.js -o pubsub.html
const B = [0, 0]; // broker corner; broker is 3.2 x 3.2, so its centre is (1.6, 1.6)

const base = {
  entities: {
    broker: { type: 'broker', at: B },
    src: { type: 'agent', role: 'source', label: 'thermo', at: [-5, 4.6], caption: 'mads source' },
    fb: { type: 'agent', role: 'sink', label: 'feedback', at: [4.2, -7.4], caption: 'mads feedback' },
    flt: { type: 'agent', role: 'filter', label: 'average', at: [9.4, -2.2], caption: 'mads filter' },
    log: { type: 'agent', role: 'sink', label: 'logger', at: [14.6, 3], caption: 'mads logger' },
  },
  links: {
    'l-src': { from: 'src', to: 'broker', color: 'source', route: 'yx' },
    'l-fb': { from: 'broker', to: 'fb', route: 'xyx', mid: 3.7 },
    'l-flt': { from: 'broker', to: 'flt', route: 'xyx', mid: 3.7 },
    'l-log': { from: 'broker', to: 'log', route: 'xyx', mid: 3.7 },
  },
};

MadsIso.lesson({
  id: 'pubsub',
  title: 'How a message travels through MADS',
  summary: 'Every agent talks to one **broker**. It hands out the settings, then relays each message from the publishers to the subscribers whose topics match.',
  base,
  steps: [
    {
      short: 'The broker', kind: 'concept', title: 'One broker in the middle',
      body: [
        'A MADS network has exactly **one broker**. Agents never connect to each other: each one connects to the broker, so you can start, stop or move them in any order.',
        'The broker binds three sockets: a **frontend** where publishers send (`XSUB`, port 9090), a **backend** where subscribers listen (`XPUB`, 9091) and a **settings** service (9092).',
      ],
      code: { lang: 'sh', text: 'mads broker          # always start it first' },
      scene: {
        entities: { src: null, fb: null, flt: null, log: null },
        links: { 'l-src': null, 'l-fb': null, 'l-flt': null, 'l-log': null },
        fx: [{ kind: 'pulse', at: 'broker', every: 2.2 }],
        cam: { maxZoom: 1.3 },
      },
    },
    {
      short: 'Settings', kind: 'how', title: 'Agents ask the broker for their settings',
      body: [
        'The broker owns the one `mads.ini`. When an agent starts, it asks the settings socket for **its own section**, so the whole fleet shares one configuration file.',
        'Edit the file and the broker serves the new version: there is no copy to keep in sync on each machine.',
      ],
      code: { lang: 'toml', text: '[thermo]\npub_topic = "sensors"\ntime_step = 100   # ms' },
      scene: {
        entities: {
          ini: { type: 'doc', at: [-4.4, -3], caption: 'mads.ini', lines: ['[thermo]', 'pub_topic=…', '[average]', 'sub_topic=…', '[logger]'] },
          fb: null, log: null,
        },
        links: { 'l-fb': null, 'l-log': null },
        flows: [
          { route: [{ link: '-l-src', label: '[thermo]?' , color: 'ink' }, { link: 'l-src', label: 'settings', color: 'warn' }], every: 4.2 },
          { route: [{ link: 'l-flt', label: 'settings', color: 'warn' }], delay: 1.8, every: 4.2 },
        ],
      },
    },
    {
      short: 'Publish', kind: 'how', title: 'A source publishes on a topic',
      body: [
        'Every message is a pair: a **topic** and a JSON payload. The source `thermo` publishes on `sensors` and does not know, or care, who is listening.',
        'The message goes into the broker\'s frontend and nowhere else.',
      ],
      code: { lang: 'json', text: '// topic: "sensors"\n{ "temp": 21.4, "ts": 1734700000 }' },
      scene: {
        entities: { src: { highlight: 'source', badge: 'pub: sensors', badgeColor: 'source' }, fb: { dim: true }, flt: { dim: true }, log: { dim: true } },
        flows: [{ route: ['l-src'], label: 'sensors', color: 'source', every: 1.6 }],
      },
    },
    {
      short: 'Subscribe', kind: 'how', title: 'Subscribers get only their topics',
      body: [
        'Each agent lists the topics it wants in `sub_topic`. The broker forwards a message only to the subscribers whose filter matches; `feedback` and `logger` use `""`, which matches everything.',
        'Matching is by **prefix**: a subscription to `sens` would also get `sensors`. Here `average` asks for `alarms`, so it never sees this message.',
      ],
      code: { lang: 'toml', text: '[feedback]\nsub_topic = [""]\n[average]\nsub_topic = ["alarms"]' },
      note: 'The broker never opens the payload. It reads the topic frame and relays the rest as opaque bytes.',
      scene: {
        entities: {
          fb: { badge: 'sub: ""', badgeColor: 'sink' }, log: { badge: 'sub: ""', badgeColor: 'sink' },
          flt: { badge: 'sub: alarms', badgeColor: 'filter', dim: true },
        },
        flows: [
          { route: ['l-src', 'l-fb'], label: 'sensors', color: 'source', every: 3 },
          { route: ['l-src', 'l-log'], label: 'sensors', color: 'source', every: 3 },
          { route: ['l-src', { link: 'l-flt', reject: 0.25 }], label: 'sensors', color: 'source', every: 3 },
        ],
      },
    },
    {
      short: 'Pipeline', kind: 'example', title: 'Filters build a pipeline',
      body: [
        'A **filter** is both: it subscribes to one topic and publishes on another. `average` is the generic `mads filter` loader running a plugin that smooths the readings.',
        'Chaining source → filter → sink is just a matter of topic names in `mads.ini`. No agent is rebuilt.',
      ],
      code: { lang: 'sh', text: 'mads filter average.plugin' },
      scene: {
        entities: {
          flt: { highlight: 'filter' },
          plug: { type: 'plugin', on: 'flt', label: 'average', color: 'warn', badge: 'sensors → smooth', badgeColor: 'filter' },
          db: { type: 'db', at: [19.4, 3.1], label: 'MongoDB', caption: 'database' },
        },
        links: { 'l-db': { from: 'log', to: 'db', color: 'db' } },
        flows: [
          { route: ['l-src', 'l-flt'], label: 'sensors', color: 'source', every: 3.6 },
          { route: ['-l-flt', 'l-log', 'l-db'], label: 'smooth', color: 'filter', every: 3.6, delay: 1.9 },
          { route: ['-l-flt', 'l-fb'], label: 'smooth', color: 'filter', every: 3.6, delay: 1.9 },
        ],
      },
    },
    {
      short: 'Many hosts', kind: 'how', title: 'Agents can run anywhere',
      body: [
        'Agents and broker talk over TCP, so each agent can live on a different computer. With `-r` an agent needs no address at all: the broker **advertises itself** on the LAN once a second, over UDP port 39092.',
        'Agents on the same host as the broker switch to the faster local `ipc` transport by themselves.',
      ],
      code: { lang: 'sh', text: '# on any machine of the LAN\nmads filter average.plugin -r' },
      scene: {
        entities: {
          hostA: { type: 'host', at: [-6.4, -2.6], w: 10.2, d: 10.2, label: 'LAB PC', color: 'ice', labelAt: [0.5, 0.7] },
          hostB: { type: 'host', at: [3.5, -8.4], w: 14, d: 13.2, label: 'RASPBERRY PI', color: 'filter', labelAt: [7.6, 0.7] },
          plug: { type: 'plugin', on: 'flt', label: 'average', color: 'warn' },
        },
        fx: [{ kind: 'broadcast', at: 'broker', every: 1.6, radius: 9, color: 'broker' }],
        flows: [
          { route: ['l-src', 'l-flt'], label: 'sensors', color: 'source', every: 3.6 },
          { route: ['-l-flt', 'l-log'], label: 'smooth', color: 'filter', every: 3.6, delay: 1.9 },
        ],
      },
    },
  ],
});
