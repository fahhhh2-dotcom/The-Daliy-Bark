// Draws the country across the bay: ground, roads, bridges, meadows full of grass, and forests as far as you can see.
import * as THREE from 'three';
import { U, LAYER, lit, inject } from './gfx.js?v=1798400105';
import { S, M } from './materials.js?v=1798400105';
import { gather, DEPTH } from './world.js?v=1798400105';
import { X0, Z0, STEP, NX, NZ, SEA, NODES, STRIP } from './land.js?v=1798400105';
const V3 = THREE.Vector3, { sin, cos, min, max, floor, ceil, hypot, PI, round } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, VH = '#include <common>', VB = '#include <begin_vertex>';
const mesh = (scene, g, m, layers = [0], o = {}) => { const e = new THREE.Mesh(g, m); e.layers.disableAll(); layers.forEach(l => e.layers.enable(l)); e.matrixAutoUpdate = false; Object.assign(e, o); scene.add(e); return e; };

export class Country {
  constructor(world, land, root) {
    this.w = world; this.l = land; this.sc = world.scene; this.textures(); this.ground(); this.roads(); this.bridge(root); this.grass();
  }
  /** Weights for the ground picture, and the heights for the grass. */
  textures() {
    const L = this.l, t = (d, n, m) => { const x = new THREE.DataTexture(d, n, m); x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.generateMipmaps = true; x.needsUpdate = true; return x; }; const h = new THREE.DataTexture(L.H, NX, NZ, THREE.RedFormat, THREE.FloatType); h.needsUpdate = true; const c = new THREE.CanvasTexture(this.w.groundImage); c.flipY = false; c.generateMipmaps = false; c.minFilter = c.magFilter = THREE.NearestFilter;
    this.u = { uL1: { value: t(L.m1, L.mn, L.mm) }, uL2: { value: t(L.m2, L.mn, L.mm) }, uLH: { value: h }, uCG: { value: c }, uGCam: { value: new V3() }, uGR: { value: 40 }, uCar: { value: new THREE.Vector4(0, -99, 0, 0) }, uGC: M.uGC, uGN: M.uGN };
  }

  // ---------------------------------------------------------------- ground: tiles of 128 metres, coarser with distance
  ground() {
    const L = this.l, Q = 32, n = Q + 1, S4 = 4, H = L.H, NC = ceil((NX - 1) / 2 / Q), MC = ceil((NZ - 1) / 2 / Q), at = (i, j) => { i = clamp(i, 0, NX - 1); j = clamp(j, 0, NZ - 1); return H[j * NX + i]; };
    // one index list for all tiles: three levels of detail, each with a skirt that hides the cracks
    const ix = [], range = []; const V = (i, j) => j * n + i, SK = n * n, sk = (e, k) => SK + e * n + k; for (const st of [1, 2, 4]) { const a = ix.length; for (let j = 0; j < Q; j += st) for (let i = 0; i < Q; i += st) { const p = V(i, j), q = V(i + st, j), r = V(i, j + st), s = V(i + st, j + st); ix.push(p, r, q, q, r, s); } for (let k = 0; k < Q; k += st) { const m = k + st; ix.push(V(k, 0), V(m, 0), sk(0, k), V(m, 0), sk(0, m), sk(0, k)); ix.push(V(k, Q), sk(1, k), V(m, Q), V(m, Q), sk(1, k), sk(1, m)); ix.push(V(0, k), sk(2, k), V(0, m), V(0, m), sk(2, k), sk(2, m)); ix.push(V(Q, k), V(Q, m), sk(3, k), V(Q, m), sk(3, m), sk(3, k)); } range.push([a, ix.length - a]); } const index = new THREE.BufferAttribute(new Uint16Array(ix), 1);
    this.mat = this.soil(); this.tiles = []; const far = []; let fv = 0;
    for (let b = 0; b < MC; b++) for (let a = 0; a < NC; a++) {
      const P = new Float32Array((n * n + 4 * n) * 3), N = new Int8Array((n * n + 4 * n) * 3); let hi = -99, lo = 99; const put = (o, i, j, dy) => { const gi = min(NX - 1, (a * Q + i) * 2), gj = min(NZ - 1, (b * Q + j) * 2), y = at(gi, gj), dx = (at(gi - 2, gj) - at(gi + 2, gj)) / 8, dz = (at(gi, gj - 2) - at(gi, gj + 2)) / 8, l = 1 / hypot(dx, 1, dz); P[o * 3] = X0 + gi * STEP; P[o * 3 + 1] = y - dy; P[o * 3 + 2] = Z0 + gj * STEP; N[o * 3] = dx * l * 127; N[o * 3 + 1] = l * 127; N[o * 3 + 2] = dz * l * 127; hi = max(hi, y); lo = min(lo, y); };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(j * n + i, i, j, 0); if (hi < SEA - 1.2) continue; for (let k = 0; k < n; k++) { put(sk(0, k), k, 0, 4); put(sk(1, k), k, Q, 4); put(sk(2, k), 0, k, 4); put(sk(3, k), Q, k, 4); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setIndex(index); g.setDrawRange(...range[0]); const cx = X0 + (a + .5) * Q * S4, cz = Z0 + (b + .5) * Q * S4; g.boundingSphere = new THREE.Sphere(new V3(cx, (hi + lo) / 2, cz), hypot(Q * S4 * .71, (hi - lo) / 2 + 4)); const m = mesh(this.sc, g, this.mat, [0, 1]); this.tiles.push({ m, g, cx, cz, r: range, l: 0 });
      const gs = new THREE.BufferGeometry(); gs.setAttribute('position', g.attributes.position); gs.setIndex(index); gs.setDrawRange(...range[2]); gs.boundingSphere = g.boundingSphere; mesh(this.w.shadows.far, gs, DEPTH.solid, [0]);
    }
  }
  soil() {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }), u = this.u;
    return lit(m, 'soil', (s) => {
      Object.assign(s.uniforms, u); let f = s.fragmentShader;
      f = inject(f, VH, 'uniform sampler2DArray uGC, uGN; uniform sampler2D uL1, uL2; vec3 gW = vec3( 0., 1., 0. ); vec2 gB = vec2( 0. ); float gWood = 0.;');
      f = f.replace('#include <map_fragment>', /* glsl */`
        vec2 q = vWPos.xz, lu = ( q - vec2( ${X0.toFixed(1)}, ${Z0.toFixed(1)} ) + 2. ) / vec2( ${(this.l.mn * 4).toFixed(1)}, ${(this.l.mm * 4).toFixed(1)} ); vec4 k1 = texture2D( uL1, lu ), k2 = texture2D( uL2, lu ); gW = inverseTransformDirection( normalize( vNormal ), viewMatrix ); float dist = length( vViewPosition );
        float n1 = texture2D( uNoise, q * .0037 ).r, n2 = texture2D( uNoise, q * .019 + .3 ).g, n3 = texture2D( uNoise, q * .13 + .1 ).b, slope = 1. - gW.y, near = smoothstep( 260., 30., dist );
        vec3 ga = texture( uGC, vec3( q / 3.3, 2. ), uLod ).rgb, gb = texture( uGC, vec3( q.yx / 17.1 + .4, 2. ) ).rgb; vec3 grass = mix( gb, ga * ( .55 + gb.g * 3.2 ), .35 + .45 * near ) * 1.5;
        grass *= mix( vec3( .74, .92, .52 ), vec3( 1.42, 1.16, .60 ), smoothstep( .30, .72, n1 * .65 + n2 * .35 ) ) * ( .82 + .36 * n3 ); grass = mix( grass, grass * vec3( 1.25, 1.02, .70 ), smoothstep( .55, .8, n2 ) * .6 );
        vec3 dirt = texture( uGC, vec3( q / 4.1, 3. ), uLod ).rgb * vec3( .86, .62, .42 ) * ( .8 + .5 * n3 ), floorC = mix( dirt * .55, grass * vec3( .46, .44, .38 ), .35 + .5 * n2 );
        float wood = smoothstep( .10, .55, k1.g ); gWood = wood; vec3 c = mix( grass, floorC, wood );
        float r2 = k2.r + k2.g + k2.b + k2.a, row = sin( q.x * 7.0 ) * .5 + .5, row2 = sin( q.y * 5.2 ) * .5 + .5, rf = smoothstep( 90., 25., dist );
        vec3 wheat = vec3( .47, .31, .095 ) * ( .72 + .55 * n3 ) * mix( .92, .70 + .5 * row, rf ), crop = mix( dirt * .7, vec3( .075, .155, .032 ) * ( .8 + .6 * n3 ), mix( .62, smoothstep( .35, .65, row2 ), rf ) ), plough = dirt * vec3( .52, .46, .43 ) * mix( .9, .55 + .7 * row, rf ), hay = vec3( .33, .30, .105 ) * ( .75 + .5 * n3 );
        float e = smoothstep( .30, .70, r2 + ( n3 - .5 ) * .25 ); c = mix( c, ( wheat * k2.r + crop * k2.g + plough * k2.b + hay * k2.a ) / max( r2, .001 ), e ); gB.x = ( k2.r + k2.b ) * e * rf * cos( q.x * 7. ) * ( .35 + .5 * k2.b );
        // bare rock on steep ground, sand by the water, gravel beside roads, wheel ruts on the tracks
        vec3 an = abs( gW ); vec2 rq = an.x > an.z ? vWPos.zy : vWPos.xy; vec3 rk = texture( uGC, vec3( rq / 6.3, 4. ), uLod ).rgb * vec3( .60, .57, .53 ) * ( .55 + .75 * texture2D( uNoise, vec2( rq.x * .02, vWPos.y * .10 ) ).g ); float rock = smoothstep( .20, .34, slope + ( n3 - .5 ) * .16 + ( n2 - .5 ) * .10 ); c = mix( c, rk, rock );
        vec3 sand = texture( uGC, vec3( q / 5.7, 5. ), uLod ).rgb * vec3( 1.06, .86, .58 ) * ( .86 + .28 * n3 ); c = mix( c, sand, smoothstep( .25, .7, k1.b + ( n3 - .5 ) * .5 ) ); c = mix( c, sand * .30, smoothstep( -1.3, -2.1, vWPos.y ) );
        vec3 gravel = texture( uGC, vec3( q / 2.2, 1. ), uLod ).rgb * vec3( .66, .60, .50 ); c = mix( c, gravel, smoothstep( .35, .75, k1.a + ( n3 - .5 ) * .5 ) * .85 ); c = mix( c, dirt * ( .9 + .5 * n3 ), smoothstep( .15, .5, k1.r ) );
        c = mix( c, c * vec3( .62, .58, .55 ), uWet * .55 ); diffuseColor.rgb = c;`);
      f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .96, .55, uWet * ( 1. - .5 * gWood ) );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.;');
      f = f.replace('#include <normal_fragment_maps>', '{ vec2 nm = ( texture( uGN, vec3( q / 3.3, 2. ) ).xy * 2. - 1. ) * .85 * smoothstep( 90., 8., dist ) + ( vec2( texture2D( uNoise, q * .05 ).r, texture2D( uNoise, q * .05 + .5 ).r ) - .5 ) * .5 * near + gB; vec3 rn = ( vec3( texture2D( uNoise, vWPos.zy * .07 ).r, 0., texture2D( uNoise, vWPos.xy * .07 ).r ) - vec3( .5, 0., .5 ) ) * rock * 1.3; normal = normalize( ( viewMatrix * vec4( normalize( gW + vec3( nm.x, 0., nm.y ) + rn ), 0. ) ).xyz ); }');
      s.fragmentShader = '#define EXTRA_AO ( 1. - .52 * gWood )\n' + f;
    });
  }

  // ---------------------------------------------------------------- roads
  ribbon(o, P, Y, w, layer, tile, up = .02, s0 = 0) {
    let s = s0; for (let i = 0; i < P.length; i++) { const a = P[max(0, i - 1)], b = P[min(P.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, g = (Y[min(P.length - 1, i + 1)] - Y[max(0, i - 1)]) / l, k = 1 / hypot(1, g); if (i) s += hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); const v = o.p.length / 3; for (const e of [1, -1]) { o.p.push(P[i][0] + nx * w / 2 * e, Y[i] + up, P[i][1] + nz * w / 2 * e); o.n.push(-(b[0] - a[0]) / l * g * k, k, -(b[1] - a[1]) / l * g * k); o.uv.push(e > 0 ? 0 : 1, s / tile); o.la.push(layer); } if (i) o.ix.push(v - 2, v - 1, v, v, v - 1, v + 1); }
    return s;
  }
  roads() {
    const L = this.l, o = { p: [], n: [], uv: [], la: [], ix: [] }; for (const e of L.edges) this.ribbon(o, e.w.p, e.w.y, e.w.hw * 2 + .5, 5, 10); this.ribbon(o, L.owl.p, L.owl.y, 18, 3, 18.5, .012); this.ribbon(o, L.low.p, L.low.y, 8.9, 5, 10, .012);
    const S0 = STRIP, x = []; for (let i = 0; i <= 60; i++) x.push([S0.x0 - S0.w + (S0.x1 - S0.x0 + 2 * S0.w) * i / 60, S0.z]); const y = x.map(() => 6.5); this.ribbon(o, x, y, S0.w * 2 + 1, 2, 34, .03); this.ribbon(o, x.slice(2, -2), y.slice(2, -2), 9, 5, 26, .05);
    // junctions: a round patch of plain asphalt
    for (const k in NODES) { const [cx, cz] = NODES[k], y = L.nodeY[k] + .045, R = k === 'A' ? 13.5 : k === 'B' ? 10 : 8.8, v = o.p.length / 3, n = 28; o.p.push(cx, y, cz); o.n.push(0, 1, 0); o.uv.push(.5, .5); o.la.push(2); for (let i = 0; i < n; i++) { const a = i / n * 2 * PI; o.p.push(cx + cos(a) * R, y - .03, cz + sin(a) * R); o.n.push(0, 1, 0); o.uv.push(.5 + cos(a) * .5, .5 + sin(a) * .5); o.la.push(2); o.ix.push(v, v + 1 + (i + 1) % n, v + 1 + i); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(o.n), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.uv), 2)); g.setAttribute('aLayer', new THREE.BufferAttribute(new Float32Array(o.la), 1)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(o.ix), 1)); g.computeBoundingSphere(); this.road = mesh(this.sc, g, S.road, [0, 1]);
  }

  // ---------------------------------------------------------------- the Night Owl bridge
  bridge(root) {
    const w = this.w; w.wire = [12.4, 8]; const b = w.geo(gather(root, root.getObjectByName('G_owlbridge'), w.cls(false))); w.wire = null; const t = new THREE.Matrix4().makeTranslation(165, 0, 339); this.br = []; this.brs = []; for (const k in b) { this.br.push(mesh(this.sc, b[k], S[k], k === 'cable' ? [0] : [0, 1])); this.br.at(-1).matrix.copy(t); if (k === 'glow' || k === 'cable') continue; const a = mesh(w.shadows.near, b[k], DEPTH.solid); a.matrix.copy(t); this.brs.push(a); mesh(w.shadows.far, b[k], DEPTH.solid).matrix.copy(t); }
    for (const e of [...this.br, ...this.brs]) e.matrixWorld.copy(t);
    // wind turbines and the old mill turn in the wind
    const spin = (n, m) => { const q = root.getObjectByName(n); if (!q) return []; const g = w.geo(gather(root, q, w.cls(false))); return m.map(([x, y, z, a, sp]) => { const G = new THREE.Group(); G.position.set(x, y, z); G.rotation.order = 'YXZ'; G.rotation.y = a; const H = new THREE.Group(); G.add(H); for (const k in g) { const e = new THREE.Mesh(g[k], S[k]); H.add(e); const d = new THREE.Mesh(g[k], DEPTH.solid); d.userData.of = H; } this.sc.add(G); return { H, sp, g }; }); };
    const T = this.l.p.turbine || [], MI = this.l.p.mill || []; this.turn = [...spin('P_rotor', T.map(t => { const a = t[2] * PI / 180; return [t[0] + sin(a) * 3.6, t[3] + 56.8, t[1] + cos(a) * 3.6, a, 1.1]; })), ...spin('P_sails', MI.map(t => { const a = t[2] * PI / 180; return [t[0] + sin(a) * 3.7, t[3] + 12.5, t[1] + cos(a) * 3.7, a, .55]; }))]; this.turn.forEach((t, i) => { t.H.rotation.z = i * 1.3; });
    // lighthouse beam
    const li = (this.l.p.light || [])[0]; if (li) { const g = new THREE.CylinderGeometry(.5, 11, 170, 24, 1, true); g.translate(0, -85, 0); g.rotateX(-PI / 2); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { n: U.uNight }, vertexShader: 'varying float d; varying vec3 v; varying vec3 q; void main(){ d = - position.z / 170.; vec4 p = modelViewMatrix * vec4( position, 1. ); v = p.xyz; q = normalMatrix * normal; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float d; varying vec3 v; varying vec3 q; uniform float n; void main(){ float e = abs( dot( normalize( q ), normalize( v ) ) ); gl_FragColor = vec4( vec3( 1., .93, .78 ) * n * .55 * pow( e, 1.6 ) * pow( 1. - abs( d ), 1.7 ), 1. ); }' }); this.beam = new THREE.Group(); for (const k of [0, PI]) { const e = new THREE.Mesh(g, m); e.rotation.y = k; e.renderOrder = 6; this.beam.add(e); } this.beam.position.set(li[0], li[3] + 27.1, li[1]); this.sc.add(this.beam); }
  }

  // ---------------------------------------------------------------- grass that grows wherever you are
  grass() {
    const V = [], I = [], B = 5; let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < B; k++) { const a = r() * 6.28, x = (r() - .5) * .34, z = (r() - .5) * .34, h = .62 + r() * .5, l = .10 + r() * .20, b = r() * 6.28, v = V.length / 4; for (const [t, w] of [[0, 1], [.5, .72], [1, 0]]) for (const e of t < 1 ? [-1, 1] : [0]) V.push(x + cos(a) * e * .017 * w + cos(b) * l * t * t, h * t, z + sin(a) * e * .017 * w + sin(b) * l * t * t, a); I.push(v, v + 1, v + 2, v + 2, v + 1, v + 3, v + 2, v + 3, v + 4); }
    const N = 60000, A = new Float32Array(N * 4); for (let i = 0; i < N; i++) { A[i * 4] = r(); A[i * 4 + 1] = r(); A[i * 4 + 2] = r() * 6.283; A[i * 4 + 3] = r(); }
    const g = this.gg = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(V), 4), 3, 0)); g.setAttribute('aA', new THREE.InterleavedBufferAttribute(g.attributes.position.data, 1, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(V.length / 4 * 3).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(I); g.setAttribute('aG', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new V3(), 1e9);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, side: THREE.DoubleSide }), u = this.u;
    lit(m, 'blades', (s) => {
      Object.assign(s.uniforms, u); let v = s.vertexShader;
      v = inject(v, VH, `attribute vec4 aG; attribute float aA; uniform sampler2D uL1, uL2, uLH, uCG, uNoise; uniform vec3 uGCam; uniform float uGR, uTime; uniform vec4 uCar; varying vec3 vGC; varying float vGT;
        float lh( vec2 w ) { vec2 q = clamp( ( w - vec2( ${X0.toFixed(1)}, ${Z0.toFixed(1)} ) ) / ${STEP.toFixed(1)}, vec2( 0. ), vec2( ${(NX - 2).toFixed(1)}, ${(NZ - 2).toFixed(1)} ) ); ivec2 i = ivec2( q ); vec2 f = fract( q ); return mix( mix( texelFetch( uLH, i, 0 ).r, texelFetch( uLH, i + ivec2( 1, 0 ), 0 ).r, f.x ), mix( texelFetch( uLH, i + ivec2( 0, 1 ), 0 ).r, texelFetch( uLH, i + ivec2( 1, 1 ), 0 ).r, f.x ), f.y ); }`);
      v = v.replace('#include <beginnormal_vertex>', `vec2 gw = ( floor( ( uGCam.xz - aG.xy * uGR * 2. ) / ( uGR * 2. ) + .5 ) + aG.xy ) * uGR * 2.; float gd = distance( gw, uGCam.xz ), on = 1., tall = 1., gy = .15; vec3 gc = vec3( .105, .175, .038 ); float gn = textureLod( uNoise, gw * .0037, 0. ).r * .65 + textureLod( uNoise, gw * .019 + .3, 0. ).g * .35, gm = textureLod( uNoise, gw * .06, 0. ).r;
        if ( gw.y < 520. ) { vec4 c = textureLod( uCG, gw / 1024. + .5, 0. ); on = step( .5, c.g ) * step( abs( gw.x ), 510. ) * step( - 510., gw.y ); tall = .62; }
        else { vec2 lu = ( gw - vec2( ${X0.toFixed(1)}, ${Z0.toFixed(1)} ) + 2. ) / vec2( ${(this.l.mn * 4).toFixed(1)}, ${(this.l.mm * 4).toFixed(1)} ); vec4 k1 = textureLod( uL1, lu, 0. ), k2 = textureLod( uL2, lu, 0. ); gy = lh( gw ); on = step( gw.y, ${(Z0 + (NZ - 1) * STEP).toFixed(1)} ) * step( ${Z0.toFixed(1)}, gw.y ) * step( -.6, gy ) * step( k1.a, .55 + .3 * ( aG.w - .5 ) ) * step( k1.r, .10 ) * step( k1.b, .35 + .3 * aG.w );
          tall = mix( .75 + .9 * gm, .55, step( .25, k1.g ) ); on *= mix( 1., step( aG.w, .45 ), smoothstep( .15, .5, k1.g ) ); if ( k2.r > .5 ) { tall = 2.1; gc = vec3( .50, .33, .10 ); } else if ( k2.g > .5 ) { gw.y = floor( gw.y / 1.21 + .5 ) * 1.21 + ( aG.w - .5 ) * .22; tall = 1.25; gc = vec3( .07, .17, .03 ); } else if ( k2.b > .4 ) on = 0.; else if ( k2.a > .5 ) { tall = .5; gc = vec3( .36, .32, .11 ); }
          vec2 e = vec2( 3., 0. ); float sl = length( vec2( lh( gw + e ) - lh( gw - e ), lh( gw + e.yx ) - lh( gw - e.yx ) ) ) / 6.; on *= step( sl, .62 ); }
        gc *= mix( vec3( .80, .95, .70 ), vec3( 1.55, 1.18, .80 ), smoothstep( .30, .72, gn ) ) * ( .82 + .4 * aG.w );
        vec3 objectNormal = normalize( vec3( cos( aA + aG.z ) * .45, 1., sin( aA + aG.z ) * .45 ) );`);
      v = v.replace(VB, `float cs = cos( aG.z ), sn = sin( aG.z ), fade = smoothstep( uGR, uGR * .72, gd ) * on, sz = ( .30 + .26 * aG.w ) * tall * fade; vec3 transformed = vec3( position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs ) * vec3( min( 1., .5 + sz ), 1., min( 1., .5 + sz ) );
        transformed.xz *= 1. + smoothstep( 14., uGR, gd ) * 1.4; float tp = position.y; float wd = sin( uTime * 1.7 + gw.x * .23 + gw.y * .17 ) * .5 + sin( uTime * 3.9 + gw.x * .9 - gw.y * .7 ) * .22 + .35; transformed.y *= sz; transformed.xz += vec2( .8, .45 ) * wd * tp * tp * sz * .42;
        vec2 cd = gw + transformed.xz - uCar.xz; float cl = length( cd ), push = smoothstep( 2.1, .7, cl ) * step( abs( uCar.y - gy ), 1.4 ); transformed.y *= 1. - .82 * push; transformed.xz += cd / max( cl, .05 ) * push * .35 * tp; transformed += vec3( gw.x, gy - .04, gw.y ); if ( fade < .02 ) transformed = vec3( gw.x, - 50., gw.y ); vGC = gc; vGT = tp;`);
      s.vertexShader = v; let f = s.fragmentShader; f = inject(f, VH, 'varying vec3 vGC; varying float vGT;'); f = f.replace('#include <map_fragment>', 'diffuseColor.rgb = vGC * mix( .34, 1.28, vGT ) * ( 1. - .3 * uWet );'); f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal ); nonPerturbedNormal = normal;');
      f = f.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{ vec3 L = directionalLights[ 0 ].direction; float th = pow( max( dot( - geometryViewDir, L ), 0. ), 4. ); reflectedLight.directDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * vec3( 1.1, 1., .5 ) * RECIPROCAL_PI * ( th * 1.1 + .12 ) * vGT * sunShadow( vWPos, uSunDir ); }'); s.fragmentShader = '#define EXTRA_AO mix( .45, 1., vGT )\n' + f;
    });
    this.blades = mesh(this.sc, g, m, [0]); this.blades.frustumCulled = false;
  }

  // ---------------------------------------------------------------- woods in the distance: each kind of tree is photographed once, then drawn as a card that turns to you
  forest(r) {
    const T = this.w.treeGeo, names = Object.keys(T), n = 256, rt = new THREE.WebGLRenderTarget(n * names.length, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }), sc = new THREE.Scene(), size = []; rt.texture.anisotropy = 4;
    const leaf = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { c: { value: S.leaf.map }, a: M.uLeafA }, vertexShader: 'attribute vec4 aLeaf; varying vec2 u; varying float s; void main(){ u = uv; s = aLeaf.w; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 u; varying float s; uniform sampler2D c, a; void main(){ if ( texture2D( a, u ).r < .42 ) discard; gl_FragColor = vec4( sqrt( texture2D( c, u ).rgb * mix( .42, 1.08, s ) ), 1. ); }' }), wood = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'void main(){ gl_FragColor = vec4( .27, .23, .19, 1. ); }' });
    const old = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearColor(0x4a5a30, 0); r.clear(); r.autoClear = false;
    names.forEach((k, i) => { const g = T[k], b = g.leaf.boundingBox.clone(); if (g.wall) b.union(g.wall.boundingBox); const w = 2.06 * max(-b.min.x, b.max.x, -b.min.z, b.max.z), h = b.max.y + .1; size.push(new THREE.Vector2(w, h)); const c = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, .1, 100); c.position.set(0, 0, 40); c.updateMatrixWorld(); const o = [new THREE.Mesh(g.leaf, leaf)]; if (g.wall) o.push(new THREE.Mesh(g.wall, wood)); o.forEach(m => { m.frustumCulled = false; sc.add(m); }); rt.viewport.set(i * n, 0, n, n); r.setRenderTarget(rt); r.render(sc, c); o.forEach(m => sc.remove(m)); }); rt.viewport.set(0, 0, n * names.length, n); r.setRenderTarget(null); r.setClearColor(cc, ca); r.autoClear = ac; r.setRenderTarget(old);
    const A = [], K = []; names.forEach((k, i) => { for (const q of this.l.p[k] || []) { A.push(q[0], q[3], q[1], q[4]); K.push(i, (q[0] * 7.3 + q[1] * 3.1) % 1); } }); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(12).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(K), 2)); g.instanceCount = A.length / 4; g.boundingSphere = new THREE.Sphere(new V3(0, 0, 1560), 1400);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, side: THREE.DoubleSide, alphaTest: .4 }); this.lim = { value: 400 };
    lit(m, 'cards', (s) => {
      s.uniforms.uTr = { value: rt.texture }; s.uniforms.uSz = { value: size }; s.uniforms.uLim = this.lim; let v = s.vertexShader;
      v = inject(v, VH, `attribute vec4 aT; attribute vec2 aK; uniform vec2 uSz[${names.length}]; uniform float uLim; varying vec2 vTU; varying vec3 vTC;`); v = v.replace('#include <beginnormal_vertex>', 'vec3 td = cameraPosition - aT.xyz; float tl = length( td.xz ); vec3 tn = vec3( td.x, 0., td.z ) / max( tl, .1 ), tr = vec3( tn.z, 0., - tn.x ); vec3 objectNormal = normalize( tn * .55 + tr * position.x * 1.5 + vec3( 0., .35 + position.y * .6, 0. ) );');
      v = v.replace(VB, `int ti = int( aK.x + .5 ); vec2 ts = uSz[ ti ] * aT.w * step( uLim, tl ); vec3 transformed = aT.xyz + tr * position.x * ts.x * ( fract( aK.y * 3.7 ) > .5 ? 1. : -1. ) + vec3( 0., position.y * ts.y, 0. ); if ( tl < uLim ) transformed.y -= 300.; vTU = vec2( ( aK.x + .004 + uv.x * .992 ) / ${names.length.toFixed(1)}, uv.y ); float hu = fract( aK.y * 9.7 ); vTC = vec3( .86 + .34 * hu, .90 + .20 * fract( hu * 3.3 ), .8 + .3 * fract( hu * 7.1 ) );`); s.vertexShader = v;
      let f = inject(s.fragmentShader, VH, 'uniform sampler2D uTr; varying vec2 vTU; varying vec3 vTC; float gSh = 1.;'); f = f.replace('#include <map_fragment>', 'vec4 tx = texture2D( uTr, vTU ); vec2 lf = fwidth( vTU ) * vec2( 1024., 256. ); diffuseColor.a = tx.a * ( 1. + max( 0., log2( max( lf.x, lf.y ) ) ) * .25 ); diffuseColor.rgb = tx.rgb * tx.rgb / max( tx.a * tx.a, .05 ) * vTC; gSh = smoothstep( 0., .5, vTU.y );'); f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal ); nonPerturbedNormal = normal;'); s.fragmentShader = '#define EXTRA_AO mix( .45, 1., gSh )\n' + f;
    });
    this.cards = mesh(this.sc, g, m, [0, 1]); this.cards.frustumCulled = true;
  }

  /** Every frame: levels of detail, turning things, and the patch of grass that moves with the camera. */
  update(cam, q, P, dt) {
    const x = cam.position.x, z = cam.position.z, k = q.lod, here = z > 180, B = { low: 0, medium: 15000, high: 34000, ultra: 60000 }[q.label.toLowerCase()] ?? 0; for (const t of this.tiles) { const d = hypot(t.cx - x, t.cz - z) - 90, l = d < 190 * k ? 0 : d < 520 * k ? 1 : 2; if (l !== t.l) { t.l = l; t.g.setDrawRange(...t.r[l]); } }
    this.u.uGR.value = q.label === 'Ultra' ? 58 : q.label === 'High' ? 46 : 32; this.gg.instanceCount = B; this.blades.visible = B > 0; const f = new V3(); cam.getWorldDirection(f); this.u.uGCam.value.set(x + f.x * this.u.uGR.value * .62, 0, z + f.z * this.u.uGR.value * .62); if (P) this.u.uCar.value.set(P.x, P.y, P.z, 1);
    if (this.lim) this.lim.value = 420 * q.props - 2; for (const e of this.brs) e.visible = z > 150 && z < 1000; const near = z > 300; for (const t of this.turn) { t.H.rotation.z += t.sp * dt; } if (this.beam) { this.beam.visible = U.uNight.value > .15 && !this.dark; this.beam.rotation.y += dt * .7; }
  }
}
