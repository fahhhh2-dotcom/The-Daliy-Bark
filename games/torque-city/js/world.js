// Loads the Blender models and lays out the city: instancing, level of detail, solid objects, ground height.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { U, LAYER, lit } from './gfx.js?v=1798395687';
import { S, M, makeMaterials, noiseTexture, textureArray } from './materials.js?v=1798395687';
import { Land, NODES, X0 } from './land.js?v=1798395687';
import { Country } from './country.js?v=1798395687';

const V3 = THREE.Vector3, D2R = Math.PI / 180;
export const WALLS = ['brick_red', 'brick_tan', 'brick_dark', 'brick_white', 'limestone', 'granite', 'terracotta', 'concrete', 'stucco', 'panel', 'corrugated', 'wood', 'fabric', 'metal', 'bark', 'roof', 'sidewalk', 'grass'];
export const GROUND = ['asphalt', 'sidewalk', 'grass', 'roof', 'limestone', 'concrete'];
const KIND = { lamp: 0, lampred: 1, neon: 2, sigR: 3, sigY: 4, sigG: 5, dont: 6, walk: 7, head: 0 };

// ---------------------------------------------------------------- loading with real byte progress
export class Loader {
  constructor(base, onProgress) { this.base = base; this.cb = onProgress; this.got = 0; this.total = 1; this.known = {}; }
  async bytes(path) {
    const r = await fetch(this.base + path + (window.TQV ? '?v=' + window.TQV : '')); if (!r.ok) throw new Error(path + ' ' + r.status);
    if (!r.body) { const b = await r.arrayBuffer(); this.add(b.byteLength); return b; }
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; this.add(value.length); }
    const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o.buffer;
  }
  add(n) { this.got += n; this.cb && this.cb(Math.min(1, this.got / this.total)); }
  async json(p) { return JSON.parse(new TextDecoder().decode(await this.bytes(p))); }
  async image(p, flip = false) {
    const b = new Blob([await this.bytes(p)], { type: p.endsWith('png') ? 'image/png' : 'image/jpeg' });
    try { return await createImageBitmap(b, { imageOrientation: flip ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
    catch (e) { const u = URL.createObjectURL(b), i = new Image(); i.src = u; await i.decode(); URL.revokeObjectURL(u); i.needFlip = flip; return i; }
  }
  async tex(p, { srgb = true, flip = true, aniso = 8, repeat = false, mips = true } = {}) {
    const im = await this.image(p, flip), t = new THREE.Texture(im); t.flipY = !!im.needFlip; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (!mips) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } t.needsUpdate = true; return t;
  }
  /** Models are glTF files exported from Blender, stored as base64 text inside json. */
  async glb(p) { const t = atob((await this.json(p)).base64), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return (await l.parseAsync(b.buffer, '')).scene; }
}

const f32 = (a) => { if (!a) return null; const n = a.count * a.itemSize, o = new Float32Array(n), g = ['getX', 'getY', 'getZ', 'getW']; for (let i = 0, k = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) o[k++] = a[g[j]](i); return o; };

/** Collect the meshes below a node, in node space, grouped by a class function. */
export function gather(root, node, classify) {
  root.updateMatrixWorld(true); const out = {}, nm = new THREE.Matrix3(), v = new V3();
  node.traverse(o => {
    if (!o.isMesh) return; const c = classify(o.material.name); if (!c) return;
    const g = o.geometry, p = f32(g.attributes.position), n = f32(g.attributes.normal), uv = f32(g.attributes.uv), col = f32(g.attributes.color), cs = g.attributes.color ? g.attributes.color.itemSize : 0, mw = o.matrixWorld; nm.getNormalMatrix(mw);
    for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(mw); p[i] = v.x; p[i + 1] = v.y; p[i + 2] = v.z; if (n) { v.set(n[i], n[i + 1], n[i + 2]).applyMatrix3(nm).normalize(); n[i] = v.x; n[i + 1] = v.y; n[i + 2] = v.z; } }
    if (uv) for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];      // glTF stores v downwards
    const ix = g.index ? g.index.array : Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
    (out[c.cls] ||= []).push({ name: o.material.name, c, p, n, uv, col, cs, ix, count: p.length / 3 });
  });
  return out;
}
export function mergeParts(parts, extra) {
  let nv = 0, ni = 0; for (const q of parts) { nv += q.count; ni += q.ix.length; }
  const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), UV = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), ex = {};
  for (const [k, e] of Object.entries(extra || {})) ex[k] = new (e.type || Uint8Array)(nv * e.size);
  let v = 0, i = 0;
  for (const q of parts) {
    P.set(q.p, v * 3); if (q.n) for (let k = 0; k < q.n.length; k++) N[v * 3 + k] = Math.round(q.n[k] * 127); if (q.uv) UV.set(q.uv, v * 2);
    for (let k = 0; k < q.ix.length; k++) I[i + k] = q.ix[k] + v;
    for (const [k, e] of Object.entries(extra || {})) { const a = ex[k]; for (let j = 0; j < q.count; j++) e.fill(q, j, a, (v + j) * e.size); }
    v += q.count; i += q.ix.length;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
  for (const [k, e] of Object.entries(extra || {})) g.setAttribute(k, new THREE.BufferAttribute(ex[k], e.size, e.norm !== false));
  g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}

const depthMat = (leaf) => {
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, uniforms: { uLeafA: M.uLeafA, uTime: U.uTime },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; vec4 p = vec4( position, 1. );\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; gl_Position.z = max( gl_Position.z, - gl_Position.w ); }`,
    fragmentShader: leaf ? 'varying vec2 vUv; uniform sampler2D uLeafA; void main(){ if ( texture2D( uLeafA, vUv ).r < .4 ) discard; gl_FragColor = vec4( 1. ); }' : 'void main(){ gl_FragColor = vec4( 1. ); }' }); return m;
};
export const DEPTH = {};

// ---------------------------------------------------------------- one kind of thing, many copies
class Batch {
  constructor(world, name, near, far, items, o) {
    this.name = name; this.o = o; this.n = items.length; this.items = items; const n = this.n;
    this.mat = new Float32Array(n * 16); this.inst = new Float32Array(n * 4); this.cx = new Float32Array(n); this.cz = new Float32Array(n); this.cy = new Float32Array(n);
    const all = Object.values(near), bs = new THREE.Box3(); all.forEach(g => bs.union(g.boundingBox)); const sp = bs.getBoundingSphere(new THREE.Sphere()); this.rad = sp.radius; this.box = bs;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V3(0, 1, 0), c = new V3();
    items.forEach((it, i) => { const s = it[4] ?? 1; q.setFromAxisAngle(up, it[2] * D2R); m.compose(new V3(it[0], it[3] ?? 0, it[1]), q, new V3(s, s, s)); m.toArray(this.mat, i * 16); c.copy(sp.center).applyMatrix4(m); this.cx[i] = c.x; this.cy[i] = c.y; this.cz[i] = c.z; const f = it.inst || [it.seed ?? (i * .6180339) % 1, 0, 0, 0]; this.inst.set(f, i * 4); });
    const mk = (geos, scene, layer, mats) => {
      const im = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 16), 16), ia = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4); im.setUsage(THREE.DynamicDrawUsage); ia.setUsage(THREE.DynamicDrawUsage);
      const ms = Object.entries(geos).map(([cls, g0]) => {
        const g = new THREE.BufferGeometry(); for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); g.setIndex(g0.index); g.boundingSphere = g0.boundingSphere; g.setAttribute('aInst', ia);
        const me = new THREE.InstancedMesh(g, mats(cls), 1); me.instanceMatrix = im; me.count = 0; me.frustumCulled = false; me.matrixAutoUpdate = false; me.layers.set(layer); me.name = name + ':' + cls; scene.add(me); return me;
      });
      return { im, ia, ms, n: 0 };
    };
    const mt = (cls) => S[cls], dm = (cls) => cls === 'leaf' ? DEPTH.leaf : DEPTH.solid; const cast = (g) => Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'glow' && k !== 'sign' && k !== 'bill' && !(k === 'glass' && o.glassNoCast)));
    this.sets = { near: mk(near, world.scene, LAYER.MAIN, mt), far: far ? mk(far, world.scene, LAYER.MAIN, mt) : null, lite: o.lite ? mk(far || near, world.scene, LAYER.LITE, mt) : null, shN: o.cast ? mk(cast(o.shadowFar && far ? far : near), world.shadows.near, 0, dm) : null, shF: o.castFar ? mk(cast(far || near), world.shadows.far, 0, dm) : null };
    this.gone = new Uint8Array(n);
  }
  begin(k) { const s = this.sets[k]; if (s) s.n = 0; return s; }
  push(s, i) { const a = s.im.array, b = this.mat, o = i * 16, d = s.n * 16; for (let k = 0; k < 16; k++) a[d + k] = b[o + k]; const c = s.ia.array, e = this.inst; c[s.n * 4] = e[i * 4]; c[s.n * 4 + 1] = e[i * 4 + 1]; c[s.n * 4 + 2] = e[i * 4 + 2]; c[s.n * 4 + 3] = e[i * 4 + 3]; s.n++; }
  end(s) { if (!s) return; for (const m of s.ms) { m.count = s.n; m.visible = s.n > 0; } if (s.n) { s.im.clearUpdateRanges(); s.im.addUpdateRange(0, s.n * 16); s.im.needsUpdate = true; s.ia.clearUpdateRanges(); s.ia.addUpdateRange(0, s.n * 4); s.ia.needsUpdate = true; } }
}

export class World {
  constructor(scene, shadows, loader) { this.scene = scene; this.shadows = shadows; this.L = loader; this.batches = []; this.by = {}; this.view = { far: 1, prop: 1 }; }

  async load(quality) {
    const L = this.L, big = quality.tex, an = quality.aniso, T = 'tex/';
    DEPTH.solid = depthMat(false); DEPTH.leaf = depthMat(true);
    U.uNoise.value = noiseTexture();
    const [city, mats, kb, kp, gr, vis, lights, ground, rooms, sg, bl, lc, la, wC, wN, gC, gN, rd, kc] = await Promise.all([
      L.json('city.json'), L.json('mats.json'), L.glb('models/kit_buildings.json'), L.glb('models/kit_props.json'), L.glb('models/ground.json'),
      L.tex(T + 'vis.jpg', { srgb: false, flip: false, mips: false }), L.tex(T + 'lights.jpg', { srgb: false, flip: false, mips: false }), L.image(T + 'ground.png'), L.tex(T + 'rooms.jpg', { srgb: false }),
      L.tex(T + 'signs.jpg', { aniso: an }), L.tex(T + 'bills.jpg', { aniso: an }), L.tex(T + 'leaves_c.jpg'), L.tex(T + 'leaves_a.jpg', { srgb: false }),
      textureArray(WALLS.map(n => T + n + '_c.jpg'), big ? 512 : 256, true, an, p => L.image(p)), textureArray(WALLS.map(n => T + n + '_n.jpg'), big ? 512 : 256, false, an, p => L.image(p)),
      textureArray(GROUND.map(n => T + n + '_c.jpg'), big ? 1024 : 512, true, an, p => L.image(p)), textureArray(GROUND.map(n => T + n + '_n.jpg'), big ? 1024 : 512, false, an, p => L.image(p)),
      textureArray([0, 1, 2, 3, 4, 5].map(k => T + `road${k}.jpg`), big ? 1024 : 512, false, Math.max(an, 4), p => L.image(p)), L.glb('models/country.json')]);
    this.city = city; this.mats = mats; U.uVis.value = vis; M.uRooms.value = rooms; M.uWC.value = wC; M.uWN.value = wN; M.uGC.value = gC; M.uGN.value = gN; M.uRoad.value = rd;
    M.uTile.value = WALLS.map(n => mats.tile[n]); M.uTileG.value = GROUND.map(n => mats.tile[n]); makeMaterials({ leaves: lc, leavesA: la, signs: sg, bills: bl });
    this.land = new Land(); this.join(); U.uLights.value = this.lamps(lights.image); this.readGround(ground); this.buildGround(gr); this.buildKit(kb, kp, kc); this.buildSolids(); this.country = new Country(this, this.land, kc);
  }

  /** Material name -> render class and per-vertex data. */
  cls(ground) {
    const table = this.mats.mats, layers = this.mats.layers, list = ground ? GROUND : WALLS;
    return (n) => {
      n = n.replace(/\.\d+$/, ''); if (n === 'glass') return { cls: 'glass' }; if (n === 'leaf' || n === 'sign' || n === 'bill') return { cls: n }; if (n in KIND) return { cls: 'glow', k: KIND[n] }; if (n === 'sea' || n === 'cable') return { cls: n }; if (n.startsWith('road')) return { cls: 'road', k: +n[4] };
      const m = table[n] || table.concrete; let l = list.indexOf(layers[m[0]]); if (l < 0) l = list.indexOf(ground ? 'concrete' : 'metal'); return { cls: ground ? 'ground' : 'wall', l, t: [m[1], m[2], m[3]], r: m[4], m: m[5], tint: m[6] };
    };
  }
  geo(parts) {
    const o = {}, c8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    const wall = { aMat: { size: 4, fill: (q, j, a, k) => { a[k] = q.c.l; a[k + 1] = c8(q.c.r / 2); a[k + 2] = c8(q.c.m); a[k + 3] = 0; } }, aTint: { size: 4, fill: (q, j, a, k) => { const ao = q.col ? q.col[j * q.cs] : 1; for (let i = 0; i < 3; i++) a[k + i] = c8(q.c.t[i] * ao * .5); a[k + 3] = q.c.tint ? 255 : 0; } } };
    const X = { wall, ground: wall, glass: { aWin: { size: 4, fill: (q, j, a, k) => { for (let i = 0; i < 4; i++) a[k + i] = q.col ? c8(q.col[j * q.cs + i]) : [40, 60, 51, 85][i]; } } }, leaf: { aLeaf: { size: 4, fill: (q, j, a, k) => { const b = j * q.cs; a[k] = c8(q.col[b]); a[k + 1] = c8(q.col[b + 2]); a[k + 2] = c8(1 - q.col[b + 1]); a[k + 3] = c8(q.col[b + 3]); } } }, glow: { aKind: { size: 1, type: Float32Array, norm: false, fill: (q, j, a, k) => { a[k] = q.c.k; } } }, cable: { aAxis: { size: 2, type: Float32Array, norm: false, fill: (q, j, a, k) => { const [X, D] = this.wire || [9, 10]; a[k] = Math.sign(q.p[j * 3]) * X; a[k + 1] = Math.round(q.p[j * 3 + 2] / D) * D; } } }, road: { aLayer: { size: 1, type: Float32Array, norm: false, fill: (q, j, a, k) => { a[k] = q.c.k; } } } };
    for (const k in parts) o[k] = mergeParts(parts[k], X[k]); return o;
  }

  buildGround(root) {
    const find = (n) => root.children.find(c => c.name === n) || root.getObjectByName(n), cg = this.cls(true);
    const add = (g, m, layers = [0, 1]) => { const me = new THREE.Mesh(g, m); me.matrixAutoUpdate = false; me.layers.disableAll(); layers.forEach(l => me.layers.enable(l)); this.scene.add(me); return me; };
    this.groundMeshes = [];
    const r = this.geo(gather(root, find('G_road'), cg)); for (const k in r) this.groundMeshes.push(add(r[k], S[k]));
    const g = this.geo(gather(root, find('G_ground'), cg)); for (const k in g) this.groundMeshes.push(add(g[k], S[k]));
    const h = gather(root, find('G_hills'), () => ({ cls: 'h' })).h; for (const q of h) for (let i = 0; i < q.p.length; i += 3) { const x = q.p[i], z = q.p[i + 2], r = Math.hypot(x, z), c = z / r, k = 1 + .62 * Math.pow(Math.max(0, c), 1.2); q.p[i] = x * (1 + .30 * Math.max(0, c)); q.p[i + 2] = z * k; }      // the hills make room for the country in the south
    this.hills = add(mergeParts(h), S.hill);
  }

  /** Tie the country's roads to the city's, and clear the waterfront where the bridges begin. */
  join() {
    const C = this.city, L = this.land, id = {}; delete C.p.bridge; this.cityNodes = C.nodes.length; for (const k in NODES) { id[k] = C.nodes.length; C.nodes.push([...NODES[k]]); } for (const e of L.edges) C.edges.push({ a: id[e.a], b: id[e.b], k: e.k, p: e.w.p }); C.extra = Object.keys(NODES).length; for (const e of L.links) C.edges.push({ a: e.a, b: id[e.b], k: e.k, p: e.p });
    for (const t in C.p) C.p[t] = C.p[t].filter(q => !(q[1] > 335 && (Math.abs(q[0] - 165) < 14 || Math.abs(q[0] + 165) < 9)));
  }
  /** Light on the ground after dark: the city's map on the left, the country's lamps and windows on the right. */
  lamps(im) {
    const c = document.createElement('canvas'), n = im.width; c.width = n * 2; c.height = n; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, n * 2, n); g.drawImage(im, 0, 0); g.save(); g.beginPath(); g.rect(n, 0, n, n); g.clip(); g.translate(n, 0); g.scale(n / 1800, n / 1980); g.translate(900, -420); g.globalCompositeOperation = 'lighter';
    const p = (x, z, r, a, col = '255,196,128') => { const q = g.createRadialGradient(x, z, 0, x, z, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(.35, `rgba(${col},${a * .62})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - r, z - r, r * 2, r * 2); }; const L = this.land;
    for (let d = 12.5; d < 520; d += 25) for (const s of [1, -1]) p(165 + s * 7, 339 + d, 13, .44); for (const t of L.things) p(t.x, t.z + 6, { hangar: 30, church: 20, store: 20, barn: 18, light: 18, tower: 16, turbine: 6, mill: 12, silo: 1 }[t.n] || 17, t.n === 'silo' ? 0 : .34); for (const q of L.p.lamp2 || []) p(q[0], q[1], 15, .42); for (const q of L.p.beacon) p(q[0], q[1], 5, .22); for (const k in NODES) p(...NODES[k], 20, .20); g.restore();
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }

  buildKit(kb, kp, kc) {
    const c = this.cls(false), W = this;
    const kit = (root) => { const o = {}; root.traverse(n => { if (/^[BP]_/.test(n.name) && !(n.name in o) && !(n.parent && /^[BP]_/.test(n.parent.name))) o[n.name] = n; }); return (name) => o[name] ? W.geo(gather(root, o[name], c)) : null; };
    const gb = kit(kb), gp = kit(kp), C = this.city;
    const add = (name, near, far, items, o) => { if (!near || !items.length) return; const b = new Batch(W, name, near, far, items, o); W.batches.push(b); W.by[name] = b; return b; };
    for (const t in C.b) add(t, gb('B_' + t), gb('B_' + t + '_far'), C.b[t].map(q => { const a = [q[0], q[1], q[2], .15]; a.seed = q[3]; return a; }), { building: true, lite: true, cast: true, shadowFar: true, castFar: true, nd: 150, fd: 1e9 });
    for (const t in C.far) add(t + '~', gb('B_' + t + '_far'), null, C.far[t].map(q => { const a = [q[0], q[1], q[2], .1]; a.seed = q[3]; return a; }), { building: true, cast: false, castFar: true, nd: 1e9, fd: 1e9 });
    const D = { lamp: [60, 420], tree1: [48, 330], tree2: [48, 330], tree3: [55, 420], tree4: [55, 420], palm: [70, 420], signal: [70, 260], lamp2: [50, 200], bush: [30, 130], yacht: [900, 900], railing: [170, 170], shelter: [160, 160], fountain: [260, 260], gazebo: [260, 260], ramp: [320, 320], bench: [85, 85], meter: [60, 60], bollard: [75, 75], hydrant: [75, 75], trash: [90, 90], mailbox: [95, 95], newsbox: [80, 80], cafe: [110, 110], cart: [140, 140], cone: [90, 90], barrel: [110, 110], barrier: [160, 160], dumpster: [120, 120], boxes: [80, 80], planter: [90, 90] };
    const lite = new Set(['lamp', 'tree1', 'tree2', 'tree3', 'tree4', 'palm', 'signal', 'shelter']), castF = new Set(['tree1', 'tree2', 'tree3', 'tree4', 'palm', 'gazebo']);
    for (const t in C.p) { const far = gp('P_' + t + '_far'), d = D[t] || [100, 100]; add('P:' + t, gp('P_' + t), far, C.p[t].map(q => [q[0], q[1], q[2], q[3], q[4]]), { prop: t, lite: lite.has(t), cast: true, castFar: castF.has(t), nd: d[0], fd: d[1], glassNoCast: true }); }
    add('P:signal', gp('P_signal'), gp('P_signal_far'), C.sig.map(q => { const a = [q[0], q[1], q[2], .15]; a.inst = [q[3], q[4], 0, 0]; return a; }), { prop: 'signal', lite: true, cast: true, nd: 70, fd: 280 });
    // ---- the country
    const gk = kit(kc), LP = this.land.p, E = { oak: ['tree3', 60, 420, 1, 1], tree4: ['tree4', 60, 420, 1, 1], elm: [0, 55, 420, 1, 1], pine: [0, 60, 420, 1, 1], palm: ['palm', 70, 420, 1, 1], bush: ['bush', 30, 140], lamp2: ['lamp2', 50, 240], gazebo: ['gazebo', 260, 260], rock: [0, 40, 260], fence: [0, 70, 300], rail: [0, 80, 420], span: [0, 700, 700], pier: [0, 900, 900], pole: [0, 90, 420], bale: [0, 90, 340], beacon: [0, 420, 420], silo: [0, 160, 1500, 1, 1], turbine: [0, 300, 2600, 1, 1] };
    for (const t in LP) { const e = E[t] || [0, 170, 1700, 1, 1], src = e[0] ? gp : gk, n = 'P_' + (e[0] || t); add('C:' + t, src(n), src(n + '_far'), LP[t].map(q => [q[0], q[1], q[2], q[3], q[4]]), { prop: 'c_' + t, land: true, lite: !!e[3], cast: true, castFar: !!e[4], nd: e[1], fd: e[2], glassNoCast: true }); }
    this.treeGeo = { pine: gk('P_pine'), oak: gp('P_tree3'), tree4: gp('P_tree4'), elm: gk('P_elm') }; const rp = gk('P_bigramp'); add('C:bigramp', rp, null, this.land.jumps.map(j => [j.x, j.z, j.a, j.y - .05, j.s]), { prop: 'c_bigramp', cast: true, nd: 420, fd: 420 });
    // shape of the frustum planes is reused every frame
    this.pl = new Float32Array(24); this.fr = new THREE.Frustum(); this.pv = new THREE.Matrix4();
  }

  // ---- ground height and surface from the painted map (half metre per pixel)
  readGround(im) {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data, n = im.width; this.gn = n; this.gh = new Uint8Array(n * n); this.gs = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) { this.gh[i] = d[i * 4]; this.gs[i] = d[i * 4 + 2] > 128 ? 3 : d[i * 4 + 1] > 128 ? 2 : d[i * 4] > 128 ? 1 : 0; } this.groundImage = c;
  }
  surface(x, z) { if (z > 336.5 && this.land.has(x, z)) return this.land.surface(x, z); const n = this.gn, i = (x / 1024 + .5) * n | 0, j = (z / 1024 + .5) * n | 0; return i < 0 || j < 0 || i >= n || j >= n ? 1 : this.gs[j * n + i]; }     // 0 road 1 pavement 2 grass 3 water
  height(x, z) {
    if (z > 336.5 && this.land.has(x, z)) { let h = this.land.height(x, z); if (z < 356 && z > 339) h = Math.max(h, .15); for (const r of this.big) { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 42) continue; const f = (dx * r.s + dz * r.c) / r.k, l = (dx * r.c - dz * r.s) / r.k; if (Math.abs(l) < 3 && Math.abs(f) < 5.5) h = Math.max(h, r.y + 2.9 * r.k * Math.pow((f + 5.5) / 11, 1.35)); } return h; }
    const n = this.gn, u = (x / 1024 + .5) * n - .5, v = (z / 1024 + .5) * n - .5, i = Math.floor(u), j = Math.floor(v); let h = 0;
    if (i >= 0 && j >= 0 && i < n - 1 && j < n - 1) { const a = u - i, b = v - j, g = this.gh, k = j * n + i; h = ((g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + n] * (1 - a) + g[k + n + 1] * a) * b) / 255 * .15; } else h = .15;
    for (const r of this.ramps) { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 30) continue; const lx = dx * r.c - dz * r.s, ly = -(dx * r.s + dz * r.c); if (Math.abs(lx) < 2.6 && Math.abs(ly) < 4.5) h = Math.max(h, .15 + 1.7 * Math.pow((ly + 4.5) / 9, 1.35)); }
    return h;
  }

  buildSolids() {
    const C = this.city, cell = this.cell = 24, H = this.hash = new Map(), key = (i, j) => i * 4096 + j; const put = (o, x0, z0, x1, z1) => { for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) { const k = key(i, j); let a = H.get(k); if (!a) H.set(k, a = []); a.push(o); } };
    for (const s of C.solid) put({ box: true, x0: s[0], z0: s[1], x1: s[2], z1: s[3], h: s[4] }, s[0], s[1], s[2], s[3]);
    this.ramps = (C.p.ramp || []).map(r => ({ x: r[0], z: r[1], c: Math.cos(r[2] * D2R), s: Math.sin(r[2] * D2R) }));
    this.big = this.land.jumps.map(j => ({ x: j.x, z: j.z, y: j.y, k: j.s, c: Math.cos(j.a * D2R), s: Math.sin(j.a * D2R) }));
    // props: radius, mass (0 = immovable), breakaway speed
    const P = { lamp: [.22, 260, 13], signal: [.24, 300, 14], lamp2: [.2, 60, 5], tree1: [.30, 0], tree2: [.30, 0], tree3: [.42, 0], tree4: [.36, 0], palm: [.32, 0], hydrant: [.24, 60, 4], trash: [.36, 25, 1], bench: [.75, 60, 2], mailbox: [.34, 60, 2.5], newsbox: [.7, 45, 1.5], meter: [.12, 18, 1.5], bollard: [.14, 90, 7], cone: [.22, 3, .2], barrel: [.34, 12, .4], barrier: [1.1, 900, 6], dumpster: [1.0, 420, 4], shelter: [1.7, 0], cafe: [.8, 22, .5], cart: [.95, 160, 2.5], boxes: [.75, 8, .2], planter: [.8, 0], fountain: [6.1, 0], gazebo: [4.3, 0],
      c_oak: [.42, 0], c_tree4: [.36, 0], c_elm: [.30, 0], c_pine: [.30, 0], c_palm: [.32, 0], c_rock: [.72, 0], c_fence: [.9, 26, 2], c_pole: [.2, 170, 9], c_bale: [.85, 190, 2.5], c_lamp2: [.2, 60, 5], c_beacon: [.14, 3, .4], c_gazebo: [4.3, 0], c_silo: [2.8, 0], c_turbine: [2.2, 0], c_mill: [4., 0], c_light: [5.0, 0] };
    this.sorted = [];
    for (const b of this.batches) { const p = b.o.prop && P[b.o.prop]; if (!p) continue; b.items.forEach((it, i) => { const r = p[0] * (it[4] ?? 1), o = { x: it[0], z: it[1], y: b.o.land ? it[3] : 0, r, m: p[1], v: p[2] || 0, b, i, t: b.o.prop }; put(o, o.x - r, o.z - r, o.x + r, o.z + r); }); }
    // walls along the water and the world edge
    const sh = C.shore; for (const [a, b] of [[-600, -171.2], [-158.8, 152.8], [177.2, 600]]) put({ box: true, x0: a, z0: sh - .3, x1: b, z1: sh + 6, h: 2, soft: true }, a, sh - .3, b, sh + 6); this.landSolids(put);
    const pond = C.pond; this.pond = pond; let px = 0, pz = 0; for (const q of pond) { px += q[0] / pond.length; pz += q[1] / pond.length; } put({ x: px, z: pz, r: 19, m: 0, t: 'pond' }, px - 19, pz - 19, px + 19, pz + 19);
    for (const [a, b, c, d] of [[-660, -600, -455, 400], [455, -600, 660, 400], [-660, -470, 660, -420]]) put({ box: true, x0: a, z0: b, x1: c, z1: d, h: 9 }, a, b, c, d);
  }
  /** Houses, bridge rails and guard rails of the country. */
  landSolids(put) {
    const L = this.land, box = (x0, z0, x1, z1, y, h) => put({ box: true, x0, z0, x1, z1, y0: y, h: y + h }, x0, z0, x1, z1), D = { barn: [6.6, 9.1, 0, 0], farm: [4.7, 3.7, 4.3, 0], house1: [4.7, 3.7, 4.3, 0], house2: [4.7, 3.7, 0, 0], house3: [4.7, 3.7, 4.3, 0], church: [4.6, 9.2, 0, .6], store: [5.6, 4.7, 0, 0], cabin: [3.7, 2.8, 1, 0], hut: [1.9, 1.9, 0, 0], tower: [2.1, 2.1, 0, 0] };
    for (const t of L.things) { const d = D[t.n]; if (d) { const q = ((Math.round(t.a / 90) % 4) + 4) % 4; let [w, l, e] = d, x0 = -w, x1 = w + e, z0 = -l, z1 = l; for (let k = 0; k < q; k++) [x0, x1, z0, z1] = [z0, z1, -x1, -x0]; box(t.x + x0, t.z + z0, t.x + x1, t.z + z1, t.y, 6); } if (t.n === 'hangar') { const f = Math.cos(t.a * D2R); for (const s of [-1, 1]) box(t.x + s * 10.6 - .5, t.z - 12, t.x + s * 10.6 + .5, t.z + 12, t.y, 7); box(t.x - 11, t.z - 12 * f - .6, t.x + 11, t.z - 12 * f + .6, t.y, 8); } }
    for (const s of [-1, 1]) { const a = 165 + s * 12.2 - .6; box(a, 356, a + 1.2, 860, 0, 60); } for (const [x, z, nx, nz] of L.rails) for (const k of [-1.5, -.5, .5, 1.5]) { const X = x - nz * k, Z = z + nx * k, o = { x: X, z: Z, y: L.height(X, Z), r: .2, m: 0, t: 'rail', rail: true }; put(o, X - .2, Z - .2, X + .2, Z + .2); }
  }
  near(x, z, r, fn) { const c = this.cell; for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) { const a = this.hash.get(i * 4096 + j); if (a) for (const o of a) fn(o); } }

  // ---- choose what to draw
  cull(cam, q) {
    this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pv); const P = this.fr.planes, cx = cam.position.x, cz = cam.position.z, k = q.lod, kp = q.props;
    for (const b of this.batches) {
      const n = b.begin('near'), f = b.begin('far'), nd = b.o.nd * k, fd = Math.min(b.o.fd * (b.o.prop ? kp : 1), 2000), r = b.rad;
      for (let i = 0; i < b.n; i++) {
        if (b.gone[i]) continue; const x = b.cx[i], z = b.cz[i], dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz; if (d2 > (fd + r) * (fd + r)) continue; const y = b.cy[i]; let ok = true;
        for (let p = 0; p < 5; p++) { const q = P[p]; if (q.normal.x * x + q.normal.y * y + q.normal.z * z + q.constant < -r) { ok = false; break; } } if (!ok) continue;
        const lim = b.o.building ? nd + r * .5 : nd; if (f && d2 > lim * lim) b.push(f, i); else b.push(n, i);
      }
      b.end(n); b.end(f);
    }
  }
  cullLite(x, z, rad) { for (const b of this.batches) { const s = b.begin('lite'); if (!s) continue; const R = b.o.prop ? Math.min(rad, 90) : rad; for (let i = 0; i < b.n; i++) { if (b.gone[i]) continue; const dx = b.cx[i] - x, dz = b.cz[i] - z, r = R + b.rad; if (dx * dx + dz * dz < r * r) b.push(s, i); } b.end(s); } }
  cullShadow(sh, dir, q) {
    // anything whose shadow can fall inside the sharp shadow window
    const f = sh.focus, R = sh.right, Uu = sh.up, h = sh.half, a = f.dot(R), c = f.dot(Uu);
    for (const b of this.batches) { const s = b.begin('shN'); if (!s) continue; const lim = b.o.building ? 1e9 : (b.o.castFar ? 90 : 48); for (let i = 0; i < b.n; i++) { if (b.gone[i]) continue; const x = b.cx[i], y = b.cy[i], z = b.cz[i], r = b.rad + h; if (Math.abs(x * R.x + y * R.y + z * R.z - a) > r || Math.abs(x * Uu.x + y * Uu.y + z * Uu.z - c) > r) continue; const dx = x - f.x, dz = z - f.z; if (dx * dx + dz * dz > lim * lim * 4 || dx * dir.x + dz * dir.z < -h * 1.6 - b.rad) continue; b.push(s, i); } b.end(s); }
  }
  farShadowSet() { for (const b of this.batches) { const s = b.begin('shF'); if (!s) continue; for (let i = 0; i < b.n; i++) b.push(s, i); b.end(s); } }
}
