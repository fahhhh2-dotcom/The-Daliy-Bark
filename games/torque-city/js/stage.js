// The stage: renderer, times of day, quality presets and the order things are drawn each frame.
import * as THREE from 'three';
import { U, LAYER, Sky, Shadows, Post, Q } from './gfx.js?v=1798400105';
import { M, S } from './materials.js?v=1798400105';
const V3 = THREE.Vector3;
const dir = (elev, az) => new V3(Math.cos(elev * Math.PI / 180) * Math.sin(az * Math.PI / 180), Math.sin(elev * Math.PI / 180), Math.cos(elev * Math.PI / 180) * Math.cos(az * Math.PI / 180)).normalize();

export const TIMES = {
  cycle: { label: 'Day and night', cycle: true },
  sunset: { label: 'Sunset', sun: dir(9.5, 256), mie: 7e-6, power: 24, nightSky: .25, cloud: .50, cloudDens: 1.0, cloudX: .13, cloudY: .41, disc: 0xffb070, discPower: 90, stars: 0, ground: [.10, .075, .06], light: [1, .56, .27], lightI: 9.2, bounce: [.150, .098, .066], wall: [.150, .100, .070], fog: [.00125, 90, .92], night: .42, wet: .34, rain: 0, env: 1.15, exp: 1.02, key: .36, sat: 1.10, gain: [1.05, 1.0, .95], lift: [.004, .004, .012], contrast: .20, bloom: .070, rays: .55, vig: .42 },
  day: { label: 'Midday', sun: dir(47, 214), mie: 3.2e-6, power: 21, nightSky: 0, cloud: .46, cloudDens: 1.0, cloudX: .31, cloudY: .07, disc: 0xfff2dd, discPower: 120, stars: 0, ground: [.17, .165, .155], light: [1, .945, .86], lightI: 12.5, bounce: [.30, .29, .27], wall: [.26, .255, .24], fog: [.00055, 120, .85], night: 0, wet: 0, rain: 0, env: 1.05, exp: .74, key: .70, sat: 1.06, gain: [1.01, 1, .985], lift: [.002, .003, .006], contrast: .16, bloom: .035, rays: .0, vig: .30 },
  night: { label: 'Night', sun: dir(38, 140), mie: 4e-6, power: .035, nightSky: 1.0, cloud: .44, cloudDens: .9, cloudX: .57, cloudY: .23, disc: 0xdfe8ff, discPower: 5, discSize: .99990, stars: .9, ground: [.022, .019, .018], light: [.50, .64, 1], lightI: .30, bounce: [.050, .040, .034], wall: [.030, .025, .024], fog: [.00115, 70, 1.0], night: 1, wet: .55, rain: 0, env: 1.25, exp: 1.30, key: .26, sat: 1.10, gain: [1.0, .99, 1.03], lift: [.002, .004, .012], contrast: .18, bloom: .085, rays: 0, vig: .45 },
  rain: { label: 'Rainy evening', sun: dir(26, 230), mie: 2.2e-5, power: 2.4, nightSky: .8, cloud: .86, cloudDens: 1.6, cloudX: .77, cloudY: .53, disc: 0x000000, discPower: 0, stars: 0, ground: [.05, .052, .058], light: [.62, .74, 1], lightI: .30, bounce: [.058, .056, .060], wall: [.050, .052, .058], fog: [.0030, 110, 1.0], night: .90, wet: 1, rain: 1, env: 1.5, exp: 1.22, key: .26, sat: 1.05, gain: [.97, 1.0, 1.05], lift: [.004, .008, .016], contrast: .16, bloom: .080, rays: 0, vig: .45 },
};
/** Only for missions: a green-black sky with a storm in it. */
Object.defineProperty(TIMES, 'storm', { enumerable: false, value: { label: '', sun: dir(20, 232), mie: 2.0e-5, power: 6.2, nightSky: .35, cloud: .93, cloudDens: 1.9, cloudX: .37, cloudY: .73, disc: 0x000000, discPower: 0, stars: 0, ground: [.085, .092, .084], light: [.74, .88, .76], lightI: 1.5, bounce: [.150, .164, .140], wall: [.095, .104, .094], fog: [.00105, 260, 1.0], night: .30, wet: .8, rain: .55, env: 1.5, exp: 1.10, key: .34, sat: .98, gain: [.97, 1.03, .96], lift: [.004, .008, .006], contrast: .17, bloom: .050, rays: 0, vig: .42 } });
// ---------------------------------------------------------------- a whole day, driven by the clock so everybody sees the same sky
const DAY = 720, LIT = .60, { sin, PI, floor, min, max, pow, abs } = Math, sm = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mixN = (a, b, t) => a + (b - a) * t;
const flat = (n) => { const t = TIMES[n], c = new THREE.Color(t.disc); return { ...t, label: '', sun: null, disc: [c.r, c.g, c.b], discSize: t.discSize ?? .99994 }; };
const mixP = (a, b, t) => { const o = {}; for (const k in a) { const x = a[k], y = b[k]; o[k] = typeof x === 'number' ? mixN(x, y, t) : Array.isArray(x) ? x.map((v, i) => mixN(v, y[i], t)) : x; } return o; };
let KEY = null;      // light by height of the sun in degrees
const keys = () => { if (KEY) return KEY; const N = flat('night'), S0 = flat('sunset'), D = flat('day'), s = { disc: S0.disc, discPower: S0.discPower, discSize: S0.discSize }; return KEY = [
  [-9, { ...N, ...s, power: 24, mie: 6e-6, light: [1, .36, .14], lightI: 0 }],
  [-4, { ...mixP(N, S0, .30), ...s, power: 25, mie: 6e-6, light: [1, .36, .14], lightI: 0, nightSky: .62, stars: .34, night: .95, env: 1.25, exp: 1.26, key: .29, rays: 0, sat: 1.12 }],
  [0, { ...mixP(N, S0, .70), ...s, power: 24.5, mie: 6.5e-6, light: [1, .36, .14], lightI: 1.0, nightSky: .40, stars: .02, night: .72, exp: 1.12, key: .33, rays: .25, sat: 1.12 }],
  [4.5, { ...S0, light: [1, .46, .20], lightI: 6.2, night: .54, nightSky: .31, key: .35 }], [9.5, S0],
  [21, { ...mixP(S0, D, .58), light: [1, .83, .64], lightI: 11.4, night: .05, nightSky: .02, wet: .14, rays: .18 }], [44, D]]; };
/** Everything about the light at a moment, in seconds since 1970. */
export function daylight(T) {
  const p = ((T / DAY) % 1 + 1) % 1, up = p < LIT, u = p / LIT, w = (p - LIT) / (1 - LIT), e = up ? 52 * pow(sin(PI * u), 1.25) : -24 * pow(sin(PI * w), .8), az = up ? mixN(100, 260, u) : w < .5 ? 260 + w * 60 : 100 - (1 - w) * 60;
  const K = keys(); let i = 0; while (i < K.length - 2 && e > K[i + 1][0]) i++; let o = mixP(K[i][1], K[i + 1][1], min(1, max(0, (e - K[i][0]) / (K[i + 1][0] - K[i][0])))); o.sun = dir(e, az); o.lamp = dir(max(e, 1.4), az);
  if (e < -9) { const k = sm(-9, -13.5, e), v = min(1, max(0, (w - .1) / .8)), N = flat('night'); o = { ...N, power: N.power * k, lightI: N.lightI * k, discPower: N.discPower * k }; o.sun = o.lamp = dir(14 + 32 * sin(PI * v), mixN(105, 250, v)); }
  const dawn = (up ? u < .5 : w > .5) ? Math.exp(-pow(e / 10, 2)) : 0; o.fog = [o.fog[0] * (1 + .5 * dawn), o.fog[1], o.fog[2]]; if (dawn) o.gain = [o.gain[0], o.gain[1], o.gain[2] + .04 * dawn];
  o.cloud = .45 + .09 * sin(T / 410) ; o.cloudDens = 1; o.cloudX = (.13 + T * .00030) % 1; o.cloudY = (.41 + T * .00017) % 1; o.p = p; o.e = e;
  const h = (up ? 6 + 13 * u : 19 + 11 * w) % 24, H = floor(h), m = floor((h - H) * 60); o.clock = `${(H + 11) % 12 + 1}:${m < 10 ? '0' : ''}${m} ${H < 12 ? 'am' : 'pm'}`; return o;
}
class Cycle {
  constructor(st, world) { this.st = st; this.w = world; this.n = -1; this.dT = 2; this.f = 0; this.at = -1; }
  tick(now) {
    const st = this.st, sky = st.sky, D = this.dT, h = now / D, n = floor(h), k = h - n, H = sky.rt.height, q = this.q ||= [...sky.keys()], full = (rt, t) => sky.rows(rt, daylight(t * D), 0, H);
    if (n !== this.n) {
      if (n === this.n + 1) { if (this.row < H) sky.rows(q[2], this.next, this.row, H); q.push(q.shift()); st.shadows.beginFar(daylight((n + .6) * D).lamp); }
      else { full(q[0], n); full(q[1], n + 1); st.shadows.todo = null; st.shadows.renderFar(daylight(now).lamp); if (abs(n - this.n) > 8) st.post.first = true; this.at = -1; }
      this.n = n; this.row = 0; this.next = daylight((n + 2) * D);
    }
    const want = min(H, Math.ceil(H * min(1, (k + .03) * 1.12))); if (want > this.row) { sky.rows(q[2], this.next, this.row, want); this.row = want; } st.shadows.stepFar();
    const p = daylight(now); if (this.f++ % 2 === 0 || this.at < 0) sky.blend(q[0], q[1], k); sky.disc(p); if (this.at < 0 || abs(now - this.at) > (st.q.ao ? .25 : .7)) { this.at = now; st.scene.environment = sky.ambient(p.ground, st.q.cube ? 1024 : 512); } st.apply(p);
  }
}
// outPx: most pixels sent to the screen. maxPx: most pixels the 3D scene is drawn at. scale: the second as a share of the first, per side.
export const QUALITY = {
  low: { label: 'Low', outPx: 2.1e6, maxPx: 1.0e6, scale: .64, lite: true, tex: 0, aniso: 4, samples: 0, ao: false, bloom: 4, rays: false, blur: 0, mirror: 0, cube: 0, shN: 1024, shF: 2048, shEvery: 2, lod: .55, props: .6, sky: 1536, traffic: 14, parked: 90 },
  medium: { label: 'Medium', outPx: 3.0e6, maxPx: 1.8e6, scale: .80, tex: 1, aniso: 8, samples: 0, ao: true, bloom: 5, rays: true, blur: 8, mirror: .4, cube: 0, shN: 1536, shF: 2048, shEvery: 1, lod: .8, props: .85, sky: 1536, traffic: 22, parked: 170 },
  high: { label: 'High', outPx: 4.2e6, maxPx: 3.2e6, scale: 1, tex: 1, aniso: 16, samples: 2, ao: true, bloom: 6, rays: true, blur: 12, mirror: .5, cube: 128, shN: 2048, shF: 4096, shEvery: 1, lod: 1, props: 1, sky: 2048, traffic: 30, parked: 260 },
  ultra: { label: 'Ultra', outPx: 9e6, maxPx: 8.4e6, scale: 1, tex: 1, aniso: 16, samples: 4, ao: true, bloom: 6, rays: true, blur: 16, mirror: .75, cube: 256, shN: 3072, shF: 4096, shEvery: 1, lod: 1.7, props: 1.5, sky: 3072, traffic: 38, parked: 400 },
};
/** What the graphics chip can probably take. The game keeps adjusting this while you play. */
export function guess(gl, phone) {
  let n = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); n = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { }
  const soft = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(n); if (soft) return { name: n, soft, level: 'low' }; if (phone) return { name: n, level: (navigator.deviceMemory || 4) >= 6 ? 'medium' : 'low' };
  return { name: n, level: /geforce|nvidia|quadro|rtx|gtx|radeon (rx|pro)|arc\b|apple m/i.test(n) ? 'high' : /intel|radeon|vega|mali|adreno|powervr/i.test(n) ? 'medium' : 'high' };
}

export class Stage {
  constructor(canvas, q) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.info.autoReset = false; r.setClearColor(0, 1);
    q = q(r.getContext()); this.q = { ...QUALITY[q] }; this.qName = q;
    this.scene = new THREE.Scene(); this.over = new THREE.Scene(); this.scene.fog = new THREE.Fog(0, 1, 2); this.cam = new THREE.PerspectiveCamera(60, 1, .35, 5200); this.cam.layers.set(LAYER.MAIN);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.layers.enableAll(); this.scene.add(this.sun, this.sun.target);
    this.shadows = new Shadows(r, this.q.shN, this.q.shF); this.post = new Post(r); this.scaleAuto = 1; this.frame = 0; this.focus = new V3(); this.hideForCube = [];
    U.uReflM.value = new THREE.Matrix4(); this.mcam = new THREE.PerspectiveCamera(); this.mcam.layers.set(LAYER.LITE);
    this.makeCube();
  }
  makeCube() {
    if (this.cubeRT) this.cubeRT.dispose(); this.cubeRT = null; const n = this.q.cube || 16; this.cubeRT = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cubeCam = new THREE.CubeCamera(.3, 1400, this.cubeRT); this.cubeCam.children.forEach(c => c.layers.set(LAYER.LITE)); M.uCube.value = this.cubeRT.texture; this.cubeWarm = 6;
  }
  setQuality(n) {
    const o = this.q; this.q = { ...QUALITY[n], tex: o.tex }; this.qName = n; const q = this.q; if (q.cube !== o.cube) this.makeCube(); this.shadows.resize(q.shN, q.shF);
  }
  init() { this.sky = new Sky(this.r, this.q.sky); this.scene.add(this.sky.dome); }
  /** Things the world can only make once the renderer is up. */
  dress(world) { if (world.country) world.country.forest(this.r); }
  resize(w, h, dpr) {
    this.vw = w; this.vh = h; this.dpr = dpr; const q = this.q, even = (v, lo) => Math.max(lo, Math.round(v / 2) * 2); let d = Math.min(dpr, 3); if (w * h * d * d > q.outPx * (this.small || 1)) d = Math.sqrt(q.outPx * (this.small || 1) / (w * h));
    const OW = Math.max(320, Math.round(w * d)), OH = Math.max(180, Math.round(h * d)); let s = q.scale * this.scaleAuto; s = Math.min(s, Math.sqrt(q.maxPx * this.scaleAuto ** 2 / (OW * OH))); s = Math.min(1, Math.max(s, .5, 420 / Math.min(OW, OH)));
    const W = s > .97 ? OW : even(OW * s, 320), H = s > .97 ? OH : even(OH * s, 180); this.r.setPixelRatio(1); this.r.setSize(OW, OH, false); U.uVh.value = H; this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.post.size(W, H, { ao: q.ao, bloom: q.bloom, rays: q.rays, blur: q.blur, samples: q.samples, lite: !!q.lite }, OW, OH);
    if (this.mirror) this.mirror.dispose(); this.mirror = null; if (this.q.mirror) this.mirror = new THREE.WebGLRenderTarget(Math.round(W * this.q.mirror), Math.round(H * this.q.mirror), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); U.uRefl.value = this.mirror ? this.mirror.texture : null;
  }
  setTime(name, world) {
    const t = TIMES[name]; this.timeName = name; world.farShadowSet(); this.liteAt = null; this.cubeWarm = 6; this.post.first = true; if (t.cycle) { this.cycle = new Cycle(this, world); this.cycle.tick(this.now()); this.r.setRenderTarget(null); return; }
    this.cycle = null; this.shadows.todo = null; this.scene.environment = this.sky.bake(t); this.apply(t); this.shadows.renderFar(t.sun); this.r.setRenderTarget(null);
  }
  now() { return Date.now() / 1000 + (this.shift || 0); }
  apply(t) {
    this.time = t; U.uSunDir.value.copy(t.lamp || t.sun); this.scene.environmentIntensity = t.env;
    this.sun.color.setRGB(...t.light); this.sun.intensity = t.lightI; this.sun.position.copy(t.lamp || t.sun).multiplyScalar(100); this.sun.target.position.set(0, 0, 0); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld();
    U.uBounce.value.setRGB(...t.bounce); U.uSpecBlock.value.setRGB(...t.wall); U.uFog.value.set(t.fog[0], t.fog[1], t.fog[2], 0); U.uNight.value = t.night; U.uWet.value = t.wet; U.uRain.value = t.rain;
    const f = this.post.fin.uniforms; f.a.value.set(t.exp, t.bloom, t.key, 0); f.g.value.set(t.vig, 0, t.sat, 0); f.gain.value.set(...t.gain); f.lift.value.set(...t.lift); f.w.value.set(0, t.contrast, 0, 0);
  }
  sunOnScreen() { const p = this.cam.position.clone().addScaledVector(U.uSunDir.value, 500).project(this.cam), f = new V3(); this.cam.getWorldDirection(f); const d = f.dot(U.uSunDir.value); return new V3(p.x * .5 + .5, p.y * .5 + .5, this.time.rays * Math.max(0, Math.min(1, (d - .25) * 2))); }
  draw(world, dt, fx = {}) {
    const r = this.r, q = this.q, cam = this.cam; this.frame++; r.info.reset(); cam.updateMatrixWorld(); if (world.country) world.country.update(cam, q, this.car, dt);
    { const f = this.focus, c = this.shadows.fc, x = f.z > 430 ? Math.round(f.x / 200) * 200 : 0, z = f.z > 430 ? Math.round(f.z / 200) * 200 : 0; if (this.time && Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) > 110 && (z || f.z < 400)) { c.set(x, 0, z); this.shadows.todo = null; this.shadows.renderFar(this.time.lamp || this.time.sun); } }
    if (this.cycle) this.cycle.tick(this.now());
    U.uTime.value += dt; if (U.uTime.value > 3600) U.uTime.value -= 3600; U.uBeat.value = (Date.now() / 1000) % 3300;      // traffic lights: 150 rounds of 22 seconds
    if (this.frame % q.shEvery === 0 || !this.shadows.focus) {
      const f = new V3(); cam.getWorldDirection(f); f.y = 0; f.normalize(); const at = this.focus.clone().addScaledVector(f, this.shadows.half * .55); this.shadows.placeNear(at, U.uSunDir.value); world.cullShadow(this.shadows, U.uSunDir.value, q); this.shadows.renderNear();
    }
    if ((q.mirror || q.cube) && (!this.liteAt || this.liteAt.distanceToSquared(this.focus) > 120)) { this.liteAt = this.focus.clone(); world.cullLite(this.focus.x, this.focus.z, q.lod >= 1 ? 330 : 240); }
    if (q.cube) {
      this.cubeCam.position.copy(this.focus); this.cubeCam.position.y += .75; if (this.cubeCam.coordinateSystem !== r.coordinateSystem) { this.cubeCam.coordinateSystem = r.coordinateSystem; this.cubeCam.updateCoordinateSystem(); } this.cubeCam.updateMatrixWorld(true);
      const on = U.uReflOn.value; U.uReflOn.value = 0; this.hideForCube.forEach(o => o.visible = false); const n = this.cubeWarm > 0 ? 6 : 1; for (let k = 0; k < n; k++) { const i = (this.frame + k) % 6; r.setRenderTarget(this.cubeRT, i); r.render(this.scene, this.cubeCam.children[i]); } this.cubeWarm = 0; this.hideForCube.forEach(o => o.visible = true); U.uReflOn.value = on; M.uCubeOn.value = 1;
    } else M.uCubeOn.value = 0;
    const wet = U.uWet.value > .02;
    if (this.mirror && wet) {
      // mirror camera under the road
      const m = this.mcam, p = cam.position, d = new V3(); cam.getWorldDirection(d); const u = new V3(0, 1, 0).applyQuaternion(cam.quaternion); m.position.set(p.x, -p.y, p.z); m.up.set(u.x, -u.y, u.z).negate(); m.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z); m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse); m.updateMatrixWorld();
      U.uReflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
      const on = U.uReflOn.value; U.uReflOn.value = 0; const tiles = world.country ? world.country.tiles : []; world.groundMeshes.forEach(g => g.visible = false); for (const t of tiles) t.m.visible = false; U.uRefl.value = null; r.setRenderTarget(this.mirror); r.clear(); r.render(this.scene, m); world.groundMeshes.forEach(g => g.visible = true); for (const t of tiles) t.m.visible = true; U.uRefl.value = this.mirror.texture; U.uReflOn.value = 1;
    } else U.uReflOn.value = 0;
    world.cull(cam, q); this.post.aim(cam);
    r.setRenderTarget(this.post.main); r.clear(); r.render(this.scene, cam);
    let own = null; if (this.me) { const m = this.me.matrixWorld; if (!this.meWas || this.post.first) this.meWas = m.clone(); own = this.meWas.clone().multiply(m.clone().invert()); this.meWas.copy(m); }
    const f = this.post.fin.uniforms; f.blurK.value = (fx.blur ?? .4) * Math.min(1, (1 / 60) / Math.max(dt, 1 / 240)); f.a.value.w = fx.aberr ?? 0; f.g.value.w = fx.rush ?? 0; f.w.value.x = this.time.rain * (fx.lens ?? 1);
    this.post.run(cam, this.sunOnScreen(), dt, null, own, this.cars || []);
    if (this.over.children.some(o => o.visible)) { r.autoClear = false; r.setRenderTarget(null); r.render(this.over, cam); r.autoClear = true; }      // rain, after the motion blur
  }
}
