// Graphics core: shared shader uniforms, sun shadows, sky, reflections and the film-style final image.
import * as THREE from 'three';

const V3 = THREE.Vector3;
export const LAYER = { MAIN: 0, LITE: 1 };   // LITE = simplified scene used for mirror and car reflections

// ---------------------------------------------------------------- uniforms every material shares
export const U = {
  uTime: { value: 0 }, uBeat: { value: 0 }, uSunDir: { value: new V3(0, 1, 0) }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
  uFog: { value: new THREE.Vector4(.0011, 60, 1, 0) },            // density, height falloff (m), sky tint amount, spare
  uBounce: { value: new THREE.Color(.1, .1, .1) },                 // light reflected between buildings
  uSpecBlock: { value: new THREE.Color(.05, .05, .05) },           // what a mirror sees when it faces a wall
  uVis: { value: null }, uLights: { value: null }, uNoise: { value: null }, uSky: { value: null },
  uShN: { value: null }, uShF: { value: null }, uShNM: { value: new THREE.Matrix4() }, uShFM: { value: new THREE.Matrix4() },
  uShP: { value: new THREE.Vector4(1 / 2048, 1 / 4096, .6, 1) },     // texel near, texel far, turn of the sample ring, strength
  uLod: { value: 0 },                                              // sharper textures when frames are blended together
  uHeadP: { value: new THREE.Vector4(0, -99, 0, 0) }, uHeadD: { value: new V3(0, 0, 1) },
  uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uCityGlow: { value: 1 },
  uVh: { value: 720 },                                             // frame height in pixels, for wires thinner than one
};

// ---------------------------------------------------------------- shader library added to every lit material
const C = THREE.ShaderChunk;
C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
varying vec3 vWPos;
#endif`;
C.fog_vertex = /* glsl */`
#ifdef USE_FOG
vec4 wpF = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
wpF = instanceMatrix * wpF;
#endif
vWPos = ( modelMatrix * wpF ).xyz;
#endif`;
export const COMMON = /* glsl */`
uniform float uTime, uBeat, uNight, uWet, uRain, uReflOn, uCityGlow, uLod;
uniform vec4 uFog, uShP, uHeadP;
uniform vec3 uSunDir, uBounce, uSpecBlock, uHeadD;
uniform sampler2D uVis, uLights, uNoise, uSky, uRefl;
uniform sampler2DShadow uShN, uShF;
uniform mat4 uShNM, uShFM, uReflM;
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
vec4 hash42( vec2 p ) { vec4 q = fract( vec4( p.xyxy ) * vec4( .1031, .1030, .0973, .1099 ) ); q += dot( q, q.wzxy + 33.33 ); return fract( ( q.xxyz + q.yzzw ) * q.zywx ); }
vec3 skyAt( vec3 d, float lod ) { return textureLod( uSky, vec2( atan( d.z, d.x ) * .15915494 + .5, acos( clamp( d.y, -1., 1. ) ) * .31830989 ), lod ).rgb; }
float sunShadow( vec3 p, vec3 n ) {
	float ndl = max( dot( n, uSunDir ), 0. );
	if ( ndl <= 0. ) return 1.;
	float tx = max( 1., uShP.x * 2048. ); vec3 q = ( uShNM * vec4( p + n * ( .035 + .10 * ( 1. - ndl ) ) * tx, 1. ) ).xyz;
	vec2 e = abs( q.xy - .5 );
	float w = smoothstep( .5, .43, max( e.x, e.y ) ) * step( q.z, 1. );
	float a = uShP.z, near = 1., far = 1.;
	if ( w > 0. ) {
		near = 0.;
		for ( int i = 0; i < SH_TAPS; i ++ ) {
			float r = sqrt( ( float( i ) + .5 ) / float( SH_TAPS ) ), t = float( i ) * 2.3999632 + a;
			near += texture( uShN, vec3( q.xy + vec2( cos( t ), sin( t ) ) * r * uShP.x * ( SH_TAPS > 5 ? 1.9 : 1.25 ), q.z - .00022 * tx ) );
		}
		near /= float( SH_TAPS );
	}
	if ( w < 1. ) {
		vec3 f = ( uShFM * vec4( p + n * ( .25 + .5 * ( 1. - ndl ) ), 1. ) ).xyz;
		if ( all( lessThan( abs( f - .5 ), vec3( .499 ) ) ) ) {
			far = 0.;
			for ( int i = 0; i < 4; i ++ ) { float t = float( i ) * 1.5707963 + a; far += texture( uShF, vec3( f.xy + vec2( cos( t ), sin( t ) ) * uShP.y * 1.1, f.z - .0008 ) ); }
			far *= .25;
		}
	}
	return mix( 1., mix( far, near, w ), uShP.w );
}
float skyVis( vec3 p, vec3 n ) {
	vec2 uv = ( p.xz + n.xz * 1.6 ) / 1024. + .5;
	vec3 v = texture2D( uVis, uv ).rgb;
	float y = max( p.y, 0. );
	float a = y < 11. ? mix( v.r, v.g, y / 11. ) : ( y < 32. ? mix( v.g, v.b, ( y - 11. ) / 21. ) : mix( v.b, 1., clamp( ( y - 32. ) / 90., 0., 1. ) ) );
	vec2 o = abs( uv - .5 );
	return mix( a, 1., smoothstep( .46, .5, max( o.x, o.y ) ) );
}
vec3 cityLight( vec3 p, vec3 n ) {
	if ( uNight < .01 ) return vec3( 0. );
	vec2 q = p.xz + n.xz * 1.3, u = p.z < 420. ? clamp( q / 1024. + .5, .0008, .9992 ) * vec2( .5, 1. ) : clamp( ( q + vec2( 900., -420. ) ) / vec2( 1800., 1980. ), .0008, .9992 ) * vec2( .5, 1. ) + vec2( .5, 0. );
	vec3 c = texture2D( uLights, u ).rgb;
	c *= c * 19.;
	return c * ( .30 + .70 * max( n.y, 0. ) ) * ( p.z < 420. ? exp( - max( p.y - 1.5, 0. ) * .17 ) : .8 ) * uNight * uCityGlow;
}
float beam( vec3 p, out vec3 l ) {
	vec3 d = p - uHeadP.xyz; float r = length( d ); l = - d / r; d /= r;
	float f = dot( d, uHeadD ); if ( f < .35 ) return 0.;
	vec3 s = normalize( cross( vec3( 0., 1., 0. ), uHeadD ) ); vec3 u = cross( uHeadD, s );
	float x = dot( d, s ) / f, y = dot( d, u ) / f;
	float b = exp( - x * x * 4.2 ) * smoothstep( .055 + .03 * smoothstep( .0, .2, x ), -.02, y ) * smoothstep( -.62, -.10, y );
	b += .9 * exp( - x * x * 26. - ( y + .045 ) * ( y + .045 ) * 260. );
	return b * uHeadP.w / ( 1. + r * r * .010 + r * .06 );
}
vec3 fogIt( vec3 c, vec3 p ) {
	vec3 v = p - cameraPosition; float d = length( v ); v /= d;
	float h = exp( - max( p.y + cameraPosition.y, 0. ) * .5 / uFog.y );
	float f = 1. - exp( - d * uFog.x * mix( .35, 1., h ) );
	vec3 fc = skyAt( normalize( vec3( v.x, max( v.y, .02 ), v.z ) ), 5. ) * uFog.z;
	fc += uNight * uCityGlow * vec3( .050, .034, .022 ) * h * smoothstep( 700., 200., length( p.xz ) );
	return mix( c, fc, f );
}`;
C.fog_pars_fragment = `
#ifdef USE_FOG
varying vec3 vWPos;
${COMMON}
#endif`;
C.fog_fragment = `
#ifdef USE_FOG
gl_FragColor.rgb = fogIt( gl_FragColor.rgb, vWPos );
#endif`;
// sun with our own two-range shadow maps, plus the player's headlamps
C.lights_fragment_begin = C.lights_fragment_begin.replace(/#if \( NUM_DIR_LIGHTS > 0 \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	directLight.direction = directionalLights[ 0 ].direction;
	directLight.color = directionalLights[ 0 ].color;
	directLight.visible = true;
	#ifdef USE_FOG
		vec3 wNgeo = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
		directLight.color *= sunShadow( vWPos, wNgeo );
	#endif
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	#ifdef USE_FOG
	if ( uHeadP.w > 0. ) {
		vec3 hl; float hb = beam( vWPos, hl );
		if ( hb > .002 ) {
			directLight.direction = normalize( ( viewMatrix * vec4( hl, 0. ) ).xyz );
			directLight.color = vec3( .92, .97, 1.08 ) * hb;
			RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
	}
	#endif
#endif`);
// sky light is dimmed by how much sky each spot can see; mirrors see walls instead of sky inside street canyons
C.lights_fragment_maps = /* glsl */`
#if defined( RE_IndirectDiffuse )
	#ifdef USE_FOG
		vec3 wNsh = inverseTransformDirection( geometryNormal, viewMatrix );
		float skyV = skyVis( vWPos, wNgeo );
		#ifdef EXTRA_AO
			skyV *= EXTRA_AO;
		#endif
		irradiance += cityLight( vWPos, wNsh );
		irradiance += uBounce * ( 1.05 - skyV ) * ( .75 - .25 * wNsh.y );
	#else
		float skyV = 1.;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		iblIrradiance += getIBLIrradiance( geometryNormal ) * skyV;
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	vec3 envS = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#ifdef USE_FOG
		vec3 wR = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
		float hz = sqrt( max( 1. - skyV, 0. ) );
		float open = smoothstep( hz - .12 - material.roughness * .5, hz + .10 + material.roughness * .5, wR.y + .06 );
		vec3 wallS = uSpecBlock * ( .55 + .9 * texture2D( uNoise, vWPos.xz * .02 + wR.xz * .35 + wR.y * .3 ).r );
		wallS += uNight * uCityGlow * vec3( 1., .62, .32 ) * .10 * step( .68, texture2D( uNoise, vec2( atan( wR.z, wR.x ) * 1.3, wR.y * 2.2 ) ).g ) * ( 1. - material.roughness );
		envS = mix( wallS, envS, open );
	#endif
	radiance += envS;
	#ifdef USE_CLEARCOAT
		vec3 envC = getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
		#ifdef USE_FOG
			envC = mix( wallS, envC, open );
		#endif
		clearcoatRadiance += envC;
	#endif
#endif`;

export const Q = { taps: 6, samples: 4 };

/** Give a material the shared uniforms, then let `edit(shader)` change its code. */
export function lit(mat, key, edit, extra = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, extra);
    s.fragmentShader = `#define SH_TAPS ${Q.taps}\n` + s.fragmentShader;
    edit && edit(s);
  };
  mat.customProgramCacheKey = () => key + Q.taps;
  return mat;
}
export const inject = (src, at, code, after = true) => {
  if (!src.includes(at)) throw new Error('shader hook missing: ' + at);
  return src.replace(at, after ? at + '\n' + code : code + '\n' + at);
};

// ---------------------------------------------------------------- fullscreen helper
const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const quad = new THREE.Mesh(tri); quad.frustumCulled = false; quadScene.add(quad);
export function pass(renderer, mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
export const fsq = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });

// ---------------------------------------------------------------- sky: real scattering plus lit clouds, baked once per time of day
const SKY = /* glsl */`
varying vec2 vUv; uniform sampler2D uNoise; uniform vec3 uSun; uniform vec4 uSkyP; uniform vec4 uCloud; uniform vec3 uMoon;
const float PI = 3.14159265, R0 = 6360e3, R1 = 6420e3;
vec2 sph( vec3 o, vec3 d, float r ) { float b = dot( o, d ), c = dot( o, o ) - r * r, h = b * b - c; if ( h < 0. ) return vec2( 1e9, -1e9 ); h = sqrt( h ); return vec2( - b - h, - b + h ); }
const vec3 BR = vec3( 5.8e-6, 13.5e-6, 33.1e-6 ), OZ = vec3( .65e-6, 1.88e-6, .085e-6 );
vec3 trans( vec3 p, vec3 l, float mie ) {
	float t = sph( p, l, R1 ).y, s = t / 7.; vec3 od = vec3( 0. );
	for ( int i = 0; i < 7; i ++ ) { float h = length( p + l * s * ( float( i ) + .5 ) ) - R0; if ( h < 0. ) return vec3( 0. ); od += vec3( exp( - h / 8e3 ), exp( - h / 1.2e3 ), max( 0., 1. - abs( h - 25e3 ) / 15e3 ) ) * s; }
	return exp( - ( BR * od.x + mie * 1.1 * od.y + OZ * od.z ) );
}
vec3 atmos( vec3 d, vec3 sun, float mie, float power ) {
	vec3 o = vec3( 0., R0 + 60., 0. ); float t = sph( o, d, R1 ).y; vec2 g = sph( o, d, R0 ); if ( g.x > 0. ) t = min( t, g.x );
	const int N = 18; float mu = dot( d, sun ), G = .78; vec3 sR = vec3( 0. ), sM = vec3( 0. ); float oR = 0., oM = 0., oO = 0., pt = 0.;
	for ( int i = 0; i < N; i ++ ) {
		float x = float( i + 1 ) / float( N ), nt = t * x * x, s = nt - pt; vec3 p = o + d * ( pt + s * .5 ); pt = nt;
		float h = length( p ) - R0, r = exp( - h / 8e3 ) * s, m = exp( - h / 1.2e3 ) * s; oR += r; oM += m; oO += max( 0., 1. - abs( h - 25e3 ) / 15e3 ) * s;
		vec3 a = exp( - ( BR * oR + mie * 1.1 * oM + OZ * oO ) ) * trans( p, sun, mie ); sR += a * r; sM += a * m;
	}
	float pR = 3. / ( 16. * PI ) * ( 1. + mu * mu ), pM = 3. / ( 8. * PI ) * ( ( 1. - G * G ) * ( 1. + mu * mu ) ) / ( ( 2. + G * G ) * pow( 1. + G * G - 2. * G * mu, 1.5 ) );
	vec3 ms = BR * sR * .35 + mie * sM * .10;      // cheap multiple scattering lift
	return power * ( BR * pR * sR + mie * pM * sM + ms * .12 );
}
float n2( vec2 p ) { return texture2D( uNoise, p ).r; }
float dens( vec3 p ) {
	float h = ( p.y - 1500. ) / 1300.; if ( h < 0. || h > 1. ) return 0.;
	vec2 q = p.xz * .00006 + uCloud.zw;
	float b = n2( q ) * .62 + n2( q * 2.7 + .31 ) * .26 + n2( q * 7.1 + h * .15 ) * .12;
	float prof = smoothstep( 0., .16, h ) * smoothstep( 1., .35, h );
	float c = smoothstep( 1. - uCloud.x, 1. - uCloud.x + .30, b * ( .72 + .28 * prof ) ) * prof;
	if ( c <= 0. ) return 0.;
	float e = texture2D( uNoise, p.xz * .0011 + p.y * .0007 ).g * .6 + texture2D( uNoise, p.xz * .0034 - p.y * .0016 ).b * .4;
	return max( 0., c - ( 1. - c ) * e * .75 ) * uCloud.y;
}
float hg( float m, float g ) { return ( 1. - g * g ) / pow( 1. + g * g - 2. * g * m, 1.5 ) / ( 4. * PI ); }
void main() {
	float th = vUv.y * PI, ph = ( vUv.x - .5 ) * 2. * PI; vec3 d = vec3( sin( th ) * cos( ph ), cos( th ), sin( th ) * sin( ph ) );
	vec3 dd = normalize( vec3( d.x, max( d.y, .0 ) + .004, d.z ) );
	vec3 col = atmos( dd, uSun, uSkyP.x, uSkyP.y );
	vec3 night = mix( vec3( .010, .016, .034 ), vec3( .0025, .0045, .012 ), pow( max( dd.y, 0. ), .45 ) );
	vec3 glow = vec3( .085, .052, .030 ) * exp( - max( dd.y, 0. ) * 7. );
	col += ( night + glow ) * uSkyP.z;
	float ct = 1.; vec3 cc = vec3( 0. );
	if ( d.y > .015 && uCloud.x > .01 ) {
		float t0 = 1500. / dd.y, t1 = 2800. / dd.y; const int M = 26; float s = min( ( t1 - t0 ) / float( M ), 900. ); float t = t0 + s * fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( .0671, .00584 ) ) ) );
		float mu = dot( dd, uSun ); vec3 o = vec3( 0., R0 + 1800., 0. ); vec3 sc = trans( o, uSun, uSkyP.x ) * uSkyP.y; vec3 amb = atmos( vec3( 0., 1., 0. ), uSun, uSkyP.x, uSkyP.y ) * 1.4 + ( night * 2.5 + vec3( .055, .036, .024 ) ) * uSkyP.z;
		float ph2 = mix( hg( mu, .72 ), hg( mu, -.18 ), .45 );
		for ( int i = 0; i < M; i ++ ) {
			vec3 p = dd * t; float r = dens( p );
			if ( r > .001 ) {
				float ld = 0.; for ( int j = 1; j < 6; j ++ ) { float q = float( j ); ld += dens( p + uSun * 55. * q * q * .55 ) * 55. * ( q * .9 ); }
				float hh = ( p.y - 1500. ) / 1300.;
				vec3 L = sc * ( exp( - ld * .010 ) * ph2 * 1.35 + exp( - ld * .0022 ) * .055 ) + amb * ( .30 + .70 * hh );
				float a = 1. - exp( - r * s * .011 ); cc += ct * a * L; ct *= 1. - a; if ( ct < .02 ) break;
			}
			t += s;
		}
		float hz = smoothstep( .015, .16, d.y ); cc *= hz; ct = mix( 1., ct, hz );
	}
	col = col * ct + cc;
	if ( d.y < 0. ) col = mix( col, col * uSkyP.w, smoothstep( 0., -.12, d.y ) );
	gl_FragColor = vec4( min( col, vec3( 60. ) ), ct );
}`;

export class Sky {
  constructor(renderer, w = 2048) {
    this.r = renderer;
    this.rt = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
    this.mat = fsq(SKY, { uNoise: U.uNoise, uSun: { value: new V3() }, uMoon: { value: new V3() }, uSkyP: { value: new THREE.Vector4(4e-6, 22, 0, .5) }, uCloud: { value: new THREE.Vector4(.4, 1, 0, 0) } });
    U.uSky.value = this.rt.texture;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
      uniforms: { uSky: U.uSky, uSunDir: { value: new V3() }, uDisc: { value: new THREE.Color() }, uStars: { value: 0 }, uTime: U.uTime, uDiscS: { value: .99994 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position * 900., 1. ); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */`
      varying vec3 vD; uniform sampler2D uSky; uniform vec3 uSunDir, uDisc; uniform float uStars, uTime, uDiscS;
      float h( vec3 p ) { p = fract( p * .3183099 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
      void main() {
        vec3 d = normalize( vD ); vec2 uv = vec2( atan( d.z, d.x ) * .15915494 + .5, acos( clamp( d.y, -1., 1. ) ) * .31830989 );
        vec2 px = .8 / vec2( textureSize( uSky, 0 ) ), py = vec2( px.x, - px.y ); vec4 s = .25 * ( textureLod( uSky, uv + px, 0. ) + textureLod( uSky, uv - px, 0. ) + textureLod( uSky, uv + py, 0. ) + textureLod( uSky, uv - py, 0. ) ); vec3 c = s.rgb; float m = dot( d, uSunDir );
        c += uDisc * s.a * ( smoothstep( uDiscS, uDiscS + .00003, m ) + .0022 * pow( max( m, 0. ), 900. ) );
        if ( uStars > 0. && d.y > 0. ) { vec3 q = floor( d * 210. ); float r = h( q ); vec3 f = fract( d * 210. ) - .5; if ( r > .9925 ) c += uStars * s.a * ( .35 + 2.6 * fract( r * 91.7 ) ) * smoothstep( .30, .0, length( f ) ) * ( .8 + .2 * sin( uTime * 3. + r * 900. ) ) * smoothstep( .02, .3, d.y ) * mix( vec3( .7, .8, 1. ), vec3( 1., .85, .7 ), fract( r * 37. ) ); }
        gl_FragColor = vec4( c, 1. );
      }`,
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.layers.enableAll();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { uSky: U.uSky, uGround: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
      fragmentShader: 'varying vec3 vD; uniform sampler2D uSky; uniform vec3 uGround; void main(){ vec3 d = normalize( vD ); vec3 s = textureLod( uSky, vec2( atan( d.z, d.x ) * .15915494 + .5, acos( clamp( d.y, -1., 1. ) ) * .31830989 ), 1. ).rgb; gl_FragColor = vec4( mix( min( s, vec3( 25. ) ), uGround, smoothstep( .01, -.06, d.y ) ), 1. ); }' });
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.envMat));
  }
  aim(p) { const m = this.mat.uniforms; m.uSun.value.copy(p.sun); m.uSkyP.value.set(p.mie, p.power, p.nightSky, p.groundDim ?? .45); m.uCloud.value.set(p.cloud, p.cloudDens, p.cloudX ?? .13, p.cloudY ?? .41); }
  disc(p) { const d = this.dome.material.uniforms; d.uSunDir.value.copy(p.sun); Array.isArray(p.disc) ? d.uDisc.value.setRGB(...p.disc) : d.uDisc.value.set(p.disc); d.uDisc.value.multiplyScalar(p.discPower); d.uStars.value = p.stars; d.uDiscS.value = p.discSize ?? .99994; }
  /** Moving sky: three half-finished-to-finished pictures, the newest baked a few rows per frame, blended on the way to the screen. */
  keys() { if (this.k) return this.k; const w = this.rt.width; return this.k = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping })); }
  rows(rt, p, a, b) { this.aim(p); rt.scissorTest = true; rt.scissor.set(0, a, rt.width, b - a); pass(this.r, this.mat, rt); this.r.setRenderTarget(null); }
  blend(a, b, k) { const m = this.mx ||= fsq('varying vec2 vUv; uniform sampler2D a, b; uniform float k; void main(){ gl_FragColor = mix( texture2D( a, vUv ), texture2D( b, vUv ), k ); }', { a: { value: null }, b: { value: null }, k: { value: 0 } }); m.uniforms.a.value = a.texture; m.uniforms.b.value = b.texture; m.uniforms.k.value = k; pass(this.r, m, this.rt); this.r.setRenderTarget(null); }
  /** Refresh the light from the sky in place, so nothing is reallocated. */
  ambient(ground, w) {
    if (!this.eq || this.eq.width !== w) { this.eq && this.eq.dispose(); this.env2 && this.env2.dispose(); this.env2 = null; this.eq = rt(w, w / 2, { wrapS: THREE.RepeatWrapping }); this.eq.texture.mapping = THREE.EquirectangularReflectionMapping; }
    const m = this.em ||= fsq('varying vec2 vUv; uniform sampler2D uSky; uniform vec3 g; void main(){ float y = sin( ( vUv.y - .5 ) * 3.14159265 ); gl_FragColor = vec4( mix( min( textureLod( uSky, vec2( vUv.x, 1. - vUv.y ), 1. ).rgb, vec3( 25. ) ), g, smoothstep( .01, -.06, y ) ), 1. ); }', { uSky: U.uSky, g: { value: new THREE.Color() } }); m.uniforms.g.value.setRGB(...ground);
    pass(this.r, m, this.eq); this.env2 = this.pmrem.fromEquirectangular(this.eq.texture, this.env2); this.r.setRenderTarget(null); return this.env2.texture;
  }
  bake(p) {
    this.aim(p); pass(this.r, this.mat, this.rt); this.disc(p);
    this.envMat.uniforms.uGround.value.setRGB(...p.ground);
    const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0, .1, 50); if (old) old.dispose();
    this.r.setRenderTarget(null);
    return this.env.texture;
  }
}

// ---------------------------------------------------------------- sun shadows: a sharp map that follows the car and one for the whole city
export class Shadows {
  constructor(renderer, near = 2048, far = 4096) {
    this.r = renderer; this.near = new THREE.Scene(); this.far = new THREE.Scene();
    const mk = (n, small) => {
      const d = new THREE.DepthTexture(n, n, small ? THREE.UnsignedShortType : THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
      return new THREE.WebGLRenderTarget(n, n, { depthTexture: d, depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false });
    };
    this.mk = mk; this.rn = mk(near); this.rf = mk(far, true); this.half = 46; this.camN = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1400); this.camF = new THREE.OrthographicCamera(-620, 620, 620, -620, 1, 2600);
    U.uShN.value = this.rn.depthTexture; U.uShF.value = this.rf.depthTexture; U.uShP.value.x = 1 / near; U.uShP.value.y = 1 / far; this.nearSize = near;
    this.right = new V3(); this.up = new V3(); this.focus = null; this.fc = new V3();      // fc: middle of the wide shadow map
  }
  resize(near, far) { this.focus = null; if (near !== this.nearSize) { this.rn.dispose(); this.rn = this.mk(near); this.nearSize = near; U.uShN.value = this.rn.depthTexture; U.uShP.value.x = 1 / near; } if (far !== this.rf.width) { this.rf.dispose(); if (this.rb) this.rb.dispose(); this.rb = null; this.todo = null; this.rf = this.mk(far, true); U.uShF.value = this.rf.depthTexture; U.uShP.value.y = 1 / far; } }
  aim(cam, target, dir, dist, m) {
    cam.position.copy(target).addScaledVector(dir, dist); cam.up.set(0, Math.abs(dir.y) > .98 ? 0 : 1, Math.abs(dir.y) > .98 ? 1 : 0); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    m.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }
  render(scene, target, cam) {
    const r = this.r, ac = r.autoClear; r.autoClear = true; r.setRenderTarget(target); r.clear(); r.render(scene, cam); r.autoClear = ac;
  }
  renderFar(dir) { this.aim(this.camF, this.fc, dir, 1300, U.uShFM.value); this.render(this.far, this.rf, this.camF); }
  beginFar(dir) { if (!this.rb) this.rb = this.mk(this.rf.width, true); this.aim(this.camF, this.fc, dir, 1300, this.fm ||= new THREE.Matrix4()); this.r.setRenderTarget(this.rb); this.r.clear(); this.todo = this.far.children.filter(m => m.visible); this.part = Math.ceil(this.todo.length / 14); }
  stepFar() {
    if (!this.todo) return; const r = this.r, part = new Set(this.todo.splice(0, this.part)), all = this.far.children.filter(m => m.visible); for (const m of all) m.visible = part.has(m); r.autoClear = false; r.setRenderTarget(this.rb); r.render(this.far, this.camF); r.autoClear = true; for (const m of all) m.visible = true;
    if (!this.todo.length) { this.todo = null; [this.rf, this.rb] = [this.rb, this.rf]; U.uShF.value = this.rf.depthTexture; U.uShFM.value.copy(this.fm); }
  }
  placeNear(focus, dir) {
    // snap to whole texels so edges never crawl
    const h = this.half, c = this.camN; c.left = c.bottom = -h; c.right = c.top = h;
    this.right.crossVectors(new V3(0, 1, 0), dir).normalize(); this.up.crossVectors(dir, this.right);
    const t = 2 * h / this.nearSize, a = focus.dot(this.right), b = focus.dot(this.up);
    const f = focus.clone().addScaledVector(this.right, Math.round(a / t) * t - a).addScaledVector(this.up, Math.round(b / t) * t - b);
    this.aim(c, f, dir, 900, U.uShNM.value); this.focus = f;
  }
  renderNear() { this.render(this.near, this.rn, this.camN); }
}

// ---------------------------------------------------------------- final image
const LUM = 'float lum( vec3 c ) { return dot( c, vec3( .2126, .7152, .0722 ) ); }';
export class Post {
  constructor(renderer) {
    this.r = renderer; this.prevVP = new THREE.Matrix4(); this.first = true; this.opt = { ao: true, bloom: 6, rays: true, blur: 8, samples: 4, fxaa: false };
    this.down = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; ${LUM}
      vec3 s( vec2 o ) { return min( texture2D( t, vUv + o * px ).rgb, vec3( 40. ) ); }
      void main() { vec3 a = s( vec2( -1., -1. ) ), b = s( vec2( 1., -1. ) ), c = s( vec2( -1., 1. ) ), d = s( vec2( 1., 1. ) ), e = s( vec2( 0. ) ), f = s( vec2( -2., -2. ) ), g = s( vec2( 2., -2. ) ), h = s( vec2( -2., 2. ) ), i = s( vec2( 2., 2. ) ), j = s( vec2( 0., -2. ) ), k = s( vec2( 0., 2. ) ), l = s( vec2( -2., 0. ) ), m = s( vec2( 2., 0. ) );
        vec3 q[5]; q[0] = ( a + b + c + d ) * .25; q[1] = ( f + j + l + e ) * .25; q[2] = ( g + j + m + e ) * .25; q[3] = ( h + k + l + e ) * .25; q[4] = ( i + k + m + e ) * .25;
        if ( first > .5 ) { vec3 r = vec3( 0. ); float w = 0.; for ( int n = 0; n < 5; n ++ ) { float u = ( n == 0 ? .5 : .125 ) / ( 1. + lum( q[n] ) ); r += q[n] * u; w += u; } r /= w; float y = lum( r ); r *= smoothstep( .55, 1.9, y ); gl_FragColor = vec4( r, 1. ); }
        else gl_FragColor = vec4( q[0] * .5 + ( q[1] + q[2] + q[3] + q[4] ) * .125, 1. ); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px; uniform float k;
      void main() { vec3 c = vec3( 0. ); for ( int y = -1; y < 2; y ++ ) for ( int x = -1; x < 2; x ++ ) c += texture2D( t, vUv + vec2( x, y ) * px ).rgb * ( x == 0 ? 2. : 1. ) * ( y == 0 ? 2. : 1. ); gl_FragColor = vec4( texture2D( b, vUv ).rgb + c / 16. * k, 1. ); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: .85 } });
    this.aoM = fsq(/* glsl */`varying vec2 vUv; uniform highp sampler2D d; uniform vec4 p; uniform vec2 px; uniform mat4 ip; uniform float turn;
      // always in the middle of a depth pixel: on the line between two of them the picks differ from row to row and draw dark stripes
      vec3 pos( vec2 u ) { u = ( floor( u / px ) + .5 ) * px; float z = texture2D( d, u ).r; vec4 q = ip * vec4( vec3( u, z ) * 2. - 1., 1. ); return q.xyz / q.w; }
      void main() { vec2 b = ( floor( vUv / px - .5 ) + .5 ) * px; vec3 c = pos( b ); if ( - c.z > 180. ) { gl_FragColor = vec4( 1., 0., 0., 1. ); return; }
        vec3 dx = pos( b + vec2( px.x, 0. ) ) - c, dX = c - pos( b - vec2( px.x, 0. ) ), dy = pos( b + vec2( 0., px.y ) ) - c, dY = c - pos( b - vec2( 0., px.y ) );
        vec3 n = normalize( cross( abs( dx.z ) < abs( dX.z ) ? dx : dX, abs( dy.z ) < abs( dY.z ) ? dy : dY ) );
        float R = 1.1, a = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) + turn ) * 6.2831853, o = 0.; float s = min( p.x * R / - c.z, .12 );
        for ( int i = 0; i < AO_N; i ++ ) { float r = ( float( i ) + .6 ) / float( AO_N ), t = float( i ) * 2.3999632 + a; vec2 u = b + vec2( cos( t ), sin( t ) * p.y ) * r * s; vec3 v = pos( u ) - c; float l = dot( v, v ); o += max( 0., dot( v, n ) - .018 * - c.z * .12 - .012 ) / ( l + .02 ) * smoothstep( R * R * 1.4, 0., l ); }
        gl_FragColor = vec4( clamp( 1. - o * 1.9 / float( AO_N ), 0., 1. ), 0., 0., 1. ); }`, { d: { value: null }, p: { value: new THREE.Vector4() }, px: { value: new THREE.Vector2() }, ip: { value: new THREE.Matrix4() }, turn: { value: 0 } }, { AO_N: 9 });
    this.aoB = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform highp sampler2D d; uniform vec2 px; uniform vec2 nf; float lz( float z ) { return nf.x * nf.y / ( nf.y - z * ( nf.y - nf.x ) ); }
      void main() { float c = lz( texture2D( d, vUv - .25 * px ).r ), s = 0., w = 0.; for ( int y = -2; y < 2; y ++ ) for ( int x = -2; x < 2; x ++ ) { vec2 u = vUv + ( vec2( x, y ) + .5 ) * px; float k = exp( - abs( lz( texture2D( d, u - .25 * px ).r ) - c ) * 6. / ( 1. + c * .08 ) ); s += texture2D( t, u ).r * k; w += k; } gl_FragColor = vec4( s / max( w, 1e-4 ), 0., 0., 1. ); }`, { t: { value: null }, d: { value: null }, px: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2() } });
    this.rayM = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform highp sampler2D d; uniform vec3 s; uniform float asp;
      void main() { vec2 v = s.xy - vUv; float a = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( .0671, .00584 ) ) ) ); vec3 c = vec3( 0. ); float w = 1., W = 0.;
        for ( int i = 0; i < 26; i ++ ) { vec2 u = vUv + v * ( float( i ) + a ) / 26. * .92; float k = step( .99999, texture2D( d, u ).r ); vec2 q = ( u - s.xy ) * vec2( asp, 1. ); c += min( texture2D( t, u ).rgb, vec3( 3. ) ) * k * exp( - dot( q, q ) * 9. ) * w; W += w; w *= .955; }
        gl_FragColor = vec4( c / W * s.z, 1. ); }`, { t: { value: null }, d: { value: null }, s: { value: new V3() }, asp: { value: 1 } });
    this.rayB = fsq('varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main() { vec3 c = vec3( 0. ); for ( int y = 0; y < 3; y ++ ) for ( int x = 0; x < 3; x ++ ) c += texture2D( t, vUv + ( vec2( x, y ) - 1. ) * 1.5 * px ).rgb; gl_FragColor = vec4( c / 9., 1. ); }', { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.adM = fsq(`varying vec2 vUv; uniform sampler2D t, o; uniform float k; ${LUM} void main() { float s = 0.; for ( int y = 0; y < 5; y ++ ) for ( int x = 0; x < 7; x ++ ) s += log( .02 + min( lum( texture2D( t, vec2( .14 + .12 * float( x ), .18 + .15 * float( y ) ) ).rgb ), 12. ) ); s = exp( s / 35. ); float p = texture2D( o, vec2( .5 ) ).r; gl_FragColor = vec4( p <= 0. ? s : mix( p, s, k ), 0., 0., 1. ); }`, { t: { value: null }, o: { value: null }, k: { value: .03 } });
    // Every frame is drawn a fraction of a pixel to the side and folded into the frames before it. Edges, leaves and thin
    // lines come out smooth, and a frame drawn at a lower resolution still fills every pixel of the screen.
    this.taa = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t, h, ao; uniform highp sampler2D d; uniform mat4 rp, ro, back, pv; uniform vec4 px, PX, cA[16], cB[16]; uniform vec2 jit; uniform float reset, aoK; uniform int cN;
      vec3 Y( vec3 c ) { return vec3( dot( c, vec3( .25, .5, .25 ) ), dot( c, vec3( .5, 0., - .5 ) ), dot( c, vec3( - .25, .5, - .25 ) ) ); }
      vec3 X( vec3 c ) { float q = c.x - c.z; return vec3( q + c.y, c.x + c.z, q - c.y ); }
      vec3 E( vec3 c ) { c = clamp( c, 0., 80. ); return c / ( 1. + max( c.r, max( c.g, c.b ) ) ); }
      vec3 D( vec3 c ) { c = max( c, 0. ); return c / max( .012, 1. - max( c.r, max( c.g, c.b ) ) ); }
      void main() {
        vec2 q = vUv * px.zw + jit, c0 = floor( q ) + .5, f = c0 - q, at = c0; float r2 = PX.z * px.x; r2 *= r2; float kw = 2.0 * mix( 1., r2, .6 );
        vec3 s = vec3( 0. ), s2 = vec3( 0. ), m1 = vec3( 0. ), m2 = vec3( 0. ), lo = vec3( 9. ), hi = vec3( - 9. ); float W = 0., W2 = 0., A = 0., zn = 1., n = 0.;
        float oc = aoK > 0. ? mix( 1., texture2D( ao, q * px.xy ).r, aoK ) : 1.;
        for ( int y = - 1; y < 2; y ++ ) for ( int x = - 1; x < 2; x ++ ) {
          #ifdef LITE
            if ( x != 0 && y != 0 ) continue;
          #endif
          vec2 o = vec2( x, y ), u = ( c0 + o ) * px.xy, e = f + o; vec4 k = texture2D( t, u ); float z = texture2D( d, u ).r; if ( z < zn ) { zn = z; at = c0 + o; }
          vec3 v = Y( E( k.rgb * oc ) ); float dd = dot( e, e ), w = exp( - kw * dd ), w2 = exp( - 1.5 * dd ); s += v * w; s2 += v * w2; W2 += w2; A += k.a * w; W += w; m1 += v; m2 += v * v; lo = min( lo, v ); hi = max( hi, v ); n += 1.;
        }
        s /= W; s2 /= W2; A /= W; float ka = texture2D( t, at * px.xy ).a;
        vec2 un = at * px.xy; vec4 cp = vec4( vec3( un, zn ) * 2. - 1., 1. ), r = ( ka < .1 ? ro : rp ) * cp;
        // other cars move by themselves: find the one this pixel belongs to and follow it
        if ( ka >= .1 && ka < .85 && cN > 0 ) { vec4 wp = back * cp; wp /= wp.w; for ( int i = 0; i < 16; i ++ ) { if ( i >= cN ) break; vec2 e = wp.xz - cA[i].xy; if ( dot( e, e ) < cB[i].z ) { wp.xz = vec2( e.x * cA[i].z + e.y * cA[i].w, e.y * cA[i].z - e.x * cA[i].w ) + cB[i].xy; wp.y += cB[i].w; r = pv * wp; break; } } }
         vec2 vel = un - jit * px.xy - ( r.xy / r.w * .5 + .5 ), hu = vUv - vel; float sp = length( vel * PX.zw );
        if ( reset > .5 || r.w <= 0. || any( lessThan( hu, vec2( 0. ) ) ) || any( greaterThan( hu, vec2( 1. ) ) ) ) { gl_FragColor = vec4( D( X( s2 ) ), A ); return; }
        // the frames before, read with a sharp filter
        vec2 p = hu * PX.zw, c = floor( p - .5 ) + .5, g = p - c, w0 = g * ( - .5 + g * ( 1. - .5 * g ) ), w1 = 1. + g * g * ( - 2.5 + 1.5 * g ), w2 = g * ( .5 + g * ( 2. - 1.5 * g ) ), w3 = g * g * ( - .5 + .5 * g ), w4 = w1 + w2; vec2 a = ( c - 1. ) * PX.xy, b = ( c + w2 / w4 ) * PX.xy, e = ( c + 2. ) * PX.xy;
        vec4 mid = texture2D( h, b ); float k0 = w4.x * w0.y, k1 = w0.x * w4.y, k2 = w4.x * w4.y, k3 = w3.x * w4.y, k4 = w4.x * w3.y;
        vec3 old = E( texture2D( h, vec2( b.x, a.y ) ).rgb ) * k0 + E( texture2D( h, vec2( a.x, b.y ) ).rgb ) * k1 + E( mid.rgb ) * k2 + E( texture2D( h, vec2( e.x, b.y ) ).rgb ) * k3 + E( texture2D( h, vec2( b.x, e.y ) ).rgb ) * k4; old = Y( max( old / ( k0 + k1 + k2 + k3 + k4 ), 0. ) );
        // keep them inside what this frame shows nearby
        m1 /= n; m2 = sqrt( max( m2 / n - m1 * m1, 0. ) ); float wide = mix( 1.35, 1., clamp( sp * .10, 0., 1. ) ); vec3 bl = max( lo, m1 - m2 * wide ), bh = min( hi, m1 + m2 * wide ), cn = ( bl + bh ) * .5, ex = ( bh - bl ) * .5 + .0008, dv = old - cn, u = abs( dv / ex ); float mx = max( u.x, max( u.y, u.z ) ); if ( mx > 1. ) old = mix( cn + dv / mx, s2, clamp( ( mx - 2. ) * .25, 0., .7 ) );
        float near = exp( - dot( f, f ) * r2 ), al = mix( .035, .10, near ); al = max( al, .11 * clamp( sp * .03, 0., 1. ) * near );
        gl_FragColor = vec4( D( X( mix( old, s, al ) ) ), mix( mid.a, A, max( al, .35 ) ) );
      }`, { t: { value: null }, h: { value: null }, ao: { value: null }, d: { value: null }, rp: { value: new THREE.Matrix4() }, ro: { value: new THREE.Matrix4() }, back: { value: new THREE.Matrix4() }, pv: { value: new THREE.Matrix4() }, cA: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, cB: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, cN: { value: 0 }, px: { value: new THREE.Vector4() }, PX: { value: new THREE.Vector4() }, jit: { value: new THREE.Vector2() }, reset: { value: 1 }, aoK: { value: 0 } });
    this.fin = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t, bl, ry, ad, uNoise; uniform highp sampler2D d; uniform mat4 rp; uniform vec2 jit; uniform vec4 a, g, w; uniform vec3 lift, gain, tint; uniform vec2 px; uniform float time, blurK, turn; ${LUM}
      vec3 aces( vec3 v ) { v = mat3( .59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777 ) * v; vec3 x = v * ( v + .0245786 ) - .000090537, y = v * ( .983729 * v + .4329510 ) + .238081; return clamp( mat3( 1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602 ) * ( x / y ), 0., 1. ); }
      vec2 drops( vec2 u, out float m ) { m = 0.; vec2 o = vec2( 0. ); for ( int i = 0; i < 2; i ++ ) { float s = i == 0 ? 13. : 24.; vec2 q = u * vec2( s * 1.7, s ); q.y += time * ( i == 0 ? .10 : .02 ); vec2 id = floor( q ), f = fract( q ) - .5; vec4 r = fract( sin( vec4( dot( id, vec2( 12.98, 78.2 ) ), dot( id, vec2( 39.3, 11.1 ) ), dot( id, vec2( 73.1, 52.2 ) ), dot( id, vec2( 9.7, 91.3 ) ) ) ) * 43758.5 ); vec2 c = f - ( r.xy - .5 ) * .6; float l = length( c ), R = .06 + .16 * r.z, k = step( .80, r.w ) * smoothstep( 1., .6, fract( time * .11 + r.x * 7. ) ); float e = k * smoothstep( R, R * .35, l ); o += c * e * 1.4; m = max( m, e ); } return o; }
      void main() {
        vec2 uv = vUv; float dm = 0.;
        if ( w.x > .01 ) { vec2 dr = drops( uv, dm ); uv -= dr * .12 * w.x; }
        float z = texture2D( d, uv ).r; vec4 P = rp * vec4( vec3( uv, z ) * 2. - 1., 1. ); vec2 v = ( uv - jit - ( P.xy / P.w * .5 + .5 ) ) * blurK; float L = length( v ); v *= min( 1., .030 / max( L, 1e-5 ) ); float still = clamp( texture2D( t, uv ).a, 0., 1. ); v *= still;
        vec2 e = uv - .5; float ed = dot( e, e );
        v += e * g.w * ed * 2. * still;                                        // extra rush at the edges with nitro
        vec3 c = vec3( 0. );
        #if BLUR_N > 1
          float j = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( .0671, .00584 ) ) ) + turn ), ca = a.w * ed * still; vec3 S = vec3( 0. ); v += e * ca;
          for ( int i = 0; i < BLUR_N; i ++ ) { float q = ( float( i ) + j ) / float( BLUR_N ) - .5; vec4 s = texture2D( t, uv + v * q ); vec3 k = ( mix( 1., smoothstep( .15, .5, s.a ), step( .5, still ) ) + .001 ) * ( ca > .0004 ? vec3( 1. + q * 1.7, 1., 1. - q * 1.7 ) : vec3( 1. ) ); c += min( s.rgb, vec3( 60. ) ) * k; S += k; } c /= S;
        #else
          c = texture2D( t, uv ).rgb;
        #endif
        c += texture2D( bl, uv ).rgb * a.y;
        #ifdef USE_RAYS
          { vec2 q = 1. / vec2( textureSize( ry, 0 ) ); c += .25 * ( texture2D( ry, uv + q ).rgb + texture2D( ry, uv - q ).rgb + texture2D( ry, uv + vec2( q.x, - q.y ) ).rgb + texture2D( ry, uv + vec2( - q.x, q.y ) ).rgb ); }      // over four by four, or the pattern of the samples shows on dark things
        #endif
        float A = texture2D( ad, vec2( .5 ) ).r; float ex = a.x * clamp( pow( a.z / max( A, .001 ), .55 ), .62, 1.9 ); c *= ex;
        c *= 1. - g.x * smoothstep( .10, .62, ed );
        c = c * gain; float l0 = lum( c ); c = max( vec3( 0. ), mix( vec3( l0 ), c, g.z ) );
        c = aces( c * .92 ); c = pow( c, vec3( 1. / 2.2 ) ); c = c + lift * ( 1. - c ) ; c = mix( c, c * c * ( 3. - 2. * c ), w.y );
        c = mix( c, c * tint, w.z );
        gl_FragColor = vec4( c, still );
      }`, { t: { value: null }, bl: { value: null }, ry: { value: null }, ad: { value: null }, d: { value: null }, uNoise: U.uNoise, rp: { value: new THREE.Matrix4() }, jit: { value: new THREE.Vector2() }, a: { value: new THREE.Vector4(1, .06, .5, .0) }, g: { value: new THREE.Vector4(.5, .02, 1.05, 0) }, w: { value: new THREE.Vector4() }, lift: { value: new V3() }, gain: { value: new V3(1, 1, 1) }, tint: { value: new V3(1, 1, 1) }, px: { value: new THREE.Vector2() }, time: U.uTime, blurK: { value: 0 }, turn: { value: 0 } });
    this.fx = fsq(/* glsl */`varying vec2 vUv; uniform sampler2D t, uNoise; uniform vec2 px; uniform float k, g, time; float l( vec3 c ) { return dot( c, vec3( .299, .587, .114 ) ); }
      void main() { vec4 m4 = texture2D( t, vUv ); vec3 m = m4.rgb, o = m;
        if ( m4.a > .12 && m4.a < .85 ) { float a = l( texture2D( t, vUv + vec2( -1., -1. ) * px ).rgb ), b = l( texture2D( t, vUv + vec2( 1., -1. ) * px ).rgb ), c = l( texture2D( t, vUv + vec2( -1., 1. ) * px ).rgb ), d = l( texture2D( t, vUv + px ).rgb ), M = l( m ); float lo = min( M, min( min( a, b ), min( c, d ) ) ), hi = max( M, max( max( a, b ), max( c, d ) ) ); if ( hi - lo > max( .04, hi * .10 ) ) { vec2 v = vec2( - ( ( a + b ) - ( c + d ) ), ( a + c ) - ( b + d ) ); float r = max( ( a + b + c + d ) * .03125, .0078 ), w = 1. / ( min( abs( v.x ), abs( v.y ) ) + r ); v = clamp( v * w, -8., 8. ) * px; vec3 A = .5 * ( texture2D( t, vUv + v * ( 1. / 3. - .5 ) ).rgb + texture2D( t, vUv + v * ( 2. / 3. - .5 ) ).rgb ), B = A * .5 + .25 * ( texture2D( t, vUv - v * .5 ).rgb + texture2D( t, vUv + v * .5 ).rgb ); float L = l( B ); o = ( L < lo || L > hi ) ? A : B; } }
        else { vec3 b = texture2D( t, vUv - vec2( 0., px.y ) ).rgb, d = texture2D( t, vUv - vec2( px.x, 0. ) ).rgb, f = texture2D( t, vUv + vec2( px.x, 0. ) ).rgb, h = texture2D( t, vUv + vec2( 0., px.y ) ).rgb, mn = min( min( b, d ), min( f, h ) ), mx = max( max( b, d ), max( f, h ) ), L = max( - mn / ( 4. * mx + .001 ), ( 1. - mx ) / ( 4. * mn - 4.001 ) ); float w = max( -.1875, min( max( L.r, max( L.g, L.b ) ), 0. ) ) * k; o = clamp( ( w * ( b + d + f + h ) + m ) / ( 4. * w + 1. ), 0., 1. ); }
        o += ( texture2D( uNoise, gl_FragCoord.xy / 256. + fract( time * vec2( 7.13, 3.71 ) ) ).a - .5 ) * g; gl_FragColor = vec4( o, 1. ); }`, { t: { value: null }, uNoise: U.uNoise, px: { value: new THREE.Vector2() }, k: { value: .8 }, g: { value: .006 }, time: U.uTime });
    this.ad = [rt(1, 1), rt(1, 1)]; this.adI = 0;
  }
  /** w, h: what the scene is drawn at. W, H: what reaches the screen. */
  size(w, h, o, W = w, H = h) {
    Object.assign(this.opt, o); for (const t of [this.main, this.ao1, this.ao2, this.ray, this.ray2, this.ldr, ...(this.hist || []), ...(this.b || []), ...(this.u || [])]) t && t.dispose();
    this.w = w; this.h = h; this.W = W; this.H = H; const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.opt.samples, depthTexture: d, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.hist = [rt(W, H), rt(W, H)]; this.hi = 0;
    this.b = []; this.u = []; let bw = w, bh = h; for (let i = 0; i < this.opt.bloom; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.b.push(rt(bw, bh)); if (i < this.opt.bloom - 1) this.u.push(rt(bw, bh)); }
    const hw = w >> 1, hh = h >> 1; if (this.opt.ao) { this.ao1 = rt(hw, hh, { type: THREE.UnsignedByteType }); this.ao2 = rt(hw, hh, { type: THREE.UnsignedByteType }); } else this.ao1 = this.ao2 = null;
    this.ray = this.opt.rays ? rt(w >> 2, h >> 2) : null; this.ray2 = this.opt.rays ? rt(w >> 2, h >> 2) : null; this.ldr = rt(W, H, { type: THREE.UnsignedByteType });
    const f = this.fin, k = this.opt.blur + '/' + this.opt.rays; if (k !== this.finK) { this.finK = k; f.defines = { BLUR_N: this.opt.blur }; if (this.opt.rays) f.defines.USE_RAYS = 1; f.needsUpdate = true; } f.uniforms.px.value.set(1 / W, 1 / H); if (!!this.opt.lite !== !!this.taa.defines.LITE) { this.taa.defines = this.opt.lite ? { LITE: 1 } : {}; this.taa.needsUpdate = true; }
    this.taa.uniforms.px.value.set(1 / w, 1 / h, w, h); this.taa.uniforms.PX.value.set(1 / W, 1 / H, W, H); this.fx.uniforms.px.value.set(1 / W, 1 / H); this.fx.uniforms.k.value = w < W * .95 ? .95 : .75; this.first = true;
  }
  /** Move the camera by a fraction of a pixel for this frame. */
  aim(cam) {
    const n = this.n = ((this.n || 0) + 1) % 4096, N = this.w < this.W * .8 ? 16 : 8, hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, i = n % N + 1, x = hal(i, 2) - .5, y = hal(i, 3) - .5, m = cam.projectionMatrix;
    this.plain = (this.plain || new THREE.Matrix4()).copy(m); this.jit = [x, y]; m.elements[8] -= 2 * x / this.w; m.elements[9] -= 2 * y / this.h; cam.projectionMatrixInverse.copy(m).invert(); U.uShP.value.z = .6 + (n % 16) * 2.3999632; U.uLod.value = Math.log2(this.w / this.W) - .4;
  }
  /** own: matrix that takes a point on the player's car to where it was one frame ago. cars: [{ x, z, y, yaw, px, pz, py, pyaw, r }] near the camera. */
  run(cam, sunScreen, dt, out = null, own = null, cars = []) {
    const r = this.r, f = this.fin.uniforms, m = this.main, D = m.depthTexture, a4 = this.taa.uniforms;
    const vp = new THREE.Matrix4().multiplyMatrices(this.plain, cam.matrixWorldInverse), back = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); if (this.first) this.prevVP.copy(vp);
    a4.rp.value.multiplyMatrices(this.prevVP, back); if (own) a4.ro.value.multiplyMatrices(this.prevVP, own).multiply(back); else a4.ro.value.copy(a4.rp.value);
    a4.back.value.copy(back); a4.pv.value.copy(this.prevVP); a4.cN.value = Math.min(16, cars.length); for (let i = 0; i < a4.cN.value; i++) { const c = cars[i], t = c.pyaw - c.yaw; a4.cA.value[i].set(c.x, c.z, Math.cos(t), Math.sin(t)); a4.cB.value[i].set(c.px, c.pz, c.r * c.r, c.py - c.y); }
    if (this.opt.ao) { const a = this.aoM.uniforms; a.d.value = D; a.px.value.set(1 / this.w, 1 / this.h); a.ip.value.copy(cam.projectionMatrixInverse); a.p.value.set(cam.projectionMatrix.elements[0] * .5, this.w / this.h, 0, 0); a.turn.value = (this.n % 8) * .61803; pass(r, this.aoM, this.ao1); const b = this.aoB.uniforms; b.t.value = this.ao1.texture; b.d.value = D; b.px.value.set(2 / this.w, 2 / this.h); b.nf.value.set(cam.near, cam.far); pass(r, this.aoB, this.ao2); a4.ao.value = this.ao2.texture; }
    const old = this.hist[this.hi], now = this.hist[1 - this.hi]; this.hi = 1 - this.hi; a4.t.value = m.texture; a4.d.value = D; a4.h.value = old.texture; a4.jit.value.set(...this.jit); a4.reset.value = this.first ? 1 : 0; a4.aoK.value = this.opt.ao ? .85 : 0; pass(r, this.taa, now); let src = now.texture;
    const dn = this.down.uniforms; let pw = this.w, ph = this.h;
    this.b.forEach((t, i) => { dn.t.value = src; dn.px.value.set(1 / pw, 1 / ph); dn.first.value = i === 0 ? 1 : 0; pass(r, this.down, t); src = t.texture; pw = t.width; ph = t.height; });
    const up = this.up.uniforms; for (let i = this.b.length - 2; i >= 0; i--) { up.t.value = src; up.b.value = this.b[i].texture; up.px.value.set(1 / pw, 1 / ph); pass(r, this.up, this.u[i]); src = this.u[i].texture; pw = this.u[i].width; ph = this.u[i].height; }
    f.bl.value = src;
    if (this.opt.rays) { const q = this.rayM.uniforms; q.t.value = m.texture; q.d.value = D; q.s.value.copy(sunScreen); q.asp.value = this.w / this.h; pass(r, this.rayM, this.ray); this.rayB.uniforms.t.value = this.ray.texture; this.rayB.uniforms.px.value.set(1 / this.ray.width, 1 / this.ray.height); pass(r, this.rayB, this.ray2); f.ry.value = this.ray2.texture; }
    const A = this.adM.uniforms, o = this.ad[this.adI], n = this.ad[1 - this.adI]; A.t.value = now.texture; A.o.value = o.texture; A.k.value = this.first ? 1 : 1 - Math.exp(-dt * 1.6); pass(r, this.adM, n); this.adI = 1 - this.adI; f.ad.value = n.texture;
    f.turn.value = (this.n % 8) * .61803; f.t.value = now.texture; f.d.value = D; f.rp.value.copy(a4.rp.value); f.jit.value.set(this.jit[0] / this.w, this.jit[1] / this.h); pass(r, this.fin, this.ldr); this.fx.uniforms.t.value = this.ldr.texture; pass(r, this.fx, out);
    this.prevVP.copy(vp); this.first = false; cam.projectionMatrix.copy(this.plain); cam.projectionMatrixInverse.copy(this.plain).invert();
  }
}
