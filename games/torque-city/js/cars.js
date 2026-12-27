// Car models: turns the Blender files into fast geometry, the player's detailed car, and batched traffic.
import * as THREE from 'three';
import { U, LAYER, lit } from './gfx.js?v=1798402255';
import { paint, trim, carGlass } from './materials.js?v=1798402255';
import { gather, mergeParts, DEPTH } from './world.js?v=1798402255';

export const SPECS = {
  gt: { name: 'Vesper GT', kind: 'Grand tourer', blurb: 'Balanced and quick. Easy to place in a corner.', top: 80, power: 21.5, grip: 1.86, drift: .95, brake: 12.5, mass: 1500, color: '#a30f14', engine: { cyl: 8, idle: 850, red: 7400, tone: .9, rough: .35 }, bars: [.78, .80, .82, .72] },
  super: { name: 'Halcyon R', kind: 'Mid-engine racer', blurb: 'The fastest thing in the city. Glued down until it is not.', top: 94, power: 27, grip: 2.10, drift: .74, brake: 14.5, mass: 1280, color: '#d9560b', engine: { cyl: 10, idle: 1000, red: 9000, tone: 1.25, rough: .22 }, bars: [.98, .95, .95, .45] },
  muscle: { name: 'Brawler 70', kind: 'Classic muscle', blurb: 'All torque, no patience. Hangs the tail out on request.', top: 76, power: 23, grip: 1.58, drift: 1.35, brake: 10.5, mass: 1650, color: '#123a86', engine: { cyl: 8, idle: 700, red: 6200, tone: .68, rough: .62 }, bars: [.72, .86, .58, .98], stripe: '#f2f2ee' },
  truck: { name: 'Ridgeback 4x4', kind: 'Off-road pickup', blurb: 'Heavy, tall and unbothered by curbs, grass or other cars.', top: 62, power: 17.5, grip: 1.55, drift: .9, brake: 10.5, mass: 2700, color: '#3c4a38', engine: { cyl: 6, idle: 650, red: 4800, tone: .55, rough: .7 }, bars: [.52, .62, .60, .70], offroad: 1 },
  bike: { name: 'Nightjar 1000', kind: 'Superbike', blurb: 'Leans, lifts its front wheel and fits through gaps no car can. Do not hit things.', top: 90, power: 25.5, grip: 1.80, drift: .8, brake: 12.0, mass: 330, color: '#e0a800', engine: { cyl: 4, idle: 1500, red: 13500, tone: 1.6, rough: .2, k: .72 }, bars: [.94, .99, .76, .52], bike: 1 },
};
// not for sale: Officer Bell lends it to you
Object.defineProperty(SPECS, 'police', { enumerable: false, value: { name: 'Police Interceptor', kind: 'You earned it', blurb: 'Heavy and strong. H turns the siren and the lights on and off.', top: 86, power: 25, grip: 2.0, drift: .8, brake: 14, mass: 1750, color: '#0d0e11', engine: { cyl: 8, idle: 750, red: 6800, tone: .8, rough: .4 }, bars: [.8, .8, .8, .5] } });
const TR = { BlackTrim: [.012, .012, .013, .55, 0, 0], BlackGloss: [.008, .008, .009, .10, 0, 0], Gap: [.003, .003, .003, .95, 0, 0], Rubber: [.020, .020, .021, .84, 0, 0], Rim: [.52, .53, .55, .24, 1, 0], RimDark: [.045, .045, .05, .32, .85, 0], Chrome: [.82, .83, .85, .07, 1, 0], BrakeDisc: [.32, .31, .30, .36, 1, 0], Caliper: [.62, .03, .02, .35, 0, 0], Interior: [.022, .021, .021, .8, 0, 0], Leather: [.12, .05, .022, .55, 0, 0], LightFront: [.6, .62, .66, .2, 0, 1], LightRear: [.42, .012, .010, .28, 0, 2], LightAmber: [.7, .28, .02, .3, 0, 3], LightReverse: [.75, .75, .75, .22, 0, 4], Plate: [.78, .79, .76, .5, 0, 0], PlateText: [.03, .05, .18, .5, 0, 0], Carbon: [.020, .021, .023, .28, 0, 0], Underbody: [.010, .010, .010, .9, 0, 0], Helmet: [.75, .75, .78, .2, 0, 0], Suit: [.05, .06, .09, .8, 0, 0], BusSign: [.8, .4, .05, .5, 0, 5], Gold: [.70, .40, .09, .24, 1, 0], Titan: [.40, .36, .34, .27, 1, 0], Frame: [.15, .155, .165, .34, .85, 0], Leathers: [.022, .023, .027, .46, 0, 0], LeathersW: [.62, .62, .61, .48, 0, 0], Glove: [.022, .022, .026, .60, 0, 0], Visor: [.006, .008, .011, .05, .3, 0], Sole: [.03, .03, .03, .9, 0, 0], PoliceW: [.78, .78, .80, .16, 0, 0], PoliceK: [.010, .022, .075, .35, 0, 0], SirenR: [.42, .010, .010, .12, 0, 6], SirenB: [.010, .030, .46, .12, 0, 7], SirenW: [.75, .75, .78, .2, 0, 0] };
const GL = { Glass: [.010, .012, .014, .60], LensClear: [.85, .88, .9, .12], LensRed: [.30, .006, .006, .62], LensSmoke: [.010, .008, .008, .38] };
const cls = (n) => { n = n.replace(/\.\d+$/, ''); return n === 'Paint' ? { cls: 'paint' } : n in GL ? { cls: 'glass', g: GL[n] } : { cls: 'trim', t: TR[n] || TR.BlackTrim }; };
const c8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const EX = { paint: {}, trim: { aCol: { size: 3, type: Float32Array, norm: false, fill: (q, j, a, k) => { a[k] = q.c.t[0]; a[k + 1] = q.c.t[1]; a[k + 2] = q.c.t[2]; } }, aSurf: { size: 4, fill: (q, j, a, k) => { a[k] = c8(q.c.t[3]); a[k + 1] = c8(q.c.t[4]); a[k + 2] = q.c.t[5]; a[k + 3] = 0; } } }, glass: { aGl: { size: 4, type: Float32Array, norm: false, fill: (q, j, a, k) => { for (let i = 0; i < 4; i++) a[k + i] = q.c.g[i]; } } } };

function build(root, name) {
  const node = root.getObjectByName(name); if (!node) return null; const p = gather(root, node, cls), o = {};
  for (const k in p) { for (const q of p[k]) for (const a of [q.p, q.n]) if (a) for (let i = 0; i < a.length; i += 3) { const x = a[i], z = a[i + 2]; a[i] = -z; a[i + 2] = x; } o[k] = mergeParts(p[k], EX[k]); }     // Blender forward (+x) becomes our forward (+z)
  return o;
}
/** One person from the Blender file, dressed in the given colour and turned to face +z. */
export function person(root, name, col, look = {}) {
  const T = { NpcSuit: [...col, .72, 0, 0], NpcHelmet: [...col.map(v => Math.min(1, v * 1.2 + .02)), .12, 0, 0], NpcDark: [.020, .020, .024, .6, 0, 0], NpcWhite: [.70, .70, .68, .5, 0, 0], NpcVisor: [.006, .007, .010, .05, .3, 0], NpcSole: [.03, .03, .03, .85, 0, 0], NpcSkin: [...(look.skin || [.60, .36, .24]), .52, 0, 0], NpcHair: [...(look.hair || [.045, .028, .018]), .62, 0, 0], NpcJean: [...(look.jean || [.05, .08, .16]), .80, 0, 0], NpcShoe: [.72, .72, .70, .55, 0, 0], NpcEye: [.012, .010, .010, .12, 0, 0], NpcLip: [...(look.skin || [.60, .36, .24]).map((v, i) => v * [.72, .42, .44][i]), .45, 0, 0], Gold: [.92, .56, .12, .18, 1, 0] };
  const p = gather(root, root.getObjectByName(name), (n) => ({ cls: 'trim', t: T[n.replace(/\.\d+$/, '')] || T.NpcDark })).trim; for (const q of p) for (const a of [q.p, q.n]) if (a) for (let i = 0; i < a.length; i += 3) { a[i] = -a[i]; a[i + 2] = -a[i + 2]; } return mergeParts(p, EX.trim);
}
export const LIB = {}, COCK = {};      // COCK: gloves and forearms for the view from the driver's seat
export async function loadCar(L, name) {
  if (LIB[name]) return LIB[name]; const r = await L.glb(`models/car_${name}.json`), b = (n) => build(r, name + '_' + n);
  if (name === 'bike') { COCK.hand = build(r, 'cock_hand'); COCK.arm = build(r, 'cock_arm'); return LIB.bike = { body: { ...b('body'), glass: b('glass').glass }, fork: b('fork'), rider: b('rider'), arms: b('arms'), wheel: b('wheel'), wheelf: b('wheelf'), low: { ...b('low'), glass: b('glasslow').glass }, wheelLow: b('wheel_low') }; }
  return LIB[name] = { body: { ...b('body'), glass: b('glass').glass }, wheel: b('wheel'), caliper: b('caliper'), low: { ...b('low'), glass: b('glasslow').glass }, wheelLow: b('wheel_low') };
}

/** Where the driver sits: steering wheel centre, dashboard depth and height, eye. All in the car's own metres: left, up, forward. */
export const SEAT = {
  gt: { w: [.35, .815, .38], dash: .66, top: .80, eye: [.35, 1.045, .05] }, super: { w: [.33, .715, .46], dash: .74, top: .667, eye: [.33, .855, .18], low: .060, tall: 5.6 },
  police: { w: [9, 9, 9], dash: .60, top: .86, eye: [.35, 1.105, .02] }, muscle: { w: [.35, .875, .30], dash: .58, top: .86, eye: [.35, 1.105, .02] }, truck: { w: [.38, 1.215, .74], dash: .98, top: 1.20, eye: [.38, 1.575, .30] }, bike: { eye: [0, 1.30, .03], bike: 1 },
};
const HEAD = new THREE.Vector3(0, .876, .468), STEM = new THREE.Vector3(0, Math.cos(.419), -Math.sin(.419));      // steering head of the motorcycle
const V = Array.from({ length: 6 }, () => new THREE.Vector3()), FWD = new THREE.Vector3(0, 0, 1);
/** The steering wheel is part of the cabin mesh. Lift its triangles out so that it can turn. */
function liftWheel(g, c) {
  const p = g.attributes.position.array, ix = g.index.array, n = [0, Math.sin(.42), Math.cos(.42)], ok = new Uint8Array(p.length / 3), a = [], b = [];
  for (let i = 0; i < ok.length; i++) { const x = p[i * 3] - c[0], y = p[i * 3 + 1] - c[1], z = p[i * 3 + 2] - c[2], w = y * n[1] + z * n[2]; ok[i] = Math.abs(w) < .048 && x * x + y * y + z * z - w * w < .206 * .206 ? 1 : 0; }
  for (let i = 0; i < ix.length; i += 3) (ok[ix[i]] && ok[ix[i + 1]] && ok[ix[i + 2]] ? b : a).push(ix[i], ix[i + 1], ix[i + 2]);
  const mk = (list) => { const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(new THREE.BufferAttribute(new ix.constructor(list), 1)); o.boundingSphere = g.boundingSphere; o.boundingBox = g.boundingBox; return o; }; return [mk(a), mk(b), new THREE.Vector3(...n)];
}

/** Live instruments: speed, revs and gear behind the wheel, and the map on the middle screen. Only drawn from the driver's seat. */
class Cluster {
  constructor(parent, map) {
    const c = this.c = document.createElement('canvas'); c.width = 384; c.height = 128; this.g = c.getContext('2d'); this.t = new THREE.CanvasTexture(c); this.t.colorSpace = THREE.SRGBColorSpace; const sharp = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.a = 0.;'); }, m = new THREE.MeshBasicMaterial({ map: this.t }); m.color.setScalar(1.5); this.a = new THREE.Mesh(new THREE.PlaneGeometry(.315, .105), lit(m, 'screen', sharp));
    const mc = this.mc = document.createElement('canvas'); mc.width = 224; mc.height = 120; this.mg = mc.getContext('2d'); this.mt = new THREE.CanvasTexture(mc); this.mt.colorSpace = THREE.SRGBColorSpace; const q = new THREE.MeshBasicMaterial({ map: this.mt }); q.color.setScalar(1.2); this.b = new THREE.Mesh(new THREE.PlaneGeometry(.262, .140), lit(q, 'screen', sharp)); this.map = map; for (const o of [this.a, this.b]) { o.layers.set(LAYER.MAIN); o.visible = false; o.rotation.order = 'YXZ'; parent.add(o); } this.n = 0;
  }
  place(s) { this.a.scale.set(1, 1, 1); if (s.bike) { this.a.position.set(0, .9315, .6035); this.a.rotation.set(-.62, Math.PI, 0); this.a.scale.set(.52, .80, 1); return; } this.a.position.set(s.w[0], s.top + .046, s.dash - .158); this.a.rotation.set(.30, Math.PI, 0); this.b.position.set(0, s.top + .022, s.dash - .166); this.b.rotation.set(.25, Math.PI, 0); }
  /** The radio on the middle screen: station, song and bars that dance to it. */
  tuner(r) {
    const m = this.mg; m.fillStyle = '#0d0f12'; m.fillRect(0, 0, 224, 120); m.fillStyle = r.c; m.fillRect(0, 0, 7, 120); m.textBaseline = 'alphabetic'; m.textAlign = 'left'; const fit = (t, x, y, w, px, wt, col) => { m.fillStyle = col; do m.font = `${wt} ${px}px "Barlow Condensed","Arial Narrow",sans-serif`; while (m.measureText(t).width > w && --px > 12); m.fillText(t, x, y); }; fit(r.n, 18, 36, 128, 34, 'italic 800', '#f4f3ef'); m.textAlign = 'right'; fit(r.f, 214, 36, 62, 26, 700, r.c); m.textAlign = 'left'; fit(r.t, 18, 61, 196, 22, 600, '#aeb6bd');
    m.fillStyle = r.c; r.b.forEach((v, i) => { const h = 3 + v * 40; m.fillRect(18 + i * 14, 112 - h, 10, h); }); this.mt.needsUpdate = true;
  }
  draw(P, units, radio) {
    if (this.n++ % 4) return; const g = this.g, W = 384, H = 128, k = Math.min(1, P.rpm / P.s.engine.red), v = Math.round(P.speed * (units === 'km/h' ? 3.6 : 2.237)); g.fillStyle = '#07090b'; g.fillRect(0, 0, W, H); for (let i = 0; i < 32; i++) { const on = i / 32 < k; g.fillStyle = on ? i > 27 ? '#ff3b30' : i > 22 ? '#ffc62e' : '#e9eef2' : '#1c2126'; g.fillRect(14 + i * 11.2, 12, 8, 20); }
    g.textBaseline = 'alphabetic'; g.fillStyle = '#f4f3ef'; g.textAlign = 'right'; g.font = 'italic 800 86px "Barlow Condensed","Arial Narrow",sans-serif'; g.fillText(v, 236, 112); g.textAlign = 'left'; g.fillStyle = '#8b949c'; g.font = '600 26px "Barlow Condensed","Arial Narrow",sans-serif'; g.fillText(units, 246, 110); g.fillStyle = '#ffc62e'; g.font = 'italic 800 66px "Barlow Condensed","Arial Narrow",sans-serif'; g.fillText(P.gear === 0 ? 'R' : P.speed < .6 && P.thr < .1 ? 'N' : P.gear, 322, 106); this.t.needsUpdate = true;
    if (radio && radio.f) { radio.b = radio.bars(); this.tuner(radio); return; }
    if (this.map && this.n % 8 === 1) { const m = this.mg, s = this.map, r = s.width / 2; m.fillStyle = '#14181b'; m.fillRect(0, 0, 224, 120); m.drawImage(s, r - r * .72, r - r * .386, r * 1.44, r * .772, 0, 0, 224, 120); this.mt.needsUpdate = true; }
  }
}

/** The player's own car (also used in the garage). */
export class HeroCar {
  constructor(stage, info) {
    this.st = stage; this.info = info; const cube = true; this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body); this.wheels = []; this.parts = [];
    this.mp = paint({ cube }); this.mt = trim({ cube }); this.mg = carGlass({ cube }); this.lamps = this.mt.userData.u.uLamps.value;
    this.proxy = new THREE.Group(); stage.shadows.near.add(this.proxy); stage.scene.add(this.root); stage.hideForCube.push(this.root);
    this.lite = new THREE.Group(); stage.scene.add(this.lite); stage.hideForCube.push(this.lite);
    this.blob = blobMesh(1); stage.scene.add(this.blob); this.blob.count = 1;
  }
  async set(name, L) {
    const g = await loadCar(L, name), I = this.info[name]; this.name = name; this.I = I; for (const p of [this.body, this.proxy, this.lite]) p.clear(); for (const w of this.wheels) this.root.remove(w.piv); this.wheels = [];
    this.rob = this.fk = this.rim = this.torso = null; this.body.rotation.order = 'XYZ'; if (this.gauge) this.gauge.a.visible = this.gauge.b.visible = false; if (name === 'bike') return this.setBike(g, I);
    const add = (parent, geo, mat, layer) => { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); parent.add(m); return m; };
    add(this.body, g.body.paint, this.mp, LAYER.MAIN); const seat = this.seat = SEAT[name], [cab, whl, ax] = liftWheel(g.body.trim, seat.w); add(this.body, cab, this.mt, LAYER.MAIN); this.rim = add(this.body, whl, this.mt, LAYER.MAIN); this.rim.userData.own = true; this.rim.matrixAutoUpdate = false; this.ax = ax; this.turn = 0; if (this.gauge) { this.body.add(this.gauge.a, this.gauge.b); this.gauge.place(seat); } const gm = add(this.body, g.body.glass, this.mg, LAYER.MAIN); gm.renderOrder = 5;
    add(this.lite, g.low.paint, this.mp, LAYER.LITE); add(this.lite, g.low.trim, this.mt, LAYER.LITE); for (const k of ['paint', 'trim']) { const m = new THREE.Mesh(g.low[k], DEPTH.solid); this.proxy.add(m); }
    for (const [f, s] of [[1, 1], [1, -1], [0, 1], [0, -1]]) {
      const piv = new THREE.Group(), spin = new THREE.Group(), side = new THREE.Group(); side.rotation.y = s < 0 ? Math.PI : 0; piv.add(side); side.add(spin); add(spin, g.wheel.trim, this.mt, LAYER.MAIN); if (g.caliper && g.caliper.trim) { const cal = add(side, g.caliper.trim, this.mt, LAYER.MAIN); if (s < 0) cal.scale.z = -1; }
      piv.position.set(s * (f ? I.track_f : I.track_r), I.rw, f ? I.xf : I.xr); this.root.add(piv); this.wheels.push({ piv, spin, f, s, x: piv.position.x, z: piv.position.z });
      const wl = (g.wheelLow && g.wheelLow.trim) || g.wheel.trim, pr = new THREE.Mesh(wl, DEPTH.solid); pr.position.copy(piv.position); if (s < 0) pr.rotation.y = Math.PI; this.proxy.add(pr); add(this.lite, wl, this.mt, LAYER.LITE).position.copy(piv.position);
    }
    this.half = [(I.max[1] - I.min[1]) / 2 * .95, (I.max[0] - I.min[0]) / 2, (I.max[0] + I.min[0]) / 2]; return this;
  }
  /** The motorcycle: everything leans together, and the fork, bars and front wheel turn about the steering head. */
  setBike(g, I) {
    const add = (parent, geo, mat, layer = LAYER.MAIN, own = false) => { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); m.userData.own = own; parent.add(m); return m; }, both = (parent, k, own) => { for (const [n, mat] of [['paint', this.mp], ['trim', this.mt]]) if (k[n]) add(parent, k[n], mat, LAYER.MAIN, own); };
    this.seat = SEAT.bike; both(this.body, g.body, false); add(this.body, g.body.glass, this.mg).renderOrder = 5;
    const fk = this.fk = new THREE.Group(), fi = new THREE.Group(); fk.position.copy(HEAD); fi.position.copy(HEAD).negate(); fk.add(fi); this.body.add(fk); both(fi, g.fork, true);
    const rob = this.rob = new THREE.Group(), ri = this.torso = new THREE.Group(), ar = new THREE.Group(); rob.position.set(0, 1.05, 0); ri.position.set(0, -1.05, 0); ar.position.copy(ri.position); rob.add(ri, ar); this.body.add(rob); both(ri, g.rider, true); both(ar, g.arms, true);
    for (const [f, geo, z, parent] of [[1, g.wheelf, I.xf, fi], [0, g.wheel, I.xr, this.body]]) { const piv = new THREE.Group(), spin = new THREE.Group(); piv.position.set(0, I.rw, z); piv.add(spin); both(spin, geo, true); parent.add(piv); this.wheels.push({ piv, spin, f, s: 1, x: 0, z }); }
    add(this.lite, g.low.paint, this.mp, LAYER.LITE); add(this.lite, g.low.trim, this.mt, LAYER.LITE); for (const k of ['paint', 'trim']) this.proxy.add(new THREE.Mesh(g.low[k], DEPTH.solid)); for (const z of [I.xf, I.xr]) { const pr = new THREE.Mesh(g.wheelLow.trim, DEPTH.solid); pr.position.set(0, I.rw, z); this.proxy.add(pr); add(this.lite, g.wheelLow.trim, this.mt, LAYER.LITE).position.copy(pr.position); }
    this.half = [(I.max[1] - I.min[1]) / 2 * .8, (I.max[0] - I.min[0]) / 2 * .92, (I.max[0] + I.min[0]) / 2]; return this;
  }
  look(o) {
    const c = new THREE.Color(o.color), f = o.finish || 'metallic', p = this.mp, u = p.userData.u; p.color.copy(c); u.uPearl.value.setRGB(0, 0, 0);
    if (f === 'gloss') { p.metalness = 0; p.roughness = .45; p.clearcoat = 1; p.clearcoatRoughness = .02; u.uFlake.value = 0; }
    else if (f === 'metallic') { p.metalness = .45; p.roughness = .34; p.clearcoat = 1; p.clearcoatRoughness = .025; u.uFlake.value = .8; }
    else if (f === 'matte') { p.metalness = .15; p.roughness = .52; p.clearcoat = 0.001; p.clearcoatRoughness = .5; u.uFlake.value = 0; }
    else if (f === 'pearl') { p.metalness = .35; p.roughness = .30; p.clearcoat = 1; p.clearcoatRoughness = .02; u.uFlake.value = .5; const h = {}; c.getHSL(h); u.uPearl.value.setHSL((h.h + .33) % 1, Math.max(.5, h.s), Math.min(.6, h.l + .22)); }
    if (o.stripe) { const s = new THREE.Color(o.stripe); u.uStripe.value.set(s.r, s.g, s.b, 1); } else u.uStripe.value.w = 0;
  }
  /** Instruments and a turning wheel for the view from the driver's seat. */
  inside(on, P, dt, units, radio) {
    this.gauge ||= new Cluster(this.body, document.getElementById('map')); const G = this.gauge; if (on && !G.a.visible) { this.body.add(G.a, G.b); G.place(this.seat); G.n = 0; } G.a.visible = G.b.visible = on; this.mt.userData.u.uIn.value = on ? 1 : 0; for (const m of [this.mp, this.mt, this.mg]) if (on && !this.seat.bike) m.userData.u.uWs.value.set(Math.max(this.seat.eye[1] - .02, this.seat.w[1] + .195), this.seat.tall || 2.1, 1.14); else m.userData.u.uWs.value.set(99, 1, 1); if (on) G.draw(P, units, radio);
    if (this.seat.bike) { this.torso.visible = !on; G.b.visible = false; return; } this.hands(on);
    this.turn += (Math.max(-2.6, Math.min(2.6, P.steer * 6.2)) - this.turn) * Math.min(1, dt * 14); const c = this.seat.w, m = this.rim.matrix; m.makeRotationAxis(this.ax, -this.turn); const e = m.elements; e[12] = c[0] - (e[0] * c[0] + e[4] * c[1] + e[8] * c[2]); e[13] = c[1] - (on && this.seat.low || 0) - (e[1] * c[0] + e[5] * c[1] + e[9] * c[2]); e[14] = c[2] - (e[2] * c[0] + e[6] * c[1] + e[10] * c[2]);
  }
  /** Two gloves on the rim that turn with it, and forearms that follow them down to the elbows. */
  hands(on) {
    if (!COCK.hand) return; if (!this.hd) { const mk = (k) => { const g = new THREE.Group(); for (const [n, mat] of [['paint', this.mp], ['trim', this.mt]]) if (k[n]) { const m = new THREE.Mesh(k[n], mat); m.layers.set(LAYER.MAIN); g.add(m); } return g; }; this.hd = [1, -1].map(s => { const hand = mk(COCK.hand), arm = mk(COCK.arm); hand.matrixAutoUpdate = false; return { s, hand, arm }; }); }
    for (const h of this.hd) { if (on && h.hand.parent !== this.body) this.body.add(h.hand, h.arm); h.hand.visible = h.arm.visible = on; } if (!on) return;
    const [out, tan, up, pt, el, U] = V, c = this.seat.w, y0 = c[1] - (this.seat.low || 0), n = this.ax, t = Math.max(-1.05, Math.min(1.05, this.turn)); U.crossVectors(n, up.set(1, 0, 0));
    for (const { s, hand, arm } of this.hd) {
      const a = (s > 0 ? .30 : Math.PI - .30) - t, ca = Math.cos(a), sa = Math.sin(a); out.set(ca, 0, 0).addScaledVector(U, sa); tan.set(-sa, 0, 0).addScaledVector(U, ca).multiplyScalar(s); pt.set(c[0], y0, c[2]).addScaledVector(out, .18);      // the right hand is the left one mirrored
      hand.matrix.makeBasis(out, tan, n).setPosition(pt); hand.matrixWorldNeedsUpdate = true; pt.addScaledVector(out, .070).addScaledVector(tan, -.050).addScaledVector(n, -.095); arm.position.copy(pt); arm.quaternion.setFromUnitVectors(FWD, el.set(c[0] + s * .30, y0 - .20, c[2] - .46).sub(pt).normalize());
    }
  }
  poseBike(p) {
    const w = p.whe || 0, B = this.body; B.rotation.order = 'ZXY'; B.rotation.set((p.pitch || 0) - w, 0, p.roll || 0); B.position.y = (p.heave || 0) * .5 - Math.sin(w) * this.I.xr * Math.cos(p.roll || 0); this.fk.quaternion.setFromAxisAngle(STEM, Math.max(-.5, Math.min(.5, (p.steer || 0) * .8)));
    for (const q of this.wheels) q.spin.rotation.x = p.spin ? p.spin[q.f ? 0 : 2] : 0; this.root.updateMatrixWorld(); for (const q of [this.proxy, this.lite]) { B.matrixWorld.decompose(q.position, q.quaternion, q.scale); q.updateMatrixWorld(); }
    const b = this.blob, sr = Math.sin(p.roll || 0), off = -sr * .55, m = new THREE.Matrix4().compose(new THREE.Vector3(p.x + Math.cos(p.yaw) * off, (p.gy ?? p.y) + .025, p.z - Math.sin(p.yaw) * off), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.gp || 0, p.yaw, 0, 'YXZ')), new THREE.Vector3(this.half[0] * 2 + .35 + Math.abs(sr) * .8, 1, this.half[1] * 2 + .4)); b.setMatrixAt(0, m); b.instanceMatrix.needsUpdate = true;
  }
  /** pose: { x, y, z, yaw, pitch, roll, gp, gr, steer, spin[4], drop[4] } */
  pose(p) {
    this.root.position.set(p.x, p.y, p.z); this.root.rotation.set(p.gp || 0, p.yaw, p.gr || 0, 'YXZ'); if (this.fk) return this.poseBike(p); this.body.position.y = p.heave || 0; this.body.rotation.set(p.pitch || 0, 0, p.roll || 0);
    this.wheels.forEach((w, i) => { w.piv.rotation.y = w.f ? p.steer || 0 : 0; w.spin.rotation.x = (p.spin ? p.spin[i] : 0) * w.s; w.piv.position.y = this.I.rw + (p.drop ? p.drop[i] : 0); });
    this.root.updateMatrixWorld(); for (const q of [this.proxy, this.lite]) { q.position.copy(this.root.position); q.rotation.copy(this.root.rotation); q.updateMatrixWorld(); }
    const b = this.blob, m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, (p.gy ?? p.y) + .025, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.gp || 0, p.yaw, p.gr || 0, 'YXZ')), new THREE.Vector3(this.half[0] * 2 + .5, 1, this.half[1] * 2 + .5)); b.setMatrixAt(0, m); b.instanceMatrix.needsUpdate = true;
  }
}

/** Soft contact shadow under a car. */
export function blobMesh(n) {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
    vertexShader: 'varying vec2 vUv; varying vec2 vS; void main(){ vUv = uv * 2. - 1.; vS = vec2( length( instanceMatrix[0].xyz ), length( instanceMatrix[2].xyz ) ); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1. ); }',
    fragmentShader: 'varying vec2 vUv; varying vec2 vS; void main(){ vec2 h = vS * .5; vec2 q = abs( vUv ) * h - ( h - vec2( .62 ) ); float d = length( max( q, 0. ) ) + min( max( q.x, q.y ), 0. ); float a = smoothstep( .60, -.45, d ); gl_FragColor = vec4( 0., 0., 0., a * a * .86 ); }' });
  const me = new THREE.InstancedMesh(g, m, n); me.frustumCulled = false; me.layers.enable(LAYER.LITE); me.renderOrder = 1; me.count = 0; return me;
}

/** Everything else on wheels, drawn in batches. */
export class Fleet {
  constructor(stage, info, max = 220) { this.st = stage; this.info = info; this.max = max; this.t = {}; this.was = new WeakMap(); this.mp = paint(); this.mp.userData.u.uFlake.value = 0; this.mp.color.set(0xffffff); this.mt = trim({ inst: true }); this.mg = carGlass(); this.blob = blobMesh(max + 20); stage.scene.add(this.blob); this.beams = beamMesh(80); stage.scene.add(this.beams); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1); this.w = new THREE.Matrix4(); }
  async type(L, name) {
    const g = await loadCar(L, name), n = this.max, st = this.st, hero = !!g.wheelLow;
    const mk = (geos, layer, scene, depth) => {
      const im = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16), ic = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), il = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); [im, ic, il].forEach(a => a.setUsage(THREE.DynamicDrawUsage));
      const ms = Object.entries(geos).filter(([k]) => !(depth && k === 'glass')).map(([k, g0]) => { const gg = new THREE.BufferGeometry(); for (const a in g0.attributes) gg.setAttribute(a, g0.attributes[a]); gg.setIndex(g0.index); gg.setAttribute('aLamp', il); const m = new THREE.InstancedMesh(gg, depth ? DEPTH.solid : k === 'paint' ? this.mp : k === 'trim' ? this.mt : this.mg, 1); m.instanceMatrix = im; if (k === 'paint' && !depth) m.instanceColor = ic; m.frustumCulled = false; m.count = 0; m.layers.set(layer); if (k === 'glass') m.renderOrder = 4; scene.add(m); return m; });
      return { im, ic, il, ms, n: 0 };
    };
    const wn = (geo, k, layer, scene, depth) => { const im = new THREE.InstancedBufferAttribute(new Float32Array(n * 4 * 16), 16), il = new THREE.InstancedBufferAttribute(new Float32Array(n * 4 * 4), 4); im.setUsage(THREE.DynamicDrawUsage); const gg = new THREE.BufferGeometry(); for (const a in geo.attributes) gg.setAttribute(a, geo.attributes[a]); gg.setIndex(geo.index); gg.setAttribute('aLamp', il); const m = new THREE.InstancedMesh(gg, depth ? DEPTH.solid : this.mt, 1); m.instanceMatrix = im; m.frustumCulled = false; m.count = 0; m.layers.set(layer); scene.add(m); return { im, il, ms: [m], n: 0 }; };
    this.t[name] = { hero, I: this.info[name], near: mk(hero ? g.low : g.body, LAYER.MAIN, st.scene), far: hero ? null : mk(g.low, LAYER.MAIN, st.scene), lite: mk(g.low, LAYER.LITE, st.scene), sh: mk(g.low, 0, st.shadows.near, true), wh: wn((g.wheelLow || g.wheel).trim, 4, LAYER.MAIN, st.scene), whs: hero ? wn(g.wheelLow.trim, 4, 0, st.shadows.near, true) : null };
  }
  begin() { this.tick = (this.tick || 0) + 1; this.mv = []; for (const k in this.t) { const t = this.t[k]; for (const s of [t.near, t.far, t.lite, t.sh, t.wh, t.whs]) if (s) s.n = 0; } this.nb = 0; this.nl = 0; }
  put(s, col, lamp) { if (s.n >= this.max) return; this.m.toArray(s.im.array, s.n * 16); s.ic.array.set(col, s.n * 3); s.il.array.set(lamp, s.n * 4); s.n++; }
  /** c: { type, x, y, z, yaw, pitch, roll, col[3], lamp[4], spin, steer } ; d2 = squared distance to camera, vis = in view */
  add(c, d2, vis, lod) {
    const t = this.t[c.type]; if (!t) return; this.e.set(c.pitch || 0, c.yaw, c.roll || 0, 'YXZ'); this.q.setFromEuler(this.e); this.m.compose(this.v.set(c.x, c.y || 0, c.z), this.q, this.one); const near = t.hero || d2 < (34 * lod) ** 2;
    if (vis) {
      if (!c.parked) { const k = c.key || c, w = this.was.get(k); if (w && w.n === this.tick - 1) { if (d2 < 160 * 160 && Math.hypot(w.x - c.x, w.z - c.z) + Math.abs(w.yaw - c.yaw) * 2 > .002) this.mv.push({ d2, x: c.x, z: c.z, y: c.y || 0, yaw: c.yaw, px: w.x, pz: w.z, py: w.y, pyaw: w.yaw, r: t.I.max[0] - t.I.min[0] > 7 ? 6.2 : 3.1 }); w.x = c.x; w.z = c.z; w.y = c.y || 0; w.yaw = c.yaw; w.n = this.tick; } else this.was.set(k, { x: c.x, z: c.z, y: c.y || 0, yaw: c.yaw, n: this.tick }); }
      this.put(near ? t.near : t.far, c.col, c.lamp);
      if (near) for (let i = 0; i < 4; i++) { const f = i < 2, s = i % 2 ? -1 : 1, I = t.I; if (t.wh.n >= this.max * 4) break; this.e.set((c.spin || 0) * s, 0, 0); this.q.setFromEuler(this.e); this.w.makeRotationFromQuaternion(this.q); if (s < 0) this.w.premultiply(RY); if (f && c.steer) this.w.premultiply(TMP.makeRotationY(c.steer)); this.w.setPosition(s * (f ? I.track_f : I.track_r), I.rw, f ? I.xf : I.xr); this.w.premultiply(this.m); this.w.toArray(t.wh.im.array, t.wh.n * 16); t.wh.n++; if (t.whs) { this.w.toArray(t.whs.im.array, t.whs.n * 16); t.whs.n++; } }
      if (this.nb < this.blob.instanceMatrix.count) { const I = t.I; this.w.copy(this.m).multiply(TMP.makeScale((I.max[1] - I.min[1]) + .3, 1, (I.max[0] - I.min[0]) + .4)); this.w.elements[13] += .02; this.blob.setMatrixAt(this.nb++, this.w); }
    }
    if (d2 < 110 * 110) this.put(t.sh, c.col, c.lamp); if (d2 < 130 * 130) this.put(t.lite, c.col, c.lamp);
    if (c.lamp[0] > .3 && vis && d2 < 190 * 190 && this.nl < 80 && !c.parked) { this.w.copy(this.m).multiply(TMP.makeTranslation(0, .06, (t.I.max[0]) + 5.6)); this.beams.setMatrixAt(this.nl++, this.w); }
  }
  end() {
    for (const k in this.t) { const t = this.t[k]; for (const s of [t.near, t.far, t.lite, t.sh, t.wh, t.whs]) if (s) { for (const m of s.ms) { m.count = s.n; m.visible = s.n > 0; } if (s.n) for (const [a, z] of [[s.im, 16], [s.ic, 3], [s.il, 4]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * z); a.needsUpdate = true; } } }
    this.st.cars = this.mv.sort((a, b) => a.d2 - b.d2).slice(0, 16);
    this.blob.count = this.nb; this.blob.instanceMatrix.needsUpdate = true; this.beams.count = this.nl; this.beams.visible = this.nl > 0; this.beams.instanceMatrix.needsUpdate = true;
  }
}
const RY = new THREE.Matrix4().makeRotationY(Math.PI), TMP = new THREE.Matrix4();
/** Pool of light that other cars' headlamps throw on the road. */
function beamMesh(n) {
  const g = new THREE.PlaneGeometry(7, 13).rotateX(-Math.PI / 2), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight }, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = vec2( position.x, position.z + 6.5 ); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1. ); }',
    fragmentShader: 'varying vec2 vUv; uniform float uNight; void main(){ float z = vUv.y; float w = .45 + z * .16; float a = exp( - pow( ( vUv.x - .55 ) / w, 2. ) * 1.6 ) + exp( - pow( ( vUv.x + .55 ) / w, 2. ) * 1.6 ); a *= smoothstep( 0., 1.2, z ) * exp( - z * .30 ) * smoothstep( 13., 9., z ); gl_FragColor = vec4( vec3( .95, .97, 1. ) * a * .20 * uNight, 1. ); }' });
  const me = new THREE.InstancedMesh(g, m, n); me.frustumCulled = false; me.count = 0; me.renderOrder = 2; return me;
}
