// The home screen's backdrop, drawn for SCE rather than borrowed from HanoiWork. Three motifs, all decorative:
// - right: the red "C" of the SCE logo as an arc inside thin orbit rings, the centre's promotion reaching outwards;
// - left: a constellation of linked points, the enterprises and partners the centre connects;
// - bottom: Hà Nội's skyline (Long Biên bridge, chùa Một Cột, Khuê Văn Các, the towers of the west, Cột cờ, cầu
//   Nhật Tân) standing on the edge of the content panel.
// Colours come from the --hero-* tokens, so dark mode follows. Pure SVG, no images, nothing to download.

const CX = 500;
const CY = 150;
const polar = (r: number, deg: number) => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)] as const;

/** The logo's "C": an arc open to the right, from the upper right round through the left to the lower right. */
function cArc(r: number) {
  const [x1, y1] = polar(r, -38);
  const [x2, y2] = polar(r, 38);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 1 0 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function Orbits() {
  const rings = [96, 176, 268, 372, 488, 612];
  const nodes: ReadonlyArray<{ r: number; deg: number; red?: boolean }> = [
    { r: 268, deg: 148 }, { r: 372, deg: 204 }, { r: 488, deg: 214, red: true }, { r: 268, deg: 64 }, { r: 612, deg: 196 }, { r: 372, deg: 236 },
  ];
  return (
    <svg viewBox="0 0 704 660" preserveAspectRatio="xMaxYMin meet" className="absolute right-0 top-0 h-auto w-[44rem] max-sm:-right-16 max-sm:w-[24rem] max-sm:opacity-70" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="sce-c" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="var(--hero-accent)" stopOpacity="0.85" />
          <stop offset="0.65" stopColor="var(--hero-accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--hero-accent)" stopOpacity="0.05" />
        </linearGradient>
        <radialGradient id="sce-glow">
          <stop offset="0" stopColor="var(--hero-accent)" stopOpacity="0.32" />
          <stop offset="1" stopColor="var(--hero-accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={CX} cy={CY} r="300" fill="url(#sce-glow)" />
      <g fill="none" stroke="var(--hero-line)" strokeWidth="1">
        {rings.map((r) => <circle key={r} cx={CX} cy={CY} r={r} />)}
      </g>
      {/* One dashed ring turns, very slowly, unless the user asked for less motion. */}
      <g className="origin-[500px_150px] motion-safe:animate-[spin_180s_linear_infinite]">
        <circle cx={CX} cy={CY} r="324" fill="none" stroke="var(--hero-line)" strokeWidth="1.5" strokeDasharray="2 10" strokeLinecap="round" />
      </g>
      <path d={cArc(176)} fill="none" stroke="url(#sce-c)" strokeWidth="30" />
      <path d={cArc(214)} fill="none" stroke="var(--hero-accent)" strokeOpacity="0.35" strokeWidth="1.5" />
      {nodes.map(({ r, deg, red }) => {
        const [x, y] = polar(r, deg);
        return (
          <g key={`${r}-${deg}`}>
            <circle cx={x} cy={y} r={red ? 11 : 9} fill={red ? 'var(--hero-accent)' : 'var(--on-hero)'} opacity={red ? 0.22 : 0.1} />
            <circle cx={x} cy={y} r={red ? 4 : 3} fill={red ? 'var(--hero-accent)' : 'var(--on-hero)'} opacity={red ? 0.9 : 0.55} />
          </g>
        );
      })}
    </svg>
  );
}

const POINTS: ReadonlyArray<readonly [number, number]> = [
  [44, 70], [132, 40], [210, 112], [96, 168], [262, 210], [168, 262], [48, 300], [236, 352], [120, 396], [300, 300],
];
const LINKS: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 2], [0, 3], [2, 3], [2, 4], [3, 5], [4, 5], [5, 6], [5, 7], [6, 8], [7, 8], [4, 9], [7, 9]];

function Constellation() {
  return (
    <svg viewBox="0 0 360 440" preserveAspectRatio="xMinYMin meet" className="absolute left-0 top-4 h-auto w-[24rem] max-sm:w-52 max-sm:opacity-70" aria-hidden="true" focusable="false">
      <g stroke="var(--hero-line)" strokeWidth="1">
        {LINKS.map(([a, b]) => <line key={`${a}-${b}`} x1={POINTS[a]![0]} y1={POINTS[a]![1]} x2={POINTS[b]![0]} y2={POINTS[b]![1]} />)}
      </g>
      {POINTS.map(([x, y], i) => (
        <g key={i}>
          {i % 3 === 0 && <circle cx={x} cy={y} r="10" fill="var(--on-hero)" opacity="0.08" />}
          <circle cx={x} cy={y} r={i === 4 ? 4 : 2.6} fill={i === 4 ? 'var(--hero-accent)' : 'var(--on-hero)'} opacity={i === 4 ? 0.85 : 0.5} />
        </g>
      ))}
    </svg>
  );
}

// ---------- the skyline (viewBox 1440 x 120, ground at 120) ----------

const G = 120;
/** A pagoda roof with upturned eaves, centred on cx, eaves at y, ridge h above. */
const roof = (cx: number, w: number, y: number, h: number) => {
  const l = cx - w / 2;
  const r = cx + w / 2;
  return `M${l - 4} ${y - 5} Q${l + 2} ${y} ${l + 8} ${y} L${r - 8} ${y} Q${r - 2} ${y} ${r + 4} ${y - 5} Q${r - 6} ${y - 4} ${r - 12} ${y - h} L${l + 12} ${y - h} Q${l + 6} ${y - 4} ${l - 4} ${y - 5}Z`;
};
const rect = (x: number, y: number, w: number) => `M${x} ${G}V${y}H${x + w}V${G}Z`;

/** Long Biên: a run of shallow steel truss spans on piers. */
function longBien(x0: number, spans: number, w: number) {
  const deck = 104;
  const chords = Array.from({ length: spans }, (_, i) => {
    const x = x0 + i * w;
    const mids = [0.25, 0.5, 0.75].map((t) => `M${x + t * w} ${deck}V${deck - 22 * Math.sin(Math.PI * t) - 4}`).join('');
    const diag = `M${x} ${deck}L${x + w * 0.25} ${deck - 19}M${x + w * 0.5} ${deck}L${x + w * 0.25} ${deck - 19}M${x + w * 0.5} ${deck}L${x + w * 0.75} ${deck - 19}M${x + w} ${deck}L${x + w * 0.75} ${deck - 19}`;
    return `M${x} ${deck}Q${x + w / 2} ${deck - 52} ${x + w} ${deck}${mids}${diag}`;
  }).join('');
  const piers = Array.from({ length: spans + 1 }, (_, i) => rect(x0 + i * w - 3, deck, 6)).join('');
  return { stroke: chords, fill: `M${x0 - 6} ${deck}H${x0 + spans * w + 6}V${deck + 4}H${x0 - 6}Z${piers}` };
}

/** Nhật Tân: five A-shaped pylons with fans of stays. */
function nhatTan(x0: number, gap: number) {
  const deck = 106;
  let stroke = '';
  let fill = `M${x0 - 30} ${deck}H${x0 + gap * 4 + 30}V${deck + 3}H${x0 - 30}Z`;
  for (let i = 0; i < 5; i += 1) {
    const x = x0 + i * gap;
    const top = 58;
    fill += `M${x - 7} ${deck}L${x - 1} ${top}H${x + 1}L${x + 7} ${deck}H${x + 4}L${x} ${top + 18}L${x - 4} ${deck}Z`;
    for (let k = 1; k <= 4; k += 1) stroke += `M${x} ${top + 4 + k * 3}L${x - k * 6.5} ${deck}M${x} ${top + 4 + k * 3}L${x + k * 6.5} ${deck}`;
  }
  return { stroke, fill };
}

/** Low town: blocks of varied height between the landmarks, the same every render. */
function town(x0: number, x1: number, seed: number, min = 8, max = 30) {
  let d = '';
  let x = x0;
  let s = seed;
  while (x < x1) {
    s = (s * 9301 + 49297) % 233280;
    const w = 10 + (s % 18);
    const h = min + (s % (max - min));
    d += rect(x, G - h, Math.min(w, x1 - x));
    x += w + 2;
  }
  return d;
}

function Skyline() {
  const lb = longBien(26, 4, 92);
  const nt = nhatTan(1196, 54);
  const city = [
    lb.fill,
    town(4, 24, 3, 6, 14),
    town(406, 430, 11, 8, 20),
    // Chùa Một Cột: one pillar, a small hall, a curved roof.
    rect(452, 98, 6), `M440 98H470V84H440Z`, roof(455, 32, 84, 10), rect(453, 70, 4),
    town(488, 650, 7, 10, 34),
    // Khuê Văn Các: a gated base, the pavilion with its round "sun" window, two tiers of roof.
    'M664 120V90H776V120H758V104Q758 96 750 96Q742 96 742 104V120H728V102Q728 94 720 94Q712 94 712 102V120H698V104Q698 96 690 96Q682 96 682 104V120Z',
    roof(720, 128, 90, 8),
    'M694 82V58H746V82ZM720 61A9 9 0 1 0 720 79A9 9 0 1 0 720 61Z',
    roof(720, 78, 58, 12), rect(718, 38, 4),
    town(790, 826, 5, 14, 40),
    // The west's towers: Keangnam's pair, Landmark 72, Lotte with its curved crown.
    'M832 120V34L843 28V120ZM848 120V30L859 24V120Z',
    'M872 120V16L889 6L906 16V120Z', rect(887, 0, 4),
    'M918 120V32Q933 12 948 32V120Z',
    rect(954, 70, 18), rect(976, 52, 14), rect(994, 78, 20),
    town(1018, 1030, 13, 10, 26),
    // Cột cờ Hà Nội: three stepped terraces, the octagonal tower, the lantern.
    'M1034 120V108H1110V120Z', 'M1044 108V98H1100V108Z', 'M1054 98V90H1090V98Z', 'M1063 90L1065 50H1079L1081 90Z', 'M1059 50V43H1085V50Z',
    rect(1071, 22, 2),
    town(1118, 1160, 17, 8, 24),
    nt.fill,
    town(1432, 1440, 19, 6, 12),
  ].join('');
  return (
    <svg viewBox="0 0 1440 120" preserveAspectRatio="xMidYMax slice" className="h-full w-full" aria-hidden="true" focusable="false">
      <path d={city} fill="var(--hero-city)" fillRule="evenodd" />
      <path d={`${lb.stroke}${nt.stroke}`} fill="none" stroke="var(--hero-city)" strokeWidth="1.6" strokeLinejoin="round" />
      {/* The flag on Cột cờ, in the logo's red. */}
      <path d="M1073 22L1090 26.5L1073 31Z" fill="var(--hero-accent)" opacity="0.8" />
      <path d="M0 119.5H1440" stroke="var(--hero-line)" strokeWidth="1" />
    </svg>
  );
}

const BASE = 'bg-[linear-gradient(165deg,var(--hero-1)_0%,var(--hero-2)_48%,var(--hero-3)_100%)]';
const DOT_GRID = 'absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.16)_1px,transparent_1.6px)] bg-size-[24px_24px] mask-[radial-gradient(ellipse_45%_60%_at_8%_30%,#000_0%,transparent_100%)]';

/**
 * The backdrop behind the home screen: 80% of the screen tall (never shorter than the hero itself), navy to SCE
 * cobalt, the orbit rings and the constellation, fading into the page at the bottom so it has no hard edge.
 */
export function HomeBackdrop() {
  return (
    <div data-shell aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 h-[max(calc(80dvh-4rem),36rem)] overflow-hidden max-sm:h-[52rem] ${BASE}`}>
      <div className={DOT_GRID} />
      <Constellation />
      <Orbits />
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-b from-transparent via-hero-3/40 to-app max-sm:h-1/5" />
    </div>
  );
}

/** Hà Nội's skyline, standing on the top edge of the home panel (the hero places it there). */
export function HomeSkyline({ className }: { className?: string }) {
  return (
    <div data-shell aria-hidden="true" className={className}>
      <Skyline />
    </div>
  );
}

/**
 * The same artwork behind the sign-in screens, covering the whole window: the rings and the constellation above, the
 * skyline along the bottom edge. Fixed, so a long form scrolls over it.
 */
export function AuthBackdrop() {
  return (
    <div aria-hidden="true" className={`pointer-events-none fixed inset-0 overflow-hidden ${BASE}`}>
      <div className={DOT_GRID} />
      <Constellation />
      <Orbits />
      <div className="absolute inset-x-0 bottom-0 h-[clamp(6rem,9vw,10rem)]">
        <Skyline />
      </div>
    </div>
  );
}
