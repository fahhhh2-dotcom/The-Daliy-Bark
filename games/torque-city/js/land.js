// The country across the bay, worked out from a few numbers: the shape of the land, roads, river, fields and where everything stands. Nothing is drawn here.
const { sin, cos, abs, min, max, floor, hypot, sqrt, PI, round, atan2 } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const X0 = -900, Z0 = 700, STEP = 2, NX = 901, NZ = 851, SEA = -2.2;      // the grid: two metres a cell

// ---------------------------------------------------------------- smooth random hills
const T = new Float32Array(65536); { let s = 77; for (let i = 0; i < 65536; i++) { s = (s * 16807) % 2147483647; T[i] = s / 2147483647; } }
const vn = (x, z) => { const i = floor(x), j = floor(z), a = x - i, b = z - j, u = a * a * a * (a * (6 * a - 15) + 10), v = b * b * b * (b * (6 * b - 15) + 10), g = (p, q) => T[((q & 255) << 8) | (p & 255)]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; };
const fbm = (x, z, o) => { let s = 0, a = .5, n = 0; for (let k = 0; k < o; k++) { s += a * vn(x + k * 17.3, z - k * 9.1); n += a; a *= .5; const q = 1.62 * x - 1.22 * z; z = 1.22 * x + 1.62 * z; x = q; } return s / n; };
const ridge = (x, z, o) => { let s = 0, a = .5, n = 0; for (let k = 0; k < o; k++) { s += a * (1 - abs(2 * vn(x + k * 11.7, z + k * 5.3) - 1)); n += a; a *= .48; const q = 1.62 * x - 1.22 * z; z = 1.22 * x + 1.62 * z; x = q; } return s / n; };
const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- river, from the lake to the bay
const RIVER = [[45, 1610], [95, 1500], [70, 1400], [22, 1300], [66, 1200], [112, 1110], [70, 1000], [44, 900], [52, 800], [50, 720]], LAKE = [40, 1650, 100, 76];
const spline = (P, step) => { const O = []; for (let i = 0; i < P.length - 1; i++) { const a = P[max(0, i - 1)], b = P[i], c = P[i + 1], d = P[min(P.length - 1, i + 2)], n = max(2, round(hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; O.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } } O.push(P[P.length - 1].slice(0, 2)); return O; };
const RP = spline(RIVER, 6);
const river = (x, z) => { let d = 1e9; for (let i = 0; i < RP.length - 1; i++) { const a = RP[i], b = RP[i + 1]; if (abs(a[1] - z) > 60 && abs(a[0] - x) > 60) continue; const ux = b[0] - a[0], uz = b[1] - a[1], t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz), 0, 1); d = min(d, hypot(x - a[0] - ux * t, z - a[1] - uz * t)); } return min(d, max(0, (hypot((x - LAKE[0]) / LAKE[2], (z - LAKE[1]) / LAKE[3]) - 1) * 76 + 13)); };

/** How far inland a place is: 0 at the beach, 1 in the middle. */
const inland = (x, z) => 1 - (abs(x / 850) ** 3 + abs((z - 1560) / 758) ** 3) ** (1 / 3) - (fbm(x / 210 + 5, z / 210, 3) - .5) * .13;
const bump = (x, z, cx, cz, r) => sm(1, 0, hypot(x - cx, z - cz) / r);
/** Height of the open land, before roads and the river are cut into it. */
function open(x, z) {
  const e = inland(x, z), a = sm(.02, .20, e); let h = lerp(-10, 2.6, sm(-.055, .030, e)); if (e < -.03) return h;
  h += a * (13 * fbm(x / 300 + 3, z / 300 + 8, 3) - 2.5 + 2.6 * fbm(x / 70, z / 70, 2)); const m = bump(x, z, -420, 1830, 440), w = bump(x, z, -590, 1270, 270), q = bump(x, z, 520, 1560, 320), t = bump(x, z, -30, 2190, 260);
  h += a * (104 * m ** 1.25 * (.52 + .66 * ridge((x + 40 * vn(z / 90, 3.3)) / 230 + 2, (z + 40 * vn(x / 90, 7.1)) / 230, 4)) + 40 * w ** 1.2 * (.6 + .5 * fbm(x / 120, z / 120, 3)) + 46 * q ** 1.2 * (.6 + .5 * fbm(x / 150 + 4, z / 150, 3)) + 22 * t); return h;
}

// ---------------------------------------------------------------- roads
export const NODES = { A: [165, 868], B: [-190, 872], V: [440, 1080], F: [150, 1230], W: [-430, 1130], L: [-110, 1530], M: [-430, 1810], S: [-60, 2110], R: [410, 1890], P: [700, 1290], D: [-690, 1070] };
const HW = { country: 4.2, bridge: 9, dirt: 3.4 };
const E = [      // from, to, kind, points in between
  ['A', 'B', 'country', [[110, 890], [40, 884], [-70, 896]]], ['A', 'V', 'country', [[235, 880], [300, 960], [370, 1040]]], ['A', 'F', 'country', [[170, 940], [186, 1040], [160, 1140]]], ['V', 'F', 'country', [[350, 1130], [250, 1210]]],
  ['V', 'P', 'country', [[540, 1100], [630, 1180], [690, 1230]]], ['V', 'R', 'country', [[470, 1160], [560, 1290], [640, 1430], [600, 1580], [480, 1680], [420, 1790]]], ['B', 'W', 'country', [[-260, 900], [-330, 1000], [-390, 1060]]],
  ['B', 'F', 'country', [[-190, 950], [-140, 1060], [-30, 1160], [70, 1210]]], ['F', 'L', 'country', [[156, 1310], [130, 1400], [60, 1440], [-40, 1480]]], ['W', 'L', 'country', [[-400, 1210], [-310, 1310], [-210, 1420]]],
  ['W', 'M', 'country', [[-500, 1200], [-600, 1300], [-650, 1430], [-600, 1560], [-500, 1580], [-420, 1610], [-430, 1670], [-520, 1690], [-590, 1740], [-590, 1830], [-520, 1860]]], ['M', 'S', 'country', [[-370, 1850], [-330, 1940], [-240, 1930], [-210, 1990], [-270, 2060], [-200, 2110]]],
  ['L', 'S', 'country', [[-110, 1610], [-130, 1740], [-90, 1880], [-90, 2000]]], ['S', 'R', 'country', [[60, 2130], [165, 2105], [235, 2010], [300, 1920]]], ['P', 'R', 'country', [[740, 1400], [745, 1560], [690, 1720], [560, 1850]]], ['W', 'D', 'country', [[-520, 1090], [-610, 1090]]],
];
const TRACKS = [[[-150, 1040], [-90, 1022], [-20, 1040], [43, 1042]], [[126, 1036], [180, 1040]], [[-110, 1560], [-240, 1600], [-330, 1540], [-420, 1480], [-480, 1420], [-600, 1430]], [[410, 1890], [432, 1940], [440, 2000]], [[250, 1210], [270, 1330], [330, 1440], [450, 1480], [600, 1500]]];      // dirt tracks: across the farm to the river jump, and through the woods
export const STRIP = { x0: 345, x1: 790, z: 2010, w: 17 };      // the airfield's runway
export const FIELDS = [      // middle, size, crop: 0 wheat, 1 green rows, 2 ploughed, 3 hay, 1: no bales (the sheep field)
  [-90, 980, 110, 70, 2], [262, 1078, 120, 96, 3, 1], [60, 1310, 80, 70, 3], [-80, 1240, 130, 84, 0], [240, 1300, 100, 80, 1], [270, 1410, 110, 70, 0], [350, 1230, 90, 70, 2], [-240, 1090, 90, 110, 1], [-250, 1230, 120, 80, 3], [560, 1020, 110, 60, 1]];

/** Everything that stands around: name, x, z, turn in degrees, size, pad to level (metres) */
const PLACED = [
  ['barn', 212, 1168, 0, 1, 20], ['silo', 232, 1180, 0, 1, 0], ['silo', 238, 1172, 0, .85, 0], ['farm', 118, 1168, 90, 1, 15], ['mill', 40, 1138, 20, 1, 9], ['barn', -170, 1160, 90, 1, 20], ['silo', -192, 1150, 0, 1, 0],
  ['house1', 400, 1040, 45, 1, 13], ['house2', 428, 1022, 0, 1, 13], ['house3', 470, 1040, 0, 1, 13], ['church', 486, 1100, 90, 1, 17], ['house2', 404, 1118, 180, 1, 13], ['house1', 436, 1128, 180, 1, 13], ['house3', 520, 1072, 0, 1, 13], ['house1', 556, 1082, 0, 1, 13], ['house2', 360, 1072, 90, 1, 13], ['house3', 500, 1150, 90, 1, 13], ['house1', 372, 1150, 180, 1, 13], ['store', 462, 1062, 0, 1, 13],
  ['light', 762, 1262, 0, 1, 11], ['house2', 728, 1252, 90, 1, 12], ['hangar', 560, 2052, 180, 1, 24], ['hangar', 500, 2052, 180, 1, 24], ['tower', 452, 2046, 180, 1, 9], ['cabin', -46, 1600, 90, 1, 11], ['cabin', -172, 1560, 270, 1, 11], ['cabin', 20, 1755, 0, 1, 11], ['gazebo', -452, 1778, 0, 1, 10],
  ['turbine', 470, 1500, 200, 1, 7], ['turbine', 545, 1470, 200, 1, 7], ['turbine', 500, 1590, 200, 1, 7], ['turbine', 415, 1560, 200, 1, 7], ['turbine', 560, 1640, 200, 1, 7], ['hut', -690, 1040, 0, 1, 7], ['hut', -668, 1036, 0, 1, 7], ['hut', -712, 1042, 0, 1, 7],
];
export const JUMPS = [[51, 1042, 90, 1.], [119, 1036, -90, 1.], [420, 2010, 90, 1.], [-330, 1540, 118, .8], [450, 1481, 76, .8]];      // big ramps: x, z, heading in degrees, size

/** A road, piece by piece: where it runs and how high it is. */
class Way {
  constructor(p, y, hw) { this.p = p; this.y = y; this.hw = hw; const s = this.s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); this.L = s[s.length - 1]; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of p) { a = min(a, q[0]); b = min(b, q[1]); c = max(c, q[0]); d = max(d, q[1]); } this.box = [a - hw - 1, b - hw - 1, c + hw + 1, d + hw + 1]; }
  /** Nearest point of the line: how far along, how far to the side, how high. */
  on(x, z) { let best = 1e9, o = null; const { p, y } = this; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], ux = b[0] - a[0], uz = b[1] - a[1], l2 = ux * ux + uz * uz, t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / l2, 0, 1), dx = x - a[0] - ux * t, dz = z - a[1] - uz * t, d = dx * dx + dz * dz; if (d < best) { best = d; o = [i, t, y[i] + (y[i + 1] - y[i]) * t, i === 0 && t === 0 || i === p.length - 2 && t === 1]; } } return { d: sqrt(best), i: o[0], t: o[1], y: o[2], end: o[3] }; }
}

export class Land {
  constructor(cityNodes) {
    const N = NX * NZ, H = this.H = new Float32Array(N), B = this.B = new Float32Array(N).fill(99), rd = this.rd = new Float32Array(N).fill(99), ry = new Float32Array(N), rk = new Float32Array(N); this.decks = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = open(X0 + i * STEP, Z0 + j * STEP);
    // ---- roads: lines first, then a gentle profile along each
    const idx = Object.keys(NODES), at = (x, z) => this.raw(x, z), nodeY = {}; for (const k of idx) { const [x, z] = NODES[k]; let s = 0; for (let a = 0; a < 8; a++) s += at(x + cos(a * .785) * 14, z + sin(a * .785) * 14); nodeY[k] = max(2.6, s / 8); } nodeY.A = 3.4; nodeY.B = 3.2; nodeY.M = min(nodeY.M, 78);
    const prof = (P, y0, y1, grade) => { const n = P.length, y = P.map(q => max(2.2, at(q[0], q[1]))), g = [...y]; const f = grade < .15 ? 3 : 1; for (let i = 0; i < f; i++) { y[i] = y0; y[n - 1 - i] = y1; } for (let k = 0; k < 320; k++) for (let i = f; i < n - f; i++) y[i] = lerp(g[i], (y[i - 1] + y[i + 1]) / 2, .93); for (let r = 0; r < 900; r++) { let ok = true; for (let q = 1; q < n; q++) { const i = r % 2 ? n - q : q; const m = hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * grade, d = y[i] - y[i - 1]; if (abs(d) > m) { ok = ok && abs(d) < m * 1.04; const e = (abs(d) - m) / 2 * Math.sign(d); if (i - 1 >= f) y[i - 1] += e; if (i < n - f) y[i] -= e; } } if (ok) break; } return y; };
    this.edges = E.map(([a, b, k, mid]) => { const P = spline([NODES[a], ...mid, NODES[b]], 4); return { a, b, k, w: new Way(P, prof(P, nodeY[a], nodeY[b], .105), HW[k]) }; }); this.tracks = TRACKS.map(q => { const P = spline(q, 4); return new Way(P, prof(P, at(...P[0]), at(...P[P.length - 1]), .16), HW.dirt); }); this.nodeY = nodeY;
    // ---- cut them into the land
    const stamp = (w, hw, fade, kind) => { const { p, y } = w; for (let q = 0; q < p.length - 1; q++) { const a = p[q], b = p[q + 1], R = hw + fade, ux = b[0] - a[0], uz = b[1] - a[1], l2 = ux * ux + uz * uz, i0 = max(0, floor((min(a[0], b[0]) - R - X0) / STEP)), i1 = min(NX - 1, floor((max(a[0], b[0]) + R - X0) / STEP) + 1), j0 = max(0, floor((min(a[1], b[1]) - R - Z0) / STEP)), j1 = min(NZ - 1, floor((max(a[1], b[1]) + R - Z0) / STEP) + 1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i * STEP, z = Z0 + j * STEP, t = clamp(((x - a[0]) * ux + (z - a[1]) * uz) / l2, 0, 1), d = hypot(x - a[0] - ux * t, z - a[1] - uz * t) - hw, c = j * NX + i; if (d < rd[c]) { rd[c] = d; ry[c] = y[q] + (y[q + 1] - y[q]) * t; rk[c] = kind; } } } };
    for (const e of this.edges) stamp(e.w, e.w.hw, 26, 1); for (const w of this.tracks) stamp(w, w.hw, 18, 2); const S = STRIP; stamp(new Way([[S.x0, S.z], [S.x1, S.z]], [6.5, 6.5], S.w), S.w, 40, 3);
    const flat = (x, z, r, y) => { const R = r + 14, i0 = max(0, floor((x - R - X0) / STEP)), i1 = min(NX - 1, floor((x + R - X0) / STEP)), j0 = max(0, floor((z - R - Z0) / STEP)), j1 = min(NZ - 1, floor((z + R - Z0) / STEP)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = hypot(X0 + i * STEP - x, Z0 + j * STEP - z), w = 1 - sm(r, R, d), c = j * NX + i; H[c] = lerp(H[c], y, w); B[c] = min(B[c], d - r); } };
    this.things = PLACED.map(([n, x, z, a, s, r]) => { const near = this.near(x, z), y = near && near.d < 45 ? lerp(near.y, this.raw(x, z), sm(12, 45, near.d)) : this.raw(x, z); if (r) flat(x, z, r, y); return { n, x, z, a, s, r, y }; }); for (const t of this.things) if (!t.r) t.y = this.raw(t.x, t.z);
    for (let c = 0; c < N; c++) { const d = rd[c]; if (d < 40) { const f = rk[c] === 2 ? 14 : rk[c] === 3 ? 36 : 22, w = 1 - sm(rk[c] === 2 ? 1 : 3.2, f, d); if (w > 0) H[c] = lerp(H[c], ry[c], w); } }
    // ---- water last: the river cuts through everything, roads cross it on bridges
    for (let j = 0; j < NZ; j++) { const z = Z0 + j * STEP; for (let i = 0; i < NX; i++) { const x = X0 + i * STEP; if (x < -110 || x > 200 || z > 1790) continue; const d = river(x, z), c = j * NX + i; if (d < 46) { const bed = lerp(-5.2, SEA + .9, sm(5, 15, d)); H[c] = min(H[c], lerp(bed, H[c], sm(12, 34, d))); } } }
    // spans: wherever a road hangs in the air
    for (const e of this.edges) { const { p, y } = e.w; let a = -1; for (let i = 0; i < p.length; i++) { const gap = y[i] - this.raw(p[i][0], p[i][1]) > .5; if (gap && a < 0) a = max(0, i - 2); if (!gap && a >= 0) { const b = min(p.length - 1, i + 1); if (b - a > 4) this.decks.push(Object.assign(new Way(p.slice(a, b + 1), y.slice(a, b + 1), e.w.hw + .5), { kind: 'river' })); a = -1; } } }
    // the two big crossings to the city
    const big = (from, to, y0, y1, rise, hw, kind, bow) => { const P = [], Y = [], n = 130; for (let i = 0; i <= n; i++) { const t = i / n; P.push([lerp(from[0], to[0], t) + bow * sin(PI * t) ** 2, lerp(from[1], to[1], t)]); Y.push(lerp(y0, y1, sm(0, 1, t)) + rise * sin(PI * t) ** 2); } P.unshift([from[0], from[1] - 2.5]); Y.unshift(.0); const w = Object.assign(new Way(P, Y, hw), { kind }); this.decks.push(w); return w; };
    this.owl = big([165, 339], [165, 859], .20, 3.4, 14, 11.9, 'owl', 0); this.low = big([-165, 339], [-190, 863], .20, 3.2, 1.6, 5.2, 'low', -14); const line = (w) => w.p.map(q => q.slice());
    this.links = [{ a: 32, b: 'A', k: 'bridge', p: [[165, 330], ...line(this.owl), [165, 868]] }, { a: 12, b: 'B', k: 'country', p: [[-165, 330], ...line(this.low), [-190, 872]] }];
    this.dim = { X0, Z0, NX, NZ, SEA }; this.strip = STRIP; this.surfaces(); this.plant();
  }
  raw(x, z) { const u = clamp((x - X0) / STEP, 0, NX - 1.001), v = clamp((z - Z0) / STEP, 0, NZ - 1.001), i = floor(u), j = floor(v), a = u - i, b = v - j, H = this.H, k = j * NX + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b; }
  near(x, z) { let b = null; for (const e of this.edges || []) { const q = e.w.box; if (x < q[0] - 60 || x > q[2] + 60 || z < q[1] - 60 || z > q[3] + 60) continue; const o = e.w.on(x, z); if (!b || o.d < b.d) b = o; } return b; }
  deck(x, z) { let y = null; for (const w of this.decks) { const q = w.box; if (x < q[0] || x > q[2] || z < q[1] || z > q[3]) continue; const o = w.on(x, z); if (o.d < w.hw && !(o.end && o.d > .5 && w.kind !== 'river')) { const h = o.y + (w.kind === 'owl' && o.d > 9 && z > 339 ? .22 : 0); y = y === null ? h : max(y, h); } } return y; }
  has(x, z) { return z > 336.5 && (z > Z0 + 4 || (abs(x - 165) < 12 || abs(x + 180) < 26)); }
  height(x, z) { const d = z < 1520 ? this.deck(x, z) : null, h = z > Z0 ? this.raw(x, z) : -9; return d === null ? max(h, -3.4) : max(d, h); }
  surface(x, z) { if (z < 1520 && this.deck(x, z) !== null) return 0; if (z < Z0) return 3; const i = clamp(round((x - X0) / STEP), 0, NX - 1), j = clamp(round((z - Z0) / STEP), 0, NZ - 1); return this.S[j * NX + i]; }
  /** What the ground is made of: for the tyres, and as weights for the picture. */
  surfaces() {
    const N = NX * NZ, S = this.S = new Uint8Array(N), W = this.wood = new Float32Array(N), { H, rd, B } = this, n = this.mn = (NX - 1) / 2 + 1, m = this.mm = (NZ - 1) / 2 + 1, M1 = this.m1 = new Uint8Array(n * m * 4), M2 = this.m2 = new Uint8Array(n * m * 4), F = this.field = new Int8Array(N).fill(-1);
    for (const [k, [x, z, w, d]] of FIELDS.entries()) for (let j = floor((z - d / 2 - Z0) / STEP); j <= (z + d / 2 - Z0) / STEP; j++) for (let i = floor((x - w / 2 - X0) / STEP); i <= (x + w / 2 - X0) / STEP; i++) { const c = j * NX + i; if (rd[c] > 5 && B[c] > 3 && river(X0 + i * STEP, Z0 + j * STEP) > 34) F[c] = k; }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const c = j * NX + i, x = X0 + i * STEP, z = Z0 + j * STEP, h = H[c]; S[c] = h < SEA - .25 ? 3 : rd[c] < 0 ? 0 : rd[c] < 1.6 ? 1 : 2;
      const e = h > SEA ? inland(x, z) : 0, k = fbm(x / 130 + 9, z / 130 + 2, 3) - .5, up = sm(12, 45, h), farm = sm(560, 380, hypot(x - 80, z - 1140)) ; let w = sm(-.02, .12, k + up * .34 + .10 * sm(1500, 1750, z) - farm * .22 - .02) * sm(.05, .12, e); w *= sm(5, 14, rd[c]) * sm(2, 12, B[c]) * (F[c] >= 0 ? 0 : 1) * sm(-1.2, 1.5, h); { const q = max(0, STRIP.x0 - x, x - STRIP.x1), g = hypot(max(0, abs(z - STRIP.z) - 48), max(0, q - 20)); w *= sm(0, 34, g - 26 * k); } W[c] = w; }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const c = min(NZ - 1, j * 2) * NX + min(NX - 1, i * 2), o = (j * n + i) * 4, h = H[c], x = X0 + i * 4, z = Z0 + j * 4, tr = this.trk(c); M1[o] = 255 * tr; M1[o + 1] = 255 * W[c]; M1[o + 2] = 255 * sm(2.0, .6, h) * (rd[c] < 0 ? 0 : 1); M1[o + 3] = 255 * sm(3.2, .2, rd[c]) * (1 - tr); const f = F[c]; if (f >= 0) M2[o + FIELDS[f][4]] = 255; }
  }
  trk(c) { const d = this.rd[c]; if (d > 1.5) return 0; const x = X0 + (c % NX) * STEP, z = Z0 + floor(c / NX) * STEP; for (const w of this.tracks) { const q = w.box; if (x < q[0] || x > q[2] || z < q[1] || z > q[3]) continue; const o = w.on(x, z); if (o.d < w.hw + .6) return sm(w.hw + .8, w.hw - .6, o.d); } return 0; }
  /** Trees, bushes, rocks, fences, rails, bales and lamps. Each: x, z, turn in degrees, height, size. */
  plant() {
    const P = this.p = {}, r = rnd(4711), add = (n, x, z, a, y, s = 1) => (P[n] ||= []).push([x, z, a, y, s]), W = this.wood, { H, rd, B, field } = this, at = (x, z) => round((z - Z0) / STEP) * NX + round((x - X0) / STEP);
    for (const t of this.things) add(t.n, t.x, t.z, t.a, t.y - .05, t.s);
    for (let z = Z0 + 90; z < Z0 + 1690; z += 7.8) for (let x = X0 + 20; x < X0 + 1780; x += 7.8) {
      const px = x + (r() - .5) * 6, pz = z + (r() - .5) * 6, c = at(px, pz), h = H[c], w = W[c], q = r(), k = r(), a = r() * 360; if (h < .2 || rd[c] < 3.5 || B[c] < 2.5 || field[c] >= 0) continue; const sl = hypot(H[c + 1] - H[c - 1], H[c + NX] - H[c - NX]) / 4;
      if (q < w * .62 && sl < .95) { const high = sm(22, 60, h + (k - .5) * 30), n = k < .30 + high * .70 ? 'pine' : r() < .5 ? 'oak' : r() < .72 ? 'elm' : 'tree4'; add(n, px, pz, a, h - .12, n === 'pine' ? .75 + r() * .75 : .72 + r() * .55); }
      else if (q < w * .62 + .030 && sl < .8) add(r() < .30 ? 'rock' : 'bush', px, pz, a, h - .08, .7 + r() * 1.1); else if (q > .9925 && sl < .3 && abs(pz - STRIP.z) > 60) add(r() < .6 ? 'oak' : 'elm', px, pz, a, h - .12, .85 + r() * .5); else if (sl > .55 && q > .93) add('rock', px, pz, a, h - .3, 1 + r() * 2.2);
    }
    for (let k = 0; k < 90; k++) { const a = r() * 6.283, x = cos(a) * 850, z = 1560 + sin(a) * 758; for (let t = 1; t > .8; t -= .006) { const X = x * t, Z = 1560 + (z - 1560) * t, h = this.raw(X, Z); if (h > .6 && h < 2.4 && rd[at(X, Z)] > 6) { add('palm', X + r() * 6, Z + r() * 6, r() * 360, h - .1, .7 + r() * .4); break; } if (h > 3) break; } }
    // fences round the fields, bales on the hay
    for (const [x, z, w, d, crop, clear] of FIELDS) { const run = (x0, z0, x1, z1, a) => { const L = hypot(x1 - x0, z1 - z0), n = floor(L / 4); for (let i = 0; i < n; i++) { const t = (i + .5) * 4 / L, X = lerp(x0, x1, t), Z = lerp(z0, z1, t), c = at(X, Z); if (rd[c] > 2.6 && B[c] > 1 && H[c] > .5 && r() > .03) add('fence', X, Z, a, H[c], 1); } }; const u = w / 2 + 3, v = d / 2 + 3; run(x - u, z - v, x + u, z - v, 0); run(x - u, z + v, x + u, z + v, 0); run(x - u, z - v, x - u, z + v, 90); run(x + u, z - v, x + u, z + v, 90); if (crop === 3 && !clear) for (let i = 0; i < 13; i++) { const X = x + (r() - .5) * w * .84, Z = z + (r() - .5) * d * .84, c = at(X, Z); if (field[c] >= 0) add('bale', X, Z, r() * 360, H[c], 1); } }
    // rails where the road drops away, posts and lamps along the rest
    this.rails = []; for (const e of this.edges) { const { p, y } = e.w; for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i + 1], l = hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, yaw = atan2(b[0] - a[0], b[1] - a[1]) * 180 / PI, wet = this.deck(p[i][0], p[i][1]) !== null; for (const s of [1, -1]) { const X = p[i][0] + nx * s * (e.w.hw + 1.0), Z = p[i][1] + nz * s * (e.w.hw + 1.0); if (this.junction(X, Z, 15)) continue; if (wet) { add('span', p[i][0] + nx * s * (e.w.hw + .15), p[i][1] + nz * s * (e.w.hw + .15), yaw + (s > 0 ? 0 : 180), y[i], 1); this.rails.push([X, Z, nx, nz]); continue; } let low = 1e9; for (const k of [9, 14, 20]) low = min(low, this.raw(p[i][0] + nx * s * (e.w.hw + k), p[i][1] + nz * s * (e.w.hw + k)) + (k - 9) * .12); if (y[i] - low > 3.4 && !this.trackAt(X, Z)) { add('rail', X, Z, yaw + (s > 0 ? 0 : 180), y[i] - .05, 1); this.rails.push([X, Z, nx, nz]); } } if (i % 13 === 6 && !wet && y[i] < 40) { const s = 1, X = p[i][0] + nx * s * (e.w.hw + 5.5), Z = p[i][1] + nz * s * (e.w.hw + 5.5), c = at(X, Z); if (rd[c] > 4 && B[c] > 1 && !this.junction(X, Z, 14)) add('pole', X, Z, yaw, H[c], 1); } } }
    { const { p, y, hw } = this.low; for (let i = 2; i < p.length - 1; i++) { const a = p[i - 1], b = p[i + 1], l = hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, yaw = atan2(b[0] - a[0], b[1] - a[1]) * 180 / PI; for (const s of [1, -1]) { add('span', p[i][0] + nx * s * 4.4, p[i][1] + nz * s * 4.4, yaw + (s > 0 ? 0 : 180), y[i], 1); this.rails.push([p[i][0] + nx * s * 4.9, p[i][1] + nz * s * 4.9, nx, nz]); } if (i % 8 === 5) add('pier', p[i][0], p[i][1], yaw, y[i], 1); } }
    for (const [k, [x, z]] of Object.entries(NODES)) if (k !== 'M' && k !== 'D') for (let a = 0; a < 4; a++) { const X = x + cos(a * 1.571 + .785) * 13.5, Z = z + sin(a * 1.571 + .785) * 13.5, c = at(X, Z); if (rd[c] > 1.6 && B[c] > 1) { add('lamp2', X, Z, a * 90, H[c], 1); break; } }
    for (let x = STRIP.x0; x <= STRIP.x1; x += 26) for (const s of [1, -1]) add('beacon', x, STRIP.z + s * (STRIP.w + 1.2), 0, 6.5, 1);
    this.jumps = JUMPS.map(([x, z, a, s]) => ({ x, z, a, s, y: this.raw(x, z) }));
  }
  junction(x, z, r) { for (const k in NODES) if (hypot(NODES[k][0] - x, NODES[k][1] - z) < r) return true; return false; }
  trackAt(x, z) { return this.tracks.some(w => { const q = w.box; return x > q[0] - 4 && x < q[2] + 4 && z > q[1] - 4 && z < q[3] + 4 && w.on(x, z).d < w.hw + 3; }); }
}
