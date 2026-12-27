// Roads as data: lanes, city traffic that follows lights and keeps its distance, and the rival racers.
import { Vehicle, clamp, lerp, sm, wrap } from './vehicle.js?v=1798394301';
import { SPECS } from './cars.js?v=1798394301';
const { hypot, atan2, sin, cos, min, max, abs, PI } = Math;

export class Path {            // polyline with arc length
  constructor(p) { this.p = p; const s = this.s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); this.L = s[s.length - 1]; }
  at(d, o = [0, 0, 0]) { const { p, s } = this; d = clamp(d, 0, this.L); let a = 0, b = s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= d) a = m; else b = m; } const t = (d - s[a]) / max(1e-6, s[b] - s[a]); o[0] = lerp(p[a][0], p[b][0], t); o[1] = lerp(p[a][1], p[b][1], t); o[2] = atan2(p[b][0] - p[a][0], p[b][1] - p[a][1]); return o; }
}
const offset = (P, d) => P.map((q, i) => { const a = P[max(0, i - 1)], b = P[min(P.length - 1, i + 1)], x = b[0] - a[0], z = b[1] - a[1], l = hypot(x, z) || 1; return [q[0] - z / l * d, q[1] + x / l * d]; });      // d metres to the right of travel (z points south)
const cut = (P, a, b) => { const q = new Path(P), o = [q.at(a).slice(0, 2)]; for (let i = 0; i < P.length; i++) if (q.s[i] > a + .5 && q.s[i] < q.L - b - .5) o.push(P[i]); o.push(q.at(q.L - b).slice(0, 2)); return o; };

export class Roads {
  constructor(city) {
    this.nodes = city.nodes; this.lanes = []; const out = city.nodes.map(() => []); this.edges = city.edges;
    city.edges.forEach((e, k) => { for (const rev of [0, 1]) { const P = rev ? [...e.p].reverse() : e.p, from = rev ? e.b : e.a, to = rev ? e.a : e.b, off = e.k === 'park' ? [2.35] : e.k === 'country' ? [2.0] : e.k === 'ring' ? [1.6, 4.45, 7.3] : [1.75, 5.05]; const c = cut(P, 9.5, 14.8), g = off.map((o, n) => { const l = { path: new Path(offset(c, o)), to, from, k: e.k, n, of: off.length, e: k, next: [], cars: [], limit: e.k === 'ring' || e.k === 'country' ? 17.5 : e.k === 'bridge' ? 20 : e.k === 'park' ? 10 : 12.5 }; { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of l.path.p) { a = min(a, q[0]); b = min(b, q[1]); c = max(c, q[0]); d = max(d, q[1]); } l.box = [a, b, c, d]; } l.id = this.lanes.length; this.lanes.push(l); return l; }); out[from].push({ g, k }); } });
    // turns across each junction
    this.turns = []; for (const l of this.lanes) { const end = l.path.at(l.path.L); for (const o of out[l.to]) { if (o.k === l.e) continue; const st0 = o.g[0].path.at(0), turn = wrap(st0[2] - end[2]); const kind = abs(turn) < .6 ? 's' : turn > 0 ? 'l' : 'r'; let pick = null; if (kind === 's') pick = o.g[min(l.n, o.g.length - 1)]; else if (kind === 'l' && l.n === 0) pick = o.g[0]; else if (kind === 'r' && l.n === l.of - 1) pick = o.g[o.g.length - 1]; if (!pick) continue; const b = pick.path.at(0), d = hypot(b[0] - end[0], b[1] - end[1]) * (kind === 's' ? .33 : .52), P = []; for (let i = 0; i <= 12; i++) { const t = i / 12, u = 1 - t, c1 = [end[0] + sin(end[2]) * d, end[1] + cos(end[2]) * d], c2 = [b[0] - sin(b[2]) * d, b[1] - cos(b[2]) * d]; P.push([0, 1].map(j => u * u * u * end[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * b[j])); } const T = { path: new Path(P), next: [pick], kind, turn: true, to: l.to, cars: [], limit: kind === 's' ? 12 : 6.2 }; l.next.push(T); this.turns.push(T); } }
    this.deg = out.map(o => o.length); this.cityN = city.nodes.length - (city.extra || 0);
  }
  /** 0 green, 1 yellow, 2 red for traffic arriving on a lane. Matches the lamps drawn by the shader. */
  /** Lanes that pass within r metres. */
  close(x, z, r) { const k = this.ck; if (k && k.r === r && hypot(k.x - x, k.z - z) < 25) return k.l; const l = this.lanes.filter(l => x > l.box[0] - r && x < l.box[2] + r && z > l.box[1] - r && z < l.box[3] + r); this.ck = { x, z, r, l }; return l; }
  light(l, time) { if (this.deg[l.to] < 3 || l.to >= this.cityN) return 0; const e = l.path.at(l.path.L), g = abs(cos(e[2])) > .5 ? 0 : 1, t = (time + l.to * 5.3 + g * 11) % 22; return t < 9 ? 0 : t < 11 ? 1 : 2; }
  nearest(x, z, yaw) { let b = null, bd = 1e9; for (const l of this.lanes) for (let d = 0; d <= l.path.L; d += 6) { const q = l.path.at(d), D = (q[0] - x) ** 2 + (q[1] - z) ** 2 + (yaw === undefined ? 0 : abs(wrap(q[2] - yaw)) * 40); if (D < bd) { bd = D; b = { l, d, x: q[0], z: q[1], yaw: q[2] }; } } return b; }
  /** Shortest list of junctions between two nodes. ban: a road that must not be the first one, so that nobody turns round on the spot. */
  route(a, b, ban) { const N = this.nodes, D = N.map(() => 1e9), pr = N.map(() => -1), Q = new Set([a]); D[a] = 0; while (Q.size) { let u = -1; for (const q of Q) if (u < 0 || D[q] < D[u]) u = q; Q.delete(u); if (u === b) break; for (const e of this.edges) { const v = e.a === u ? e.b : e.b === u ? e.a : -1; if (v < 0 || (u === a && e === ban)) continue; e.len ||= new Path(e.p).L; if (D[u] + e.len < D[v]) { D[v] = D[u] + e.len; pr[v] = u; Q.add(v); } } } const o = [b]; while (o[0] !== a && pr[o[0]] >= 0) o.unshift(pr[o[0]]); return o; }
  /** Smooth driving line through a list of junctions. */
  line(seq, loop, cutR = 15) {
    const N = this.nodes, P = []; const n = seq.length; for (let i = 0; i < (loop ? n : n - 1); i++) { const a = seq[i], b = seq[(i + 1) % n], e = this.edges.find(e => (e.a === a && e.b === b) || (e.a === b && e.b === a)); if (!e) throw new Error('no road ' + a + '-' + b); const q = e.a === a ? e.p : [...e.p].reverse(); for (let k = 0; k < q.length - 1; k++) P.push(q[k]); } if (!loop) P.push(N[seq[n - 1]]);
    // resample, then round the corners by repeated averaging (keeps straights straight)
    const c = loop ? [...P, P[0]] : P, L = new Path(c), m = Math.round(L.L / 3), R = []; for (let i = 0; i < m + (loop ? 0 : 1); i++) R.push(L.at(L.L * i / m).slice(0, 2)); let X = R; const it = Math.round(cutR * 1.6); for (let k = 0; k < it; k++) { X = X.map((q, i) => { const a = loop ? X[(i - 1 + X.length) % X.length] : X[max(0, i - 1)], b = loop ? X[(i + 1) % X.length] : X[min(X.length - 1, i + 1)]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; }); } if (loop) X.push(X[0]); return new Path(X);
  }
}

const PAL = [[.62, .63, .65], [.70, .70, .69], [.022, .023, .026], [.10, .105, .11], [.26, .27, .28], [.33, .022, .02], [.025, .07, .22], [.06, .13, .30], [.42, .38, .30], [.035, .10, .07], [.72, .71, .66], [.30, .13, .04]], TAXI = [.80, .44, .02], BUSC = [.10, .30, .52];
export const pickColor = (r) => PAL[Math.floor(r * 9973) % PAL.length], PALETTE = [...PAL, TAXI, BUSC];
const SIZE = { sedan: [.95, 2.34, 1450], hatch: [.90, 2.0, 1150], suv: [1.0, 2.32, 1950], van: [1.05, 2.79, 2300], bus: [1.32, 5.5, 9500] };

export class Traffic {
  size(t) { return SIZE[t]; }
  constructor(roads, world) { this.R = roads; this.w = world; this.cars = []; this.on = true; this.want = 24; this.parked = []; this.time = 0; }
  initParked(list, maxN) { const step = max(1, list.length / maxN); for (let i = 0; i < list.length; i += step) { const q = list[Math.floor(i)], t = ['sedan', 'hatch', 'suv', 'van', 'sedan'][q[3]], S = SIZE[t]; this.parked.push({ type: t, taxi: q[3] === 4, x: q[0], z: q[1], y: 0, yaw: q[2] * PI / 180 + PI / 2, hw: S[0], hl: S[1], mass: S[2], vx: 0, vz: 0, r: 0, col: q[3] === 4 ? TAXI : pickColor(q[4]), lamp: [0, .0, 0, 0], parked: true, hit: 0, awake: 0, ox: q[0], ozz: q[1], oyaw: q[2] * PI / 180 + PI / 2 }); } }
  spawn(px, pz, fx, fz, first) {
    const near = this.R.close(px, pz, 230); if (!near.length) return false;
    for (let k = 0; k < 24; k++) {
      const l = near[Math.random() * near.length | 0]; if (l.k === 'park' && Math.random() < .6) continue; const d = 4 + Math.random() * (l.path.L - 10), q = l.path.at(d), dx = q[0] - px, dz = q[1] - pz, D = hypot(dx, dz); if (D < (first ? 26 : 95) || D > 230) continue; if (!first && D < 170 && dx * fx + dz * fz > D * .35) continue; if (l.cars.some(c => abs(c.d - d) < 16) || this.cars.some(c => (c.x - q[0]) ** 2 + (c.z - q[1]) ** 2 < 80)) continue;
      const r = Math.random(), t = r < .36 ? 'sedan' : r < .60 ? 'hatch' : r < .84 ? 'suv' : r < .95 ? 'van' : (l.k !== 'park' ? 'bus' : 'sedan'), taxi = t === 'sedan' && Math.random() < .34, S = SIZE[t], ci = taxi ? 12 : t === 'bus' ? 13 : Math.random() * 12 | 0, c = { type: t, ci, nid: this.nid = ((this.nid || Math.random() * 1296 | 0) + 1) % 1296, taxi, lane: l, d, x: q[0], z: q[1], y: 0, yaw: q[2], v: l.limit * .7, vx: 0, vz: 0, r: 0, hw: S[0], hl: S[1], mass: S[2], col: PALETTE[ci], lamp: [0, 0, 0, 0], spin: 0, steer: 0, mood: .82 + Math.random() * .34, phys: 0, hit: 0, honk: 0, stuck: 0 }; l.cars.push(c); this.cars.push(c); return true;
    } return false;
  }
  drop(c) { c.lane && c.lane.cars.splice(c.lane.cars.indexOf(c), 1); this.cars.splice(this.cars.indexOf(c), 1); }
  clear() { for (const c of [...this.cars]) this.drop(c); }
  /** movers: things traffic should not drive into (player, racers). */
  update(dt, time, P, movers, night, ev) {
    const fx = sin(P.yaw), fz = cos(P.yaw), R = this.R; const want = this.now = P.z > 400 ? Math.max(3, Math.round(this.want * .22)) : this.want;      // quiet country roads
    if (this.on) { let n = 0; while (this.cars.length < want && n++ < 2) if (!this.spawn(P.x, P.z, fx, fz, this.fresh)) break; } if (this.cars.length >= want * .8) this.fresh = false;
    for (const c of [...this.cars]) {
      const D = hypot(c.x - P.x, c.z - P.z); if (D > 270 || (!this.on && D > 60) || (this.cars.length > want + 2 && D > 70 && (c.x - P.x) * fx + (c.z - P.z) * fz < -20)) { this.drop(c); continue; }
      const L = night > .3 ? 1 : 0; c.hit *= 1 - min(1, dt * 3);
      if (c.phys > 0) {      // knocked out of its lane: slide to a stop
        c.phys -= dt; this.slide(c, dt); c.lamp[0] = L; c.lamp[1] = L * .5; c.lamp[2] = 1; if (c.phys <= 0 && hypot(c.vx, c.vz) > .6) c.phys = .5; if (c.phys <= 0) { if (D > 90) this.drop(c); else c.phys = 1.5; } continue;
      }
      const l = c.lane, P0 = l.path; let tv = l.limit * c.mood, gap = 1e9;
      // car ahead in this lane, or at the start of the next one
      for (const o of l.cars) if (o !== c && o.d > c.d) gap = min(gap, o.d - c.d - o.hl - c.hl); if (!c.nx || !l.next.includes(c.nx)) c.nx = l.next[Math.random() * l.next.length | 0]; const rest = P0.L - c.d; if (c.nx) for (const o of c.nx.cars) gap = min(gap, rest + o.d - o.hl - c.hl);
      if (!l.turn) { const s = R.light(l, time); if ((s === 2 || (s === 1 && rest > c.v * 1.4)) && rest > c.hl - .4) gap = min(gap, rest - c.hl + 1.5); if (c.nx && c.nx.limit < tv && rest < 26) tv = lerp(c.nx.limit, tv, clamp(rest / 26, 0, 1)); if (s === 0 && c.nx && c.nx.kind === 'l' && rest < 9) { const opp = this.cars.some(o => o !== c && o.lane && o.lane.to === l.to && !o.lane.turn && cos(o.yaw - c.yaw) < -.6 && o.lane.path.L - o.d < 24 && o.v > 2); if (opp) gap = min(gap, rest + 2.5); } }
      const s = sin(c.yaw), k = cos(c.yaw), look = 5 + c.v * 1.5; for (const m of movers) { const dx = m.x - c.x, dz = m.z - c.z, a = dx * s + dz * k, b = abs(dx * k - dz * s); if (a > 0 && a < look + 8 && b < c.hw + 1.25) { gap = min(gap, a - c.hl - m.hl * .9); if (a < 9 && c.v < 1) { c.stuck += dt; if (c.stuck > 1.6) { c.stuck = -3 - Math.random() * 4; ev && ev.honk(c); } } } }
      for (const o of this.cars) if (o !== c && o.lane !== l && o.lane !== c.nx) { const dx = o.x - c.x, dz = o.z - c.z; if (abs(dx) > 14 || abs(dz) > 14) continue; const a = dx * s + dz * k, b = abs(dx * k - dz * s); if (a > 0 && a < 11 && b < 1.7 && (o.phys > 0 || (l.turn && o.id0 !== c && cos(o.yaw - c.yaw) > -.5))) gap = min(gap, a - c.hl - o.hl); }
      const safe = max(0, gap - 2.2), vs = Math.sqrt(2 * 3.4 * safe), goal = min(tv, vs), a = clamp((goal - c.v) * (goal < c.v ? 6 : 2.2), -9, 2.6); c.v = max(0, c.v + a * dt); c.d += c.v * dt; c.lamp[0] = L; c.lamp[1] = L * .5; c.lamp[2] = a < -1.0 || c.v < .3 ? 1 : 0;
      if (c.d >= P0.L) { const n = c.nx; if (!n) { this.drop(c); continue; } l.cars.splice(l.cars.indexOf(c), 1); c.d -= P0.L; c.lane = n; n.cars.push(c); c.nx = null; if (!n.turn && n.of > 1) { /* settle into the lane we arrived in */ } }
      const q = c.lane.path.at(c.d), q2 = c.lane.path.at(c.d + 1.8), hy = c.d + 1.8 <= c.lane.path.L ? atan2(q2[0] - q[0], q2[1] - q[1]) : q[2], dy = wrap(hy - c.yaw); c.yaw = wrap(c.yaw + dy * min(1, dt * 7)); c.steer = clamp(dy * 1.6, -.5, .5); const ox = c.x, oz = c.z; c.x += (q[0] - c.x) * min(1, dt * 14); c.z += (q[1] - c.z) * min(1, dt * 14); if (hypot(q[0] - c.x, q[1] - c.z) > 6) { c.x = q[0]; c.z = q[1]; } c.vx = sin(c.yaw) * c.v; c.vz = cos(c.yaw) * c.v; c.r = 0; c.spin = (c.spin + c.v * dt / .34) % 6.2832; c.pitch = clamp(-a * .0045, -.03, .03); if (c.z > 330) { c.y = this.w.height(c.x, c.z); c.pitch -= atan2(this.w.height(c.x + sin(c.yaw) * 2, c.z + cos(c.yaw) * 2) - this.w.height(c.x - sin(c.yaw) * 2, c.z - cos(c.yaw) * 2), 4); } else c.y = 0;
    }
    for (const c of this.parked) if (c.awake > 0) { c.awake -= dt; this.slide(c, dt); if (c.awake <= 0 && hypot(c.x - P.x, c.z - P.z) > 150) { c.x = c.ox; c.z = c.ozz; c.yaw = c.oyaw; c.vx = c.vz = c.r = 0; } else if (c.awake <= 0) c.awake = 2; }
  }
  slide(c, dt) {
    const s = sin(c.yaw), k = cos(c.yaw); let f = c.vx * s + c.vz * k, l = c.vx * k - c.vz * s; f -= clamp(f, -1, 1) * min(abs(f), 3.2 * dt); l -= clamp(l * 9, -1, 1) * min(abs(l), 9.5 * dt); c.vx = f * s + l * k; c.vz = f * k - l * s; c.r *= 1 - min(1, dt * 1.7); c.x += c.vx * dt; c.z += c.vz * dt; c.yaw = wrap(c.yaw + c.r * dt); c.spin = ((c.spin || 0) + f * dt / .34) % 6.2832; c.roll = clamp(l * .012, -.09, .09); if (c.z > 330) c.y = this.w.height(c.x, c.z);
    this.w.near(c.x, c.z, c.hl + 1, (o) => { if (!o.box || c.x < o.x0 - c.hl || c.x > o.x1 + c.hl || c.z < o.z0 - c.hl || c.z > o.z1 + c.hl) return; const ex = abs(k) * c.hw + abs(s) * c.hl, ez = abs(s) * c.hw + abs(k) * c.hl, a = c.x + ex - o.x0, b = o.x1 - c.x + ex, d = c.z + ez - o.z0, e = o.z1 - c.z + ez, m = min(a, b, d, e); if (m <= 0) return; if (m === a) { c.x -= a; c.vx = -abs(c.vx) * .3; } else if (m === b) { c.x += b; c.vx = abs(c.vx) * .3; } else if (m === d) { c.z -= d; c.vz = -abs(c.vz) * .3; } else { c.z += e; c.vz = abs(c.vz) * .3; } c.r *= .6; });
  }
  knock(c) { if (c.parked) { c.awake = 4; c.lamp[2] = 0; } else { c.phys = max(c.phys, 3.5); } }
}

/** Rival driver: same physics as you, steered along the racing line. */
export class Racer {
  constructor(type, info, color, name, skill, spec = SPECS[type]) { this.type = type; this.name = name; this.col = color; this.skill = skill; this.v = new Vehicle(spec, info[type]); this.lamp = [0, 0, 0, 0]; this.side = 0; this.s = 0; this.lap = 0; this.prog = 0; this.stuck = 0; }
  place(path, d, side) { const q = path.at(((d % path.L) + path.L) % path.L), n = [cos(q[2]), -sin(q[2])]; this.v.reset(q[0] + n[0] * side, q[1] + n[1] * side, q[2]); this.side = side; this.s = d; this.prog = d; }
  think(dt, path, loop, player, others, go) {
    const v = this.v, sp = v.speed; const W = (d) => loop ? ((d % path.L) + path.L) % path.L : clamp(d, 0, path.L);
    // where are we on the line
    let bs = this.s, bd = 1e9; for (let k = -4; k <= 10; k++) { const d = this.s + k * 2.5, q = path.at(W(d)), D = (q[0] - v.x) ** 2 + (q[1] - v.z) ** 2; if (D < bd) { bd = D; bs = d; } } if (!loop) bs = clamp(bs, 0, path.L); this.s = bs; this.prog = bs; if (!go) return { steer: 0, gas: 0, brake: 1, hand: false };
    // avoid the car in front by moving over
    let ts = this.home ?? this.side; const s0 = sin(v.yaw), c0 = cos(v.yaw); for (const o of others) { if (o === v) continue; const dx = o.x - v.x, dz = o.z - v.z, a = dx * s0 + dz * c0, b = dx * c0 - dz * s0; if (a > 0 && a < 16 + sp * .5 && abs(b) < 2.4) { ts = this.side + (b > 0 ? -3.4 : 3.4); break; } } ts = clamp(ts, -4.6, 4.6); this.side += clamp(ts - this.side, -3.2 * dt, 3.2 * dt);
    const la = 4.5 + sp * .36, q = path.at(W(bs + la)), tx = q[0] + cos(q[2]) * this.side, tz = q[1] - sin(q[2]) * this.side, err = wrap(atan2(tx - v.x, tz - v.z) - v.yaw);
    // corner speed from the bend of the line ahead
    let vmax = 200; for (let d = 3; d < 26 + sp * 2.4; d += 5) { const a = path.at(W(bs + d))[2], b = path.at(W(bs + d + 9))[2], k = abs(wrap(b - a)) / 9; if (k > .004) { const vc = Math.sqrt(v.s.grip * 9.81 * .60 * this.skill / k); vmax = min(vmax, Math.sqrt(vc * vc + 2 * v.s.brake * .50 * max(0, d - 9))); } }
    const gap = player ? player.prog - this.prog : 0, rub = 1 + clamp(gap / 260, -.17, .20); vmax *= lerp(1, rub, .5); if (sp < 2.2) this.stuck += dt; else this.stuck = max(0, this.stuck - dt * 2);
    const o = { steer: clamp(err * 2.4 - v.beta * .5, -1, 1), gas: sp < vmax ? 1 : 0, brake: sp > vmax + 1.5 ? clamp((sp - vmax) * .22, 0, 1) : 0, hand: false, power: this.skill * rub, analog: true }; if (abs(err) > .6 && sp > 14) o.gas = 0; if (this.stuck > 1.2) { o.gas = 0; o.brake = 1; o.steer *= -1; if (this.stuck > 2.6) this.stuck = 0; if (bd > 220) { const p = path.at(W(bs)); v.reset(p[0], p[1], p[2]); this.stuck = 0; } } this.lamp[2] = o.brake > .1 ? 1 : 0; return o;
  }
}
