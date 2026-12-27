// Rooms by code, for when the game runs on an ordinary website. Browsers talk straight to each other (WebRTC, through PeerJS);
// it hands the game a live list of who is here and what they are doing.
import { relay } from './relay.js?v=1798391639';
const ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }], sdpSemantics: 'unified-plan' };
const PRE = 'torque-city-v1-', ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX = 8;
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => ABC[n % ABC.length]).join('');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
let lib = null; const load = () => lib ||= new Promise((ok, no) => { if (window.Peer) return ok(); const s = document.createElement('script'); s.src = new URL('./lib/peerjs.min.js', import.meta.url); s.onload = () => ok(); s.onerror = () => { lib = null; no(new Error('library')); }; document.head.append(s); });

/** Enter the room with this code, making it if nobody is there yet. fresh: the code was just made up, so nobody can be inside. */
export async function enter(code, server, fresh) {
  const opt = { debug: 0, config: ICE, ...(server || {}) }, all = new Map(), subs = [], cons = [], links = new Map(); let mine = {}, snap = Object.freeze([]), dirty = false, door = null, up = false, over = false, timer = null, count = 0;
  const solo = { id: 'r' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''), on() { }, off() { }, destroy() { }, reconnect() { }, connect: null };      // used when the meeting point itself is down
  const me = await load().then(() => new Promise((ok, no) => { const p = new window.Peer(opt), t = setTimeout(() => { p.destroy(); no(new Error('timeout')); }, 8000); p.on('open', () => { clearTimeout(t); ok(p); }); p.on('error', (e) => { if (!p.open) { clearTimeout(t); no(e); } }); })).catch(() => solo);
  const tell = () => { if (dirty) return; dirty = true; setTimeout(() => { dirty = false; snap = Object.freeze([...all.values()].map(p => Object.freeze({ ...p }))); subs.forEach(f => f({ peers: snap })); }, 6); }, state = (v) => { if (up !== v) { up = v; cons.forEach(f => f(v)); } };
  all.set(me.id, { peer: me.id, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: mine, updatedAt: Date.now() });
  // people who cannot be reached directly: what they say comes through the message servers
  const far = new Map(), rung = new Set(); let R = null, rl = 0, met = null; const fresh_ = (id) => Date.now() - (far.get(id) || 0) < 9000;
  const lose = (id) => { links.delete(id); if (!fresh_(id) && all.delete(id)) tell(); };
  const heard = (id, d) => { if (over) return; const c = links.get(id); if (c && c.open) return; let o; try { o = JSON.parse(d); } catch (e) { return; } if (!o || typeof o !== 'object' || Array.isArray(o) || (!all.has(id) && all.size >= MAX)) return; far.set(id, Date.now()); if (met) met(); all.set(id, { peer: id, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: true, presence: Object.freeze(o), updatedAt: Date.now() }); tell(); if (me !== solo && !links.has(id) && !rung.has(id) && me.id < id && id[0] !== 'r') { rung.add(id); wire(me.connect(id, { reliable: false, serialization: 'raw' })); } };
  /** One line to one other player. */
  const wire = (c) => {
    if (links.has(c.peer) || links.size >= MAX - 1) { if (links.get(c.peer) !== c) c.close(); return; } links.set(c.peer, c); let heard = Date.now(); const quiet = setInterval(() => { if (Date.now() - heard > 9000 || over) { clearInterval(quiet); c.close(); lose(c.peer); } }, 2000);
    c.on('open', () => c.send(JSON.stringify(mine))); c.on('data', (d) => { heard = Date.now(); if (typeof d !== 'string' || d.length > 6000) return; let o; try { o = JSON.parse(d); } catch (e) { return; } if (!o || typeof o !== 'object' || Array.isArray(o)) return; all.set(c.peer, { peer: c.peer, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: true, presence: Object.freeze(o), updatedAt: heard }); tell(); }); c.on('close', () => { clearInterval(quiet); lose(c.peer); }); c.on('error', () => { clearInterval(quiet); lose(c.peer); });
  };
  me.on('connection', wire); me.on('disconnected', () => { if (!over) try { me.reconnect(); } catch (e) { /* tried again by the caretaker below */ } });
  const call = (ids) => { if (me !== solo) for (const id of ids.slice(0, MAX)) if (typeof id === 'string' && id !== me.id && !links.has(id)) wire(me.connect(id, { reliable: false, serialization: 'raw' })); };
  /** Ask whoever keeps the door who is inside. */
  const knock = () => new Promise((ok) => { const c = me.connect(PRE + code, { reliable: true, serialization: 'raw' }), done = (v) => { clearTimeout(t); me.off('error', bad); ok(v); }, bad = (e) => { if (e.type === 'peer-unavailable') done(null); }, t = setTimeout(() => done(null), 7000); me.on('error', bad); c.on('data', (d) => { let l = null; try { l = JSON.parse(d); } catch (e) { /* not for us */ } c.close(); done(Array.isArray(l) ? l : null); }); });
  /** Keep the door: newcomers get the list of players and then ring everyone themselves. */
  const keep = () => new Promise((ok) => { const p = new window.Peer(PRE + code, opt), t = setTimeout(() => { p.destroy(); ok(false); }, 9000); p.on('open', () => { clearTimeout(t); door = p; ok(true); }); p.on('error', (e) => { if (door !== p) { clearTimeout(t); p.destroy(); ok(false); } }); p.on('connection', (c) => c.on('open', () => { c.send(JSON.stringify([me.id, ...links.keys()])); setTimeout(() => c.close(), 3000); })); p.on('disconnected', () => { if (!over && door === p) try { p.reconnect(); } catch (e) { door = null; } }); });
  relay(code, me.id, heard).then((r) => { if (over) r && r.close(); else R = r; }).catch(() => { /* no backup then */ });
  if (me === solo) { for (let i = 0; i < 28 && !(R && R.up); i++) await new Promise(r => setTimeout(r, 250)); if (!R || !R.up) { over = true; R && R.close(); throw new Error('nobody to ask'); } }
  // whichever finds the others first: the door, or the message servers
  const way = (async () => { const ids = me === solo ? [] : fresh && await keep() ? [] : await knock(); if (ids) call(ids); else if (!over && !await keep()) { const again = await knock(); if (again) call(again); } })(); await Promise.race([way, new Promise((ok) => { met = ok; })]); state(true); tell();
  // caretaker: if the door keeper left, the first player in line takes over, so friends can still come in
  timer = setInterval(async () => { if (over || door || me === solo || ++count % 2) return; const line = [me.id, ...links.keys()].sort(); if (line[0] !== me.id) return; const l = await knock(); if (l) call(l); else if (!over) await keep(); }, 6000);
  let last = 0; const send = () => {
    const s = JSON.stringify(mine), now = Date.now(); last = now; for (const c of links.values()) if (c.open && (!c.dataChannel || c.dataChannel.bufferedAmount < 60000)) c.send(s);
    // ten times a second to those who need the message servers, otherwise only a hello now and then
    if (R && R.up) { const need = [...far.keys()].filter(id => fresh_(id) && !(links.get(id) && links.get(id).open)); if (now - rl > (need.length ? 90 : 1200)) { rl = now; R.send(s, need).catch(() => { }); } }
  };
  const pulse = setInterval(() => { if (Date.now() - last > 1100) send(); for (const id of [...far.keys()]) if (!fresh_(id)) { far.delete(id); if (!(links.get(id) && links.get(id).open) && all.delete(id)) tell(); } }, 1000);      // a page in the background stops drawing, but stays in the room
  return Object.freeze({ code, peers: () => snap, connected: () => up, onPeers: (f) => { subs.push(f); setTimeout(() => f({ peers: snap }), 0); return () => subs.splice(subs.indexOf(f), 1); }, onConnection: (f) => { cons.push(f); setTimeout(() => f(up), 0); return () => cons.splice(cons.indexOf(f), 1); },
    async presence(p) { const o = { ...mine }; for (const k in p) if (p[k] === null) delete o[k]; else o[k] = p[k]; mine = o; const a = all.get(me.id); a.presence = Object.freeze({ ...o }); send(); },
    leave() { over = true; clearInterval(timer); clearInterval(pulse); if (R) R.close(); for (const c of links.values()) c.close(); links.clear(); if (door) door.destroy(); me.destroy(); state(false); } });
}
