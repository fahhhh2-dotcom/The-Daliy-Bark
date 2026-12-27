// What a crash leaves on your car: dents, scratches down to the metal, cracked glass, dead lamps and a smoking engine.
import * as THREE from 'three';
const { sin, cos, abs, min, max, floor, hypot, random } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, R = (a, b) => a + random() * (b - a);
const T = new Float32Array(4096); { let s = 11; for (let i = 0; i < 4096; i++) { s = (s * 16807) % 2147483647; T[i] = s / 2147483647; } }
const h3 = (a, b, c) => T[((a & 15) << 8) | ((b & 15) << 4) | (c & 15)];
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z); x -= i; y -= j; z -= k; x = x * x * (3 - 2 * x); y = y * y * (3 - 2 * y); z = z * z * (3 - 2 * z);
  const m = (a, b, t) => a + (b - a) * t; return m(m(m(h3(i, j, k), h3(i + 1, j, k), x), m(h3(i, j + 1, k), h3(i + 1, j + 1, k), x), y), m(m(h3(i, j, k + 1), h3(i + 1, j, k + 1), x), m(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), x), y), z);
}
const ridge = (x, y, z) => 1 - abs(2 * noise(x, y, z) - 1);
const BAY = { gt: [0, .92, 1.45], super: [0, .90, -1.55], muscle: [0, .98, 1.45], truck: [0, 1.36, 1.95], bike: [0, .72, .22] };       // where the engine sits

export class Damage {
  constructor() { this.m = []; this.total = 0; this.last = 0; this.s = 0; }
  /** Take over the body of a freshly fitted car and remember how it looked new. */
  fit(hero) {
    this.name = hero.name; this.m = hero.body.children.filter(o => o.isMesh && !o.userData.own && o.geometry.attributes.normal && o.geometry.attributes.position.count > 400).map(o => {
      const g = o.geometry, c = new THREE.BufferGeometry(); for (const k in g.attributes) c.setAttribute(k, g.attributes[k]); c.setIndex(g.index); c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox;
      const p0 = g.attributes.position.array, n0 = g.attributes.normal.array, n = g.attributes.position.count, p = new THREE.BufferAttribute(new Float32Array(p0), 3), q = new THREE.BufferAttribute(new n0.constructor(n0), 3, g.attributes.normal.normalized), hurt = new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true);
      c.setAttribute('position', p); c.setAttribute('normal', q); c.setAttribute('aHurt', hurt); o.geometry = c; return { o, p0, n0, p, q, hurt, n, k: n0 instanceof Int8Array ? 127 : 1 };
    }); this.total = 0;
  }
  /** Good as new. */
  fix() { if (!this.total && !this.any) return; for (const m of this.m) { m.p.array.set(m.p0); m.q.array.set(m.n0); m.hurt.array.fill(0); m.p.needsUpdate = m.q.needsUpdate = m.hurt.needsUpdate = true; } this.total = 0; this.any = false; }
  /** A knock at world point x, z pushing along nx, nz with a jolt of j metres per second. Returns how bad it was, 0 to 1. */
  hit(P, x, z, nx, nz, j) {
    const t = performance.now(), hard = j > 1.7; if (j < .35 || t - this.last < (hard ? 90 : 140) && j < (this.lj || 0) * 1.4) return 0; this.last = t; this.lj = j;
    const s = sin(P.yaw), c = cos(P.yaw), wx = x - P.x, wz = z - P.z, lx = wx * c - wz * s, lz = wx * s + wz * c, dx = nx * c - nz * s, dz = nx * s + nz * c;
    // the bit of bodywork closest to where it touched
    const skin = this.m[0]; if (!skin) return 0; let b = 0, bd = 1e9; const a = skin.p0; for (let i = 0; i < skin.n; i += 2) { const q = i * 3, y = a[q + 1]; if (y < .28 || y > .95) continue; const d = (a[q] - lx) ** 2 + (a[q + 2] - lz) ** 2 + (y - .60) ** 2 * .25; if (d < bd) { bd = d; b = q; } }
    const depth = hard ? clamp((j - 1.0) * .0125, .014, .135) : 0, size = hard ? .40 + depth * 3.6 : .34, wide = abs(dz) > .7 ? 1.35 : 1; this.dent([a[b], clamp(a[b + 1], .42, .78), a[b + 2]], [dx, -.10, dz], depth, size, wide, hard ? sm(1.5, 11, j) * .42 + .16 : .16, sm(2.6, 8, j));
    this.any = true; const bad = clamp(depth * 1.35, 0, .2); this.total = min(1, this.total + bad); return depth / .135;
  }
  dent(o, d, depth, size, wide, scrape, smash) {
    const dl = hypot(...d); d = d.map(v => v / dl); const S = size * 1.45, side = abs(d[0]) > .7, cap = side ? .12 : .19, sx = side ? 1 : 1 / wide, sz = side ? 1 / (wide * 1.25) : 1, e = .012;
    const reach = (x, y, z, r) => { const u = (x - o[0]) * sx, v = (y - o[1]) * .72, w = (z - o[2]) * sz, q = (u * u + v * v + w * w) / (r * r); return q < 1 ? (1 - q) * (1 - q) : 0; };
    const push = (x, y, z) => { const w = reach(x, y, z, size); return w ? depth * w * (.85 + 1.15 * (ridge(x * 5.3 + 3, y * 5.3, z * 5.3) - .5) + .55 * (ridge(x * 12.7, y * 12.7 + 5, z * 12.7) - .5)) : 0; };
    for (const m of this.m) {
      const P = m.p.array, N = m.q.array, P0 = m.p0, H = m.hurt.array, k = m.k; let any = false;
      for (let i = 0; i < m.n; i++) {
        const q = i * 3, x = P0[q], y = P0[q + 1], z = P0[q + 2], w = reach(x, y, z, S); if (!w) continue; any = true; const h = i * 4; H[h] = min(255, H[h] + scrape * 255 * w * (.55 + .9 * noise(x * 3.1, y * 4.7, z * 3.1))); if (smash) H[h + 1] = min(255, H[h + 1] + smash * 330 * w); if (!depth) continue;
        const f = push(x, y, z); if (!f) continue; let ax = P[q] + d[0] * f - x, ay = P[q + 1] + d[1] * f - y, az = P[q + 2] + d[2] * f - z; const l = hypot(ax, ay, az); if (l > cap) { const r = cap / l; ax *= r; ay *= r; az *= r; } P[q] = x + ax; P[q + 1] = y + ay; P[q + 2] = z + az;
        const gx = (push(x + e, y, z) - f) / e, gy = (push(x, y + e, z) - f) / e, gz = (push(x, y, z + e) - f) / e, nx = N[q] / k, ny = N[q + 1] / k, nz = N[q + 2] / k, dn = (d[0] * nx + d[1] * ny + d[2] * nz) * 1.15; let ux = nx - gx * dn, uy = ny - gy * dn, uz = nz - gz * dn; const u = k / (hypot(ux, uy, uz) || 1); N[q] = ux * u; N[q + 1] = uy * u; N[q + 2] = uz * u;
      }
      if (any) { m.p.needsUpdate = m.q.needsUpdate = m.hurt.needsUpdate = true; }
    }
  }
  /** Smoke from the engine once the car is in a bad way, and flames when it is nearly done for. */
  smoke(fx, P, dt, level = this.total, name = this.name) {
    if (level < .42) return; const k = (level - .42) / .58; this.s += dt * (9 + 26 * k); if (this.s < 1) return; this.s = min(3, this.s); const s = sin(P.yaw), c = cos(P.yaw), b = BAY[name] || BAY.gt;
    while (this.s >= 1) {
      this.s -= 1; const ox = b[0] + (name === 'bike' ? R(-.16, .16) : R(-.38, .38)), oz = b[2] + R(-.25, .25), x = P.x + c * ox + s * oz, z = P.z - s * ox + c * oz, g = .62 - .50 * k; fx.smoke.add({ x, y: P.y + b[1], z, vx: P.vx * .55 + R(-.3, .3), vy: R(1.1, 2.0), vz: P.vz * .55 + R(-.3, .3), s: .16, gs: R(.75, 1.25) + k * .5, a: .16 + .26 * k, life: R(1.0, 1.9), c: [g, g, g * 1.02], drag: .9, fadeIn: .12 });
      if (level > .86 && random() < .7) fx.glow.add({ x, y: P.y + b[1] - .05, z, vx: P.vx * .9 + R(-.3, .3), vy: R(1.0, 2.6), vz: P.vz * .9 + R(-.3, .3), s: R(.10, .20), gs: -.12, a: R(1.6, 3.6), life: R(.16, .38), c: [1, .42, .10], fadeIn: .02 });
    }
  }
}
