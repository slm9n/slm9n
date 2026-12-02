// Renders card.svg: name, the last year of contributions as a number and a heatmap.
// Text becomes paths, so the SVG looks the same everywhere without loading a font.
// Needs GITHUB_TOKEN (any token can read the public contribution calendar).
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import satori from 'satori';

const LOGIN = 'slm9n';
const require = createRequire(import.meta.url);
const font = (w) => readFile(require.resolve(`@fontsource/inter-tight/files/inter-tight-latin-${w}-normal.woff`));
const fonts = [400, 500, 600].map(async (weight) => ({ name: 'Inter Tight', data: await font(weight), weight, style: 'normal' }));

// Schiefer tokens. Heatmap: paper-3 for empty days, then slate blue in four steps.
const C = { paper: '#F5F3EE', ink: '#1E1D1A', ink2: '#6B6760', ink3: '#6F6A63', stone: '#D9D4CA' };
const LEVELS = ['#E4E0D7', '#B9BEC3', '#8C97A3', '#617184', '#45576D'];

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: `{ user(login: "${LOGIN}") { contributionsCollection {
      restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    } } }`,
  }),
});
const json = await res.json();
if (!json.data) throw new Error(JSON.stringify(json));
const { restrictedContributionsCount: privateCount, contributionCalendar: cal } = json.data.user.contributionsCollection;

const days = cal.weeks.flatMap((w) => w.contributionDays);
const total = cal.totalContributions;
let streak = 0;
let longest = 0;
for (const d of days) {
  streak = d.contributionCount > 0 ? streak + 1 : 0;
  longest = Math.max(longest, streak);
}
const activeDays = days.filter((d) => d.contributionCount > 0).length;
const perDay = Math.round(total / days.length);

// Level boundaries from the quartiles of active days, like GitHub's own graph.
const sorted = days.map((d) => d.contributionCount).filter(Boolean).sort((a, b) => a - b);
const q = [0.25, 0.5, 0.75].map((p) => sorted[Math.floor(p * (sorted.length - 1))] ?? 0);
const level = (n) => (n === 0 ? 0 : n <= q[0] ? 1 : n <= q[1] ? 2 : n <= q[2] ? 3 : 4);

const fmt = (n) => n.toLocaleString('en-US');
const h = (type, style, children) => ({ type, props: { style, children } });
const text = (style, s) => h('div', { display: 'flex', ...style }, s);

const W = 840;
const PAD = 40;
const GAP = 3;
// Cells fill the inner width of the card exactly (2px for the border).
const CELL = (W - 2 * PAD - 2 + GAP) / 53 - GAP;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A month label sits over the first week that starts in that month.
const monthLabels = [];
cal.weeks.forEach((w, i) => {
  const m = new Date(w.contributionDays[0].date).getUTCMonth();
  const prev = i > 0 ? new Date(cal.weeks[i - 1].contributionDays[0].date).getUTCMonth() : null;
  if (i > 0 && m !== prev && i < cal.weeks.length - 2) monthLabels.push({ x: i * (CELL + GAP), label: MONTHS[m] });
});

// The first week can start mid-week; pad it at the top so weekdays line up.
const columns = cal.weeks.map((w, i) =>
  h(
    'div',
    { display: 'flex', flexDirection: 'column', gap: GAP, justifyContent: i === 0 ? 'flex-end' : 'flex-start' },
    w.contributionDays.map((d) => h('div', { width: CELL, height: CELL, borderRadius: 2, background: LEVELS[level(d.contributionCount)] })),
  ),
);

const stat = (value, label) =>
  h('div', { display: 'flex', flexDirection: 'column', gap: 2 }, [
    text({ fontSize: 16, fontWeight: 600, color: C.ink }, value),
    text({ fontSize: 13, color: C.ink3 }, label),
  ]);

const legend = h('div', { display: 'flex', alignItems: 'center', gap: GAP }, [
  text({ fontSize: 12, color: C.ink3, marginRight: 4 }, 'Less'),
  ...LEVELS.map((c) => h('div', { width: CELL, height: CELL, borderRadius: 2, background: c })),
  text({ fontSize: 12, color: C.ink3, marginLeft: 4 }, 'More'),
]);

const note = privateCount > total / 2 ? `${fmt(privateCount)} of them in private repositories for companies and clients.` : '';

const card = h(
  'div',
  {
    width: W,
    height: 452,
    display: 'flex',
    flexDirection: 'column',
    padding: PAD,
    boxSizing: 'border-box',
    background: C.paper,
    border: `1px solid ${C.stone}`,
    borderRadius: 6,
    fontFamily: 'Inter Tight',
    color: C.ink,
  },
  [
    text({ fontSize: 32, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.15 }, 'Simon Feldhusen'),
    text({ fontSize: 15, color: C.ink2, marginTop: 8, lineHeight: 1.5 }, 'CTO at SmallBiz Guide, founder of STec, Business Informatics at KIT'),
    h('div', { height: 1, background: C.stone, marginTop: 28, marginBottom: 28 }),
    h('div', { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }, [
      h('div', { display: 'flex', flexDirection: 'column', gap: 4 }, [
        text({ fontSize: 40, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1 }, fmt(total)),
        text({ fontSize: 13, color: C.ink3 }, 'contributions in the last year'),
      ]),
      h('div', { display: 'flex', gap: 40 }, [
        stat(`${perDay}`, 'per day on average'),
        stat(`${activeDays}`, 'active days'),
        stat(`${longest} days`, 'longest streak'),
      ]),
    ]),
    h('div', { position: 'relative', display: 'flex', height: 16, marginTop: 28 }, monthLabels.map((m) => text({ position: 'absolute', left: m.x, fontSize: 12, color: C.ink3 }, m.label))),
    h('div', { display: 'flex', gap: GAP, marginTop: 4 }, columns),
    h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }, [text({ fontSize: 13, color: C.ink3 }, note), legend]),
  ],
);

const svg = await satori(card, { width: W, height: 452, fonts: await Promise.all(fonts) });
await writeFile(new URL('../card.svg', import.meta.url), svg);
console.log(`card.svg: ${total} contributions, ${privateCount} private, longest streak ${longest}`);
