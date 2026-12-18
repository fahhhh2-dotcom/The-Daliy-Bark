'use strict';
/* Hollow Pines — realism layer: night sky, post-processing, rain + lightning, ground cover, mist, flashlight beam */
if (!settings.quality) settings.quality = touch ? 'low' : 'high';
const HQ = () => settings.quality === 'high';
renderer.toneMapping = THREE.NoToneMapping;
// realistic layered fog: distance haze + low ground fog that pools near the ground and in hollows
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vFogWorld;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vFogWorld = (inverse(viewMatrix) * mvPosition).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor;\n varying float vFogDepth;\n varying vec3 vFogWorld;\n #ifdef FOG_EXP2\n  uniform float fogDensity;\n #else\n  uniform float fogNear;\n  uniform float fogFar;\n #endif\n#endif';
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  if ( cameraPosition.y > -40.0 ) {
    float hrel = vFogWorld.y - ( cameraPosition.y - 1.7 );
    float gf = ( 1.0 - exp( - vFogDepth * 0.055 ) ) * exp( - max( hrel + 0.2, 0.0 ) * 0.42 ) * 0.7;
    fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - gf );
  }
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
scene.background = null;

// ---------- night sky ----------
const SKYU = { uFog: { value: scene.fog.color }, uMoon: { value: new THREE.Vector3(-0.55, 0.33, -0.77).normalize() }, uTime: { value: 0 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) } };
moon.position.copy(SKYU.uMoon.value).multiplyScalar(120);
const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({
  uniforms: SKYU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform vec3 uFog, uMoon, uTint; uniform float uTime, uFlash; varying vec3 vDir;
    float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float fbm(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * n3(p); p *= 2.03; a *= 0.5; } return v; }
    void main(){
      vec3 d = normalize(vDir); float h = d.y;
      vec3 top = vec3(0.004, 0.007, 0.016);
      vec3 col = mix(uFog, top, smoothstep(-0.02, 0.55, h));
      vec3 sp = floor(d * 380.0); float s = h3(sp);
      float md = max(dot(d, uMoon), 0.0);
      col += vec3(1.0, 0.96, 0.88) * smoothstep(0.99955, 0.99975, md) * 2.2;
      col += vec3(0.18, 0.21, 0.28) * pow(md, 260.0) + vec3(0.04, 0.05, 0.075) * pow(md, 14.0);
      vec2 uv = d.xz / (max(h, 0.0) + 0.22);
      float c = fbm(vec3(uv * 1.4 + vec2(uTime * 0.012, uTime * 0.004), uTime * 0.01));
      c = smoothstep(0.38, 0.92, c) * smoothstep(0.0, 0.25, h);
      vec3 cc = mix(max(col * 0.75, vec3(0.03, 0.036, 0.048)), vec3(0.13, 0.14, 0.17), pow(md, 6.0));
      col = mix(col, cc, c * 0.6);
      col = col * uTint + uFlash * vec3(0.55, 0.6, 0.8) * (0.25 + c * 1.2);
      gl_FragColor = vec4(col, 1.0);
    }`
}));
sky.renderOrder = -1000; sky.frustumCulled = false; scene.add(sky);

// ---------- post-processing (HDR -> bloom -> grade -> ACES -> grain) ----------
const FX = { t: 0, flash: 0, rainAmt: 0.4, hemiBase: hemi.intensity, moonBase: moon.intensity };
{
  const canHF = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
  FX.type = canHF ? THREE.HalfFloatType : THREE.UnsignedByteType;
  FX.makeRT = () => { if (FX.rt) FX.rt.dispose(); FX.rt = new THREE.WebGLRenderTarget(4, 4, { type: FX.type, samples: HQ() && renderer.capabilities.isWebGL2 ? 4 : 0 }); };
  FX.makeRT();
  FX.bA = new THREE.WebGLRenderTarget(4, 4, { type: FX.type }); FX.bB = new THREE.WebGLRenderTarget(4, 4, { type: FX.type });
  const vs = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const SM = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: false });
  FX.bright = SM({ tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() } }, `uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
    void main(){ vec3 c = (texture2D(tDiffuse, vUv + uTexel * vec2(-1.,-1.)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.,-1.)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(-1.,1.)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(1.,1.)).rgb) * 0.25;
      if (!(c.r < 65000.0) || !(c.g < 65000.0) || !(c.b < 65000.0)) c = vec3(0.0); c = clamp(c, 0.0, 60.0); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(c * smoothstep(0.55, 1.4, l), 1.0); }`);
  FX.blur = SM({ tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } }, `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * 0.2270;
      c += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.3162;
      c += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.0703;
      gl_FragColor = vec4(c, 1.0); }`);
  FX.final = SM({ tDrop: { value: null }, uDrop: { value: 1 }, tDiffuse: { value: null }, tBloom: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2() }, uExposure: { value: 1.35 }, uBloom: { value: 0.65 }, uGrain: { value: 0.0 }, uCA: { value: 0.007 }, uVig: { value: 0.62 }, uRed: { value: 0 }, uFlash: { value: 0 } },
    `uniform sampler2D tDiffuse, tBloom, tDrop; uniform float uDrop; uniform float uTime, uExposure, uBloom, uGrain, uCA, uVig, uRed, uFlash; uniform vec2 uRes; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    void main(){
      vec2 cc = vUv - 0.5; float r2 = dot(cc, cc); vec2 off = cc * r2 * uCA * 4.0;
      vec4 dr = texture2D(tDrop, vUv); vec2 duv = vUv + (dr.rg - 0.5) * 0.055 * dr.b * uDrop;
      vec3 col = texture2D(tDiffuse, duv).rgb;
      if (!(col.r < 65000.0) || !(col.g < 65000.0) || !(col.b < 65000.0)) col = vec3(0.0);
      vec3 bl = texture2D(tBloom, vUv).rgb; if (!(bl.r < 65000.0)) bl = vec3(0.0); col += bl * uBloom;
      col *= uExposure * (1.0 + uFlash * 0.6);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.88);
      col *= mix(vec3(0.92, 0.97, 1.06), vec3(1.03, 1.0, 0.96), smoothstep(0.0, 0.4, l));
      col = mix(col, col * vec3(1.35, 0.55, 0.5), uRed);
      col = aces(col);
      col *= 1.0 - uVig * smoothstep(0.12, 0.85, r2 * 2.3);
      col *= 1.0 - dr.a * uDrop * 0.35; col += dr.b * uDrop * 0.012;
      col = srgb(col);
      float g = fract(sin(dot(floor(vUv * uRes) + fract(uTime * 7.13) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
      col += (g - 0.5) * uGrain * (1.0 - l * 0.5);
      gl_FragColor = vec4(col, 1.0);
    }`);
  FX.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), FX.final); FX.quad.frustumCulled = false;
  FX.qScene = new THREE.Scene(); FX.qScene.add(FX.quad); FX.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  FX.size = new THREE.Vector2();
  FX.resize = () => { renderer.getDrawingBufferSize(FX.size); const w = FX.size.x, h = FX.size.y; FX.rt.setSize(w, h); const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2); FX.bA.setSize(bw, bh); FX.bB.setSize(bw, bh); FX.final.uniforms.uRes.value.set(w, h); FX.bright.uniforms.uTexel.value.set(1 / w, 1 / h); };
  FX.pass = (mat, target) => { FX.quad.material = mat; renderer.setRenderTarget(target); renderer.render(FX.qScene, FX.qCam); };
  FX.render = () => {
    renderer.setRenderTarget(FX.rt); renderer.render(scene, camera);
    FX.bright.uniforms.tDiffuse.value = FX.rt.texture; FX.pass(FX.bright, FX.bA);
    const bw = FX.bA.width, bh = FX.bA.height;
    for (let i = 0; i < 2; i++) { FX.blur.uniforms.tDiffuse.value = FX.bA.texture; FX.blur.uniforms.uDir.value.set(1 / bw, 0); FX.pass(FX.blur, FX.bB); FX.blur.uniforms.tDiffuse.value = FX.bB.texture; FX.blur.uniforms.uDir.value.set(0, 1 / bh); FX.pass(FX.blur, FX.bA); }
    FX.final.uniforms.tDiffuse.value = FX.rt.texture; FX.final.uniforms.tBloom.value = FX.bA.texture; FX.pass(FX.final, null);
  };
  FX.resize();
}

// ---------- rain ----------
const RAIN_MAX = 1500;
const rain = (() => {
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(RAIN_MAX * 6); pos.fill(-9999); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x7c8692, transparent: true, opacity: 0.11, depthWrite: false }));
  m.frustumCulled = false; scene.add(m); return { m, pos, head: new Float32Array(RAIN_MAX * 3).fill(-9999), wind: 1.2 };
})();
function updateRain(dt, amt) {
  const n = Math.floor(RAIN_MAX * amt * (HQ() ? 1 : 0.45)), cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, hd = rain.head, p = rain.pos;
  rain.m.visible = n > 0; if (!n) return;
  for (let i = 0; i < RAIN_MAX; i++) {
    const j = i * 3, k = i * 6;
    if (i >= n) { p[k + 1] = p[k + 4] = -9999; continue; }
    hd[j + 1] -= 15 * dt; hd[j] += rain.wind * dt;
    if (hd[j + 1] < cy - 3 || Math.abs(hd[j] - cx) > 11 || Math.abs(hd[j + 2] - cz) > 11) { hd[j] = cx + (rand() - 0.5) * 20; hd[j + 2] = cz + (rand() - 0.5) * 20; hd[j + 1] = cy + 1 + rand() * 9; }
    p[k] = hd[j]; p[k + 1] = hd[j + 1]; p[k + 2] = hd[j + 2]; p[k + 3] = hd[j] - rain.wind * 0.05; p[k + 4] = hd[j + 1] + 0.9; p[k + 5] = hd[j + 2];
  }
  rain.m.geometry.attributes.position.needsUpdate = true;
}

// ---------- ground cover: ferns + grass that follow you ----------
function coverGeo(cards, tilt, w, h, up) {
  const parts = [];
  for (let i = 0; i < cards; i++) { const p = new THREE.PlaneGeometry(w, h); p.translate(0, h / 2, 0); p.rotateX(-tilt); p.translate(0, 0, 0.05); p.rotateY(i / cards * Math.PI * 2 + (i % 2) * 0.3); parts.push(p); }
  const g = merge(parts), ps = g.attributes.position, nr = g.attributes.normal, v = new THREE.Vector3();
  for (let k = 0; k < ps.count; k++) { v.set(ps.getX(k) * 0.6, up, ps.getZ(k) * 0.6).normalize(); nr.setXYZ(k, v.x, v.y, v.z); }
  return g;
}
// forest-floor detail: leaf litter, fallen twigs and little mushroom clusters (dense on high quality)
const LITTER_TX = ctex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 110; i++) { const x = rand() * w, y = rand() * h, r = 5 + rand() * 9, a = rand() * 6.28; g.save(); g.translate(x, y); g.rotate(a); const c = [['#5a3a1e', '#7a4a22'], ['#6e5a2a', '#8a6a30'], ['#3e2a18', '#5a3a20'], ['#7a3a18', '#9a5a24']][i % 4]; g.fillStyle = c[rand() < 0.5 ? 0 : 1]; g.beginPath(); g.ellipse(0, 0, r, r * 0.45, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(30,18,8,.6)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke(); g.restore(); } for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${90 + rand() * 40},${60 + rand() * 20},30,.9)`; g.lineWidth = 0.8; const x = rand() * w, y = rand() * h, a = rand() * 6.28, L = 6 + rand() * 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); } });
const litterGeo = (() => { const parts = []; for (let i = 0; i < 4; i++) { const p = new THREE.PlaneGeometry(1.1 + rand() * 0.6, 1.1 + rand() * 0.6); p.rotateX(-Math.PI / 2); p.rotateY(rand() * 6.28); p.translate((rand() - 0.5) * 0.9, 0.035 + i * 0.006, (rand() - 0.5) * 0.9); parts.push(p); } return merge(parts); })();
const twigGeo = (() => { const parts = []; for (let i = 0; i < 5; i++) { const L = 0.4 + rand() * 0.9, c = new THREE.CylinderGeometry(0.012, 0.022, L, 4); c.rotateZ(Math.PI / 2); c.rotateY(rand() * 6.28); c.translate((rand() - 0.5) * 0.6, 0.03, (rand() - 0.5) * 0.6); parts.push(c); } return merge(parts); })();
const shroomGeo = (() => { const parts = []; const n = 3 + Math.floor(rand() * 3); for (let i = 0; i < 5; i++) { const x = (rand() - 0.5) * 0.25, z = (rand() - 0.5) * 0.25, h = 0.05 + rand() * 0.09, r = 0.025 + rand() * 0.035; const st = new THREE.CylinderGeometry(r * 0.3, r * 0.4, h, 5); st.translate(x, h / 2, z); parts.push(st); const cp = new THREE.SphereGeometry(r, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2); cp.scale(1, 0.6, 1); cp.translate(x, h, z); parts.push(cp); } return merge(parts); })();
const lilyGeo = (() => { const parts = []; for (let i = 0; i < 5; i++) { const p = new THREE.CircleGeometry(0.16 + rand() * 0.14, 14, 0.3, Math.PI * 2 - 0.45); p.rotateX(-Math.PI / 2); p.translate((rand() - 0.5) * 1.4, 0.012 + i * 0.002, (rand() - 0.5) * 1.4); parts.push(p); } const f = new THREE.SphereGeometry(0.06, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); f.translate(0.2, 0.02, 0.1); parts.push(f); return merge(parts); })();
const flowerGeo = (() => { const parts = []; for (let i = 0; i < 6; i++) { const x = (rand() - 0.5) * 0.5, z = (rand() - 0.5) * 0.5, h = 0.15 + rand() * 0.25; const st = new THREE.CylinderGeometry(0.004, 0.006, h, 3); st.translate(x, h / 2, z); parts.push(st); const fl = new THREE.SphereGeometry(0.025 + rand() * 0.015, 6, 4); fl.scale(1, 0.5, 1); fl.translate(x, h, z); parts.push(fl); } return merge(parts); })();
const COVER = [
  { geo: coverGeo(6, 0.75, 0.75, 1.0, 1.4), mat: windify(MSM({ map: TX.fern, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 }), 0.06, 0.15, 'fern'), n: 2400, tile: 76, clear: true },
  { geo: coverGeo(3, 0.12, 0.7, 0.55, 2.0), mat: windify(MSM({ map: TX.grass, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 }), 0.1, 0.05, 'grass'), n: 5000, tile: 70, clear: false },
  { geo: litterGeo, mat: MSM({ map: LITTER_TX, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }), n: 1500, tile: 64, clear: false, hqOnly: true, flat: true },
  { geo: twigGeo, mat: MSM({ color: 0x3a2c20, roughness: 1 }), n: 700, tile: 60, clear: true, hqOnly: true, flat: true },
  { geo: lilyGeo, mat: MSM({ color: 0x3e5a24, roughness: 0.35, side: THREE.DoubleSide }), n: 900, tile: 70, water: true, flat: true },
  { geo: flowerGeo, mat: MSM({ color: 0xb8a8d0, roughness: 0.7, emissive: 0x0a0812 }), n: 700, tile: 66, clear: true, hqOnly: true },
  { geo: shroomGeo, mat: MSM({ color: 0xc8b89a, roughness: 0.6 }), n: 240, tile: 70, clear: true, hqOnly: true }
].map(c => {
  const im = new THREE.InstancedMesh(c.geo, c.mat, c.n); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; scene.add(im);
  const off = new Float32Array(c.n * 4); for (let i = 0; i < c.n; i++) { off[i * 4] = rand() * c.tile; off[i * 4 + 1] = rand() * c.tile; off[i * 4 + 2] = rand() * 6.28; off[i * 4 + 3] = 0.6 + rand() * 0.9; }
  const cols = new THREE.Color(); for (let i = 0; i < c.n; i++) { cols.setRGB(0.75 + rand() * 0.4, 0.8 + rand() * 0.35, 0.7 + rand() * 0.3); im.setColorAt(i, cols); }
  return Object.assign(c, { im, off, lx: 1e9, lz: 1e9 });
});
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function placeCover(px, pz, force) {
  for (const c of COVER) {
    if (!force && Math.hypot(px - c.lx, pz - c.lz) < 2.5) continue; c.lx = px; c.lz = pz;
    const n = Math.floor(c.n * (HQ() ? 1 : c.hqOnly ? 0 : 0.35)); c.im.count = n; const T2 = c.tile, half = T2 / 2;
    for (let i = 0; i < n; i++) {
      const x = px + ((((c.off[i * 4] - px) % T2) + T2) % T2) - half, z = pz + ((((c.off[i * 4 + 1] - pz) % T2) + T2) % T2) - half;
      let ok = c.water ? (x > 1000 && H(x, z) < -0.12 && Math.abs(x - SW.x) < 148) : Math.hypot(x - LK.x, z - LK.z) > LK.c + 1.5 && pathDist(x, z) > 1.5;
      if (ok && x > 1000 && !c.water) { const hh = H(x, z); if (c.clear ? hh < 0.15 : hh < -0.5) ok = false; else if (Math.abs(x - SW.x) > 148) ok = false; }
      if (ok && c.clear && x < 1000) for (const f of FLAT) if (Math.hypot(x - f.x, z - f.z) < f.r * 0.95) { ok = false; break; }
      if (ok && window.CARC_CELLS && CARC_CELLS.has(Math.floor(x / 2) + ',' + Math.floor(z / 2))) ok = false;
      if (ok) for (const b of BOX) if (Math.abs(x - b[0]) < b[2] + 0.4 && Math.abs(z - b[1]) < b[3] + 0.4) { ok = false; break; }
      const sc = ok ? c.off[i * 4 + 3] : 0; _e.set(0, c.off[i * 4 + 2], 0); _q.setFromEuler(_e); _p.set(x, c.water ? 0 : H(x, z) - (c.flat ? 0 : 0.03), z); _s.set(sc, c.flat ? 1 : sc * (0.8 + (i % 5) * 0.1), sc); if (c.flat && !c.water && x > 1000 && H(x, z) < 0.05) _s.set(0, 0, 0);
      _m.compose(_p, _q, _s); c.im.setMatrixAt(i, _m);
    }
    c.im.instanceMatrix.needsUpdate = true;
  }
}

// ---------- ground mist ----------
const MIST = [];
{ const mm = new THREE.SpriteMaterial({ map: TX.mist, color: 0x9aa6b4, transparent: true, opacity: 0.16, depthWrite: false }); for (let i = 0; i < 0; i++) { const s = new THREE.Sprite(mm); s.scale.set(10 + rand() * 6, 3 + rand() * 1.5, 1); s.userData = { ox: rand() * 64, oz: rand() * 64, sp: 0.2 + rand() * 0.4 }; scene.add(s); MIST.push(s); } }
function updateMist(px, pz, dt, vis) { for (const s of MIST) { s.visible = vis; if (!vis) continue; const u = s.userData; u.ox += u.sp * dt; const x = px + ((((u.ox - px) % 64) + 64) % 64) - 32, z = pz + ((((u.oz - pz) % 64) + 64) % 64) - 32; s.position.set(x, H(x, z) + 0.9, z); } }

// ---------- flashlight beam (fake volumetric) + dust in the beam ----------
const beamFX = (() => {
  const g = new THREE.ConeGeometry(2.4, 13, 28, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, -6.5);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uI: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT = clamp(-position.z / 13.0, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uI; varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vec3 n = vN / max(length(vN), 1e-4), v = vV / max(length(vV), 1e-4); float f = clamp(abs(dot(n, v)), 0.0, 1.0); float a = pow(max(1.0 - vT, 0.0), 1.7) * smoothstep(0.0, 0.1, vT) * pow(f, 2.2) * uI; a = clamp(a, 0.0, 1.0); gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * a, 1.0); }` }));
  m.position.copy(flash.position); m.rotation.set(0.006, -0.022, 0); m.renderOrder = 5; m.frustumCulled = false; camera.add(m); return m;
})();
const dust = (() => {
  const n = 260, geo = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = (rand() - 0.5) * 5; p[i * 3 + 1] = (rand() - 0.5) * 3; p[i * 3 + 2] = -0.6 - rand() * 8; }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffeedd, size: 0.018, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  m.frustumCulled = false; m.visible = false; return { m, p, n };
})();
function updateDust(dt, on) { dust.m.material.opacity += ((on ? 0.55 : 0) - dust.m.material.opacity) * Math.min(1, dt * 4); const p = dust.p; for (let i = 0; i < dust.n; i++) { p[i * 3] += Math.sin(FX.t * 0.3 + i) * 0.03 * dt; p[i * 3 + 1] += (Math.cos(FX.t * 0.25 + i * 1.7) * 0.04 - 0.02) * dt; if (p[i * 3 + 1] < -1.5) p[i * 3 + 1] = 1.5; } dust.m.geometry.attributes.position.needsUpdate = true; }

// ---------- lightning ----------
FX.light = { t: 14, e: -1 };
function lightningCurve(e) { return e < 0.07 ? 1 : e < 0.13 ? 0.15 : e < 0.21 ? 0.9 : e < 0.55 ? 0.9 * (1 - (e - 0.21) / 0.34) : 0; }
FX.strike = onStrike => { FX.light.e = 0; const d = 0.6 + rand() * 2.2; setTimeout(() => SND.thunder(), d * 1000); if (onStrike) onStrike(); };

// ---------- per-frame ----------
FX.update = (dt, o) => {
  FX.t += dt; WIND.value = FX.t; SKYU.uTime.value = FX.t; FX.final.uniforms.uTime.value = FX.t;
  const inside = !!o.tunnel;
  sky.visible = !inside; sky.position.copy(camera.position);
  // lightning
  if (!inside && o.storm > 0) { FX.light.t -= dt; if (FX.light.t <= 0) { FX.light.t = (o.storm > 0.7 ? 18 : 30) + rand() * 30; FX.strike(o.onStrike); } }
  let f = 0; if (FX.light.e >= 0) { FX.light.e += dt; f = lightningCurve(FX.light.e); if (FX.light.e > 0.6) FX.light.e = -1; }
  if (inside) f = 0;
  if (FX.flash === 0 && f === 0) { FX.hemiBase = hemi.intensity; FX.moonBase = moon.intensity; }
  FX.flash = f; SKYU.uFlash.value = f; FX.final.uniforms.uFlash.value = f * 0.4;
  if (f > 0) { hemi.intensity = FX.hemiBase + f * 1.3; moon.intensity = FX.moonBase + f * 2.2; } else if (FX.light.e < 0) { hemi.intensity = FX.hemiBase; moon.intensity = FX.moonBase; }
  updateRain(dt, inside ? 0 : o.rain);
  if (!inside && !o.noCover) placeCover(o.x, o.z, false); for (const c of COVER) c.im.visible = !inside && !o.noCover;

  beamFX.material.uniforms.uI.value = flash.intensity > 0 ? (inside ? 0.05 : 0.085) * Math.min(1, flash.intensity / 2.7) : 0;
  updateDust(dt, flash.intensity > 0);
  FX.final.uniforms.uRed.value += ((o.red || 0) - FX.final.uniforms.uRed.value) * Math.min(1, dt * 2);
};
FX.setQuality = () => { FX.makeRT(); FX.resize(); placeCover(camera.position.x, camera.position.z, true); };

// ---------- hyper-real extras ----------
// 1) moonlight shadows (high quality)
moon.target = new THREE.Object3D(); scene.add(moon.target);
moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03;
Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 320 });
moon.intensity = 0.34; hemi.intensity = 0.46; FX.hemiBase = 0.46; FX.moonBase = 0.34;
FX.applyShadows = () => { moon.castShadow = HQ(); };
FX.applyShadows();
FX.followMoon = (x, z) => { const y = H(x, z); moon.target.position.set(x, y, z); moon.position.set(x + SKYU.uMoon.value.x * 160, y + SKYU.uMoon.value.y * 160, z + SKYU.uMoon.value.z * 160); };
// 2) sky reflections on wet surfaces (image-based light from the night sky)
try {
  const envScene = new THREE.Scene(), envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), sky.material); envScene.add(envSky);
  const pm = new THREE.PMREMGenerator(renderer); FX.env = pm.fromScene(envScene, 0.02).texture; pm.dispose(); scene.environment = FX.env;
} catch (e) { FX.env = null; }
// 3) contact shadows: darker, damper ground around every trunk, rock and stump
{
  const gp = window.GROUND_GEO.attributes.position, gc = window.GROUND_GEO.attributes.color;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), cx = Math.floor(x / 6), cz = Math.floor(z / 6); let k = 1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const A = CG.get((cx + a) + ',' + (cz + b)); if (!A) continue; for (const t of A) { if (t[2] > 1.5) continue; const d = Math.hypot(x - t[0], z - t[1]); if (d < 3.5) k *= 1 - 0.38 * (1 - smooth(t[2], 3.5, d)); } }
    if (k < 1) gc.setXYZ(i, gc.getX(i) * k, gc.getY(i) * k, gc.getZ(i) * k);
  }
  gc.needsUpdate = true;
}
// 4) rain puddles along the trails (mirror-smooth, follow the ground)
{
  const pm = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.4, polygonOffset: true, polygonOffsetFactor: -3, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 90; i++) {
    const sg = SEG[Math.floor(rng() * SEG.length)], t = rng(), x0 = sg[0] + (sg[2] - sg[0]) * t + (rng() - 0.5) * 1.6, z0 = sg[1] + (sg[3] - sg[1]) * t + (rng() - 0.5) * 1.6;
    if (Math.hypot(x0 - LK.x, z0 - LK.z) < LK.c + 4) continue;
    const g = new THREE.CircleGeometry(1, 18); g.rotateX(-Math.PI / 2); const sx = 0.5 + rng() * 1.3, sz = 0.4 + rng() * 0.9, ra = rng() * 6.28, ps = g.attributes.position;
    for (let k = 0; k < ps.count; k++) { const lx = ps.getX(k) * sx * (0.85 + hash(k, i) * 0.3), lz = ps.getZ(k) * sz * (0.85 + hash(i, k) * 0.3), wx = x0 + lx * Math.cos(ra) - lz * Math.sin(ra), wz = z0 + lx * Math.sin(ra) + lz * Math.cos(ra); ps.setXYZ(k, wx, H(wx, wz) + 0.035, wz); }
    g.computeVertexNormals(); const m = new THREE.Mesh(g, pm); m.receiveShadow = true; scene.add(m);
  }
}
// 5) realistic flashlight beam pattern (hot centre, ring, soft falloff)
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.18, '#f4f0e8'); gr.addColorStop(0.32, '#b8b2a8'); gr.addColorStop(0.42, '#d6d0c6'); gr.addColorStop(0.5, '#8a857e'); gr.addColorStop(0.75, '#3a3835'); gr.addColorStop(1, '#000000');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const id = g.getImageData(0, 0, 256, 256), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; flash.map = t;
}
const _fxUpdate = FX.update;
FX.update = (dt, o) => { _fxUpdate(dt, o); if (moon.castShadow) FX.followMoon(o.x, o.z); };
const _fxQ = FX.setQuality;
FX.setQuality = () => { _fxQ(); FX.applyShadows(); };

// 6) rain on the camera lens: drops land when you're out in the storm (more when you look up), bend the image like real water,
//    big ones slide down and leave little drops behind, and they dry up when you get inside
{
  const DW = 192, DH = 108, buf = new Uint8Array(DW * DH * 4), tex = new THREE.DataTexture(buf, DW, DH, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; for (let i = 0; i < buf.length; i += 4) { buf[i] = buf[i + 1] = 128; } tex.needsUpdate = true; FX.final.uniforms.tDrop.value = tex;
  const drops = []; let acc = 0, T = 0, dirty = true;
  const add = (x, y, r) => { if (drops.length < 80) drops.push({ x, y, r, life: 3 + Math.random() * 6, age: 0, vy: 0, tr: 0 }); };
  const prev = FX.update;
  FX.update = (dt, o) => { prev(dt, o);
    const inside = o.tunnel || (typeof P !== 'undefined' && (P.inRoom || P.inHeli || P.inCave || (typeof CAR !== 'undefined' && CAR.on)));
    const amt = inside ? 0 : (o.rain || 0) * (menuOn ? 0.6 : 1);
    T += dt; if (T < 0.05) return; const st = T; T = 0;
    acc += st * amt * 6 * (1 + Math.max(0, typeof P !== 'undefined' && !menuOn ? P.pitch : 0) * 3); while (acc > 1) { acc -= 1; const k = Math.random(); add(Math.random() * DW, Math.random() * DH, 1.4 + k * k * k * 6.5); }
    if (!drops.length && !dirty) return;
    for (let i = drops.length - 1; i >= 0; i--) { const d = drops[i]; d.age += st * (amt > 0 ? 1 : 3.5);
      if (d.r > 4.3 && d.age > 1) { d.vy = Math.min(d.vy + st * (6 + Math.random() * 10), 26); d.y -= d.vy * st; d.x += (Math.random() - 0.5) * 0.6; d.tr += d.vy * st; if (d.tr > 3.5) { d.tr = 0; add(d.x + (Math.random() - 0.5), d.y + d.r * 0.9, 0.9 + Math.random() * 0.9); d.r *= 0.985; } }
      if (d.age > d.life || d.y < -d.r * 2) drops.splice(i, 1); }
    for (let i = 0; i < buf.length; i += 4) { buf[i] = 128; buf[i + 1] = 128; buf[i + 2] = 0; buf[i + 3] = 0; }
    for (const d of drops) { const fade = Math.min(1, (d.life - d.age) / 1.5) * Math.min(1, d.age * 6), ry = d.r * (d.vy > 0 ? 1.35 : 1.1);
      const x0 = Math.max(0, Math.floor(d.x - d.r)), x1 = Math.min(DW - 1, Math.ceil(d.x + d.r)), y0 = Math.max(0, Math.floor(d.y - ry)), y1 = Math.min(DH - 1, Math.ceil(d.y + ry));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = (x - d.x) / d.r, dy = (y - d.y) / ry, q = dx * dx + dy * dy; if (q >= 1) continue;
        const j = (y * DW + x) * 4, a = fade * (1 - q * q * 0.3); buf[j] = Math.max(0, Math.min(255, 128 - dx * 127 * a)); buf[j + 1] = Math.max(0, Math.min(255, 128 - dy * 127 * a)); buf[j + 2] = Math.max(buf[j + 2], 255 * a); buf[j + 3] = Math.max(buf[j + 3], 255 * fade * Math.max(0, q - 0.7) * 2.5); } }
    tex.needsUpdate = true; dirty = drops.length > 0;
  };
}
