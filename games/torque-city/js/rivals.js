// Rival drivers who wait beside their cars around the city, what they pay, and what the money buys.
import * as THREE from 'three';
import { U, LAYER, lit } from './gfx.js?v=1798389959';
import { person, SPECS } from './cars.js?v=1798389959';
import { trim } from './materials.js?v=1798389959';
import { DEPTH } from './world.js?v=1798389959';
import { save, store } from './ui.js?v=1798389959';
const { sin, cos, abs, min, max, hypot, atan2, PI } = Math, wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };

/** Each rival owns a loop and waits at its start line. nodes are street corners: [column, row]. */
export const LOOPS = {
  juno: { name: 'Park Edge', nodes: [[4, 2], [3, 2], [2, 2], [2, 3], [4, 3]], start: 52, rival: true },
  nadia: { name: 'Market Street', nodes: [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [3, 2], [2, 2], [1, 2]], start: 52, rival: true },
  rocco: { name: 'Twin Avenues', nodes: [[6, 3], [6, 4], [6, 5], [5, 5], [5, 4], [5, 3], [5, 2], [5, 1], [6, 1], [6, 2]], start: 52, rival: true },
  silas: { name: 'North Side', nodes: [[1, 5], [1, 4], [1, 3], [1, 2], [2, 2], [2, 3], [2, 4], [3, 4], [3, 5], [2, 5]], start: 52, rival: true },
  mika: { name: 'Waterfront', nodes: [[3, 0], [4, 0], [5, 0], [6, 0], [6, 1], [6, 2], [5, 2], [4, 2], [3, 2], [3, 1]], start: 52, rival: true },
  dez: { name: 'The Big Loop', nodes: [[3, 5], [4, 5], [5, 5], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [2, 5]], start: 52, rival: true },
};
const CREW = [
  { id: 'juno', name: 'Juno', type: 'truck', col: [.55, .30, .02], skill: .88, pay: 250, pose: 'wave' },
  { id: 'nadia', name: 'Nadia', type: 'gt', col: [.03, .24, .30], skill: .90, pay: 350, pose: 'hips' },
  { id: 'rocco', name: 'Rocco', type: 'muscle', col: [.34, .02, .02], skill: .93, pay: 450, pose: 'fold' },
  { id: 'silas', name: 'Silas', type: 'gt', col: [.09, .09, .10], skill: .97, pay: 600, pose: 'fold' },
  { id: 'mika', name: 'Mika', type: 'super', col: [.60, .60, .62], skill: .98, pay: 800, pose: 'hips' },
  { id: 'dez', name: 'Dez', type: 'super', col: [.16, .03, .30], skill: 1.03, pay: 1500, pose: 'fold' },
];

// ---------------------------------------------------------------- money
export const cash = (n) => '$' + Math.round(n).toLocaleString('en-US');
export const earn = (n) => { save.cash = (save.cash || 0) + Math.round(n); store(); };
export const PARTS = [['engine', 'Engine', 'Quicker, faster'], ['tyres', 'Tyres', 'More grip'], ['brakes', 'Brakes', 'Stops sooner'], ['nitro', 'Nitro', 'Lasts longer']];
const PRICE = [400, 1000, 2200], KIND = { gt: 1, muscle: 1, truck: .9, super: 1.4, bike: 1.1 };
export const fitted = (car) => (save.parts ||= {})[car] ||= { engine: 0, tyres: 0, brakes: 0, nitro: 0 };
export const price = (car, part) => { const n = fitted(car)[part]; return n >= 3 ? 0 : Math.round(PRICE[n] * KIND[car] / 10) * 10; };
export function buy(car, part) { const p = price(car, part); if (!p || (save.cash || 0) < p) return false; save.cash -= p; fitted(car)[part]++; store(); return true; }
/** The car's numbers with its fitted parts. */
export function tuned(car) { const s = SPECS[car], f = fitted(car); return { ...s, power: s.power * (1 + .08 * f.engine), top: s.top * (1 + .035 * f.engine), grip: s.grip * (1 + .055 * f.tyres), brake: s.brake * (1 + .10 * f.brakes) }; }

// ---------------------------------------------------------------- the people and their cars
export class Rivals {
  constructor(game, root) {
    this.g = game; const sc = game.st.scene, mat = trim(), gold = lit(new THREE.MeshBasicMaterial({ color: 0xffffff }), 'plain'); gold.color.setRGB(2.6, 1.55, .16); this.list = [];
    const flat = game.arrow.children.find(c => c.isMesh).geometry;
    CREW.forEach((c, i) => {
      const p = game.routePath(c.id), S = this.spot(p, c), info = game.info[c.type], geo = person(root, 'N_' + c.pose, c.col.map(v => min(1, v * 1.15 + .015))), body = new THREE.Mesh(geo, mat), sh = new THREE.Mesh(geo, DEPTH.solid), mark = new THREE.Mesh(flat, gold);
      body.layers.enable(LAYER.LITE); mark.rotation.order = 'YXZ'; mark.scale.setScalar(.62); sc.add(body, mark); game.st.shadows.near.add(sh);
      const car = { type: c.type, x: S.cx, z: S.cz, y: 0, yaw: S.yaw, hw: (info.max[1] - info.min[1]) / 2 * .93, hl: (info.max[0] - info.min[0]) / 2, mass: SPECS[c.type].mass, vx: 0, vz: 0, r: 0, col: c.col, lamp: [0, 0, 0, 0], parked: true, hit: 0, awake: 0, ox: S.cx, ozz: S.cz, oyaw: S.yaw };
      const T = game.tr; T.parked = T.parked.filter(o => hypot(o.x - S.cx, o.z - S.cz) > 8.5); this.list.push({ ...c, i, S, car, body, sh, mark, x: S.px, z: S.pz, yaw: S.face, hop: 0, away: false });
    });
    for (const r of this.list) game.tr.parked.push(r.car); game.fleet.type(game.L, 'truck').catch(() => {}); for (const t of ['gt', 'super', 'muscle', 'bike']) if (!game.fleet.t[t]) game.fleet.type(game.L, t).catch(() => {});
  }
  /** A clear stretch of kerb on the right, close to the start line. */
  spot(p) {
    const w = this.g.w; let best = null; for (let k = 0; k < 60 && !best; k++) { const d = (4 + (k % 2 ? 1 : -1) * k * .5 + p.L) % p.L, q = p.at(d), nx = cos(q[2]), nz = -sin(q[2]), px = q[0] - nx * 10.1 + sin(q[2]) * 1.6, pz = q[1] - nz * 10.1 + cos(q[2]) * 1.6, cx = q[0] - nx * 7.7, cz = q[1] - nz * 7.7; let ok = true; w.near(px, pz, 2, (o) => { if (o.box ? px > o.x0 - .4 && px < o.x1 + .4 && pz > o.z0 - .4 && pz < o.z1 + .4 : hypot(o.x - px, o.z - pz) < o.r + .55) ok = false; }); w.near(cx, cz, 3, (o) => { if (!o.box && hypot(o.x - cx, o.z - cz) < o.r + 1.0) ok = false; }); if (ok || k === 59) best = { px, pz, cx, cz, yaw: q[2], face: q[2] + PI / 2 }; } return best;
  }
  level(r) { return min(6, (save.won ||= {})[r.id] || 0); }
  pay(r) { return Math.round(r.pay * (1 + .5 * this.level(r)) / 10) * 10; }
  skill(r) { return r.skill + .032 * this.level(r); }
  /** Hide the one who is out racing. */
  out(r, away) { r.away = away; r.car.gone = away; r.car.x = away ? 9e3 : r.S.cx; r.car.z = away ? 9e3 : r.S.cz; r.car.yaw = r.S.yaw; r.car.vx = r.car.vz = r.car.r = r.car.awake = 0; }
  update(dt) {
    const P = this.g.P, c = this.g.st.cam.position, t = U.uTime.value, n = U.uNight.value > .3 ? 1 : 0;
    for (const r of this.list) {
      const D = hypot(r.x - c.x, r.z - c.z), show = !r.away && D < 130; r.body.visible = r.sh.visible = show; r.car.lamp[1] = n * .6; r.mark.visible = !r.away && D < 260 && this.g.mode === 'free'; if (r.mark.visible) { r.mark.position.set(r.S.cx, 4.1 + sin(t * 2.4 + r.i) * .22, r.S.cz); r.mark.rotation.set(-PI / 2, t * 1.6, 0); } if (!show) continue;
      // face whoever pulls up, and jump clear of a car that comes too close
      const dx = P.x - r.x, dz = P.z - r.z, d = hypot(dx, dz), want = d < 16 ? atan2(dx, dz) : r.S.face; r.yaw = wrap(r.yaw + wrap(want - r.yaw) * min(1, dt * 4));
      const s = sin(P.yaw), k = cos(P.yaw), a = -(dx * k - dz * s), b = -(dx * s + dz * k), qa = max(-P.hw, min(P.hw, a)), qb = max(-P.hl, min(P.hl, b)), ex = a - qa, ez = b - qb, g = hypot(ex, ez); if (g < 1.5) { const u = g > .01 ? [ex / g, ez / g] : [a < 0 ? -1 : 1, 0], m = (1.5 - g) * min(1, dt * 22); r.x += (u[0] * k + u[1] * s) * m; r.z += (-u[0] * s + u[1] * k) * m; if (P.speed > 3 && r.hop <= 0) r.hop = .42; } else if (d > 7) { r.x += (r.S.px - r.x) * min(1, dt * 1.5); r.z += (r.S.pz - r.z) * min(1, dt * 1.5); }
      r.hop = max(0, r.hop - dt); const y = this.g.w.height(r.x, r.z) + (r.hop > 0 ? sin((1 - r.hop / .42) * PI) * .38 : 0), sway = sin(t * 1.25 + r.i * 1.7); r.body.position.set(r.x, y, r.z); r.body.rotation.set(sway * .010, r.yaw + sway * .02, sin(t * .9 + r.i) * .014); r.sh.position.copy(r.body.position); r.sh.rotation.copy(r.body.rotation);
    }
  }
  /** The rival you have pulled up to, if any. */
  close() { const P = this.g.P; if (P.speed > 5) return null; let b = null, d = 12; for (const r of this.list) { if (r.away) continue; const D = min(hypot(r.S.cx - P.x, r.S.cz - P.z), hypot(r.x - P.x, r.z - P.z)); if (D < d) { d = D; b = r; } } return b; }
  dots() { return this.list.filter(r => !r.away).map(r => ({ x: r.S.cx, z: r.S.cz })); }
}
