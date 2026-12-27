// Every surface in the game. Standard physically based shading from three.js, extended with our own GLSL.
import * as THREE from 'three';
import { U, lit, inject } from './gfx.js?v=1798398981';

export const S = {};             // finished materials by name
export const M = { uWC: { value: null }, uWN: { value: null }, uGC: { value: null }, uGN: { value: null }, uRoad: { value: null }, uRooms: { value: null }, uTile: { value: [] }, uTileG: { value: [] }, uCube: { value: null }, uCubeOn: { value: 0 }, uLeafA: { value: null } };

// ---------------------------------------------------------------- textures
export function noiseTexture(n = 256) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (f0, oct, gain, ridge) => {
    const o = new Float32Array(n * n); let a = 1;
    for (let k = 0, f = f0; k < oct; k++, f *= 2, a *= gain) {
      const g = new Float32Array(f * f).map(rnd), s = n / f;
      for (let y = 0; y < n; y++) { const v = y / s, j = Math.floor(v), t = v - j, ty = t * t * t * (t * (6 * t - 15) + 10), j0 = (j % f) * f, j1 = ((j + 1) % f) * f;
        for (let x = 0; x < n; x++) { const u = x / s, i = Math.floor(u), q = u - i, tx = q * q * q * (q * (6 * q - 15) + 10), i0 = i % f, i1 = (i + 1) % f; let r = (g[j0 + i0] * (1 - tx) + g[j0 + i1] * tx) * (1 - ty) + (g[j1 + i0] * (1 - tx) + g[j1 + i1] * tx) * ty; if (ridge) r = 1 - Math.abs(r * 2 - 1); o[y * n + x] += r * a; } }
    }
    let lo = 1e9, hi = -1e9; for (const v of o) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return o.map(v => (v - lo) / (hi - lo));
  };
  const a = layer(4, 6, .55), b = layer(8, 5, .6, true), c = layer(16, 4, .65), d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export async function textureArray(urls, size, srgb, aniso, fetchImg) {
  const data = new Uint8Array(size * size * 4 * urls.length), cv = new OffscreenCanvasOr(size), g = cv.getContext('2d', { willReadFrequently: true });
  const imgs = await Promise.all(urls.map(fetchImg));
  imgs.forEach((im, i) => {
    // rows are stored bottom-up so v grows upwards on walls
    g.setTransform(1, 0, 0, -1, 0, size); g.drawImage(im, 0, 0, size, size); g.setTransform(1, 0, 0, 1, 0, 0);
    data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4); im.close && im.close();
  });
  const t = new THREE.DataArrayTexture(data, size, size, urls.length);
  t.format = THREE.RGBAFormat; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; t.onUpdate = null; };      // free the CPU copy once it is on the GPU
  return t;
}
function OffscreenCanvasOr(n) { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(n, n); const c = document.createElement('canvas'); c.width = c.height = n; return c; }

// ---------------------------------------------------------------- shared GLSL
const VHEAD = '#include <common>', VBEGIN = '#include <begin_vertex>', FHEAD = '#include <common>';
const RIPPLE = /* glsl */`
vec2 ripples( vec2 p ) {                       // rings from rain drops
	vec2 n = vec2( 0. );
	for ( int k = 0; k < 2; k ++ ) { vec2 q = p * ( k == 0 ? 2.3 : 3.7 ) + float( k ) * 7.3, id = floor( q ), f = fract( q ) - .5; vec4 r = hash42( id ); float t = fract( uTime * ( .9 + .5 * r.x ) + r.y ); vec2 d = f - ( r.zw - .5 ) * .5; float l = length( d ) + 1e-4, w = l - t * .48; n += d / l * sin( w * 46. ) * smoothstep( .10, .0, abs( w ) ) * ( 1. - t ); }
	return n;
}`;

// ---------------------------------------------------------------- walls, pavement, props: one material, many surfaces
function layered(name, arrC, arrN, tile, count, ground) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  lit(m, name, (s) => {
    s.uniforms.uWC = arrC; s.uniforms.uWN = arrN; s.uniforms.uTile = tile;
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute vec4 aMat; attribute vec4 aTint; varying vec2 vUvM; flat varying vec4 vMat; varying vec3 vTint;\n#ifdef USE_INSTANCING\nattribute vec4 aInst;\n#endif');
    s.vertexShader = inject(s.vertexShader, VBEGIN, `vUvM = uv; vMat = aMat; vTint = aTint.rgb * 2.;
      #ifdef USE_INSTANCING
        float tb = .80 + .34 * fract( aInst.x * 7.3 ), th = fract( aInst.x * 5.7 ) - .5; vTint *= mix( vec3( 1. ), tb * vec3( 1. + .10 * th, 1., 1. - .12 * th ), aTint.a );
      #endif`);
    let f = s.fragmentShader;
    f = inject(f, FHEAD, `uniform sampler2DArray uWC, uWN; uniform float uTile[${count}]; varying vec2 vUvM; flat varying vec4 vMat; varying vec3 vTint;`);
    f = inject(f, '#include <fog_pars_fragment>', RIPPLE);
    f = f.replace('#include <map_fragment>', /* glsl */`
      float lay = floor( vMat.x * 255. + .5 ); vec2 muv = vUvM / uTile[ int( lay ) ];
      vec4 wC = texture( uWC, vec3( muv, lay ), uLod ), wN = texture( uWN, vec3( muv, lay ), uLod );
      vec3 gN = inverseTransformDirection( normalize( vNormal ), viewMatrix );
      vec3 mac = texture2D( uNoise, vWPos.xz * .0105 + vec2( vWPos.y * .013 ) ).rgb, mic = texture2D( uNoise, vWPos.xz * .11 + vec2( vWPos.y * .09, vWPos.y * .05 ) ).rgb;
      diffuseColor.rgb = wC.rgb * vTint * ( .80 + .40 * mac.r ) * ( .93 + .14 * mic.g );
      float side = 1. - smoothstep( .3, .7, abs( gN.y ) );
      diffuseColor.rgb *= 1. - side * ( .40 * smoothstep( 1.7, .1, vWPos.y ) * ( .35 + .65 * mic.r ) + .10 * smoothstep( 9., 0., vWPos.y ) );
      ${ground ? 'if ( lay < .5 ) diffuseColor.rgb = mix( vec3( .058, .057, .055 ), wC.rgb, .52 ) * vTint * ( .80 + .36 * mac.r ); diffuseColor.rgb *= 1. - .28 * smoothstep( .62, .30, texture2D( uNoise, vWPos.xz * .031 ).r );' : ''}
      float up = smoothstep( .55, .92, gN.y ), pud = 0.;
      ${ground ? `pud = up * smoothstep( .60 - .16 * uWet, .67, texture2D( uNoise, vWPos.xz * .043 + .37 ).r * .75 + texture2D( uNoise, vWPos.xz * .21 ).b * .25 ) * uWet * step( .5, abs( lay - 2. ) );` : ''}
      float damp = uWet * mix( .35 * side, 1., up );
      diffuseColor.rgb *= 1. - damp * .42;`);
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( wN.b * vMat.y * 2., .04, 1. ); roughnessFactor = mix( roughnessFactor, roughnessFactor * .38, damp ); roughnessFactor = mix( roughnessFactor, .05, pud );');
    f = f.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z;');
    f = f.replace('#include <normal_fragment_maps>', /* glsl */`
      { vec3 T = abs( gN.y ) > .7 ? normalize( vec3( gN.y, - gN.x, 0. ) ) : normalize( cross( vec3( 0., 1., 0. ), gN ) ), B = cross( gN, T ); vec2 nm = ( wN.xy * 2. - 1. ) * ( 1. - .8 * pud ) * smoothstep( 160., 20., length( vViewPosition ) );
        ${ground ? 'if ( uRain > 0. ) nm += ripples( vWPos.xz ) * .28 * pud * uRain;' : ''}
        normal = normalize( ( viewMatrix * vec4( normalize( gN + T * nm.x + B * nm.y ), 0. ) ).xyz ); }`);
    if (ground) f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if ( uReflOn > 0. && gN.y > .8 ) { vec4 q = uReflM * vec4( vWPos.x, 0., vWPos.z, 1. ); vec2 ru = q.xy / q.w + wNsh.xz * .035; radiance = mix( radiance, textureLod( uRefl, ru, 1. + material.roughness * 7. ).rgb, uReflOn * smoothstep( .5, .16, material.roughness ) ); }`);
    s.fragmentShader = f;
  });
  return m;
}

// ---------------------------------------------------------------- windows with furnished rooms behind the glass
function windows() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .05, metalness: 0, envMapIntensity: 1 });
  return lit(m, 'glass', (s) => {
    s.uniforms.uRooms = M.uRooms;
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute vec4 aWin; varying vec2 vWU; flat varying vec4 vWin; flat varying float vSd;\n#ifdef USE_INSTANCING\nattribute vec4 aInst;\n#endif');
    s.vertexShader = inject(s.vertexShader, VBEGIN, 'vWU = uv; vWin = aWin; vSd = 0.;\n#ifdef USE_INSTANCING\nvSd = floor( aInst.x * 251. );\n#endif');
    let f = s.fragmentShader;
    f = inject(f, FHEAD, 'uniform sampler2D uRooms; varying vec2 vWU; flat varying vec4 vWin; flat varying float vSd; vec3 gRoom = vec3( 0. ); float gFrame = 0.; vec2 gPane = vec2( 0. );');
    f = f.replace('#include <map_fragment>', /* glsl */`
      vec2 wid = floor( vWU + 1e-4 ), wf = clamp( vWU - wid, 0., 1. ); vec2 sz = vWin.xy * 10.; int typ = int( vWin.z * 15. + .5 ), sty = int( vWin.w * 15. + .5 );
      vec4 rn = hash42( wid + vSd * vec2( 3.1, 7.7 ) + float( typ ) * 13. ), rf = hash42( vec2( wid.y * 1.7 + vSd, vSd * 5.3 + 2. ) );
      vec2 fw = fwidth( vWU ); float far = smoothstep( .22, .75, max( fw.x, fw.y ) );
      vec3 gN = inverseTransformDirection( normalize( vNormal ), viewMatrix ), T = normalize( cross( vec3( 0., 1., 0. ), gN ) + vec3( 1e-5, 0., 0. ) ), B = cross( gN, T ), eye = normalize( vWPos - cameraPosition );
      // frames, drawn in metres so they stay the same thickness on every window
      vec2 mt = wf * sz, ed = min( mt, sz - mt ), aw = fw * sz * .75 + .004; float fr = 0.;
      #define BAR( x, h, a ) smoothstep( ( h ) + ( a ), ( h ) - ( a ), abs( x ) )
      if ( sty == 0 ) { fr = max( BAR( ed.x, .07, aw.x ), BAR( ed.y, .07, aw.y ) ); fr = max( fr, BAR( mt.y - sz.y * .5, .035, aw.y ) ); }
      else if ( sty == 1 ) { fr = max( BAR( ed.x, .05, aw.x ), BAR( ed.y, .05, aw.y ) ); fr = max( fr, BAR( mt.x - sz.x * .36, .03, aw.x ) ); }
      else if ( sty == 2 ) { vec2 g = vec2( sz.x / max( 1., floor( sz.x / .62 ) ), sz.y / max( 1., floor( sz.y / .58 ) ) ), q = abs( fract( mt / g + .5 ) - .5 ) * g; fr = max( max( BAR( q.x, .022, aw.x ), BAR( q.y, .022, aw.y ) ), max( BAR( ed.x, .06, aw.x ), BAR( ed.y, .06, aw.y ) ) ); }
      else if ( sty == 3 ) { fr = max( BAR( ed.x, .035, aw.x ), BAR( ed.y, .045, aw.y ) ); }
      else if ( sty == 4 ) { fr = max( BAR( ed.x, .04, aw.x ), BAR( ed.y, .05, aw.y ) ); }
      else if ( sty == 6 ) { fr = max( BAR( ed.x, .06, aw.x ), BAR( ed.y, .06, aw.y ) ); fr = max( fr, BAR( mt.x - sz.x * .5, .035, aw.x ) ); fr = max( fr, BAR( mt.y - sz.y * .72, .025, aw.y ) ); }
      else if ( sty == 7 ) { fr = BAR( ed.y, .05, aw.y ); }
      else if ( sty == 8 ) { vec2 g = sz / vec2( 2., 3. ), q = abs( fract( mt / g + .5 ) - .5 ) * g; fr = max( BAR( q.x, .05, aw.x ), BAR( q.y, .04, aw.y ) ); }
      fr = mix( fr, .10, far );
      float span = sty == 3 ? smoothstep( .235 + fw.y, .235 - fw.y, wf.y ) : ( sty == 8 ? smoothstep( .30 + fw.y, .30 - fw.y, wf.y ) : 0. );
      gFrame = max( fr, span * .92 );
      // trace into the room
      vec3 rd = vec3( dot( eye, T ), dot( eye, B ), max( - dot( eye, gN ), .02 ) ); float dep = max( sz.x, 3.2 );
      vec2 ins = ( typ == 0 ) ? vec2( .62, .66 ) : vec2( .98 ); vec2 rs = sz / ins * .5; rd /= vec3( rs, dep );
      vec2 p0 = ( wf * 2. - 1. ) * ins; if ( typ == 0 ) p0.y += .08;
      vec3 iv = 1. / ( rd + sign( rd ) * 1e-5 ); float tt = min( min( ( sign( rd.x ) - p0.x ) * iv.x, ( sign( rd.y ) - p0.y ) * iv.y ), iv.z );
      vec3 hp = vec3( p0, 0. ) + rd * tt; vec2 ru = clamp( hp.xy / ( 1. + clamp( hp.z, 0., 1. ) ) * .5 + .5, .012, .988 ); if ( rn.x > .5 ) ru.x = 1. - ru.x;
      float cell = typ == 0 ? floor( rn.y * 4. ) : typ == 1 ? 4. + floor( rn.y * 3.4 ) : typ == 10 ? 12. + step( .5, rn.y ) : typ == 3 ? 15. : typ == 2 ? 14. : 8. + mod( float( typ - 6 ) + floor( rn.y * 4. ), 4. );
      vec2 cu = ( vec2( mod( cell, 4. ), 3. - floor( cell * .25 ) ) + ru ) * .25;
      vec3 rm = textureLod( uRooms, cu, clamp( log2( max( fw.x, fw.y ) * 256. ), 0., 5. ) ).rgb; rm *= rm;
      // who is home
      float shop = step( 5.5, float( typ ) ), prob = typ == 0 ? .46 : ( typ == 1 ? mix( .12, .74, step( .58, rf.x ) ) : ( typ == 3 ? .25 : .95 ) ), on = step( rn.z, prob );
      on = mix( on, prob, far * .85 );
      vec3 warm = typ == 0 ? mix( vec3( 1., .70, .40 ), vec3( 1., .86, .66 ), rn.w ) : ( typ == 1 ? mix( vec3( .82, .92, 1. ), vec3( 1., .92, .78 ), rf.y ) : vec3( 1., .90, .74 ) );
      rm = mix( rm, vec3( .16, .15, .14 ), far );
      // blinds and curtains
      float bl = 0.; vec3 blc = mix( vec3( .74, .71, .64 ), vec3( .52, .56, .60 ), rn.w );
      if ( typ == 0 ) { float dr = rn.y < .45 ? .06 : rn.w * .72; bl = smoothstep( 1. - dr - fw.y, 1. - dr + fw.y, wf.y ); blc *= .86 + .14 * sin( mt.y * 48. ) * ( 1. - far ); }
      else if ( typ == 1 && rn.w > .45 ) { float dr = ( rn.w - .4 ) * 1.35; bl = smoothstep( 1. - dr - fw.y, 1. - dr + fw.y, wf.y ) * .92; blc = vec3( .66, .67, .66 ) * ( .80 + .20 * sin( mt.y * 60. ) * ( 1. - far ) ); }
      bl *= 1. - far * .5;
      float dayAmt = 1. - uNight; vec3 dayL = vec3( .16, .17, .19 ) * ( .35 + shop * .30 ) * dayAmt * 1.9;
      vec3 lamp = warm * ( shop > .5 ? ( typ == 10 ? .36 : .95 ) : .85 ) * on * mix( .07 + .07 * shop, 1., uNight );
      vec3 inside = mix( rm * ( dayL + lamp * 2.1 ), blc * ( dayL * .9 + lamp * .30 ), bl );
      float cosV = max( dot( - eye, gN ), 0. ), Fr = .045 + .955 * pow( 1. - cosV, 5. );
      bool tower = sty == 3 || sty == 7 || sty == 8; vec3 tintG = sty == 7 ? vec3( .42, .46, .52 ) : ( tower ? vec3( .60, .70, .76 ) : vec3( .92, .97, .95 ) );
      gRoom = inside * tintG * ( 1. - Fr ) * ( 1. - gFrame ) * ( tower ? .62 : 1. );
      vec3 frC = sty == 2 ? vec3( .035, .045, .045 ) : ( tower || sty >= 4 || sty == 1 ) ? vec3( .05, .052, .056 ) : vec3( .70, .68, .62 );
      vec3 spC = sty == 8 ? vec3( .07, .055, .045 ) : vec3( .045, .060, .072 );
      diffuseColor.rgb = mix( vec3( .012 ), mix( frC, spC, step( fr, span ) ), gFrame );
      gPane = ( rn.xy - .5 ) * ( tower ? .020 : .030 ) + ( texture2D( uNoise, vWPos.xz * .06 + vWPos.y * .05 ).rg - .5 ) * ( tower ? .035 : .05 );`);
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .035 + uWet * .03, span > fr ? .12 : .45, gFrame );');
    f = f.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.;');
    f = f.replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( normalize( gN + ( T * gPane.x + B * gPane.y ) * ( 1. - gFrame ) * ( 1. - far * .7 ) ), 0. ) ).xyz );');
    f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif ( tower ) material.specularColor = mix( vec3( .20, .235, .26 ) * ( sty == 7 ? .55 : 1. ), vec3( .05 ), fr );');
    f = f.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = gRoom;');
    s.fragmentShader = f;
  });
}

function foliage(tex, alpha) {
  M.uLeafA.value = alpha;
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .42, side: THREE.DoubleSide, roughness: .62, metalness: 0, envMapIntensity: .9 }); m.alphaToCoverage = true;
  return lit(m, 'leaf', (s) => {
    s.uniforms.uLeafA = M.uLeafA;
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute vec4 aLeaf; varying float vShade; uniform float uTime;\n#ifdef USE_INSTANCING\nattribute vec4 aInst;\n#endif\nvarying vec3 vLT;');
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( aLeaf.xyz * 2. - 1. );');
    s.vertexShader = inject(s.vertexShader, VBEGIN, `vShade = aLeaf.w; vLT = vec3( 1. ); vec3 wO = vec3( 0. );
      #ifdef USE_INSTANCING
        wO = instanceMatrix[3].xyz; float hu = fract( aInst.x * 9.7 ); vLT = vec3( .86 + .34 * hu, .90 + .20 * fract( hu * 3.3 ), .8 + .3 * fract( hu * 7.1 ) );
      #endif
      { float w = sin( uTime * 1.3 + wO.x * .3 + wO.z * .2 + position.y * .35 ) * .5 + sin( uTime * 2.9 + position.x * 1.7 + position.z * 1.3 + wO.x ) * .28; transformed.xz += w * vec2( .055, .035 ) * clamp( position.y * .16, 0., 1.4 ); }`);
    let f = s.fragmentShader;
    f = inject(f, FHEAD, 'varying float vShade; varying vec3 vLT; uniform sampler2D uLeafA; vec3 gSun;');
    f = f.replace('#include <alphamap_fragment>', 'vec2 lf = fwidth( vMapUv ) * 1024.; float lod = max( 0., log2( max( lf.x, lf.y ) ) ); diffuseColor.a = texture2D( uLeafA, vMapUv ).r * ( 1. + lod * .32 ); diffuseColor.rgb *= vLT * mix( .42, 1.08, vShade );');
    f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal ); nonPerturbedNormal = normal;');
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 L = directionalLights[ 0 ].direction; float th = pow( max( dot( - geometryViewDir, L ), 0. ), 3. ) * .75 + .10; reflectedLight.directDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * vec3( 1.0, 1.0, .55 ) * RECIPROCAL_PI * th * vShade * sunShadow( vWPos, uSunDir ); }`);
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .66, .34, uWet );');
    s.fragmentShader = '#define EXTRA_AO mix( .35, 1., vShade )\n' + f;
  });
}

function signs(tex, name) {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: .42, metalness: 0 });
  return lit(m, name, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = pow( diffuseColor.rgb, vec3( 1.25 ) ) * uNight * 2.1; diffuseColor.rgb *= .85;'); });
}

function glow() {
  // lamps, beacons, neon and traffic signals. aKind picks the behaviour
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  return lit(m, 'glow', (s) => {
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute float aKind; flat varying float vK; flat varying vec4 vI;\n#ifdef USE_INSTANCING\nattribute vec4 aInst;\n#endif');
    s.vertexShader = inject(s.vertexShader, VBEGIN, 'vK = aKind; vI = vec4( 0. );\n#ifdef USE_INSTANCING\nvI = aInst;\n#endif');
    s.fragmentShader = inject(s.fragmentShader, FHEAD, 'flat varying float vK; flat varying vec4 vI;');
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      int k = int( vK + .5 ); vec3 e = vec3( 0. ); float n = uNight;
      if ( k == 0 ) e = mix( vec3( .62, .62, .58 ), vec3( 9., 6.4, 3.9 ), n );
      else if ( k == 1 ) e = vec3( 6., .22, .12 ) * ( .10 + .9 * smoothstep( .3, .7, sin( uTime * 2.4 + vI.x * 6. ) * .5 + .5 ) ) * ( .25 + .75 * n );
      else if ( k == 2 ) e = mix( vec3( .25, .65, .85 ), vec3( .6, 3.6, 5.4 ), n ) * ( .92 + .08 * sin( uTime * 50. ) );
      else if ( k < 8 ) {
        float t = mod( uBeat + vI.y * 5.3 + vI.x * 11., 22. ); bool gr = t < 9., ye = t >= 9. && t < 11.; float on = k == 3 ? ( ! gr && ! ye ? 1. : 0. ) : k == 4 ? ( ye ? 1. : 0. ) : k == 5 ? ( gr ? 1. : 0. ) : 1.;
        vec3 c = k == 3 ? vec3( 1., .045, .03 ) : k == 4 ? vec3( 1., .50, .04 ) : k == 5 ? vec3( .05, 1., .52 ) : k == 6 ? ( gr ? vec3( .8, .9, 1. ) : vec3( 1., .30, .05 ) ) : vec3( .8, .9, 1. );
        e = c * ( .05 + on * ( k >= 6 ? 1.6 : 5.2 ) );
      }
      diffuseColor.rgb = e;`);
  });
}

function road(aniso) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  return lit(m, 'road', (s) => {
    Object.assign(s.uniforms, { uRoad: M.uRoad, uGC: M.uGC, uGN: M.uGN });
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute float aLayer; flat varying float vLay; varying vec2 vRU;');
    s.vertexShader = inject(s.vertexShader, VBEGIN, 'vLay = aLayer; vRU = uv;'); s.vertexShader = inject(s.vertexShader, '#include <project_vertex>', 'if ( transformed.z > 700. ) { float zv = mvPosition.z * ( 1. - .024 * smoothstep( 60., 420., - mvPosition.z ) ); gl_Position.z = ( projectionMatrix[2][2] * zv + projectionMatrix[3][2] ) / ( - zv ) * gl_Position.w; }');      // country roads stay on top of the coarser ground far away
    let f = s.fragmentShader;
    f = inject(f, FHEAD, 'uniform sampler2DArray uRoad, uGC, uGN; flat varying float vLay; varying vec2 vRU;');
    f = inject(f, '#include <fog_pars_fragment>', RIPPLE);
    f = f.replace('#include <map_fragment>', /* glsl */`
      vec3 rd = texture( uRoad, vec3( vRU, vLay ), uLod ).rgb; vec2 q = vWPos.xz; float dist = length( vViewPosition );
      vec3 a1 = texture( uGC, vec3( q / 3., 0. ), uLod ).rgb, a2 = texture( uGC, vec3( q.yx / 11.3 + .37, 0. ) ).rgb; vec3 nr = texture( uGN, vec3( q / 3., 0. ) ).rgb;
      float big = texture2D( uNoise, q * .017 ).r, fine = texture2D( uNoise, q * .37 ).b;
      a1 = mix( vec3( .058, .057, .055 ), a1, .52 ); vec3 asph = a1 * ( .62 + a2.g * 5.6 ) * ( rd.r * 2. ) * ( .82 + .36 * big ) * .98;
      float wear = .10 + .55 * smoothstep( .35, .75, texture2D( uNoise, q * .083 + .2 ).r ), aa = max( fwidth( rd.g ), fwidth( rd.b ) ) * .7 + .03;
      float grit = ( a1.g * 9. - .55 ) * .11 + ( fine - .5 ) * .34 * wear;
      float wh = smoothstep( .5 - aa, .5 + aa, rd.g - max( grit, 0. ) ), ye = smoothstep( .5 - aa, .5 + aa, rd.b - max( grit, 0. ) );
      float pn = max( wh, ye ) * ( 1. - .42 * wear * smoothstep( .45, .8, fine ) ); vec3 pc = mix( vec3( .74, .74, .71 ), vec3( .80, .47, .055 ), step( wh, ye ) ) * ( .62 + rd.r * .72 );
      diffuseColor.rgb = mix( asph, pc, pn * .94 );
      float low = texture2D( uNoise, q * .029 + .11 ).r * .62 + texture2D( uNoise, q * .13 ).r * .20 + ( 1. - rd.r ) * .36;
      float pud = smoothstep( .74 - .30 * uWet, .82 - .22 * uWet, low ) * step( .01, uWet );
      float damp = uWet * ( .55 + .45 * smoothstep( .3, .6, low ) );
      diffuseColor.rgb *= 1. - .50 * max( damp, pud );`);
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( clamp( nr.b * .98 - ( .5 - rd.r ) * .5, .45, 1. ), .60, pn ); roughnessFactor = mix( roughnessFactor, .30 + .16 * fine, damp ); roughnessFactor = mix( roughnessFactor, .035, pud );');
    f = f.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.;');
    f = f.replace('#include <normal_fragment_maps>', /* glsl */`
      { vec2 nm = ( nr.xy * 2. - 1. ) * 1.15 * smoothstep( 60., 6., dist ) * ( 1. - .55 * damp ) * ( 1. - .96 * pud ) * ( 1. - .5 * pn ); if ( uRain > 0. && dist < 45. ) nm += ripples( q ) * .42 * uRain * ( .25 + .75 * pud ) * smoothstep( 45., 20., dist );
        nm += ( texture2D( uNoise, q * .09 ).rb - .5 ) * .020; vec3 rN = inverseTransformDirection( normalize( vNormal ), viewMatrix ); normal = normalize( ( viewMatrix * vec4( normalize( rN + vec3( nm.x, 0., nm.y ) ), 0. ) ).xyz ); }`);
    f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if ( uReflOn > 0. && vWPos.y < .4 ) { vec4 rq = uReflM * vec4( vWPos, 1. ); vec2 ru = rq.xy / rq.w + vec2( wNsh.x, wNsh.z ) * vec2( .10, .16 ); float rl = material.roughness; vec3 rc = textureLod( uRefl, ru, .4 + rl * 9. ).rgb; radiance = mix( radiance, rc, uReflOn * smoothstep( .62, .22, rl ) ); }`);
    s.fragmentShader = f;
  });
}

function water() {
  const m = new THREE.MeshStandardMaterial({ color: 0x06242c, roughness: .07, metalness: 0 });
  return lit(m, 'water', (s) => {
    let f = s.fragmentShader;
    f = f.replace('#include <normal_fragment_maps>', /* glsl */`
      { vec2 p = vWPos.xz; float d = length( vViewPosition ), t = uTime; vec2 n = vec2( 0. );
        #define WV( sc, sp, am ) { vec2 e = vec2( .7 / 256., 0. ); vec2 u = p * sc + sp * t; float c = texture2D( uNoise, u ).r; n += vec2( texture2D( uNoise, u + e.xy ).r - c, texture2D( uNoise, u + e.yx ).r - c ) * am; }
        WV( .021, vec2( .008, .005 ), 5.5 ) WV( .055, vec2( -.012, .015 ), 3.2 ) WV( .16, vec2( .03, -.022 ), 1.5 ) n *= mix( 1., .30, smoothstep( 60., 900., d ) );
        if ( uRain > 0. ) n += ripples( p ) * .3 * smoothstep( 40., 10., d );
        normal = normalize( ( viewMatrix * vec4( normalize( vec3( - n.x, 1., - n.y ) ), 0. ) ).xyz ); }`);
    f = inject(f, '#include <fog_pars_fragment>', RIPPLE);
    f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      if ( uReflOn > 0. ) { vec4 rq = uReflM * vec4( vWPos.x, 0., vWPos.z, 1. ); vec2 ru = rq.xy / rq.w + wNsh.xz * vec2( .10, .22 ); radiance = mix( radiance, textureLod( uRefl, ru, 2.2 ).rgb, uReflOn * .8 * smoothstep( 1.25, .9, max( abs( ru.x - .5 ), abs( ru.y - .5 ) ) * 2. ) ); }`);
    s.fragmentShader = f;
  });
}

// ---------------------------------------------------------------- cars
const CUBE = /* glsl */`
	if ( uCubeOn > 0. ) { vec3 cr = textureLod( uCube, wR, 1. + material.roughness * 6. ).rgb; radiance = mix( radiance, cr, uCubeOn ); }
	#ifdef USE_CLEARCOAT
		if ( uCubeOn > 0. ) { vec3 wRc = inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ); clearcoatRadiance = mix( clearcoatRadiance, textureLod( uCube, wRc, .6 ).rgb, uCubeOn ); }
	#endif`;
/** Crash damage painted per corner of the mesh: x is scrapes, y is smashed glass and lamps. */
const HURTV = '\nattribute vec4 aHurt; varying vec2 vHurt;', HURTF = /* glsl */`
float scrape( vec3 p, vec3 n, float h, out vec3 under, out vec3 bump ) {
  vec3 an = abs( n ); vec2 q = an.x > max( an.y, an.z ) ? p.zy : an.z > an.y ? p.xy : p.xz;
  float st = texture2D( uNoise, vec2( q.x * .42, q.y * 5.5 ) ).r * .62 + texture2D( uNoise, vec2( q.x * 1.3 + .3, q.y * 15. ) ).g * .38, ch = texture2D( uNoise, q * 1.7 + .11 ).b, v = st * .72 + ch * .28;
  float t = mix( .82, .43, h ), m = smoothstep( t, t + .035, v ); under = mix( vec3( .34, .35, .36 ), vec3( .085, .082, .08 ), smoothstep( t + .05, t + .15, v ) );
  bump = ( vec3( texture2D( uNoise, q * .9 ).r, texture2D( uNoise, q * .9 + .37 ).r, texture2D( uNoise, q * .9 + .71 ).r ) - .5 ) * .55 * h; return m;
}
`;
const BEADS = /* glsl */`
vec2 beads( vec3 p, vec3 n ) { vec2 u = abs( n.y ) > .6 ? p.xz : ( abs( n.x ) > abs( n.z ) ? p.zy : p.xy ); u.y += abs( n.y ) > .6 ? 0. : uTime * .05; vec2 o = vec2( 0. ); for ( int k = 0; k < 2; k ++ ) { vec2 q = u * ( k == 0 ? 34. : 61. ), id = floor( q ), f = fract( q ) - .5; vec4 r = hash42( id ); vec2 d = f - ( r.xy - .5 ) * .5; float l = length( d ), R = .10 + .28 * r.z; o += d / R * smoothstep( R, R * .5, l ) * step( .45, r.w ); } return o; }`;
// bridge hangers are thinner than a pixel from the shore: keep them one pixel wide and fade them instead of letting them break up
function wire() {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(.50, .115, .065), roughness: .7, transparent: true, depthWrite: false });
  return lit(m, 'wire', (s) => {
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute vec2 aAxis; uniform float uVh; varying float vCov;');
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( vec3( .35, .8, .35 ) );');
    s.vertexShader = inject(s.vertexShader, VBEGIN, '{ vec4 mv = modelViewMatrix * vec4( aAxis.x, position.y, aAxis.y, 1. ); float want = max( 1., - mv.z * 1.35 / ( projectionMatrix[1][1] * uVh * .08 ) ); transformed.xz = aAxis + ( position.xz - aAxis ) * want; vCov = 1. / want; }');
    s.fragmentShader = inject(s.fragmentShader, FHEAD, 'varying float vCov;'); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= vCov;');
  });
}
// far hills: woods, dry grass and bare rock placed by noise, gullies in the light, house lights after dark
function hill() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  return lit(m, 'hill', (s) => {
    let f = s.fragmentShader;
    f = inject(f, '#include <fog_pars_fragment>', 'float hillN( vec2 p ) { return texture2D( uNoise, p * .0019 ).g * 95. + texture2D( uNoise, p * .0071 ).g * 26.; }');
    f = f.replace('#include <map_fragment>', `
      float hA = texture2D( uNoise, vWPos.xz * .0010 + vWPos.y * .0009 ).r, hB = texture2D( uNoise, vWPos.xz * .0043 + vWPos.y * .0021 ).g, hC = texture2D( uNoise, vWPos.xz * .017 + vWPos.y * .011 ).b;
      float wood = smoothstep( .44, .60, hA * .62 + hB * .22 + hC * .30 - vWPos.y * .00030 );
      diffuseColor.rgb = mix( mix( vec3( .20, .165, .080 ), vec3( .125, .130, .055 ), hB ) * ( .8 + .4 * hC ), mix( vec3( .012, .022, .010 ), vec3( .050, .068, .026 ), hC * hC ), wood );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .17, .150, .125 ) * ( .7 + .6 * hC ), smoothstep( .74, .92, hB ) * ( 1. - wood ) * .8 );`);
    f = f.replace('#include <normal_fragment_maps>', '{ vec3 hn = inverseTransformDirection( normal, viewMatrix ); float e = 9., h0 = hillN( vWPos.xz ); hn = normalize( hn + vec3( h0 - hillN( vWPos.xz + vec2( e, 0. ) ), 0., h0 - hillN( vWPos.xz + vec2( 0., e ) ) ) / e * .55 ); normal = normalize( ( viewMatrix * vec4( hn, 0. ) ).xyz ); }');
    f = f.replace('#include <emissivemap_fragment>', 'if ( uNight > .05 ) { vec2 hq = vec2( atan( vWPos.z, vWPos.x ) * 95., vWPos.y / 11. ), hi = floor( hq ); vec4 hr = hash42( hi + 41. ); float on = step( .80, hr.z ) * smoothstep( 150., 8., vWPos.y ) * smoothstep( .42, .60, texture2D( uNoise, hi * .011 ).r ); vec2 hd = ( fract( hq ) - .5 - ( hr.xy - .5 ) * .7 ) * vec2( 1.7, 1. ); totalEmissiveRadiance += mix( vec3( 1., .60, .28 ), vec3( .75, .88, 1. ), step( .8, hr.w ) ) * on * smoothstep( .17, .03, length( hd ) ) * uNight * 1.7; }');
    f = f.replace('#include <fog_fragment>', 'vec3 hF = gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb = mix( hF, gl_FragColor.rgb, .80 );');
    s.fragmentShader = f;
  });
}
// from the driver's seat everything above the eye is stretched upwards, so that the windscreen is tall: pivot height, stretch up, stretch sideways
const TALL = ' uniform vec3 uWs;', TALLB = ' if ( position.y > uWs.x ) { transformed.y = uWs.x + ( position.y - uWs.x ) * uWs.y; transformed.x *= 1. + ( uWs.z - 1. ) * min( 1., ( position.y - uWs.x ) * 14. ); }', wsU = () => ({ value: new THREE.Vector3(99, 1, 1) });
export function paint(opts = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x9b1111, roughness: .38, metalness: .35, clearcoat: 1, clearcoatRoughness: .025 });
  m.userData.u = { uFlake: { value: .6 }, uPearl: { value: new THREE.Color(0, 0, 0) }, uStripe: { value: new THREE.Vector4(1, 1, 1, 0) }, uWs: wsU() };
  return lit(m, 'paint' + (opts.cube ? 1 : 0), (s) => {
    Object.assign(s.uniforms, m.userData.u, { uCube: M.uCube, uCubeOn: M.uCubeOn });
    s.vertexShader = inject(s.vertexShader, VHEAD, 'varying vec3 vOP; varying vec3 vON;' + TALL + HURTV); s.vertexShader = inject(s.vertexShader, VBEGIN, 'vOP = position; vON = normal; vHurt = aHurt.xy;' + TALLB);
    let f = s.fragmentShader;
    f = inject(f, FHEAD, 'varying vec2 vHurt; varying vec3 vOP; varying vec3 vON; uniform float uFlake, uCubeOn; uniform vec3 uPearl; uniform vec4 uStripe; uniform samplerCube uCube;');
    f = inject(f, '#include <fog_pars_fragment>', BEADS + HURTF);
    f = f.replace('#include <map_fragment>', `
      if ( uStripe.w > .5 ) { float x = abs( vOP.x ), e = fwidth( vOP.x ); float st = smoothstep( .055 - e, .055 + e, x ) * smoothstep( .255 + e, .255 - e, x ) * step( .15, vON.y + step( .0, - abs( vON.x ) + .35 ) * .5 ); diffuseColor.rgb = mix( diffuseColor.rgb, uStripe.rgb, st ); }
      float ndv0 = saturate( dot( normalize( vNormal ), normalize( vViewPosition ) ) ); diffuseColor.rgb = mix( diffuseColor.rgb, uPearl, dot( uPearl, vec3( 1. ) ) > 0. ? pow( 1. - ndv0, 1.6 ) * .85 : 0. );
      vec3 hN = vec3( 0. ); float scr = 0.; if ( vHurt.x > .004 ) { vec3 u; scr = scrape( vOP, vON, vHurt.x, u, hN ); diffuseColor.rgb = mix( diffuseColor.rgb * ( 1. - .42 * vHurt.x ), u, scr ); }`);
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, .56, max( scr, vHurt.x * .35 ) );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix( metalness, .55, scr );');
    f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= ( 1. - scr ) * ( 1. - .55 * vHurt.x ); material.clearcoatRoughness = max( material.clearcoatRoughness, .30 * vHurt.x );');
    f = f.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nif ( vHurt.x > .004 ) clearcoatNormal = normalize( clearcoatNormal + ( viewMatrix * vec4( hN, 0. ) ).xyz );\nif ( uRain > 0. ) { vec2 bd = beads( vOP, vON ) * .20 * uRain * smoothstep( 22., 5., length( vViewPosition ) ); clearcoatNormal = normalize( clearcoatNormal + ( viewMatrix * vec4( bd.x, 0., bd.y, 0. ) ).xyz ); }');
    f = f.replace('#include <normal_fragment_maps>', `if ( uFlake > 0. ) { vec3 fp = vOP * 520.; vec3 id = floor( fp ); vec4 r = hash42( id.xy + id.z * 17.3 ); float k = smoothstep( 9., 2.2, length( vViewPosition ) ); normal = normalize( normal + ( r.xyz - .5 ) * .13 * uFlake * k ); } if ( vHurt.x > .004 ) normal = normalize( normal + ( viewMatrix * vec4( hN, 0. ) ).xyz );`);
    f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + (opts.cube ? CUBE : ''));
    f = f.replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.a = ' + (opts.cube ? '0.;' : '.35;'));      // read by the motion blur
    s.fragmentShader = f;
  });
}
export function trim(opts = {}) {
  // everything on a car that is not paint or glass: colour, roughness, metalness and lamp type are per vertex
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff });
  m.userData.u = { uLamps: { value: new THREE.Vector4(0, 0, 0, 0) }, uIn: { value: 0 }, uWs: wsU() };      // head, tail, brake, reverse
  return lit(m, 'trim' + (opts.cube ? 1 : 0) + (opts.inst ? 1 : 0), (s) => {
    Object.assign(s.uniforms, m.userData.u, { uCube: M.uCube, uCubeOn: M.uCubeOn });
    s.vertexShader = inject(s.vertexShader, VHEAD, `attribute vec4 aSurf; attribute vec3 aCol; varying vec3 vCl; varying vec3 vSf; flat varying vec4 vLm; uniform vec4 uLamps;${TALL}${HURTV}${opts.inst ? '\nattribute vec4 aLamp;' : ''}`);
    s.vertexShader = inject(s.vertexShader, VBEGIN, `vCl = aCol; vSf = aSurf.xyz; vLm = ${opts.inst ? 'aLamp' : 'uLamps'}; vHurt = aHurt.xy;${TALLB}`);
    let f = s.fragmentShader;
    f = inject(f, FHEAD, 'varying vec2 vHurt; varying vec3 vCl; varying vec3 vSf; flat varying vec4 vLm; uniform float uCubeOn, uIn; uniform samplerCube uCube;');
    f = f.replace('#include <map_fragment>', 'diffuseColor.rgb = mix( vCl, vec3( .05, .048, .045 ), vHurt.x * .55 ); diffuseColor.rgb = diffuseColor.rgb * ( 1. + 1.3 * uIn ) + .006 * uIn;');
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( vSf.x, .7, vHurt.x * .8 );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSf.y;');
    f = f.replace('#include <emissivemap_fragment>', `{ int k = int( vSf.z * 255. + .5 ); if ( k == 1 ) totalEmissiveRadiance = vec3( .88, .95, 1.08 ) * ( .55 + min( vLm.x, 1.25 ) * 9. ); else if ( k == 2 ) totalEmissiveRadiance = vec3( 1., .035, .022 ) * ( .10 + vLm.y * 1.5 + vLm.z * 6.5 ); else if ( k == 3 ) totalEmissiveRadiance = vec3( 1., .36, .03 ) * .10; else if ( k == 4 ) totalEmissiveRadiance = vec3( .9, .95, 1. ) * vLm.w * 4.; else if ( k == 5 ) totalEmissiveRadiance = vec3( 1., .55, .08 ) * 1.6; else if ( k == 6 || k == 7 ) { float on = step( 1.5, vLm.x ), f = step( .5, fract( uTime * 2.2 + ( k == 7 ? .5 : 0. ) ) ) * step( .35, fract( uTime * 9. ) ); totalEmissiveRadiance = ( k == 6 ? vec3( 1., .03, .02 ) : vec3( .04, .12, 1. ) ) * ( .05 + on * f * 16. ); } totalEmissiveRadiance *= 1. - smoothstep( .30, .42, vHurt.y ) * .985; if ( k == 0 ) totalEmissiveRadiance += ( vCl * .10 + .0011 ) * uIn * uNight; }`);
    f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + (opts.cube ? CUBE : ''));
    f = f.replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.a = ' + (opts.cube ? '0.;' : '.35;'));      // read by the motion blur
    s.fragmentShader = f;
  });
}
export function carGlass(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .02, metalness: 0, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.userData.u = { uBust: { value: 0 }, uWs: wsU() };      // 1: the side windows are gone and the windscreen is thin
  return lit(m, 'cglass' + (opts.cube ? 1 : 0), (s) => {
    Object.assign(s.uniforms, m.userData.u, { uCube: M.uCube, uCubeOn: M.uCubeOn });
    s.vertexShader = inject(s.vertexShader, VHEAD, 'attribute vec4 aGl; varying vec4 vGl; varying vec3 vOP; varying vec3 vON;' + TALL + HURTV); s.vertexShader = inject(s.vertexShader, VBEGIN, 'vGl = aGl; vOP = position; vON = normal; vHurt = aHurt.xy;' + TALLB);
    let f = s.fragmentShader;
    f = inject(f, FHEAD, 'varying vec2 vHurt; varying vec4 vGl; varying vec3 vOP; varying vec3 vON; uniform float uCubeOn, uBust; uniform samplerCube uCube;');
    f = inject(f, '#include <fog_pars_fragment>', BEADS);
    f = f.replace('#include <map_fragment>', `diffuseColor = vGl; if ( uBust > .5 && vGl.a > .5 && vGl.a < .61 ) { if ( abs( vON.x ) > .45 ) { vec2 q = vOP.zy * 8., ip = floor( q ), fp = fract( q ); float d1 = 9., k = 0.; for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec2 g = vec2( i, j ); vec4 h = hash42( ip + g + 7. ); vec2 r = g + h.xy - fp; float d = dot( r, r ); if ( d < d1 ) { d1 = d; k = h.z; } } if ( k < .93 ) discard; } else diffuseColor.a *= .6; }
      if ( vHurt.y > .10 ) {
      vec3 an = abs( vON ); vec2 q = ( an.x > max( an.y, an.z ) ? vOP.zy : an.z > an.y ? vOP.xy : vOP.xz ) * 8.5, ip = floor( q ), fp = fract( q ); float d1 = 9., d2 = 9.;
      for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) { vec2 g = vec2( i, j ); vec4 h = hash42( ip + g + 31. ); vec2 r = g + h.xy - fp; float d = dot( r, r ); if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d; }
      float e = sqrt( d2 ) - sqrt( d1 ), w = fwidth( q.x ) + fwidth( q.y ), c = smoothstep( .10, .45, vHurt.y ), ln = smoothstep( .030 + w * .6, 0., e ) * c;
      diffuseColor = mix( mix( diffuseColor, vec4( .42, .45, .47, .55 ), c * .28 ), vec4( .80, .84, .87, .92 ), ln ); }`);
    f = f.replace('#include <normal_fragment_maps>', 'if ( uRain > 0. ) { vec2 bd = beads( vOP * .8, vON ) * .30 * uRain * smoothstep( 22., 5., length( vViewPosition ) ); normal = normalize( normal + ( viewMatrix * vec4( bd.x, 0., bd.y, 0. ) ).xyz ); }');
    f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + (opts.cube ? CUBE : ''));
    f = f.replace('#include <opaque_fragment>', 'gl_FragColor = vec4( totalDiffuse * diffuseColor.a + totalSpecular, diffuseColor.a );').replace('#include <fog_fragment>', '');
    s.fragmentShader = f;
  });
}

export function makeMaterials(t) {
  S.wall = layered('wall', M.uWC, M.uWN, M.uTile, M.uTile.value.length, false);
  S.ground = layered('ground', M.uGC, M.uGN, M.uTileG, M.uTileG.value.length, true);
  S.glass = windows(); S.leaf = foliage(t.leaves, t.leavesA); S.sign = signs(t.signs, 'sign'); S.bill = signs(t.bills, 'bill'); S.glow = glow(); S.road = road(); S.sea = water(); S.cable = wire(); S.hill = hill();
}
