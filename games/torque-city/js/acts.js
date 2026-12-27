// What you do in the story besides driving from A to B: sheep, a tornado, a balloon, riddles, a plane, a police car and more.
// Every act has go (set it up) and tick (every frame). tick returns true when it is done, or a sentence when it went wrong.
import * as THREE from 'three';
import { U, LAYER, lit } from './gfx.js?v=1798400105';
import { DEPTH } from './world.js?v=1798400105';
import { carVsCar, clamp, lerp, sm, wrap } from './vehicle.js?v=1798400105';
import { save, $ } from './ui.js?v=1798400105';
const { sin, cos, abs, min, max, hypot, atan2, PI, round, random, floor, ceil } = Math, MPH = 2.23694, R = (a, b) => a + random() * (b - a), pick = (a) => a[random() * a.length | 0];
export const far = (m) => save.units === 'mph' ? round(m * 1.09361 / 5) * 5 + ' yd' : round(m / 5) * 5 + ' m', pace = (v) => round(v * (save.units === 'mph' ? 1 : 1.60934)) + (save.units === 'mph' ? ' mph' : ' km/h');

/** A model that can be moved about and has a shadow. */
export class Actor {
  constructor(J, name, k = 1) { const st = J.g.st; this.J = J; this.o = J.prop(name); this.o.rotation.order = 'YXZ'; this.o.scale.setScalar(k); this.o.visible = true; st.scene.add(this.o); this.s = this.o.children.map(m => { const q = new THREE.Mesh(m.geometry, DEPTH.solid); q.matrixAutoUpdate = false; st.shadows.near.add(q); return [q, m]; }); }
  at(x, y, z, yaw = 0, pitch = 0, roll = 0) { this.x = x; this.y = y; this.z = z; this.o.position.set(x, y, z); this.o.rotation.set(pitch, yaw, roll); this.o.updateMatrixWorld(true); for (const [q, m] of this.s) { q.matrix.copy(m.matrixWorld); q.matrixWorldNeedsUpdate = true; } return this; }
  show(on) { this.o.visible = on; for (const [q] of this.s) q.visible = on; }
  gone() { const st = this.J.g.st; st.scene.remove(this.o); for (const [q] of this.s) st.shadows.near.remove(q); }
}
/** A bright line on the ground that follows the hills. */
export class Ring {
  constructor(J, x, z, r, col = [.2, 2.6, 1.6], w = .7) { const n = 72, P = [], I = []; for (let i = 0; i <= n; i++) { const a = i / n * 2 * PI; for (const q of [r - w / 2, r + w / 2]) { const X = x + sin(a) * q, Z = z + cos(a) * q; P.push(X, J.g.w.height(X, Z) + .14, Z); } if (i < n) { const k = i * 2; I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const m = lit(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 'plain'); m.color.setRGB(...col); this.J = J; this.m = new THREE.Mesh(g, m); J.g.st.scene.add(this.m); }
  gone() { this.J.g.st.scene.remove(this.m); this.m.geometry.dispose(); }
}

// ---------------------------------------------------------------- sheep
class Flock {
  constructor(J, s) { this.J = J; this.pen = s.pen; this.yard = s.yard; this.home = 0; const [x, z] = s.at; this.l = Array.from({ length: s.n }, (_, i) => ({ a: new Actor(J, 'X_sheep', R(.9, 1.12)), x: x + R(-26, 26), z: z + R(-20, 20), yaw: R(-3, 3), v: 0, t: R(0, 9), hop: 0, turn: R(-3, 3), rest: R(0, 3) })); }
  update(dt) {
    const g = this.J.g, P = g.P, w = g.w, [px, pz, pr] = this.pen, Y = this.yard, loud = g.horning; let mx = 0, mz = 0, k = 0; for (const s of this.l) if (!s.in) { mx += s.x; mz += s.z; k++; } mx /= k || 1; mz /= k || 1; this.home = this.l.length - k;
    for (const s of this.l) {
      s.t += dt; let ax = 0, az = 0, want = 0; const dx = s.x - P.x, dz = s.z - P.z, d = hypot(dx, dz) || 1;
      if (s.in) { const qx = px + sin(s.turn) * pr * .55 - s.x, qz = pz + cos(s.turn) * pr * .55 - s.z, q = hypot(qx, qz); if (q > 1.2) { ax = qx / q; az = qz / q; want = 1.6; } }
      else {
        const fear = (loud ? 32 : 15) + min(8, P.speed * .3); if (d < fear) { const f = 1 - d / fear; ax += dx / d; az += dz / d; want = lerp(2.4, 8.2, f); s.rest = .5; const cx = mx - s.x, cz = mz - s.z, c = hypot(cx, cz); if (c > 5) { ax += cx / c * .34; az += cz / c * .34; } const hx = px - s.x, hz = pz - s.z, h = hypot(hx, hz); if (h < pr + 26) { ax += hx / h * .75; az += hz / h * .75; } }      // close to the pen they see the others and run in
        else if ((s.rest -= dt) < 0) { ax = sin(s.turn); az = cos(s.turn); want = .8; if (s.rest < -2.5) { s.rest = R(2, 7); s.turn = R(-3, 3); } }
        if (hypot(s.x - px, s.z - pz) < pr - 1.2) { s.in = true; s.turn = R(-3, 3); g.sound.gate(); this.baa(s); g.dash.points('In the pen', `${this.home + 1} of ${this.l.length}`, 1.3); }
      }
      for (const o of this.l) if (o !== s) { const ex = s.x - o.x, ez = s.z - o.z, e = ex * ex + ez * ez; if (e < 2.6 && e > .001) { const q = Math.sqrt(e); ax += ex / q * (1.6 - q) * 1.2; az += ez / q * (1.6 - q) * 1.2; } }
      w.near(s.x, s.z, 1, (o) => { if (o.box || o.t === 'rail') return; const ex = s.x - o.x, ez = s.z - o.z, e = hypot(ex, ez); if (e < o.r + .7 && !o.down) { ax += ex / (e || 1) * 1.6; az += ez / (e || 1) * 1.6; } });
      const L = hypot(ax, az); s.v += ((L > .05 ? want : 0) - s.v) * min(1, dt * (want > s.v ? 4 : 2.2)); if (L > .05 && want > .1) s.yaw = wrap(s.yaw + clamp(wrap(atan2(ax, az) - s.yaw), -5.5 * dt, 5.5 * dt)); s.x += sin(s.yaw) * s.v * dt; s.z += cos(s.yaw) * s.v * dt;
      // nobody gets hurt: a sheep that is about to be touched jumps out of the way
      const c = cos(P.yaw), n = sin(P.yaw), a = (s.x - P.x) * c - (s.z - P.z) * n, b = (s.x - P.x) * n + (s.z - P.z) * c; if (abs(a) < P.hw + .5 && abs(b) < P.hl + .6 && P.y - w.height(s.x, s.z) < 1.4) { const q = (a < 0 ? -1 : 1) * (P.hw + .62) - a; s.x += c * q; s.z -= n * q; if (s.hop <= 0 && P.speed > 1.5) { s.hop = .55; this.baa(s); } }
      if (Y) { s.x = clamp(s.x, Y[0], Y[2]); s.z = clamp(s.z, Y[1], Y[3]); } s.hop = max(0, s.hop - dt); const run = min(1, s.v / 4), y = w.height(s.x, s.z) + abs(sin(s.t * 11)) * .15 * run + (s.hop > 0 ? sin(s.hop / .55 * PI) * .9 : 0); s.a.at(s.x, y, s.z, s.yaw, sin(s.t * 11) * .13 * run + (run < .1 ? .10 * max(0, sin(s.t * .7)) : 0), 0); if (random() < dt * .02) this.baa(s);
    }
  }
  baa(s) { const P = this.J.g.P, d = hypot(s.x - P.x, s.z - P.z); if (d < 60) this.J.g.sound.baa(1 - d / 70); }
  dots() { return this.l.filter(s => !s.in).map(s => ({ x: s.x, z: s.z, t: '', c: '#ffffff', e: 1 })); }
  gone() { for (const s of this.l) s.a.gone(); }
}

// ---------------------------------------------------------------- the tornado
const VERT = 'uniform float t, k; varying vec2 u; varying float fr; varying vec3 wp; void main(){ u = uv; float h = uv.y; float r = ( mix( 7.5, 84., pow( h, 1.75 ) ) + 2. * sin( h * 21. - t * 3.1 ) * ( .25 + h ) ) * k; vec3 q = vec3( position.x * r, h * 205., position.z * r ); q.x += sin( h * 3.4 + t * .55 ) * 14. * h + sin( h * 9. + t * 1.3 ) * 2.4; q.z += cos( h * 2.9 + t * .47 ) * 13. * h + cos( h * 8. + t * 1.1 ) * 2.4; vec4 w = modelMatrix * vec4( q, 1. ); wp = w.xyz; vec3 n = normalize( vec3( position.x, - .35, position.z ) ); fr = abs( dot( n, normalize( cameraPosition - w.xyz ) ) ); gl_Position = projectionMatrix * viewMatrix * w; }';
const FRAG = 'uniform float t, a, fade; uniform vec3 lo, hi, fc; uniform sampler2D uNoise; varying vec2 u; varying float fr; varying vec3 wp; void main(){ float n = texture2D( uNoise, vec2( u.x * 2. - t * .85 + u.y * 2.4, u.y * 1.1 - t * .10 ) ).r * .62 + texture2D( uNoise, vec2( u.x * 5. - t * 1.6 + u.y * 5., u.y * 2.9 - t * .26 ) ).r * .38; float d = smoothstep( .30, .70, n ); float al = mix( .42 + .4 * step( .9, a ), 1., d ) * smoothstep( .02, .62, fr ) * smoothstep( 1., .78, u.y ) * smoothstep( 0., .03, u.y ) * a; vec3 c = mix( lo, hi, smoothstep( .02, .30, u.y ) ) * mix( .50, 1.30, d ); float f = 1. - exp( - pow( distance( wp, cameraPosition ) / 1500., 1.4 ) ); gl_FragColor = vec4( mix( c, fc, f * .8 ), al * fade * ( 1. - f * .35 ) ); }';
const DECK = 'uniform float t, fade; uniform vec3 hi, fc; uniform sampler2D uNoise; varying vec2 u; varying vec3 wp; void main(){ vec2 p = u * 2. - 1.; float r = length( p ), g = atan( p.y, p.x ) + 1.9 / ( r + .22 ) + t * .16 / ( r + .3 ); vec2 q = vec2( cos( g ), sin( g ) ) * r; float n = texture2D( uNoise, q * 1.3 + .5 ).r * .6 + texture2D( uNoise, q * 3.7 + .2 ).r * .4; float d = smoothstep( .25, .75, n ); float f = 1. - exp( - pow( distance( wp, cameraPosition ) / 1700., 1.4 ) ); gl_FragColor = vec4( mix( hi * mix( .34, .95, d ), fc, f * .7 ), smoothstep( 1., .45, r + ( n - .5 ) * .3 ) * fade * .96 ); }';
export class Twister {
  constructor(J, path, v) {
    const st = J.g.st; this.J = J; this.path = path.map(q => [...q]); this.i = 1; [this.x, this.z] = path[0]; this.v = v; this.mode = 'path'; this.t = 0; this.fade = 0; this.cool = 0; const uni = (a, k) => ({ t: { value: 0 }, k: { value: k }, a: { value: a }, fade: { value: 0 }, lo: { value: new THREE.Color(.088, .073, .055) }, hi: { value: new THREE.Color(.118, .131, .134) }, fc: { value: new THREE.Color(.23, .26, .27) }, uNoise: U.uNoise });
    const g = new THREE.CylinderGeometry(1, 1, 1, 44, 40, true).translate(0, .5, 0); this.o = new THREE.Group(); this.u = []; for (const [a, k, o] of [[.97, .62, 5], [.66, 1, 5.2], [.28, 1.5, 5.4]]) { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: uni(a, k), vertexShader: VERT, fragmentShader: FRAG }), q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = o; this.u.push(m.uniforms); this.o.add(q); }
    const dk = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: uni(1, 1), vertexShader: 'varying vec2 u; varying vec3 wp; void main(){ u = uv; vec4 w = modelMatrix * vec4( position, 1. ); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: DECK }), dm = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500, 1, 1).rotateX(-PI / 2), dk); dm.position.y = 188; dm.renderOrder = 4.8; dm.frustumCulled = false; this.u.push(dk.uniforms); this.o.add(dm);
    const box = new THREE.BoxGeometry(1.7, .10, .32), mt = lit(new THREE.MeshStandardMaterial({ color: 0x6d5a40, roughness: .9 }), 'plank'), N = this.N = 80; this.im = new THREE.InstancedMesh(box, mt, N); this.im.frustumCulled = false; this.bits = Array.from({ length: N }, () => ({ a: R(0, 6.28), h: random() ** 1.6 * 62, w: R(1.7, 3.1), s: R(.4, 1.5), q: R(0, 6), r: R(-1, 3) })); this.o.add(this.im); this.m = new THREE.Matrix4(); this.e = new THREE.Euler(); this.qn = new THREE.Quaternion(); this.sheep = new Actor(J, 'X_sheep'); st.scene.add(this.o); this.y = J.g.w.height(this.x, this.z);
  }
  /** How wide it is at a height. */
  wide(h) { return lerp(7.5, 84, (h / 205) ** 1.75); }
  update(dt) {
    const g = this.J.g, P = g.P, w = g.w, t = this.t += dt; this.fade = clamp(this.fade + (this.mode === 'leave' ? -dt * .16 : dt * .45), 0, 1); let tx, tz, v = this.v; if (this.mode === 'chase') { tx = P.x; tz = P.z; const d = hypot(tx - this.x, tz - this.z); this.rest = (this.rest ?? 7) - dt; v = this.rest > 0 ? 3 : d > 260 ? 27 : d > 130 ? 18.5 : 12.5; } else { [tx, tz] = this.path[this.i]; } const dx = tx - this.x, dz = tz - this.z, d0 = hypot(dx, dz) || 1; this.hx = lerp(this.hx ?? dx / d0, dx / d0, min(1, dt * 1.1)); this.hz = lerp(this.hz ?? dz / d0, dz / d0, min(1, dt * 1.1)); if (this.mode !== 'leave') { this.x += (this.hx * v + sin(t * .9) * 3) * dt; this.z += (this.hz * v + cos(t * .7) * 3) * dt; } if (this.mode === 'path' && d0 < 26 && this.i < this.path.length - 1) this.i++; this.end = this.mode === 'path' && this.i === this.path.length - 1 && d0 < 40;
    this.y = lerp(this.y, max(-2, w.height(this.x, this.z)), min(1, dt * 2)); this.o.position.set(this.x, this.y - .6, this.z); for (const u of this.u) { u.t.value = t; u.fade.value = this.fade; }
    this.bits.forEach((b, i) => { b.a += b.w * dt * 1.5; b.h += dt * 3.4; if (b.h > 64) b.h = 0; const r = this.wide(b.h) + 2.5 + b.r + 6 * Math.exp(-b.h / 6), k = b.h / 205; this.e.set(t * 3 + b.q, b.a * 2, t * 2.2 + b.q); this.qn.setFromEuler(this.e); this.m.makeRotationFromQuaternion(this.qn).scale(TMP.setScalar(b.s * this.fade)); this.m.setPosition(cos(b.a) * r + sin(k * 3.4 + t * .55) * 14 * k, b.h + 1.4, sin(b.a) * r + cos(k * 2.9 + t * .47) * 13 * k); this.im.setMatrixAt(i, this.m); }); this.im.instanceMatrix.needsUpdate = true;
    { const a = t * 1.9, h = 15 + 6 * sin(t * .8), r = this.wide(h) + 8; this.sheep.at(this.x + cos(a) * r, this.y + h, this.z + sin(a) * r, -a, t * 2.1, sin(t) * .8); }
    const c = g.st.cam.position, cd = hypot(this.x - c.x, this.z - c.z); if (cd < 700 && this.fade > .3) for (let k = 0; k < 3; k++) { const a = R(0, 6.28), r = R(3, 13), X = this.x + cos(a) * r, Z = this.z + sin(a) * r; g.fx.smoke.add({ x: X, y: w.height(X, Z) + R(.2, 2.5), z: Z, vx: -sin(a) * 15, vy: R(1, 6), vz: cos(a) * 15, s: R(1.6, 3), gs: 4.5, a: .34, life: R(.8, 1.7), c: [.34, .29, .21], drag: .9, fadeIn: .2 }); }
    // wind on your car, and what happens when you drive into it
    const ex = P.x - this.x, ez = P.z - this.z, d = hypot(ex, ez) || 1; this.d = d; this.cool -= dt; g.sound.storm(clamp(1.25 - d / 420, 0, 1) * this.fade); if (d < 90 && this.fade > .5) g.shake = max(g.shake, (1 - d / 90) * .35); if (d < 62 && !P.air && this.fade > .5) { const k = (1 - d / 62) ** 2; P.vx += (-ex / d * 13 - ez / d * 15) * k * dt; P.vz += (-ez / d * 13 + ex / d * 15) * k * dt; }
    if (d < 15 && this.cool < 0 && this.fade > .6 && !g.over) { this.cool = 6; P.y += .5; P.vy = R(14, 17); P.vyKeep = P.vy; P.air = 1; P.airT = .02; const k = 15 / d; P.vx = -ez * k + ex / d * 9; P.vz = ex * k + ez / d * 9; P.r = 3.4 * (random() < .5 ? -1 : 1); g.shake = 1; g.sound.whoosh(); g.input.shake(1, 1, 700); g.score(1000, 'Tornado flight'); this.took = true; }
    for (const q of [...g.tr.cars]) if (hypot(q.x - this.x, q.z - this.z) < 26) { g.tr.knock(q); const a = atan2(q.z - this.z, q.x - this.x); q.vx += -sin(a) * 26 * dt; q.vz += cos(a) * 26 * dt; q.r += 3 * dt; }
    // lightning somewhere behind it
    if ((this.bolt = (this.bolt ?? 3) - dt) < 0) { this.bolt = R(3.5, 9); this.fl = 1; const v = R(.35, .8); setTimeout(() => g.sound.thunder(v), R(300, 1900)); } this.fl = max(0, (this.fl || 0) - dt * 5.5); const T = g.st.time, x = g.st.post.fin.uniforms.a.value; if (!g.st.cycle) x.x = T.exp * (1 + 1.5 * this.fl * (sin(this.fl * 19) > -.2 ? 1 : .2)); if (this.mode === 'leave' && this.fade <= 0) this.off = true; if (this.off) this.o.visible = false;
  }
  dots() { return [{ x: this.x, z: this.z, t: '!', c: '#c9d2da', e: 1 }]; }
  gone() { const st = this.J.g.st; st.scene.remove(this.o); this.sheep.gone(); this.J.g.sound.storm(0); if (this.J.tw === this) this.J.tw = null; }
}
const TMP = new THREE.Vector3();

// ---------------------------------------------------------------- balloon with a hole in the mail bag
class Balloon {
  constructor(J, s) { this.J = J; this.a = new Actor(J, 'X_balloon'); this.path = s.path; this.v = s.v || 11; this.i = 1; [this.x, this.z] = s.path[0]; this.t = 0; this.next = 4; this.bags = []; this.got = 0; this.lost = 0; this.y = J.g.w.height(this.x, this.z) + 30; this.update(0); }
  update(dt) {
    const g = this.J.g, w = g.w, P = g.P; this.t += dt; const [tx, tz] = this.path[this.i], dx = tx - this.x, dz = tz - this.z, d = hypot(dx, dz); if (d < 14) this.i = (this.i + 1) % this.path.length; this.x += dx / (d || 1) * this.v * dt; this.z += dz / (d || 1) * this.v * dt; this.y = lerp(this.y, max(0, w.height(this.x, this.z)) + 29 + 3 * sin(this.t * .4), min(1, dt * .6)); this.a.at(this.x, this.y, this.z, this.t * .11, sin(this.t * .7) * .02, cos(this.t * .6) * .02); if (this.on && (this.next -= dt) < 0) this.drop();
    for (const b of [...this.bags]) {
      b.t += dt; const G = max(-2, w.height(b.x, b.z)); if (b.y > G + .05) { b.y = max(G, b.y - 3.9 * dt); b.x += sin(b.t * 1.4) * .5 * dt; b.a.at(b.x, b.y, b.z, b.t * .6, sin(b.t * 1.7) * .16, cos(b.t * 1.5) * .16); if (b.y <= G + .05) { b.a.at(b.x, G - .05, b.z, b.t * .6, .1, .1); b.left = 16; } } else b.left -= dt;
      const q = hypot(b.x - P.x, b.z - P.z); if (q < 5.4 && b.y - P.y < 3.2) { this.bags.splice(this.bags.indexOf(b), 1); b.a.gone(); b.r.gone(); this.got++; const air = b.left === undefined; g.sound.gate(); g.dash.points(air ? 'Caught in the air!' : 'Got it', `${this.got} caught`, 1.4); if (air) g.nitro = min(1, g.nitro + .2); } else if (b.left < 0) { this.bags.splice(this.bags.indexOf(b), 1); b.a.gone(); b.r.gone(); this.lost++; g.sound.beep(false); g.dash.points('The ducks took that one', '', 1.6); }
    }
  }
  drop() { const w = this.J.g.w; for (let k = 0; k < 14; k++) { const a = R(0, 6.28), r = R(0, 20), x = this.x + sin(a) * r, z = this.z + cos(a) * r; let ok = w.surface(x, z) !== 3 && w.height(x, z) > .5; w.near(x, z, 9, (o) => { if (!o.down && (o.box ? x > o.x0 - 8 && x < o.x1 + 8 && z > o.z0 - 8 && z < o.z1 + 8 : !o.m && hypot(o.x - x, o.z - z) < 4.5 + (o.r || 0))) ok = false; }); if (!ok) continue; this.next = R(7.5, 9.5); this.bags.push({ a: new Actor(this.J, 'X_mail'), r: new Ring(this.J, x, z, 4.2, [2.6, 1.5, .2], .55), x, z, y: this.y, t: 0 }); this.J.g.sound.blip(1.5); return; } this.next = 1; }
  dots() { return [{ x: this.x, z: this.z, t: 'B', c: '#ff8a3d', e: 1 }, ...this.bags.map(b => ({ x: b.x, z: b.z, t: '', c: '#ffd23f', e: 1 }))]; }
  gone() { this.a.gone(); for (const b of this.bags) { b.a.gone(); b.r.gone(); } }
}

// ---------------------------------------------------------------- small plane on the runway
class Plane {
  constructor(J, x, z, yaw) { this.J = J; this.a = new Actor(J, 'X_plane'); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: U.uTime }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 u; uniform float t; void main(){ float r = length( u ), g = atan( u.y, u.x ); gl_FragColor = vec4( vec3( .16 ), smoothstep( 1., .94, r ) * ( .20 + .30 * pow( abs( sin( g * 1.5 + t * 41. ) ), 3. ) ) * smoothstep( .05, .12, r ) ); }' }); this.p = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), m); this.p.position.set(0, 1.62, 4.05); this.p.renderOrder = 6; this.a.o.add(this.p); this.x = x; this.z = z; this.yaw = yaw; this.y = J.g.w.height(x, z); this.v = 0; this.up = 0; this.pitch = 0; this.place(); }
  place() { this.a.at(this.x, this.y, this.z, this.yaw, this.pitch, 0); }
  body() { return { x: this.x, y: this.y, z: this.z, yaw: this.yaw, vx: sin(this.yaw) * this.v, vz: cos(this.yaw) * this.v, r: 0, hw: 1.3, hl: 4.1, oz: 0, mass: 2600, speed: this.v }; }
  update(dt) { const g = this.J.g, P = g.P, w = g.w; this.x += sin(this.yaw) * this.v * dt; this.z += cos(this.yaw) * this.v * dt; this.up = max(0, this.up); const G = max(0, w.height(this.x, this.z)); this.y = this.up > 0 ? max(G, this.y + this.up * dt) : G; this.pitch = lerp(this.pitch, this.up > 0 ? -.16 : 0, min(1, dt * 1.5)); this.place(); if (this.y - G < 1.5) { const b = this.body(); if (carVsCar(P, b, g.ev) > .3) this.bump = (this.bump || 0) + 1; } const d = hypot(this.x - P.x, this.z - P.z); g.sound.prop(clamp(1.1 - d / 260, 0, 1), .75 + this.v / 60); }
  gone() { this.a.gone(); this.J.g.sound.prop(0, 1); }
}

const swapGoal = (J, x, z, up, o) => { const G = J.goal; if (G && G.o === o && o) { G.cx = x; G.cz = z; return; } J.goal = { cx: x, cz: z, up, move: 1, raw: 1, o }; J.path = null; };
export const ACTS = {
  /** Push the sheep into the pen. */
  herd: {
    go(J, s, m) { m.f = J.join(new Flock(J, s)); J.join(new Ring(J, ...s.pen, [.2, 2.6, 1.6], .9)); },
    tick(J, s, m, dt, o) { const F = m.f, P = J.g.P; let b = null, bd = 1e9; for (const q of F.l) if (!q.in) { const d = hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; b = q; } } if (b) swapGoal(J, b.x, b.z, 1.9, F); o.n = `${F.home} of ${s.n}`; o.bar = F.home / s.n; if (P.speed > 17 && bd < 30) J.g.dash.msg('Slowly!', .3); return F.home >= s.n; },
  },
  /** Things to pick up at certain places. */
  pick: {
    go(J, s) { for (const [i, q] of s.list.entries()) { const p = J.prop(s.item); J.put(p, q[0], q[1], i, 'get'); } },
    tick(J, s, m, dt, o) { return J.gather(s, m, s.list.length, o); },
  },
  /** Follow the tornado, but not into it. */
  storm: {
    go(J, s, m) { const T = J.tw || (J.tw = J.join(new Twister(J, s.path, s.v))); T.mode = 'path'; m.k = 0; J.g.sound.alarm(true); },
    tick(J, s, m, dt, o) { const T = J.tw, d = T.d; swapGoal(J, T.x, T.z, 12, T); if (d < s.far && T.fade > .5) m.k += dt * (d < 85 ? 1.7 : 1); else if (T.fade > .5) J.g.dash.msg('Get closer', .3); if (d < 40) J.g.dash.msg('Too close!', .3); o.bar = m.k / s.need; o.n = d < 85 ? 'Great pictures!' : d < s.far ? 'Filming' : far(d); if (T.end) T.i = 1; return m.k >= s.need; },
  },
  /** Mail falls out of a balloon. */
  drops: {
    go(J, s, m) { m.b = J.join(new Balloon(J, s)); m.b.on = true; },
    tick(J, s, m, dt, o) { const B = m.b, P = J.g.P; let b = null, bd = 1e9; for (const q of B.bags) { const d = hypot(q.x - P.x, q.z - P.z) - (q.left === undefined ? 0 : (16 - q.left) * 3); if (d < bd) { bd = d; b = q; } } if (b) swapGoal(J, b.x, b.z, 3, b); else swapGoal(J, B.x, B.z, 6, B); o.n = `${B.got} of ${s.n}`; o.bar = B.got / s.n; if (B.lost > s.miss + 2 * m.soft) return 'Too much mail got lost'; if (B.got >= s.n) { B.on = false; return true; } return false; },
  },
  /** No marker: only a few words that say where to go. */
  riddle: {
    go(J, s, m) { const [x, z] = s.to; m.a = J.join(new Actor(J, 'X_goldowl', 1.5)); m.a.at(x, J.g.w.height(x, z) - .02, z, s.yaw || 0); J.goal = null; m.free = true; J.g.mark = null; },
    tick(J, s, m, dt, o) {
      const g = J.g, P = g.P, [x, z] = s.to, d = hypot(x - P.x, z - P.z); if (m.st > 55 && !m.h1) { m.h1 = 1; J.say(s.hint, 'owl'); } if (m.st > 110 && !m.h2) { m.h2 = 1; g.mark = null; J.target({ cx: x, cz: z, up: 5 }, 'Follow the red line to the golden owl'); } o.n = m.h2 ? '' : 'Look at the map (M) and pick a place'; if (d > 60 && random() < dt * .3 && d < 200) g.fx.glow.add({ x, y: g.w.height(x, z) + 3, z, vx: 0, vy: 1, vz: 0, s: .2, a: 6, life: 1, c: [1, .8, .3] });
      if (d < (s.r || 17) && P.y - g.w.height(x, z) < 6) { g.sound.win(); g.sound.hoot(); g.mark = null; g.dash.points('You found a golden owl', '', 2.6); for (let i = 0; i < 40; i++) g.fx.glow.add({ x: x + R(-.8, .8), y: g.w.height(x, z) + R(.2, 2.4), z: z + R(-.8, .8), vx: R(-3, 3), vy: R(1, 6), vz: R(-3, 3), s: R(.04, .09), a: R(5, 11), life: R(.7, 1.6), c: [1, .74, .25], g: 5, fadeIn: .01 }); if (s.found) J.say(s.found, 'owl', .5); return true; } return false;
    },
  },
  /** Get in another car, or back into your own. */
  swap: { go(J, s, m) { m.w = J.swap(s.car); }, tick(J, s, m) { return m.st > .3 && !J.busyCar; } },
  /** Stay above a speed. */
  keep: {
    go(J, s, m) { m.low = 0; m.k = 0; m.bp = 0; },
    tick(J, s, m, dt, o) {
      const g = J.g, P = g.P, v = P.speed * MPH, on = m.k > 0 || v >= s.v; if (!on) { o.n = `Get above ${pace(s.v)}`; o.bar = 0; if (m.st > 14) return 'You never got going'; return false; }
      m.k += dt; m.low = v < s.v ? m.low + dt : max(0, m.low - dt * .8); if ((m.bp -= dt) < 0) { m.bp = lerp(1, .14, m.low / (s.grace + 2 * m.soft)); g.sound.tick(m.low > 0); } if (v < s.v) g.dash.msg('Faster!', .25); o.bar = m.k / s.n; o.n = `Above ${pace(s.v)}. ${max(0, ceil(s.n - m.k))} s to go`; if (m.low > s.grace + 2 * m.soft) { J.boom(P.x, P.y + .6, P.z); P.vx *= .3; P.vz *= .3; return 'You got too slow'; } return m.k >= s.n;
    },
  },
  /** Through the gates, one after the other. */
  gates: {
    go(J, s, m) { const g = J.g, P = g.P, T = J.place(s.to), Z = J.way(P.x, P.z, P.yaw, T.cx, T.cz, true).at(14)[2], q0 = g.roads.nearest(P.x, P.z, Z); P.reset(q0.x, q0.z, q0.yaw); g.camSnap = true; g.st.post.first = true; const W = m.w = J.way(P.x, P.z, P.yaw, T.cx, T.cz), n = m.n = max(3, round(W.L / (s.every || 125))); m.q = Array.from({ length: n }, (_, i) => [...W.at(W.L * (i + 1) / n - (i === n - 1 ? 4 : 0))]); m.gi = 0; this.show(J, m); if (s.count) { g.go = false; g.count = 3.6; g.lastC = 9; } },
    show(J, m) { const g = J.g; for (let i = 0; i < 2; i++) { const q = m.q[m.gi + i], o = g.gate[i]; o.visible = !!q; if (q) g.setAt(o, q, g.w.height(q[0], q[1])); } const q = m.q[m.gi]; if (q) J.goal = { cx: q[0], cz: q[1], up: 5 }; },
    tick(J, s, m, dt, o) { const g = J.g, P = g.P, q = m.q[m.gi], dx = P.x - q[0], dz = P.z - q[1], a = dx * sin(q[2]) + dz * cos(q[2]), b = abs(dx * cos(q[2]) - dz * sin(q[2])); if (hypot(dx, dz) < 9.5 || (a > 0 && a < 26 && b < 12)) { m.gi++; g.sound.gate(); g.nitro = min(1, g.nitro + .12); if (m.gi >= m.n) { this.end(J); return true; } this.show(J, m); } o.n = `Gate ${min(m.n, m.gi + 1)} of ${m.n}`; o.bar = m.gi / m.n; return false; },
    end(J) { for (const o of J.g.gate) o.visible = false; },
  },
  /** Look for something hidden: it beeps faster the closer you are. */
  seek: {
    go(J, s, m) { const a = R(0, 6.28), r = s.r * R(.45, .8); let x = s.at[0] + sin(a) * r, z = s.at[1] + cos(a) * r; if (s.x) [x, z] = pick(s.x); m.x = x; m.z = z; m.bp = 0; J.goal = null; m.o = J.join(new Ring(J, s.at[0], s.at[1], s.r, [.5, 1.2, 2.6], .8)); },
    tick(J, s, m, dt, o) { const g = J.g, P = g.P, d = hypot(m.x - P.x, m.z - P.z), away = hypot(s.at[0] - P.x, s.at[1] - P.z), k = clamp(d / s.r, 0, 1); if (away > s.r + 25) { J.goal = { cx: s.at[0], cz: s.at[1], up: 4 }; o.n = 'Back to the circle'; } else { J.goal = null; o.n = d < 9 ? 'Burning hot!' : d < 22 ? 'Hot' : d < 45 ? 'Warm' : 'Cold'; } o.bar = 1 - k; if ((m.bp -= dt) < 0) { m.bp = lerp(.10, 1.25, k); g.sound.ping(1.6 - k); } if (d < 4.6 && P.speed < 9) { const p = J.join(new Actor(J, s.item || 'X_goldowl', 1)); p.at(m.x, g.w.height(m.x, m.z), m.z, P.yaw + PI); g.sound.win(); g.dash.points(s.name || 'Found it', '', 2.2); g.fx.chips(m.x, g.w.height(m.x, m.z) + .2, m.z, 0, 0, 24, [.62, .53, .36]); return true; } return false; },
  },
  /** Stop at sights and take a picture. */
  photo: {
    go(J, s, m) { m.k = 0; this.next(J, s, m); }, next(J, s, m) { const q = s.list[m.k], S = J.place(q[0]); J.target(S, `Picture ${m.k + 1} of ${s.list.length}: ${q[1]}. Stop there.`); },
    tick(J, s, m, dt, o) { const g = J.g, G = J.goal, P = g.P; if (m.hold > 0) { m.hold -= dt; if (m.hold <= 0) { if (m.k >= s.list.length) return true; this.next(J, s, m); } } else if (hypot(G.cx - P.x, G.cz - P.z) < 9 && P.speed < 2.2) { const q = s.list[m.k]; m.k++; m.hold = 1.5; const F = $('flash'); F.classList.remove('on'); void F.offsetWidth; F.classList.add('on'); g.sound.shutter(); g.dash.points('Click!', q[2] || '', 1.8); J.goalMark.visible = false; } else if (hypot(G.cx - P.x, G.cz - P.z) < 9) g.dash.msg('Stop here', .25); o.n = `${m.k} of ${s.list.length}`; o.bar = m.k / s.list.length; return false; },
  },
  /** Stop a plane before it takes off: get in front of it. */
  plane: {
    go(J, s, m) { const g = J.g, P = g.P; const q = m.dir = Math.sign(s.x1 - s.x0); m.p = J.join(new Plane(J, s.x0, s.z, q * PI / 2)); P.reset(s.x0 - q * 46, s.z + 3, q * PI / 2); g.camSnap = true; g.st.post.first = true; g.nitro = 1; g.go = false; g.count = 3.6; g.lastC = 9; m.f = 0; },
    tick(J, s, m, dt, o) {
      const g = J.g, P = g.P, p = m.p; if (!g.go) return false; const q = m.dir, ahead = (P.x - p.x) * q, gone = (p.x - s.x1) * q, side = abs(P.z - p.z); swapGoal(J, p.x, p.z, 4, p); if (m.stop) { p.v = max(0, p.v - 13 * dt); o.n = ''; o.bar = 1; return p.v <= .1 && (m.f += dt) > .6; }
      p.v += (p.v < 12 ? 2.6 : 3.3) * dt; if (gone > 0) { p.up = min(11, p.up + 6 * dt); if (gone > 150) return 'He took off'; } if (p.up <= 0 && ((ahead > 4 && ahead < 46 && side < 6) || (p.bump || 0) > 5)) m.f += dt * (p.bump > 5 ? 3 : 1); if (m.f > .7) { m.stop = true; m.f = 0; J.say(s.line2[0], s.line2[1]); g.sound.gate(); } o.n = p.up > 0 ? 'Too late' : ahead < 0 ? `${far(-ahead)} behind` : side < 6 ? 'Stay in front!' : 'Get in front of it'; o.bar = clamp((s.x1 - p.x) / (s.x1 - s.x0), 0, 1); return false;
    },
  },
  /** Somebody talks to you on the way. */
  film: { go(J, s, m) { const S = J.place(s.at), P = J.g.P; J.van && J.off(J.van); J.quiet(); P.reset(S.cx, S.cz, S.yaw); const f = J.folk(s.who).stand(S); J.list.push(f); m.done = false; J.scene(s.talk.map(t => Array.isArray(t) ? t : [t, s.who]), S, f, () => { m.done = true; }); }, tick(J, s, m) { return m.done; } },
};
