// <Concept> — mads-iso lesson.  Build: node <skill>/scripts/build.mjs this-file.js -o <qmd-dir>/iframes/<id>.html
// Layout: screen-left = small x / large y, screen-right = large x / small y. Broker 3.2×3.2 at the origin.

const base = {
  entities: {
    broker: { type: 'broker', at: [0, 0] },
    src: { type: 'agent', role: 'source', label: 'sensor', at: [-5, 4.6], caption: 'mads source' },
    snk: { type: 'agent', role: 'sink', label: 'feedback', at: [6, -2], caption: 'mads feedback' },
  },
  links: {
    'l-src': { from: 'src', to: 'broker', route: 'yx', color: 'source' },
    'l-snk': { from: 'broker', to: 'snk', route: 'xyx', mid: 4.2 },
  },
};

MadsIso.lesson({
  id: 'concept-id',
  title: 'Title in sentence case',
  summary: 'One sentence that says what the reader will understand at the end.',
  base,
  steps: [
    {
      short: 'Idea', kind: 'concept', title: 'The idea in one line',
      body: ['First paragraph: what it is, in plain words.', 'Second paragraph: why it matters.'],
      scene: { entities: { src: null, snk: null }, links: { 'l-src': null, 'l-snk': null }, fx: [{ kind: 'pulse', at: 'broker' }] },
    },
    {
      short: 'How', kind: 'how', title: 'How it works',
      body: ['Describe exactly what moves on the stage.'],
      code: { lang: 'toml', text: '[sensor]\npub_topic = "sensors"' },
      scene: { flows: [{ route: ['l-src', 'l-snk'], label: 'sensors', color: 'source', every: 3 }] },
    },
    {
      short: 'Example', kind: 'example', title: 'A concrete case',
      body: ['Tie it to a command the reader can run.'],
      code: { lang: 'sh', text: 'mads broker &\nmads feedback' },
      scene: { entities: { snk: { highlight: 'sink', badge: 'sub: ""', badgeColor: 'sink' } }, flows: [{ route: ['l-src', 'l-snk'], label: 'sensors', color: 'source', every: 2.4 }] },
    },
  ],
});
