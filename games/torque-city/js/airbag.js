// Airbags. The cloth was simulated in Blender: it bursts out of the wheel, catches the driver and goes limp. Here it is played back in the car you drive.
import * as THREE from 'three';
import { LAYER, lit } from './gfx.js?v=1798392015';
import { LIB } from './cars.js?v=1798392015';
const { sin, cos, min, max, abs, PI } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** One cushion that follows the simulated cloth. */
class Bag {
  constructor(D, mat) {
    this.D = D; const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(D.n * 3); this.q = new Float32Array(D.n * 3); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.q, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(D.i, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3); this.m = new THREE.Mesh(g, mat); this.m.layers.set(LAYER.MAIN); this.m.visible = false;
  }
  pose(t, sx = 1, sy = 1, sz = 1) {
    const { at, n, a } = this.D; let k = 0; while (k < at.length - 2 && at[k + 1] < t) k++; const u = clamp((t - at[k]) / (at[k + 1] - at[k]), 0, 1), A = k * n * 3, B = A + n * 3, w = 1 / 30000, P = this.p; for (let i = 0; i < n * 3; i += 3) { P[i] = (a[A + i] * (1 - u) + a[B + i] * u) * w * sx; P[i + 1] = (a[A + i + 1] * (1 - u) + a[B + i + 1] * u) * w * sy; P[i + 2] = (a[A + i + 2] * (1 - u) + a[B + i + 2] * u) * w * sz; } shade(P, this.q, this.D.i); this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }
}
/** Smooth normals, worked out again whenever the cloth moves. */
function shade(P, Q, I) {
  Q.fill(0); for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; Q[a] += x; Q[a + 1] += y; Q[a + 2] += z; Q[b] += x; Q[b + 1] += y; Q[b + 2] += z; Q[c] += x; Q[c + 1] += y; Q[c + 2] += z; }
  for (let i = 0; i < Q.length; i += 3) { const l = 1 / (Math.hypot(Q[i], Q[i + 1], Q[i + 2]) || 1); Q[i] *= l; Q[i + 1] *= l; Q[i + 2] *= l; }
}
const NU = 34, NV = 14;      // curtain: columns along the window, points around the cushion
export class Airbags {
  constructor(d) {
    const bin = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer; this.D = { n: d.n, at: d.at, a: new Int16Array(bin(d.p)), i: new Uint16Array(bin(d.i)) };
    this.mat = lit(new THREE.MeshStandardMaterial({ color: 0xd9d5cb, roughness: .96, metalness: 0, side: THREE.DoubleSide }), 'plain'); this.b = [new Bag(this.D, this.mat), new Bag(this.D, this.mat)]; const ix = []; for (let i = 0; i < NU - 1; i++) for (let j = 0; j < NV; j++) { const a = i * NV + j, b = i * NV + (j + 1) % NV, c = a + NV, e = b + NV; ix.push(a, c, b, b, c, e); }
    this.c = [1, -1].map(s => { const g = new THREE.BufferGeometry(), p = new Float32Array(NU * NV * 3), q = new Float32Array(NU * NV * 3); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4); const m = new THREE.Mesh(g, this.mat); m.layers.set(LAYER.MAIN); m.visible = false; return { s, g, p, q, m, i: new Uint16Array(ix) }; });
  }
  /** Find the side windows of this car, so the curtains hang just inside them. */
  fit(hero) {
    if (this.name === hero.name) return; this.name = hero.name; const S = this.seat = hero.seat, g = LIB[hero.name].body.glass, p = g.attributes.position, n = g.attributes.normal, E = S.eye; let top = -9, bot = 9, z0 = 9, z1 = -9; const pts = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (x < .3 || abs(n.getX(i)) < .62 || abs(z - E[2]) > 1.0 || y < E[1] - .42) continue; pts.push([y, x]); top = max(top, y); bot = min(bot, y); z0 = min(z0, z); z1 = max(z1, z); }
    if (!pts.length) { top = E[1] + .10; bot = E[1] - .2; z0 = E[2] - .6; z1 = E[2] + .5; pts.push([top, .55], [bot, .68]); } let a = 0, b = 0, c = 0, d = 0; for (const [y, x] of pts) { a += y; b += x; c += y * y; d += x * y; } const N = pts.length, k = (N * d - a * b) / (N * c - a * a || 1); this.win = { top, bot, z0: max(z0, E[2] - .62) + .04, z1: min(z1, E[2] + .52) - .04, x: (y) => (b - k * a) / N + k * y };
  }
  /** side: the window the camera looks through stays free of its curtain. */
  fire(hero, side = 0) { this.fit(hero); for (const o of [...this.b.map(b => b.m), ...this.c.map(c => c.m)]) { hero.body.add(o); o.visible = true; } for (const c of this.c) if (c.s === side) c.m.visible = false; this.on = true; this.update(0); }
  hide() { if (!this.on) return; this.on = false; for (const o of [...this.b.map(b => b.m), ...this.c.map(c => c.m)]) { o.visible = false; o.removeFromParent(); } }
  /** T: seconds since they went off. The burst is slowed down a little, so that you can see it. */
  update(T) {
    if (!this.on) return; const S = this.seat, w = S.w, low = this.inside && S.low || 0, t = T < .42 ? T * .30 : .126 + (T - .42) * .82, [a, b] = this.b; a.pose(t); a.m.position.set(w[0], w[1] - low, w[2] - .015); b.pose(max(0, t - .012), 1.24, 1.12, 1.05); b.m.position.set(-w[0], S.top + .13 - low, S.dash - .06);
    const W = this.win, drop = 1 - (1 - clamp(T / .16, 0, 1)) ** 3, fat = sm(.03, .20, T) * lerp(1, .42, sm(1.3, 3.0, T)); for (const c of this.c) {
      const H = min(.40, W.top - W.bot + .06) * drop + .02, P = c.p; for (let i = 0; i < NU; i++) { const u = i / (NU - 1), z = lerp(W.z0, W.z1, u), cell = Math.sqrt(abs(sin(u * PI * 5))), end = min(1, min(u, 1 - u) * 14), D = (.012 + .058 * fat * (.30 + .70 * cell)) * end, wob = sin(u * 9 + T * 5) * .008 * sm(1.2, 2.4, T); for (let j = 0; j < NV; j++) { const q = j / NV * 2 * PI, v = .5 - .5 * cos(q), y = W.top - .015 - H * v, o = (i * NV + j) * 3; P[o] = c.s * (W.x(y) - .030 - D * .9 + D * sin(q) + wob * v); P[o + 1] = y; P[o + 2] = z; } }
      shade(P, c.q, c.i); if (c.s < 0) for (let i = 0; i < c.q.length; i++) c.q[i] *= -1; c.g.attributes.position.needsUpdate = c.g.attributes.normal.needsUpdate = true;
    }
  }
}
