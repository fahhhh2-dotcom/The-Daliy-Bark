/* Hollow Pines — co-op multiplayer (up to 4 players).
   One player hosts: their game runs the whole story, the monsters and the cutscenes. Friends join with a room code.
   Everyone walks around on their own, sees each other (with flashlights), sees the same monsters, hears the same
   lines and sounds, and watches the cutscenes through the host's camera. Friends can press E on things and shoot,
   and the host's game makes it happen. Connections are peer-to-peer (PeerJS / WebRTC); add ?net=local to the URL
   to test with two tabs on one computer. */
const NET = { on: false, host: false, guest: false, code: '', id: '', name: '', conns: new Map(), started: false, st: null, sendT: 0, snapT: 0, keyT: 0,
  lastObj: -1, lastChore: null, needSnap: false, evQ: [], shots: [], fired: 0, loops: {}, spect: false, grabT: 0, wasSpect: false, colors: [0x8a2a22, 0x2a5a8a, 0x3a6a2a, 0x8a6a1a] };
const NET_LOOPS = ['drone', 'heli', 'siren', 'sizzle', 'stat', 'alarm'];
const NETX = { local: /[?&]net=local/.test(location.search),
  loadPeer() { return new Promise((res, rej) => { if (window.Peer) return res(); const s = document.createElement('script'); s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = () => res(); s.onerror = () => rej(new Error('Could not load multiplayer — check your internet connection.')); document.head.appendChild(s); }); } };
const r3 = v => Math.round(v * 1000) / 1000;

// ---------------- player avatars (a real-looking person in a jacket, jeans, boots and a backpack, holding a flashlight) ----------------
function noiseTx(base, amt, rep) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, 128, 128); const id = x.getImageData(0, 0, 128, 128), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; } x.putImageData(id, 0, 0); for (let y = 0; y < 128; y += 2) { x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(0, y, 128, 1); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return t; }
const AV_TX = { denim: noiseTx('#3a4a66', 40, 3), cloth: noiseTx('#bbbbbb', 30, 4), leather: noiseTx('#3a2a1e', 25, 2) };
function makeAvatar(col, shadowOnly) {
  const g = new THREE.Group(), M = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85 }, o));
  const jeans = M({ map: AV_TX.denim, roughness: 0.95 }), jacket = M({ map: AV_TX.cloth, color: col, roughness: 0.7 }), skin = M({ color: 0xc8987a, roughness: 0.55 }), hair = M({ color: 0x24180f, roughness: 0.8 }), boot = M({ map: AV_TX.leather, roughness: 0.6 }), dark = M({ color: 0x141414, roughness: 0.4, metalness: 0.4 }), pack = M({ map: AV_TX.cloth, color: 0x3a3a30, roughness: 0.9 });
  const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 14), m), add = (p, o, x, y, z) => { o.position.set(x, y, z); p.add(o); return o; };
  const hips = add(g, new THREE.Group(), 0, 0.95, 0); add(hips, cap(0.15, 0.06, jeans), 0, 0.02, 0).scale.set(1.05, 1, 0.75);
  const legs = [], arms = [];
  for (const s of [-1, 1]) { const th = add(hips, new THREE.Group(), s * 0.095, 0, 0); add(th, cap(0.075, 0.32, jeans), 0, -0.21, 0); const kn = add(th, new THREE.Group(), 0, -0.43, 0); add(kn, cap(0.062, 0.32, jeans), 0, -0.2, 0);
    const bt = add(kn, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.27), boot), 0, -0.44, -0.04); bt.geometry.translate(0, 0, 0); legs.push({ th, kn }); }
  const torso = add(g, new THREE.Group(), 0, 1.0, 0); add(torso, cap(0.17, 0.34, jacket), 0, 0.32, 0).scale.set(1.08, 1, 0.68);
  add(torso, new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.03, 8, 16), jacket), 0, 0.6, 0).rotation.x = Math.PI / 2;
  add(torso, new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.14), pack), 0, 0.36, 0.17); add(torso, new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.05), pack), 0, 0.2, 0.25);
  for (const s of [-1, 1]) add(torso, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.2), pack), s * 0.12, 0.38, 0.02);
  const neck = add(torso, new THREE.Group(), 0, 0.62, 0); add(neck, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10), skin), 0, 0.02, 0);
  const head = add(neck, new THREE.Group(), 0, 0.13, 0); add(head, new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), skin), 0, 0, 0).scale.set(0.9, 1.1, 1);
  add(head, new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair), 0, 0.012, 0.012).scale.set(0.94, 1.08, 1.04);
  add(head, new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, 0.04), skin), 0, -0.01, -0.105);
  for (const s of [-1, 1]) { add(head, new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), dark), s * 0.035, 0.02, -0.092); add(head, new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), skin), s * 0.095, 0, 0.0).scale.set(0.5, 1, 0.8); }
  for (const s of [-1, 1]) { const sh = add(torso, new THREE.Group(), s * 0.215, 0.52, 0); add(sh, cap(0.056, 0.24, jacket), 0, -0.16, 0); const el = add(sh, new THREE.Group(), 0, -0.32, 0); add(el, cap(0.048, 0.22, jacket), 0, -0.14, 0); const hd = add(el, new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin), 0, -0.29, 0); hd.scale.set(0.8, 1.2, 1); arms.push({ sh, el, hd }); }
  // flashlight in the right hand (points along the forearm)
  const fl = new THREE.Group(); arms[1].el.add(fl); fl.position.set(0, -0.3, -0.02); add(fl, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.2, 10), dark), 0, 0.02, 0);
  const lens = add(fl, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.04, 12), new THREE.MeshBasicMaterial({ color: 0x222222 })), 0, -0.1, 0);
  const tip = add(fl, new THREE.Object3D(), 0, -0.13, 0), aim = add(fl, new THREE.Object3D(), 0, -6, 0);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = !shadowOnly; if (shadowOnly) { o.material = o.material.clone(); o.material.colorWrite = false; o.material.depthWrite = false; } } });
  if (shadowOnly) arms.forEach(a => a.sh.visible = false);
  return { g, hips, legs, arms, torso, head, neck, lens, tip, aim, ph: 0, lx: 0, lz: 0 };
}
function poseAvatar(A, dt, spd, pitch, holding) {
  A.ph += dt * spd * 2.4; const sw = Math.min(1, spd / 3.2), s = Math.sin(A.ph), c = Math.cos(A.ph);
  A.legs.forEach((l, i) => { const k = i ? s : -s; l.th.rotation.x = k * 0.55 * sw; l.kn.rotation.x = -(Math.max(0, -Math.cos(A.ph + (i ? 0 : Math.PI))) * 0.9 * sw + 0.05); });
  A.hips.position.y = 0.95 - Math.abs(c) * 0.035 * sw; A.torso.position.y = A.hips.position.y + 0.05; A.torso.rotation.x = -0.06 * sw; A.torso.rotation.y = s * 0.06 * sw;
  A.arms[0].sh.rotation.x = s * 0.45 * sw; A.arms[0].el.rotation.x = 0.2 + 0.25 * sw;
  if (holding) { A.arms[1].sh.rotation.x = 1.35 + pitch * 0.9 + s * 0.03 * sw; A.arms[1].el.rotation.x = 0.12; } else { A.arms[1].sh.rotation.x = -s * 0.45 * sw; A.arms[1].el.rotation.x = 0.2 + 0.25 * sw; }
  A.neck.rotation.x = pitch * 0.55; A.torso.updateMatrixWorld(true);
}
function nameTag(text, col) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '600 30px Oswald, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,.55)'; const w = Math.min(250, x.measureText(text).width + 26); x.fillRect(128 - w / 2, 10, w, 44); x.fillStyle = '#' + new THREE.Color(col).offsetHSL(0, 0, 0.3).getHexString(); x.fillText(text, 128, 43); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true, fog: false })); s.scale.set(0.9, 0.225, 1); return s; }
// a pool of 3 other players, made up front; their flashlights live in the scene (never added/removed mid-game)
const AVP = []; function ensurePool() { if (AVP.length) return; [0, 1, 2].forEach(i => { const A = makeAvatar(0x666666); A.g.visible = false; scene.add(A.g);
  A.spot = new THREE.SpotLight(0xffe6c4, 0, 34, 0.44, 0.6, 1.3); A.spotT = new THREE.Object3D(); A.spot.target = A.spotT; scene.add(A.spot, A.spotT);
  A.beam = new THREE.Mesh(beamFX.geometry, beamFX.material.clone()); A.beam.frustumCulled = false; A.beam.visible = false; scene.add(A.beam);
  A.id = null; AVP.push(A); }); }
// your own body: invisible to you, but it casts a shadow in the moonlight
const SELF = makeAvatar(0x444444, true); scene.add(SELF.g); SELF.g.visible = false;
function updateSelfBody(dt) { const on = !menuOn && moon.castShadow && !P.inHeli && !P.inRoom && !P.inCave && !P.inTunnel && (G.mode === 'play' || G.mode === 'climb'); SELF.g.visible = on; if (!on) return;
  const spd = Math.hypot(P.x - SELF.lx, P.z - SELF.lz) / Math.max(dt, 1e-3); SELF.lx = P.x; SELF.lz = P.z; SELF.g.position.set(P.x, P.y - (P.sinkY || 0), P.z); SELF.g.rotation.y = P.yaw; poseAvatar(SELF, dt, Math.min(spd, 7), P.pitch, true); }

// ---------------- the monsters/vehicles that get mirrored from the host ----------------
const MIRK = [['cr', () => cr.g], ['hol', () => typeof HOL !== 'undefined' && HOL.g], ['mire', () => typeof MIRE !== 'undefined' && MIRE.g], ['grin', () => typeof GRIN !== 'undefined' && GRIN], ['heli', () => heli.g], ['car', () => typeof CAR !== 'undefined' && CAR.g], ['flare', () => W.flare]];
const MIRN = {};
function mirList(k, get) { let e = MIRN[k]; if (!e) { const r = get(); if (!r) return null; e = MIRN[k] = { list: [], last: [], tgt: [] }; r.traverse(o => e.list.push(o)); } return e; }
function packMirror(full) { const out = {};
  for (const [k, get] of MIRK) { const e = mirList(k, get); if (!e) continue; const root = e.list[0]; if (!root.visible && !e.wasVis && !full) continue; e.wasVis = root.visible; const arr = [root.visible ? 1 : 0];
    if (root.visible) e.list.forEach((o, i) => { const p = o.position, q = o.quaternion, s = o.scale, v = [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), r3(s.x), r3(s.y), r3(s.z), o.visible ? 1 : 0]; const L = e.last[i];
      if (full || !L || v.some((x, j) => Math.abs(x - L[j]) > (j < 3 ? 0.002 : 0.004))) { e.last[i] = v; arr.push(i, ...v); } });
    out[k] = arr; }
  return out; }
const _nq = new THREE.Quaternion();
function applyMirror(m) { for (const k in m) { const get = (MIRK.find(e => e[0] === k) || [])[1]; if (!get) continue; const e = mirList(k, get); if (!e) continue; const a = m[k], root = e.list[0], snap = !root.visible && a[0];
    root.visible = !!a[0]; for (let j = 1; j + 11 < a.length; j += 12) { const i = a[j], o = e.list[i]; if (!o) continue; const t = e.tgt[i] = a.slice(j + 1, j + 12); if (i > 0) o.visible = !!t[10]; if (snap || i > 0 && !o.visible) { o.position.set(t[0], t[1], t[2]); o.quaternion.set(t[3], t[4], t[5], t[6]); o.scale.set(t[7], t[8], t[9]); } } } }
function lerpMirror(dt) { const k = 1 - Math.exp(-dt * 14); for (const key in MIRN) { const e = MIRN[key]; if (!e.list[0].visible) continue; e.tgt.forEach((t, i) => { if (!t) return; const o = e.list[i]; o.position.x += (t[0] - o.position.x) * k; o.position.y += (t[1] - o.position.y) * k; o.position.z += (t[2] - o.position.z) * k; _nq.set(t[3], t[4], t[5], t[6]); o.quaternion.slerp(_nq, k); o.scale.x += (t[7] - o.scale.x) * k; o.scale.y += (t[8] - o.scale.y) * k; o.scale.z += (t[9] - o.scale.z) * k; }); }
  if (W.flare.visible) { W.flareL.position.copy(W.flare.position); W.flareL.intensity = 2.2 + rand() * 0.6; } else if (NET.guest) W.flareL.intensity = 0; }

// ---------------- the house (Chapter 3) state, so friends see the cabinets, TV, mirror… ----------------
function houseState() { if (typeof HOU === 'undefined' || !P.inRoom) return null; return [HOU.cab, HOU.tv ? 1 : 0, HOU.dryer ? 1 : 0, ROOM.smile.visible ? 1 : 0, ROOM.curtain.material.map === ROOM.curtTx[1] ? 1 : 0, r3(ROOM.curtain.position.z), r3(ROOM.curtain.scale.x), ROOM.hair.visible ? 1 : 0, r3(ROOM.door.rotation.y), G.clockOv || '', Object.keys(ROOM.lights).map(k => r3(ROOM.lights[k].on)), ROOM.frames.map(f => f.userData.fell ? 1 : 0), Object.keys(HOU.flick).filter(k => HOU.flick[k] > 0)]; }
function applyHouse(h) { if (!h || typeof HOU === 'undefined') return; [HOU.cab, HOU.tv, HOU.dryer] = [h[0], !!h[1], !!h[2]]; ROOM.smile.visible = !!h[3]; ROOM.curtain.material.map = ROOM.curtTx[h[4]]; ROOM.curtain.position.z = h[5]; ROOM.curtain.scale.x = h[6]; ROOM.hair.visible = !!h[7]; ROOM.door.rotation.y = h[8]; G.clockOv = h[9] || null; Object.keys(ROOM.lights).forEach((k, i) => ROOM.lights[k].on = h[10][i]);
  ROOM.frames.forEach((f, i) => { if (h[11][i] && !f.userData.fell) { f.userData.fell = true; f.position.y = 0.02; f.position.z *= 0.6; f.rotation.set(-Math.PI / 2, 0, 1); } }); h[12].forEach(k => HOU.flick[k] = Math.max(HOU.flick[k] || 0, 0.2)); if (!HOU.tv) drawTV(false); }

// ---------------- connections ----------------
function makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function mkConn(id, send) { return { id, send, name: 'Friend', col: 0, pose: null, A: null, fired: 0 }; }
function bcast(d) { NET.conns.forEach(c => c.send(d)); }
async function netHost(name) {
  ensurePool(); NET.name = name; NET.host = true; NET.on = true; NET.id = 'host'; NET.col = NET.colors[0];
  for (let tries = 0; tries < 3; tries++) { const code = makeCode();
    if (NETX.local) { const bc = new BroadcastChannel('hp-' + code); NET.bc = bc; NET.code = code; bc.onmessage = e => { const m = e.data; if (m.to !== 'host') return; let c = NET.conns.get(m.from); if (!c) { c = mkConn(m.from, d => bc.postMessage({ from: 'host', to: m.from, d })); NET.conns.set(m.from, c); } if (m.d && m.d.t === 'bye') return dropConn(m.from); hostData(c, m.d); }; return code; }
    await NETX.loadPeer();
    try { await new Promise((res, rej) => { const p = new Peer('hollowpines-v1-' + code.toLowerCase()); NET.peer = p; p.on('open', id => { NET.code = code; NET.id = id; res(); }); p.on('call', voiceIncoming); p.on('error', e => { if (!NET.code) { p.destroy(); rej(e); } else netStatus('Connection problem (' + e.type + ')'); });
      p.on('connection', dc => { dc.on('open', () => { const c = mkConn(dc.peer, d => { try { dc.send(d); } catch (e) {} }); NET.conns.set(dc.peer, c); dc.on('data', d => hostData(c, d)); dc.on('close', () => dropConn(dc.peer)); }); }); }); return code; }
    catch (e) { if (e.type !== 'unavailable-id') throw new Error('Could not start a game: ' + (e.type || e.message)); } }
  throw new Error('Could not get a room code. Try again.');
}
async function netJoin(code, name) {
  ensurePool(); NET.code = code.toUpperCase().trim(); NET.guest = true; NET.on = true; NET.name = name;
  if (NETX.local) { const id = 'g' + Math.random().toString(36).slice(2, 8); NET.id = id; const bc = new BroadcastChannel('hp-' + NET.code); NET.bc = bc; NET.toHost = d => bc.postMessage({ from: id, to: 'host', d }); bc.onmessage = e => { const m = e.data; if (m.to === id) guestData(m.d); };
    return new Promise((res, rej) => { NET.onWelcome = res; NET.toHost({ t: 'hello', name }); setTimeout(() => rej(new Error('No game found with that code.')), 4000); }); }
  await NETX.loadPeer();
  return new Promise((res, rej) => { const p = new Peer(); NET.peer = p; const to = setTimeout(() => rej(new Error('No game found with that code.')), 15000);
    p.on('error', e => { clearTimeout(to); if (!NET.started) rej(new Error(e.type === 'peer-unavailable' ? 'No game found with that code.' : 'Connection problem (' + e.type + ')')); });
    p.on('call', voiceIncoming); p.on('open', id => { NET.id = id; const dc = p.connect('hollowpines-v1-' + NET.code.toLowerCase(), { reliable: true }); NET.dc = dc;
      dc.on('open', () => { NET.toHost = d => { try { dc.send(d); } catch (e) {} }; NET.onWelcome = () => { clearTimeout(to); res(); }; NET.toHost({ t: 'hello', name }); });
      dc.on('data', guestData); dc.on('close', () => netLost('The host left the game.')); }); });
}
function dropConn(id) { const c = NET.conns.get(id); if (!c) return; if (c.A) { c.A.g.visible = false; c.A.id = null; c.A.spot.intensity = 0; c.A.beam.visible = false; } NET.conns.delete(id); if (c.name) netToast(c.name + ' left'); netList(); }
function netLeave() { try { if (NET.guest && NET.toHost) NET.toHost({ t: 'bye' }); } catch (e) {} try { NET.peer && NET.peer.destroy(); } catch (e) {} try { NET.bc && NET.bc.close(); } catch (e) {}
  voiceStop(); AVP.forEach(A => { A.g.visible = false; A.id = null; A.spot.intensity = 0; A.beam.visible = false; }); NET.conns.clear();
  Object.assign(NET, { on: false, host: false, guest: false, code: '', started: false, st: null, toHost: null, peer: null, bc: null, spect: false }); $('netWait').style.display = 'none'; $('netTag').style.display = 'none'; netList(); }
function netLost(msg) { if (!NET.guest) return; const was = NET.started; netLeave(); if (was) { showMenu(); } netStatus(msg); openPanel('coopP', null); }

// ---------------- host side ----------------
function hostData(c, d) {
  if (d.t === 'hello') { c.name = String(d.name || 'Friend').slice(0, 12); const used = [...NET.conns.values()].map(x => x.col); c.col = NET.colors.find((x, i) => i > 0 && !used.includes(x)) || NET.colors[1];
    if (NET.conns.size > 3) { c.send({ t: 'full' }); return; } c.send({ t: 'welcome', id: c.id, col: c.col }); netToast(c.name + ' joined!'); netList(); NET.needSnap = true; return; }
  if (d.t === 'pose') { c.pose = d.p; if (d.f > c.fired) { if (c.fired && c.pose) SND[d.w === 'shotgun' ? 'shotgun' : 'pistol'](); c.fired = d.f; } return; }
  if (d.t === 'use') { const it = IT[d.i]; if (it && it.cond() && G.mode === 'play') { const was = curIt; curIt = null; it.act(); if (was !== it) curIt = was; } return; }
  if (d.t === 'shot') { for (const [o, dir, dmg] of d.r) { const O = V3(o[0], o[1], o[2]), D = V3(dir[0], dir[1], dir[2]).normalize(); if (typeof mireShot === 'function' && (mireShot(O, D, dmg) || hollowShot(O, D, dmg))) continue; shootRay(O, D, dmg); } return; }
  if (d.t === 'flare') { if (G.obj === 44 && typeof ch3FireFlare === 'function') ch3FireFlare(); else if (G.obj === 13) fireFlare(); return; }
  if (d.t === 'bye') dropConn(c.id);
}
function myPose() { return [r3(P.x), r3(P.y - (P.sinkY || 0)), r3(P.z), r3(P.yaw), r3(P.pitch), P.light && G.hasLight && !(P.overheat > 0) ? 1 : 0, G.wep || 'none', regionSig(), VOICE_CHAT.talking ? 1 : 0]; }
function regionSig() { return (P.inCave ? 'c' : '') + (P.inTunnel ? 't' : '') + (P.inRoom ? 'r' : '') + (P.inHeli ? 'h' : '') + (P.onTower ? 'w' : '') + (P.x > 1000 ? 's' : P.x < -1000 ? 'y' : 'f'); }
function guestSnap() { const s = snapshot(); s.guns = G.guns; s.am = G.am; s.wep = G.wep; s.chore = G.chore; return s; }
function hostTick(dt) {
  if (G.obj !== NET.lastObj || G.chore !== NET.lastChore) { NET.lastObj = G.obj; NET.lastChore = G.chore; NET.needSnap = true; }
  NET.snapT -= dt; if (NET.needSnap || NET.snapT <= 0) { if (NET.conns.size) bcast({ t: 'snap', full: NET.needSnap, s: guestSnap() }); NET.needSnap = false; NET.snapT = 4; }
  if (NET.evQ.length) { bcast({ t: 'ev', e: NET.evQ }); NET.evQ = []; }
  NET.sendT -= dt; if (NET.sendT > 0 || !NET.conns.size) return; NET.sendT = 0.1; NET.keyT -= 0.1; const full = NET.keyT <= 0; if (full) NET.keyT = 2;
  const pl = [[NET.id, NET.name, NET.col, ...myPose(), NET.fired, G.wep]]; NET.conns.forEach(c => { if (c.pose) pl.push([c.id, c.name, c.col, ...c.pose, c.fired, '']); });
  const mode = menuOn ? 'menu' : G.mode === 'pause' || G.mode === 'note' ? 'play' : G.mode, ride = (typeof CAR !== 'undefined' && CAR.on) || P.inHeli;
  const st = { t: 'st', m: mode, ride: ride ? 1 : 0, o: G.obj, pl, mon: packMirror(full), L: NET.loops, hs: houseState(), win: G.mode === 'win' ? [$('winH').textContent, $('winT').innerHTML] : null };
  if (mode !== 'play' || ride) { camera.updateMatrixWorld(); const p = camera.getWorldPosition(TV), q = camera.getWorldQuaternion(_nq); st.cam = [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), r3(camera.fov)]; }
  bcast(st);
}

// ---------------- guest side ----------------
function guestData(d) {
  if (d.t === 'welcome') { NET.col = d.col; netStatus('Joined! Waiting for the host to start playing…'); if (NET.onWelcome) { NET.onWelcome(); NET.onWelcome = null; } return; }
  if (d.t === 'full') { netLost('That game is full (4 players).'); return; }
  if (d.t === 'snap') { NET.lastSnap = d.s; if (!NET.started) { if (NET.st && NET.st.m !== 'menu') guestStart(d.s); return; } if (d.full || d.s.obj !== G.obj) guestRestore(d.s); else softSync(d.s); return; }
  if (d.t === 'ev') { for (const e of d.e) { if (!NET.started) continue; if (e[0] === 'say') _netSay(e[1], e[2], e[3]); else if (e[0] === 'snd') { const f = SND[e[1]]; if (f) try { f.apply(SND, e[2]); } catch (x) {} } else if (e[0] === 'fade') _netFade(e[1], e[2]); else if (e[0] === 'clr') _netClear(); } return; }
  if (d.t === 'st') { NET.st = d; NET.stT = 0; if (!NET.started && d.m !== 'menu' && NET.lastSnap) guestStart(NET.lastSnap); if (NET.started) { if (d.mon) applyMirror(d.mon); if (d.hs) applyHouse(d.hs); } }
}
function guestRestore(s) { const h = NET.st && NET.st.pl && NET.st.pl[0]; const s2 = Object.assign({}, s); if (h) { const o = besideHost(h); s2.x = o[0]; s2.z = o[1]; s2.yaw = h[6]; } const m = G.mode; restore(s2); G.pendingStart = null; afterSync(s); if (P.inRoom && typeof resetHouse === 'function') { G.night = G.night || { t: 0 }; [P.x, P.z] = houseCollide(P.x + 0.9, P.z + 0.4, 0.35); } if (m === 'play' || m === 'cut') G.mode = m; }
function guestStart(s) { NET.started = true; ['coopP', 'slotP', 'howP', 'setP', 'credP'].forEach(id => $(id).style.display = 'none'); G.slot = 9; G.tips = { light: 1, gun: 1 }; G.deaths = 0; guestRestore(s); hideMenu(); lock(true); begin(); $('netTag').style.display = 'block'; netToast('You joined ' + ((NET.st && NET.st.pl[0][1]) || 'your friend') + '’s game'); }
function afterSync(s) { if (s.guns) G.guns = Object.assign({}, s.guns); G.am = Object.assign({ p: 0, pr: 0, s: 0, sr: 0 }, G.am); if (G.guns.pistol) { G.am.pr = Math.max(G.am.pr, 24); if (G.am.p <= 0) G.am.p = 8; } if (G.guns.shotgun) { G.am.sr = Math.max(G.am.sr, 10); if (G.am.s <= 0) G.am.s = 4; } if (!G.guns[G.wep]) { const w = G.guns.pistol ? 'pistol' : 'none'; G.wep = 'x'; equip(w); } }
function softSync(s) { ['picked', 'ammo', 'med', 'notes', 'key', 'fuse', 'power', 'hasLight', 'h1', 'dawn', 'church'].forEach(k => { if (s[k] !== undefined) G[k] = JSON.parse(JSON.stringify(s[k])); });
  try { cans.forEach((c, i) => showItem(c, !(G.picked || [])[i])); ammoM.forEach((m, i) => showItem(m, !(G.ammo || []).includes(i))); medM.forEach((m, i) => showItem(m, !(G.med || []).includes(i))); W.key.visible = !G.key; W.keyGl.visible = !G.key; showItem(fusePick, !G.fuse); showItem(pistolPick, !s.guns || !s.guns.pistol); showItem(shotPick, !s.guns || !s.guns.shotgun); applyPower(); } catch (e) {}
  if (s.chore !== G.chore && typeof resetHouse === 'function') { G.chore = s.chore; if (P.inRoom) resetHouse(); } afterSync(s); }
function besideHost(h) { const yaw = h[6], side = (NET.col % 3) - 1 || 1, x = h[3] + Math.cos(yaw) * 1.1 * side + Math.sin(yaw) * 0.8, z = h[5] - Math.sin(yaw) * 1.1 * side + Math.cos(yaw) * 0.8; return [x, z]; }
function teleportToHost(h) { const reg = h[10]; P.inCave = reg.includes('c'); P.inTunnel = reg.includes('t'); P.inRoom = reg.includes('r'); P.onTower = reg.includes('w'); P.inHeli = false;
  let [x, z] = besideHost(h); if (P.inTunnel || P.onTower || P.inCave) { x = h[3] + Math.sin(h[6]) * 0.9; z = h[5] + Math.cos(h[6]) * 0.9; } else if (!P.inRoom) [x, z] = collide(x, z, 0.4); else [x, z] = houseCollide(x, z, 0.35);
  P.x = x; P.z = z; P.y = h[4]; P.yaw = h[6]; if (typeof CITY !== 'undefined') { CITY.visible = h[3] < -1000 && !P.inRoom; } if (typeof ROOM !== 'undefined') ROOM.visible = P.inRoom; setEnv(P.inTunnel); updateChunks(P.x < -1000 ? 9999 : P.x, P.z, 125); }
const CAMT = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 70, on: false };
function guestTick(dt) {
  const st = NET.st; if (!st || !NET.started) return; NET.stT = (NET.stT || 0) + dt; lerpMirror(dt);
  for (const k of NET_LOOPS) { const v = st.L && st.L[k]; _netSet(k, v ? v[0] : 0, 0.3); }
  const h = st.pl[0];
  // what the host is doing decides what we do
  const wait = $('netWait'); let msg = '';
  if (st.m === 'menu') msg = (h[1] || 'The host') + ' is in the menu…'; else if (st.m === 'dead') msg = (h[1] || 'Your friend') + ' got caught! Going back to the checkpoint…';
  if (st.win && G.mode !== 'win') { G.mode = 'win'; $('winH').textContent = st.win[0]; $('winT').innerHTML = st.win[1]; $('win').style.display = 'grid'; $('hud').style.display = 'none'; try { document.exitPointerLock(); } catch (e) {} }
  wait.style.display = msg ? 'grid' : 'none'; if (msg) wait.firstChild.textContent = msg;
  const spect = (st.m !== 'play' || st.ride) && !!st.cam && G.mode !== 'win';
  if (spect && G.mode === 'play') G.mode = 'cut';
  if (spect) { const c = st.cam; if (!CAMT.on) { camera.position.set(c[0], c[1], c[2]); camera.quaternion.set(c[3], c[4], c[5], c[6]); } CAMT.on = true; const k = 1 - Math.exp(-dt * 12); camera.position.lerp(TV.set(c[0], c[1], c[2]), k); camera.quaternion.slerp(_nq.set(c[3], c[4], c[5], c[6]), k); if (Math.abs(camera.fov - c[7]) > 0.1) { camera.fov = c[7]; camera.updateProjectionMatrix(); } }
  else if (CAMT.on) { CAMT.on = false; if (G.mode === 'cut') G.mode = 'play'; camera.rotation.order = 'XYZ'; teleportToHost(h); }
  NET.spect = spect;
  // stay together: if the host went somewhere you can't walk to (cave, tunnel, house, far away), you go with them
  if (!spect && G.mode === 'play' && st.m === 'play' && (h[10] !== regionSig() || Math.hypot(P.x - h[3], P.z - h[5]) > 90)) teleportToHost(h);
  // monsters can grab you too
  NET.grabT -= dt; if (!spect && G.mode === 'play' && NET.grabT <= 0) for (const [k] of MIRK.slice(0, 4)) { const e = MIRN[k]; if (!e || !e.list[0].visible) continue; const p = e.list[0].position; if (Math.hypot(p.x - P.x, p.z - P.z) < 1.15 && Math.abs(p.y - P.y) < 2.5) { guestGrabbed(); break; } }
  // send our pose
  NET.sendT -= dt; if (NET.sendT <= 0) { NET.sendT = 0.1; NET.toHost({ t: 'pose', p: myPose(), f: NET.fired, w: G.wep }); if (NET.shots.length) { NET.toHost({ t: 'shot', r: NET.shots }); NET.shots = []; } }
}
function guestGrabbed() { NET.grabT = 6; G.mode = 'cut'; P.shake = 1; $('hurt').style.opacity = 1; rumble(1, 1, 700); SND.hollowScream ? SND.hollowScream(0.9) : SND.stinger(); fade(1);
  setTimeout(() => { if (!NET.started) return; const h = NET.st.pl[0]; teleportToHost(h); P.shake = 0; $('hurt').style.opacity = 0.3; fade(0); if (G.mode === 'cut' && !NET.spect) G.mode = 'play'; _netSay('It got me… I got away and ran back to the others.', 3, 'You'); }, 1600); }

// ---------------- draw the other players ----------------
function updatePlayers(dt) {
  let list = [];
  if (NET.host) NET.conns.forEach(c => { if (c.pose) list.push([c.id, c.name, c.col, ...c.pose]); });
  else if (NET.guest && NET.st && NET.started) list = NET.st.pl.filter(p => p[0] !== NET.id);
  const seen = new Set();
  for (const p of list) { const [id, name, col, x, y, z, yaw, pitch, light, wep, reg, talk] = p; seen.add(id); voicePlace(id, x, z, talk);
    let A = AVP.find(a => a.id === id); if (!A) { A = AVP.find(a => !a.id); if (!A) continue; A.id = id; A.g.traverse(o => { if (o.isMesh && o.material.map === AV_TX.cloth && o.material.color.getHex() !== 0x3a3a30) o.material.color.setHex(col); }); if (A.tag) A.g.remove(A.tag); A.tag = nameTag(name, col); A.tag.position.set(0, 2.02, 0); A.g.add(A.tag); if (!A.mic) { A.mic = micIcon(); A.mic.position.set(0, 2.3, 0); A.g.add(A.mic); } A.g.position.set(x, y, z); A.lx = x; A.lz = z; }
    const vis = !(NET.guest && NET.spect && id === NET.st.pl[0][0]) && reg === regionSig() && !menuOn; A.g.visible = vis;
    const k = 1 - Math.exp(-dt * 12); A.g.position.x += (x - A.g.position.x) * k; A.g.position.y += (y - A.g.position.y) * k; A.g.position.z += (z - A.g.position.z) * k; A.g.rotation.y += wrapA(yaw - A.g.rotation.y) * k;
    const spd = Math.min(7, Math.hypot(A.g.position.x - A.lx, A.g.position.z - A.lz) / Math.max(dt, 1e-3)); A.lx = A.g.position.x; A.lz = A.g.position.z; A.sp = (A.sp || 0) + (spd - (A.sp || 0)) * Math.min(1, dt * 8);
    poseAvatar(A, dt, A.sp, pitch, light || (wep && wep !== 'none')); A.mic.visible = !!talk; if (talk) A.mic.material.opacity = 0.6 + Math.sin(G.time * 12) * 0.4;
    const on = vis && light; A.spot.intensity = on ? 2.4 : 0; A.lens.material.color.setHex(on ? 0xfff2d8 : 0x222222); A.beam.visible = on;
    if (on) { A.tip.getWorldPosition(A.spot.position); A.aim.getWorldPosition(A.spotT.position); A.beam.position.copy(A.spot.position); A.beam.lookAt(TV.copy(A.spot.position).multiplyScalar(2).sub(A.spotT.position)); A.beam.material.uniforms.uI.value = 0.55; } }
  AVP.forEach(A => { if (A.id && !seen.has(A.id)) { if (NET.guest) { A.id = null; } A.g.visible = false; A.spot.intensity = 0; A.beam.visible = false; } });
}

// ---------------- hooks into the game ----------------
const _netSay = say, _netFade = fade, _netClear = clearSubs, _netSet = SND.set.bind(SND);
say = function (text, dur, who) { if (NET.host && NET.conns.size) NET.evQ.push(['say', text, dur, who]); return _netSay(text, dur, who); };
fade = function (v, kind) { if (NET.host && NET.conns.size) NET.evQ.push(['fade', v, kind]); return _netFade(v, kind); };
clearSubs = function () { if (NET.host && NET.conns.size) NET.evQ.push(['clr']); return _netClear(); };
SND.set = function (n, v, t) { if (NET_LOOPS.includes(n)) NET.loops[n] = [r3(v), t]; return _netSet(n, v, t); };
{ const SKIP = ['set', 'init', 'music', 'ui', 'step', 'splash', 'heart', 'pistol', 'shotgun', 'dry', 'reload', 'equip', 'pickup', 'obj'];
  const cnt = {}; for (const k of Object.keys(SND)) { const f = SND[k]; if (typeof f !== 'function' || SKIP.includes(k)) continue; SND[k] = function (...a) { if (NET.host && NET.conns.size && G.mode !== 'menu' && !menuOn) { const n = (cnt[k] = (cnt[k] || 0) + 1); if (n < 40) NET.evQ.push(['snd', k, a.map(x => typeof x === 'number' ? r3(x) : x)]); } return f.apply(SND, a); }; }
  setInterval(() => { for (const k in cnt) cnt[k] = 0; }, 1000); }
const _netRestore = restore; restore = function (s) { const r = _netRestore(s); if (NET.host) NET.needSnap = true; return r; };
function netAct(a) { if (NETG()) { const i = IT.indexOf(a); if (i >= 0 && NET.toHost) { NET.toHost({ t: 'use', i }); SND.pickup && SND.pickup(); } return; } a.act(); }
function netTick(dt) { updateSelfBody(dt); if (!NET.on) return; voiceTick(dt); if (NET.host) hostTick(dt); else guestTick(dt); updatePlayers(dt); }

// ---------------- lobby UI ----------------
function netStatus(t) { $('coStat').textContent = t || ''; }
function netToast(t) { const e = $('netToast'); e.textContent = t; e.style.opacity = 1; clearTimeout(netToast.t); netToast.t = setTimeout(() => e.style.opacity = 0, 2600); }
function netList() { const names = NET.host ? [NET.name + ' (host)', ...[...NET.conns.values()].map(c => c.name)] : []; $('coList').innerHTML = names.length ? '<b>Players (' + names.length + '/4):</b> ' + names.map(n => n.replace(/[<>&]/g, '')).join(' · ') : '';
  const tag = $('netTag'); if (NET.on) { tag.style.display = menuOn ? 'none' : 'block'; tag.textContent = 'CO-OP ' + NET.code + (NET.host ? ' · ' + (NET.conns.size + 1) + ' players' : '') + (VOICE_CHAT.on ? (VOICE_CHAT.muted ? ' · MIC MUTED (M)' : ' · MIC ON (M to mute)') : ''); } }
{ let nm = ''; try { nm = localStorage.getItem('hollowPinesName') || ''; } catch (e) {} if (!nm) nm = 'Player' + Math.floor(10 + Math.random() * 89); $('coName').value = nm; }
const coName = () => { const n = ($('coName').value || 'Player').trim().slice(0, 12) || 'Player'; try { localStorage.setItem('hollowPinesName', n); } catch (e) {} return n; };
$('mCoop').onclick = () => { SND.ui(); openPanel('coopP', null); netStatus(NET.on ? (NET.host ? 'Room code: ' + NET.code + ' — press Play when your friends are in.' : 'Joined! Waiting for the host…') : ''); netList(); };
$('coHost').onclick = async () => { SND.ui(); if (NET.on) netLeave(); netStatus('Starting a game…'); try { const code = await netHost(coName()); $('coCode').value = ''; netStatus('Room code: ' + code + ' — tell your friends! When they’re in, go Back and press Play.'); $('coBig').textContent = code; netList(); } catch (e) { netLeave(); netStatus(e.message); } };
$('coJoin').onclick = async () => { SND.ui(); const code = ($('coCode').value || '').trim().toUpperCase(); if (code.length < 4) return netStatus('Type the room code your friend gave you.'); if (NET.on) netLeave(); netStatus('Joining ' + code + '…'); $('coBig').textContent = '';
  try { await netJoin(code, coName()); } catch (e) { netLeave(); netStatus(e.message); } };
$('coLeave').onclick = () => { SND.ui(); netLeave(); $('coBig').textContent = ''; netStatus('You left co-op.'); };
// guests can't pick a save — the host's story is the save
const _netPlay = $('playBtn').onclick; $('playBtn').addEventListener('click', e => { if (NET.guest) { e.stopImmediatePropagation(); netStatus('You’re in ' + NET.code + ' — the host picks the chapter. Waiting for them…'); openPanel('coopP', null); } }, true);
// leaving to the menu as a guest leaves the room
{ const b = $('pMenu'), w = $('wMenu'); [b, w].forEach(el => el.addEventListener('click', e => { if (NET.guest) { e.stopImmediatePropagation(); $('pauseP').style.display = 'none'; $('win').style.display = 'none'; netLeave(); showMenu(); } }, true)); }
// ---------------- voice chat (proximity: louder when close, from their direction, faint like a walkie-talkie when far) ----------------
const VOICE_CHAT = { on: false, muted: false, talking: false, stream: null, out: new Map(), inn: new Map(), ac: null, an: null, buf: null, t: 0 };
function micIcon() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#5f5'; x.beginPath(); x.roundRect ? x.roundRect(24, 8, 16, 30, 8) : x.rect(24, 8, 16, 30); x.fill(); x.strokeStyle = '#5f5'; x.lineWidth = 4; x.beginPath(); x.arc(32, 30, 15, 0.1, Math.PI - 0.1); x.stroke(); x.fillRect(30, 45, 4, 10); const tx = new THREE.CanvasTexture(c); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, fog: false, depthTest: true })); s.scale.set(0.22, 0.22, 1); s.visible = false; return s; }
async function voiceStart() {
  if (NETX.local || !NET.peer) { netStatus(NET.on ? 'Voice chat only works when playing online (not in test mode).' : 'Host or join a game first, then turn on voice chat.'); return false; }
  try { VOICE_CHAT.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { netStatus('Could not use your microphone — allow mic access in your browser and try again.'); return false; }
  VOICE_CHAT.ac = VOICE_CHAT.ac || new (window.AudioContext || window.webkitAudioContext)(); VOICE_CHAT.ac.resume && VOICE_CHAT.ac.resume();
  const src = VOICE_CHAT.ac.createMediaStreamSource(VOICE_CHAT.stream); VOICE_CHAT.an = VOICE_CHAT.ac.createAnalyser(); VOICE_CHAT.an.fftSize = 512; src.connect(VOICE_CHAT.an); VOICE_CHAT.buf = new Uint8Array(VOICE_CHAT.an.fftSize);
  VOICE_CHAT.on = true; VOICE_CHAT.muted = false; voiceBtn(); netList(); netToast('Voice chat on — press M to mute'); return true; }
function voiceStop() { VOICE_CHAT.out.forEach(c => { try { c.close(); } catch (e) {} }); VOICE_CHAT.out.clear(); VOICE_CHAT.inn.forEach(v => voiceDrop(v)); VOICE_CHAT.inn.clear();
  if (VOICE_CHAT.stream) VOICE_CHAT.stream.getTracks().forEach(t => t.stop()); VOICE_CHAT.stream = null; VOICE_CHAT.on = false; VOICE_CHAT.talking = false; voiceBtn(); }
function voiceMute(m) { VOICE_CHAT.muted = m; if (VOICE_CHAT.stream) VOICE_CHAT.stream.getAudioTracks().forEach(t => t.enabled = !m); netList(); netToast(m ? 'Mic muted' : 'Mic on'); }
function voiceBtn() { const b = $('coVoice'); if (b) b.textContent = VOICE_CHAT.on ? '🎤 Voice Chat: ON' : '🎤 Voice Chat: OFF'; }
// you send your mic to every other player; they each play it back positioned in the world
function voiceIncoming(call) { call.answer(); call.on('stream', st => { const old = VOICE_CHAT.inn.get(call.peer); if (old) voiceDrop(old);
  const ac = VOICE_CHAT.ac || (VOICE_CHAT.ac = new (window.AudioContext || window.webkitAudioContext)()); ac.resume && ac.resume();
  const el = new Audio(); el.srcObject = st; el.muted = true; el.play().catch(() => {}); // Chrome needs the stream attached to an element before WebAudio will play it
  const src = ac.createMediaStreamSource(st), g = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null, lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8000;
  src.connect(lp); lp.connect(g); if (pan) { g.connect(pan); pan.connect(ac.destination); } else g.connect(ac.destination);
  VOICE_CHAT.inn.set(call.peer, { call, el, src, g, pan, lp }); }); call.on('close', () => { const v = VOICE_CHAT.inn.get(call.peer); if (v && v.call === call) { voiceDrop(v); VOICE_CHAT.inn.delete(call.peer); } }); }
function voiceDrop(v) { try { v.src.disconnect(); v.g.disconnect(); v.pan && v.pan.disconnect(); v.el.srcObject = null; v.call.close(); } catch (e) {} }
function voicePeers() { if (NET.host) return [...NET.conns.keys()]; if (NET.st) return NET.st.pl.map(p => p[0]).filter(id => id !== NET.id); return []; }
function voiceTick(dt) {
  const vol = (settings.vol != null ? settings.vol : 1); VOICE_CHAT.inn.forEach(v => { if (v.gT == null) v.gT = 1; v.g.gain.value += (v.gT * vol * 1.6 - v.g.gain.value) * Math.min(1, dt * 6); });
  if (!VOICE_CHAT.on || !NET.peer) return;
  if (VOICE_CHAT.an) { VOICE_CHAT.an.getByteTimeDomainData(VOICE_CHAT.buf); let m = 0; for (const b of VOICE_CHAT.buf) m = Math.max(m, Math.abs(b - 128)); VOICE_CHAT.lvl = Math.max(m, (VOICE_CHAT.lvl || 0) * 0.9); VOICE_CHAT.talking = !VOICE_CHAT.muted && VOICE_CHAT.lvl > 10; }
  VOICE_CHAT.t -= dt; if (VOICE_CHAT.t > 0) return; VOICE_CHAT.t = 1;
  const want = new Set(voicePeers());
  want.forEach(id => { if (!VOICE_CHAT.out.has(id)) { try { const c = NET.peer.call(id, VOICE_CHAT.stream); if (c) { VOICE_CHAT.out.set(id, c); c.on('close', () => VOICE_CHAT.out.delete(id)); c.on('error', () => VOICE_CHAT.out.delete(id)); } } catch (e) {} } });
  VOICE_CHAT.out.forEach((c, id) => { if (!want.has(id)) { try { c.close(); } catch (e) {} VOICE_CHAT.out.delete(id); } });
}
function voicePlace(id, x, z, talk) { const v = VOICE_CHAT.inn.get(id); if (!v) return; if (menuOn || G.mode === 'menu') { v.gT = 1; if (v.pan) v.pan.pan.value = 0; v.lp.frequency.value = 8000; return; }
  const d = Math.hypot(x - P.x, z - P.z); v.gT = d < 6 ? 1 : Math.max(0.22, 1 - (d - 6) / 34); // far away still faintly audible, like a walkie-talkie
  v.lp.frequency.value = d < 15 ? 8000 : 2600; if (v.pan) { const a = Math.atan2(x - P.x, z - P.z), rel = Math.sin(a - (P.yaw + Math.PI)); v.pan.pan.value = clamp(-rel * 0.8, -0.8, 0.8); } }
addEventListener('keydown', e => { if (e.code === 'KeyM' && VOICE_CHAT.on && !e.repeat && document.activeElement.tagName !== 'INPUT') voiceMute(!VOICE_CHAT.muted); });
$('coVoice').onclick = async () => { SND.ui(); if (VOICE_CHAT.on) { voiceStop(); netList(); netStatus('Voice chat off.'); } else if (await voiceStart()) netStatus('Voice chat on! Friends who turn it on too can hear you. Press M in game to mute.'); };
window.HPNET = { VOICE_CHAT, voiceStart, voiceStop, NET, netHost, netJoin, netLeave, AVP, SELF, makeAvatar, poseAvatar };
