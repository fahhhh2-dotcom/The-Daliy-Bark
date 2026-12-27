// Things that move for a moment: tyre smoke, sparks, spray, skid marks, rain, flames and knocked-over street furniture.
import * as THREE from 'three';
import { U, LAYER } from './gfx.js?v=1798392854';
const V3 = THREE.Vector3, R = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

const PV = /* glsl */`
attribute vec4 aP; attribute vec4 aC; attribute vec3 aR; varying vec2 vUv; varying vec4 vC; varying vec3 vL; uniform sampler2D uLights; uniform float uNight; uniform vec3 uAmb;
void main() {
	vUv = uv; vC = aC; vec4 mv = viewMatrix * vec4( aP.x, max( aP.y, aP.w * .78 ), aP.z, 1. ); float c = cos( aR.x ), s = sin( aR.x ); vec2 q = position.xy; q = vec2( q.x * c - q.y * s, q.x * s + q.y * c ) * aP.w; q *= vec2( aR.y, 1. );
	if ( aR.z > .5 ) { vec3 v = ( viewMatrix * vec4( aC.xyz * 0. + vec3( 0., 1., 0. ), 0. ) ).xyz; }
	mv.xy += q; vec3 l = texture2D( uLights, aP.z < 420. ? clamp( aP.xz / 1024. + .5, .001, .999 ) * vec2( .5, 1. ) : clamp( ( aP.xz + vec2( 900., -420. ) ) / vec2( 1800., 1980. ), .001, .999 ) * vec2( .5, 1. ) + vec2( .5, 0. ) ).rgb; vL = uAmb + l * l * 5. * uNight; gl_Position = projectionMatrix * mv;
}`;
const SMOKE = /* glsl */`varying vec2 vUv; varying vec4 vC; varying vec3 vL; uniform sampler2D uNoise; void main() { vec2 p = vUv * 2. - 1.; float r = length( p ); float n = texture2D( uNoise, vUv * .55 + vC.r * 3.1 ).r; float a = smoothstep( 1., .15, r + ( n - .5 ) * .9 ) * vC.a; if ( a < .003 ) discard; float sh = .72 + .38 * ( p.y * .5 + .5 ) * n * 1.4; gl_FragColor = vec4( vC.rgb * vL * sh, a ); }`;
const GLOW = /* glsl */`varying vec2 vUv; varying vec4 vC; void main() { vec2 p = vUv * 2. - 1.; float a = exp( - dot( p, p ) * 4.5 ) - .011; if ( a < .0 ) discard; gl_FragColor = vec4( vC.rgb * a * vC.a, 1. ); }`;

class Sprites {
  constructor(scene, n, frag, add) {
    this.n = n; this.p = []; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.aC = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.aR = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); [this.aP, this.aC, this.aR].forEach(a => a.setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aP', this.aP); g.setAttribute('aC', this.aC); g.setAttribute('aR', this.aR); g.instanceCount = 0;
    this.amb = { value: new THREE.Color(1, 1, 1) }; this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: PV, fragmentShader: frag, transparent: true, depthWrite: false, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uLights: U.uLights, uNight: U.uNight, uNoise: U.uNoise, uAmb: this.amb } })); this.m.frustumCulled = false; this.m.renderOrder = add ? 8 : 6; this.m.layers.set(LAYER.MAIN); scene.add(this.m);
  }
  add(o) { if (this.p.length >= this.n) this.p.shift(); this.p.push(Object.assign({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, gs: 0, a: 1, t: 0, life: 1, rot: R(6.28), vr: R(-1, 1), g: 0, drag: 0, w: 1, c: [1, 1, 1], fadeIn: .08 }, o)); }
  update(dt, height) {
    const P = this.p, a = this.aP.array, c = this.aC.array, r = this.aR.array; let k = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t >= p.life) continue; const d = 1 - Math.min(1, p.drag * dt); p.vx *= d; p.vy = p.vy * d - p.g * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.floor && p.y < p.floor) { p.y = p.floor; p.vy *= -.4; p.vx *= .7; p.vz *= .7; } p.s += p.gs * dt; p.rot += p.vr * dt; const f = p.t / p.life, al = p.a * Math.min(1, p.t / p.fadeIn) * (1 - f) ** 1.3; P[k] = p; const q = k * 4; a[q] = p.x; a[q + 1] = p.y; a[q + 2] = p.z; a[q + 3] = p.s; c[q] = p.c[0]; c[q + 1] = p.c[1]; c[q + 2] = p.c[2]; c[q + 3] = al; r[k * 3] = p.rot; r[k * 3 + 1] = p.w; k++; }
    P.length = k; this.m.geometry.instanceCount = k; this.m.visible = k > 0; if (k) for (const [b, z] of [[this.aP, 4], [this.aC, 4], [this.aR, 3]]) { b.clearUpdateRanges(); b.addUpdateRange(0, k * z); b.needsUpdate = true; }
  }
}

class Skids {
  constructor(scene, n = 1500) {
    this.n = n; this.i = 0; this.last = {}; const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(n * 12), 3); this.al = new THREE.BufferAttribute(new Float32Array(n * 8), 2); this.pos.setUsage(THREE.DynamicDrawUsage); this.al.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('aA', this.al); const ix = new Uint16Array(n * 6); for (let i = 0; i < n; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6); g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uNoise: U.uNoise }, vertexShader: 'attribute vec2 aA; varying vec2 vA; varying vec3 vW; void main(){ vA = aA; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 vA; varying vec3 vW; uniform sampler2D uNoise; void main(){ float n = texture2D( uNoise, vW.xz * .9 ).b; float e = smoothstep( 0., .22, vA.y ) * smoothstep( 1., .78, vA.y ); float a = vA.x * e * ( .55 + .6 * n ); if ( a < .01 ) discard; gl_FragColor = vec4( .012, .012, .013, a * .72 ); }' })); this.m.frustumCulled = false; this.m.renderOrder = 0; this.m.layers.set(LAYER.MAIN); scene.add(this.m);
  }
  mark(key, x, y, z, nx, nz, a, w = .13) {
    const l = this.last[key]; if (a < .04) { this.last[key] = null; return; } if (l && (l.x - x) ** 2 + (l.z - z) ** 2 < .06) return; const cur = { x, y, z, nx, nz, a, w };
    if (l && (l.x - x) ** 2 + (l.z - z) ** 2 < 9) { const i = this.i, p = this.pos.array, q = this.al.array, k = i * 12; const pt = (o, s, j) => { p[k + j * 3] = o.x + o.nx * s * o.w; p[k + j * 3 + 1] = o.y + .018; p[k + j * 3 + 2] = o.z + o.nz * s * o.w; }; pt(l, -1, 0); pt(l, 1, 1); pt(cur, -1, 2); pt(cur, 1, 3); q.set([l.a, 0, l.a, 1, a, 0, a, 1], i * 8); this.pos.addUpdateRange(k, 12); this.al.addUpdateRange(i * 8, 8); this.pos.needsUpdate = this.al.needsUpdate = true; this.i = (i + 1) % this.n; } this.last[key] = cur;
  }
  after() { this.pos.clearUpdateRanges(); this.al.clearUpdateRanges(); }
}

class Rain {
  constructor(scene, n = 2600) {
    this.depth = { value: null }; this.res = { value: new THREE.Vector2(1, 1) };
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4).map(() => Math.random()); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n; this.vel = { value: new V3() }; this.cam = { value: new V3() };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uVel: this.vel, uCam: this.cam, uLights: U.uLights, uNight: U.uNight, uD: this.depth, uRes: this.res }, side: THREE.DoubleSide, depthTest: false, toneMapped: false,
      vertexShader: /* glsl */`attribute vec4 aS; uniform float uTime, uNight; uniform vec3 uVel, uCam; uniform sampler2D uLights; varying float vA; varying vec3 vC; varying vec2 vU;
      void main() { vec3 B = vec3( 34., 18., 34. ); float sp = 15. + aS.w * 5.; vec3 p = aS.xyz * B; p.y -= uTime * sp; p.x += uTime * 1.6; vec3 c = uCam + vec3( 0., 2., 0. ); p = mod( p - c + B * .5, B ) + c - B * .5; vec3 v = vec3( 1.6, - sp, 0. ) - uVel; vec3 d = v * .019; vec3 e = normalize( p - uCam ), s = normalize( cross( d, e ) ) * ( .0022 + .00085 * length( p - uCam ) ); vec3 w = p + d * position.y + s * position.x; float l = length( p - uCam ); vA = smoothstep( 1.2, 4., l ) * smoothstep( 18., 9., l ); vec3 q = texture2D( uLights, p.z < 420. ? clamp( p.xz / 1024. + .5, .001, .999 ) * vec2( .5, 1. ) : clamp( ( p.xz + vec2( 900., -420. ) ) / vec2( 1800., 1980. ), .001, .999 ) * vec2( .5, 1. ) + vec2( .5, 0. ) ).rgb; vC = vec3( .16, .18, .22 ) + q * q * 3.4 * uNight * smoothstep( 12., 3., p.y ); vU = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4( w, 1. ); }`,
      fragmentShader: 'varying float vA; varying vec3 vC; varying vec2 vU; uniform highp sampler2D uD; uniform vec2 uRes; void main(){ if ( texture2D( uD, gl_FragCoord.xy / uRes ).r < gl_FragCoord.z ) discard; gl_FragColor = vec4( min( vC, vec3( .8 ) ) * vA * ( 1. - vU.x * vU.x ) * smoothstep( 0., .25, vU.y ) * smoothstep( 1., .6, vU.y ) * .62, 1. ); }' })); this.m.frustumCulled = false; this.m.renderOrder = 9; this.m.visible = false; this.m.layers.set(LAYER.MAIN); scene.add(this.m);
  }
}

/** Street furniture that has been hit. Moves the instance inside its batch, then puts it back when nobody is looking. */
class Debris {
  constructor(world, fx) { this.w = world; this.fx = fx; this.a = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); }
  hit(o, v, vx, vz) {
    const b = o.b, i = o.i, it = b.items[i]; o.down = true; const tall = ['lamp', 'signal', 'lamp2', 'meter'].includes(o.t), sp = Math.hypot(vx, vz), k = Math.min(1.1, 60 / (o.m + 40) + .35); const h = Math.max(.2, b.box.max.y * .45), s = it[4] ?? 1;
    const d = { o, b, i, t: 0, keep: b.mat.slice(i * 16, i * 16 + 16), c0: [b.cx[i], b.cy[i], b.cz[i]], x: it[0], y: (it[3] ?? 0) + (tall ? 0 : h), z: it[1], vx: vx * k + R(-1, 1), vy: tall ? .5 : 1.2 + sp * .16 * k + R(1.4), vz: vz * k + R(-1, 1), q: new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), it[2] * Math.PI / 180), h: tall ? 0 : h, s, tall, ax: new V3(vz, 0, -vx).normalize(), w: tall ? sp * .10 + .6 : sp * .35 + R(2), ang: 0, spin: new V3(R(-1, 1), R(-1, 1), R(-1, 1)), rest: 0 }; if (!tall) d.ax.addScaledVector(d.spin, .5).normalize(); d.q0 = d.q.clone(); this.a.push(d); if (this.a.length > 60) this.restore(this.a.shift());
    if (o.t === 'hydrant') this.fx.fountains.push({ x: it[0], z: it[1], t: 14 });
  }
  restore(d) { d.b.mat.set(d.keep, d.i * 16); [d.b.cx[d.i], d.b.cy[d.i], d.b.cz[d.i]] = d.c0; d.o.down = false; }
  update(dt, cam) {
    for (const d of [...this.a]) {
      d.t += dt; if (d.t > 16 && (d.x - cam.x) ** 2 + (d.z - cam.z) ** 2 > 90 * 90 || d.t > 90) { this.restore(d); this.a.splice(this.a.indexOf(d), 1); continue; } if (d.rest > 1) continue;
      const g = this.w.height(d.x, d.z);
      if (d.tall) { d.w += Math.sin(Math.min(d.ang + .15, 1.5)) * 5.2 * dt; d.ang += d.w * dt; if (d.ang > 1.50) { d.ang = 1.50; if (d.w > 1.2 && !d.thud) { d.thud = 1; this.fx.onThud && this.fx.onThud(d.x, d.z, .8); } d.w *= -.22; } const f = 1 - Math.min(1, dt * 2.6); d.vx *= f; d.vz *= f; d.x += d.vx * dt; d.z += d.vz * dt; d.y = g; d.q.setFromAxisAngle(d.ax, d.ang).multiply(d.q0); if (Math.abs(d.w) < .05 && d.ang > 1.4) d.rest += dt; }
      else { d.vy -= 13 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; this.q.setFromAxisAngle(d.ax, d.w * dt); d.q.premultiply(this.q); const fl = g + d.h * .55; if (d.y < fl) { d.y = fl; if (d.vy < -2) this.fx.onThud && this.fx.onThud(d.x, d.z, Math.min(.5, -d.vy / 16)); d.vy = Math.abs(d.vy) * .32; const f = .72; d.vx *= f; d.vz *= f; d.w *= .7; if (Math.hypot(d.vx, d.vz) < .5 && d.vy < .6) { d.vy = 0; d.w *= .5; d.rest += dt * 4; } } }
      const v = new V3(d.x, d.y, d.z), off = new V3(0, -d.h, 0).applyQuaternion(d.q); v.add(off); this.m.compose(v, d.q, new V3(d.s, d.s, d.s)); this.m.toArray(d.b.mat, d.i * 16); d.b.cx[d.i] = d.x; d.b.cy[d.i] = d.y + .5; d.b.cz[d.i] = d.z;
    }
  }
}

export class FX {
  constructor(stage, world, quality) {
    const s = stage.scene, k = quality === 'low' ? .45 : 1; this.st = stage; this.w = world; this.smoke = new Sprites(s, 520 * k | 0, SMOKE, false); this.glow = new Sprites(s, 420 * k | 0, GLOW, true); this.skids = new Skids(s, 1500 * k | 0); this.rain = new Rain(stage.over, 2600 * k | 0); this.fountains = []; this.debris = new Debris(world, this); this.k = k; this.pc = new V3();
  }
  setTime(t) { const day = 1 - t.night; this.smoke.amb.value.setRGB(...(t.night > .8 ? [.030, .032, .038] : [.14 + day * 1.0 * t.light[0] * .9, .14 + day * 1.0 * t.light[1] * .9, .15 + day * 1.0 * t.light[2] * .95])); this.rain.m.visible = t.rain > 0; }
  tyreSmoke(x, y, z, vx, vz, a, wet) { if (Math.random() > this.k) return; if (wet > .5) { this.smoke.add({ x: x + R(-.15, .15), y: y + .1, z: z + R(-.15, .15), vx: vx * .28 + R(-.8, .8), vy: R(.6, 1.8), vz: vz * .28 + R(-.8, .8), s: .22, gs: 1.7, a: a * .16, life: R(.4, .8), c: [.85, .9, 1], drag: 1.6 }); return; } this.smoke.add({ x: x + R(-.12, .12), y: y + .12, z: z + R(-.12, .12), vx: vx * .16 + R(-.5, .5), vy: R(.35, 1.1), vz: vz * .16 + R(-.5, .5), s: .26, gs: R(1.3, 2.3), a: a * .34, life: R(.9, 1.9), c: [.86, .86, .88], drag: 1.3 }); }
  dust(x, y, z, vx, vz) { this.smoke.add({ x, y: y + .1, z, vx: vx * .2 + R(-.6, .6), vy: R(.3, 1.2), vz: vz * .2 + R(-.6, .6), s: .25, gs: 1.6, a: .22, life: R(.6, 1.2), c: [.46, .40, .28], drag: 1.5 }); }
  sparks(x, y, z, nx, nz, vx, vz, n) { n *= this.k; for (let i = 0; i < n; i++) this.glow.add({ x, y: y + R(-.1, .3), z, vx: nx * R(1, 5) + vx * R(.2, .6) + R(-2, 2), vy: R(.5, 4.5), vz: nz * R(1, 5) + vz * R(.2, .6) + R(-2, 2), s: R(.025, .055), a: R(5, 14), life: R(.2, .7), c: [1, .55 + R(.25), .18], g: 12, drag: .6, floor: .03, fadeIn: .001 }); }
  chips(x, y, z, vx, vz, n, c) { for (let i = 0; i < n * this.k; i++) this.smoke.add({ x, y, z, vx: vx * R(.2, .7) + R(-2, 2), vy: R(1, 4), vz: vz * R(.2, .7) + R(-2, 2), s: R(.04, .09), a: 1, life: R(.5, 1.1), c, g: 11, floor: .05, fadeIn: .001 }); }
  flame(x, y, z, vx, vz, dx, dz) { this.glow.add({ x, y, z, vx: vx + dx * R(4, 9), vy: R(-.2, .4), vz: vz + dz * R(4, 9), s: R(.07, .13), gs: -.1, a: R(1.2, 2.6), life: R(.05, .12), c: [.32, .55, 1.5], fadeIn: .001 }); }
  update(dt, camVel) {
    const c = this.st.cam.position; for (const f of [...this.fountains]) { f.t -= dt; if (f.t <= 0) { this.fountains.splice(this.fountains.indexOf(f), 1); continue; } if ((f.x - c.x) ** 2 + (f.z - c.z) ** 2 > 9e3) continue; for (let i = 0; i < 3 * this.k + 1; i++) this.smoke.add({ x: f.x + R(-.1, .1), y: .3, z: f.z + R(-.1, .1), vx: R(-1.3, 1.3), vy: R(7, 10.5) * Math.min(1, f.t), vz: R(-1.3, 1.3), s: R(.14, .28), gs: .55, a: .42, life: R(1.0, 1.6), c: [.85, .94, 1], g: 9.8, floor: .1, fadeIn: .02 }); }
    this.debris.update(dt, c); this.smoke.update(dt); this.glow.update(dt); this.rain.cam.value.copy(c); this.rain.vel.value.copy(camVel); this.rain.depth.value = this.st.post.main.depthTexture; this.rain.res.value.set(this.st.post.W, this.st.post.H);
  }
  after() { this.skids.after(); }
}
