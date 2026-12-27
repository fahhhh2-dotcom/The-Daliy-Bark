// Playing together. Everyone who has the page open shares the city: each page sends its own car about twenty times a second
// and replays everybody else a moment late, so they move smoothly. Whatever arrives is checked before it is used.
import * as THREE from 'three';
import { save, store, $ } from './ui.js?v=1798400105';
import { SPECS } from './cars.js?v=1798400105';
import { PALETTE } from './traffic.js?v=1798400105';
import { enter, newCode, cleanCode } from './link.js?v=1798400105';
const { sin, cos, min, max, abs, hypot, floor, round, PI } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
const CARS = ['gt', 'super', 'muscle', 'truck', 'bike', 'police'], CITY = ['sedan', 'hatch', 'suv', 'van', 'bus'], num = (v, a, b, d = 0) => typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d;
const FIRST = ['Lucky', 'Turbo', 'Rapid', 'Copper', 'Midnight', 'Silver', 'Sunny', 'Electric', 'Sly', 'Dusty', 'Royal', 'Wild'], LAST = ['Fox', 'Otter', 'Lynx', 'Heron', 'Moose', 'Gecko', 'Badger', 'Raven', 'Tiger', 'Panda', 'Koala', 'Bison'], pick = (a) => a[floor(Math.random() * a.length)];
export const cleanName = (s) => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const rgb = (h) => { const c = new THREE.Color(/^[0-9a-f]{6}$/i.test(h) ? '#' + h : '#888888'); return [c.r, c.g, c.b]; };

/** A paint color that can be read on a dark sign. */
export const bright = (h) => { if (!/^[0-9a-f]{6}$/i.test(h)) return '#ffffff'; const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), l = (c[0] * .3 + c[1] * .59 + c[2] * .11) / 255, k = l < .45 ? (.45 - l) / (1 - l) : 0; return `rgb(${c.map(v => round(v + (255 - v) * k)).join()})`; };
/** One car that is driven somewhere else. */
class Ghost {
  constructor(info) { this.info = info; this.q = []; this.off = null; this.jit = .05; this.seen = -99; this.b = { type: 'gt', x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, r: 0, pitch: 0, roll: 0, steer: 0, spin: 0, speed: 0, lamp: [0, 0, 0, 0], col: [.5, .5, .5], hit: 0 }; this.as('gt'); }
  as(type) { const I = this.info[type], b = this.b; if (b.I === I) return; b.type = type; b.I = I; b.hw = (I.max[1] - I.min[1]) / 2 * .93; b.hl = (I.max[0] - I.min[0]) / 2; b.oz = (I.max[0] + I.min[0]) / 2; b.mass = SPECS[type].mass; }
  /** t: the sender's clock in seconds. */
  push(t, s, now) {
    const l = this.q[this.q.length - 1], o = now - t; if (l && t <= l.t && l.t - t < 3) return; if (this.off === null || abs(o - this.off) > 2 || (l && t < l.t) || (l && hypot(s.x - l.x, s.z - l.z) > 30)) { this.off = o; this.q = []; } this.off = min(this.off + .002, o); this.jit = max(this.jit * .985, o - this.off); s.t = t; this.q.push(s); if (this.q.length > 40) this.q.shift(); this.seen = now;
  }
  play(now, dt) {
    const q = this.q, b = this.b; if (!q.length || now - this.seen > 5) { this.live = false; return false; } this.live = true; const T = now - this.off - min(.35, .055 + this.jit * 1.25); while (q.length > 2 && q[1].t <= T) q.shift(); const A = q[0], B = q[1]; let S = A;
    if (B && T > A.t) {
      const h = B.t - A.t, k = min(1, (T - A.t) / h), e = max(0, min(.4, T - B.t)), k2 = k * k, k3 = k2 * k, h0 = 2 * k3 - 3 * k2 + 1, h1 = k3 - 2 * k2 + k, h2 = -2 * k3 + 3 * k2, h3 = k3 - k2, L = (n) => A[n] + (B[n] - A[n]) * k;
      S = { x: h0 * A.x + h1 * h * A.vx + h2 * B.x + h3 * h * B.vx + e * B.vx, z: h0 * A.z + h1 * h * A.vz + h2 * B.z + h3 * h * B.vz + e * B.vz, y: L('y'), yaw: A.yaw + wrap(B.yaw - A.yaw) * k + e * B.r, vx: L('vx'), vz: L('vz'), r: L('r'), steer: L('steer'), pitch: L('pitch'), roll: L('roll'), f: B.f };
    } else if (!B) { const e = max(0, min(.4, T - A.t)); S = { ...A, x: A.x + A.vx * e, z: A.z + A.vz * e, yaw: A.yaw + A.r * e }; }
    for (const n of ['x', 'y', 'z', 'vx', 'vz', 'r', 'steer', 'pitch', 'roll']) b[n] = S[n]; b.yaw = wrap(S.yaw); b.f = S.f || 0; b.speed = hypot(b.vx, b.vz); const vf = b.vx * sin(b.yaw) + b.vz * cos(b.yaw); b.spin = (b.spin + vf * dt / b.I.rw) % (2 * PI); b.slipR = b.f & 4 ? .42 : 0; b.slipF = 0; b.wheelspin = 0; b.hand = 0; b.brk = 0; b.air = b.f & 64 ? 1 : 0; return true;
  }
}
const pack = (t, v) => [round(t * 1000) % 1e8, round(v.x * 100), round((v.y + (v.whe ? sin(v.whe) * .68 : 0)) * 100), round(v.z * 100), round(v.yaw * 1000), round(v.vx * 50), round(v.vz * 50), round((v.r || 0) * 500), round((v.steer || 0) * 200), round(((v.gp || 0) + (v.pitch || 0) - (v.whe || 0)) * 1000), round(((v.gr || 0) + (v.roll || 0)) * 1000)];
const unpack = (a) => ({ x: num(a[1], -4e5, 4e5) / 100, y: num(a[2], -1e3, 2e4) / 100, z: num(a[3], -4e5, 4e5) / 100, yaw: num(a[4], -7e3, 7e3) / 1000, vx: num(a[5], -6e3, 6e3) / 50, vz: num(a[6], -6e3, 6e3) / 50, r: num(a[7], -3e3, 3e3) / 500, steer: num(a[8], -200, 200) / 200, pitch: num(a[9], -900, 900) / 1000, roll: num(a[10], -900, 900) / 1000 });
const b36 = (v, n) => max(0, min(36 ** n - 1, round(v))).toString(36).padStart(n, '0');

export class Net {
  constructor(game) { this.g = game; this.on = false; this.why = 'wait'; this.all = new Map(); this.me = null; this.sent = 0; this.tsent = 0; this.meet = null; if (!cleanName(save.name)) { save.name = pick(FIRST) + ' ' + pick(LAST); store(); } this.tags = new Map(); this.start(); }
  async start() {
    if (!(window.claude && window.claude.use)) { this.web = true; this.why = 'code'; const c = cleanCode(location.hash.slice(1)); if (c.length >= 4) this.code(c); return; }
    try { this.room = await window.claude.use('room'); } catch (e) { this.room = null; } if (!this.room) { this.why = 'off'; return; } this.plug();
  }
  /** On an ordinary website: make a room or walk into one. */
  async code(c) {
    const fresh = !cleanCode(c); c = cleanCode(c) || newCode(); if (c.length < 4) return; this.quit(); this.why = 'join'; this.wanted = c; try { const r = await enter(c, window.torquePeerServer, fresh); if (this.wanted !== c) { r.leave(); return; } this.room = r; try { history.replaceState(null, '', '#' + c); } catch (e) { /* embedded */ } this.plug(); } catch (e) { if (this.wanted === c) { this.why = 'fail'; this.wanted = null; } }
  }
  quit() { if (this.room && this.room.leave) this.room.leave(); this.room = null; this.on = false; this.wanted = null; this.all.clear(); this.meet = null; this.why = this.web ? 'code' : 'off'; if (this.web) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* embedded */ } }
  plug() {
    this.on = true; const room = this.room, end = () => { if (this.room !== room) return; this.on = false; this.why = 'off'; this.all.clear(); }; this.room.onPeers(() => { this.fresh = true; }, end); this.room.onConnection((c) => { if (this.room === room) this.why = c ? 'on' : this.web ? 'code' : 'wait'; }, end);
  }
  now() { return performance.now() / 1000; }
  /** Everybody else, driving or not. */
  get others() { return [...this.all.values()]; }
  get driving() { return this.others.filter(o => o.m > 0 && o.car.live); }

  read(now, dt) {
    const ps = this.room.peers(), here = new Set();
    for (const p of ps) {
      if (p.sameTab) { this.me = p.peer; continue; } if (p.kind !== 'viewer' || !p.presence || p.presence.v !== 1) continue; here.add(p.peer); let o = this.all.get(p.peer); if (!o) { o = { id: p.peer, name: 'Driver', m: 0, car: new Ghost(this.g.info), ai: [], city: new Map(), last: null, race: null, hex: 'ffffff' }; this.all.set(p.peer, o); }
      const d = p.presence; if (d === o.last) continue; o.last = d; o.name = cleanName(d.n) || 'Driver'; o.m = num(d.m, 0, 2) | 0; o.car.as(CARS[num(d.c, 0, 5) | 0]); if (d.c === 5 && !this.g.fleet.t.police && !this.copcar) { this.copcar = true; this.g.fleet.type(this.g.L, 'police').catch(() => {}); } if (d.k !== o.hex && typeof d.k === 'string') { o.hex = d.k; o.car.b.col = rgb(d.k); }
      if (Array.isArray(d.s)) { const s = unpack(d.s); s.f = num(d.s[11], 0, 255) | 0; o.car.push(num(d.s[0], 0, 1e8) / 1000, s, now); }
      const r = d.r && typeof d.r === 'object' ? d.r : null; o.race = r && typeof r.i === 'string' ? { i: r.i.slice(0, 8), k: String(r.k), l: num(r.l, 1, 5, 1) | 0, host: r.h === 1, c: num(r.c, -1, 600) / 10, at: now, g: Array.isArray(r.g) ? r.g.filter(x => typeof x === 'string').slice(0, 8) : null, p: num(r.p, -100, 5e4), d: num(r.d, 0, 4e5) / 100 } : null;
      if (o.race && o.race.host && Array.isArray(r.a)) r.a.slice(0, 5).forEach((a, i) => { if (!Array.isArray(a)) return; const g = o.ai[i] ||= new Ghost(this.g.info), s = unpack(a); s.f = 0; g.as(CARS[num(a[11], 0, 3) | 0]); g.prog = num(a[12], -200, 5e4); g.done = num(a[13], 0, 4e5) / 100; g.push(num(a[0], 0, 1e8) / 1000, s, now); }); else if (!o.race) o.ai = [];
      if (typeof d.t === 'string' && d.t !== o.tl) { o.tl = d.t; this.traffic(o, d.t, now); }
    }
    for (const id of [...this.all.keys()]) if (!here.has(id)) this.all.delete(id);
    for (const o of this.all.values()) { o.car.play(now, dt); for (const g of o.ai) g.play(now, dt); }
  }
  /** Moving city cars belong to whoever is near them; everyone else just sees them. 15 letters per car. */
  traffic(o, t, now) {
    const keep = new Set(); for (let i = 0; i + 15 <= t.length && i < 15 * 24; i += 15) { const n = (a, b) => parseInt(t.slice(i + a, i + b), 36) || 0, id = t.slice(i, i + 2), x = n(2, 5) / 10 - 600, z = n(5, 8) / 10 - 600, yaw = n(8, 10) / 1295 * 2 * PI - PI, v = n(10, 12) / 20, q = n(12, 14), ty = CITY[floor(q / 14) % 5]; keep.add(id); let c = o.city.get(id); if (!c || c.type !== ty || hypot(c.x - x, c.z - z) > 40) { const S = this.g.tr.size(ty); c = { type: ty, x, z, y: 0, yaw, hw: S[0], hl: S[1], mass: S[2], col: PALETTE[q % 14], taxi: q % 14 === 12, lamp: [0, 0, 0, 0], spin: 0, steer: 0, r: 0, vx: 0, vz: 0, ghost: true }; o.city.set(id, c); } c.tx = x; c.tz = z; c.ty = yaw; c.v = v; c.at = now; c.lamp[2] = t[i + 14] === '1' ? 1 : 0; }
    for (const id of [...o.city.keys()]) if (!keep.has(id)) o.city.delete(id);
  }
  cityCars(dt) {
    const out = []; if (this.g.mode === 'race') return out; const now = this.now(), N = this.g.st.time.night > .3 ? 1 : 0; for (const o of this.all.values()) if (o.m === 1) for (const c of o.city.values()) { const e = min(.5, now - c.at), px = c.tx + sin(c.ty) * c.v * e, pz = c.tz + cos(c.ty) * c.v * e, k = min(1, dt * 9); c.x += (px - c.x) * k; c.z += (pz - c.z) * k; c.yaw = wrap(c.yaw + wrap(c.ty - c.yaw) * k); c.vx = sin(c.yaw) * c.v; c.vz = cos(c.yaw) * c.v; c.r = 0; c.y = c.z > 330 ? this.g.w.height(c.x, c.z) : 0; c.pitch = c.z > 330 ? Math.atan2(this.g.w.height(c.x - sin(c.yaw) * 2, c.z - cos(c.yaw) * 2) - this.g.w.height(c.x + sin(c.yaw) * 2, c.z + cos(c.yaw) * 2), 4) : 0; c.spin = (c.spin + c.v * dt / .34) % 6.2832; c.lamp[0] = N; c.lamp[1] = N * .5; out.push(c); } return out;
  }
  send(now) {
    const g = this.g, P = g.P, drive = g.mode === 'free' || g.mode === 'race' || g.mode === 'rush' || g.mode === 'job', alone = !this.all.size, gap = alone ? 1 : drive && g.scr === 'drive' ? .05 : .4; if (now - this.sent < gap) return; this.sent = now; const still = g.scr === 'pause' || g.scr === 'bigmap' || (g.scr === 'settings' && g.back === 'pause') || (g.scr === 'online' && g.from === 'pause');
    const f = (P.boost ? 1 : 0) | (g.horning ? 2 : 0) | ((abs(P.slipR) > .16 && P.speed > 6) || P.wheelspin > .5 || (P.hand > .5 && P.speed > 5) ? 4 : 0) | (P.brk > .1 && P.vf > .5 ? 8 : 0) | (P.gear === 0 && P.vf < -.4 ? 16 : 0) | (g.dmg && g.dmg.total > .5 ? 32 : 0) | (P.air && P.airT > .1 ? 64 : 0), s = pack(now, still ? { ...P, vx: 0, vz: 0, r: 0 } : P); s.push(f);
    const o = { v: 1, n: save.name, c: CARS.indexOf(save.car), k: g.look(save.car).color.slice(1), m: drive ? g.mode === 'race' && g.meet ? 2 : 1 : 0, s, r: null }, m = this.meet;
    if (m) { o.r = { i: m.i, k: m.k, l: m.l, h: m.host ? 1 : 0, p: round(g.mode === 'race' ? g.ps : 0), d: g.over && g.myTime ? round(g.myTime * 100) : 0 }; if (m.host) { o.r.c = round(max(-.1, m.cd) * 10); if (m.run) { o.r.g = m.grid; if (g.mode === 'race') o.r.a = g.racers.map(r => { const a = pack(now, r.v); a.push(CARS.indexOf(r.type), round(r.prog), round((r.done || 0) * 100)); return a; }); } } }
    if (!alone && g.mode !== 'race' && now - this.tsent > .2) { this.tsent = now; o.t = drive ? g.tr.cars.filter(c => c.x > -590 && hypot(c.x - P.x, c.z - P.z) < 200).slice(0, 18).map((c) => b36(c.nid % 1296, 2) + b36((c.x + 600) * 10, 3) + b36((c.z + 600) * 10, 3) + b36((c.yaw + PI) / (2 * PI) * 1295, 2) + b36(hypot(c.vx, c.vz) * 20, 2) + b36(CITY.indexOf(c.type) * 14 + c.ci, 2) + (c.lamp[2] ? '1' : '0')).join('') : null; } else if (g.mode === 'race') o.t = null;
    this.room.presence(o).catch(() => {});
  }

  // ---------------------------------------------------------------- races with friends
  /** Offer a race to everybody here; it starts by itself. */
  invite() { this.meet = { i: Math.random().toString(36).slice(2, 8), host: true, k: save.route, l: save.laps, cd: 20, grid: null, run: false }; this.sent = 0; }
  join(o) { this.meet = { i: o.race.i, host: false, by: o.id, k: o.race.k, l: o.race.l, cd: o.race.c, grid: null, run: false }; this.sent = 0; }
  drop() { this.meet = null; this.sent = 0; }
  joined() { const m = this.meet; return m ? this.others.filter(o => o.race && o.race.i === m.i) : []; }
  offer(routes) { if (this.meet) return null; for (const o of this.others) if (o.race && o.race.host && !o.race.g && o.race.c > 4.5 && routes[o.race.k] && !routes[o.race.k].rival) return o; return null; }
  lobby(dt) {
    const m = this.meet, g = this.g; if (!m || m.run) return; if (m.host) { m.cd -= dt; if (m.cd <= 4.4) { m.grid = [this.me, ...this.joined().map(o => o.id)].slice(0, 6); m.run = true; g.race(m.k, null, m); } return; }
    const h = this.all.get(m.by); if (!h || !h.race || h.race.i !== m.i) { this.drop(); g.dash.points('Race called off', '', 2); return; } m.cd = h.race.c - (this.now() - h.race.at); if (h.race.g) { if (h.race.g.includes(this.me)) { m.grid = h.race.g; m.run = true; g.race(m.k, null, m); } else { this.drop(); g.dash.points('That race is full', '', 2); } }
  }
  /** The others in the race you are in: people, and the computer drivers the host runs. */
  field(names) { const m = this.meet; if (!m) return []; const out = this.others.filter(o => o.race && o.race.i === m.i && m.grid && m.grid.includes(o.id)).map(o => ({ name: o.name, prog: o.race.p, done: o.race.d, human: 1 })); const h = m.host ? null : this.all.get(m.by); if (h) h.ai.forEach((a, i) => { if (a.live) out.push({ name: names[i], prog: a.prog, done: a.done }); }); return out; }

  // ---------------------------------------------------------------- names over cars
  labels(cam, w, h) {
    const box = $('tags'), seen = new Set(), v = this.v ||= new THREE.Vector3(); for (const o of this.driving) { const b = o.car.b, d = hypot(b.x - cam.position.x, b.z - cam.position.z); v.set(b.x, b.y + (b.type === 'truck' ? 2.7 : 2.0), b.z).project(cam); let out = v.z > 1 || abs(v.x) > 1 || abs(v.y) > 1, turn = 0; if (out || d > 420) { if (this.g.scr !== 'drive' || this.g.mode === 'race' || (out && d < 22)) continue; if (out) { if (v.z > 1) { v.x = -v.x; v.y = -1; } const k = max(abs(v.x) / .88, v.y > 0 ? v.y / .6 : -v.y / .24); if (k > 1) { v.x /= k; v.y /= k; } turn = Math.atan2(v.x * w, v.y * h); } }      // out of view: the name waits at the edge and points to them
      seen.add(o.id); let t = this.tags.get(o.id); if (!t) { t = document.createElement('div'); const n = document.createElement('b'), m = document.createElement('span'); t.append(n, m); box.append(t); this.tags.set(o.id, t); } if (t.firstChild.textContent !== o.name) t.firstChild.textContent = o.name; t.classList.toggle('edge', out); if (out) t.style.setProperty('--a', turn.toFixed(2) + 'rad'); const far = d < 60 ? '' : save.units === 'mph' ? d > 322 ? (d / 1609.34).toFixed(1) + ' mi' : round(d * 1.09361 / 10) * 10 + ' yd' : d > 950 ? (d / 1000).toFixed(1) + ' km' : round(d / 10) * 10 + ' m'; if (t.lastChild.textContent !== far) t.lastChild.textContent = far; const c = bright(o.hex); if (t.dataset.c !== c) { t.dataset.c = c; t.style.setProperty('--c', c); } t.style.transform = `translate(-50%,${out ? -50 : -100}%) translate(${((v.x * .5 + .5) * w).toFixed(1)}px,${((.5 - v.y * .5) * h).toFixed(1)}px) scale(${out ? .92 : clamp(26 / max(d, 1), .72, 1).toFixed(2)})`; }
    for (const [id, t] of this.tags) if (!seen.has(id)) { t.remove(); this.tags.delete(id); }
  }
  tick(dt) { if (!this.on) return; const now = this.now(); this.read(now, dt); this.lobby(dt); this.send(now); }
}
