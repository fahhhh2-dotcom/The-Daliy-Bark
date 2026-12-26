// Ping — messages and calls. Uses the same Firebase project as Cast.
import { firebaseConfig } from './firebase-config.js';
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const ICE = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    // free public relay: used only when the two devices can't reach each other directly
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }
  ]
};

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMO = ['💬', '🎮', '🐶', '🔥', '⚽', '🎵', '📚', '🍕', '🚀', '👻', '🌮', '⭐'];
const FACES = ['😀', '😎', '🤠', '🥳', '🐶', '🐱', '🦊', '🐸', '🐼', '🦖', '👾', '⚡'];
const QUICK = ['😀', '😂', '😍', '👍', '🔥', '🎉', '😭', '😎', '🙏', '❤️', '👀', '💀'];
const TAPS = ['❤️', '👍', '👎', '😂', '‼️', '❓'];
const SVG_PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M5 3h3.5l2 5-2.5 1.5a11 11 0 0 0 6.5 6.5L16 13.5l5 2V19a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>';
const SVG_VID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="m15.5 10.5 6-3.5v10l-6-3.5z"/></svg>';

let A, F, auth, db;
const S = {
  me: null, email: '', users: {}, chats: [], cur: null, msgs: [], unsubMsgs: null, unsubTy: null,
  q: '', pickEmo: '💬', pickFace: '😀', ctx: null, menuId: null, typers: [], mode: 'person', gPeople: [],
  pins: load('ping-pins', []), bootT: Date.now(), call: null, seenCalls: new Set(), unsubs: []
};
const SET = Object.assign({ wall: 'none', theme: 'auto', size: 'm', accent: '#0a84ff', notif: true, sounds: true, ring: true }, load('ping-set', {}));
let BLOCKED = load('ping-blocked', []);
const ACCENTS = [['#0a84ff', 'Blue'], ['#34c759', 'Green'], ['#af52de', 'Purple'], ['#ff2d55', 'Pink'], ['#ff9500', 'Orange'], ['#5856d6', 'Indigo']];
function applySettings() {
  const r = document.documentElement;
  if (SET.theme === 'auto') delete r.dataset.theme; else r.dataset.theme = SET.theme;
  r.style.setProperty('--fs', { s: '15px', m: '17px', l: '20px' }[SET.size] || '17px');
  r.style.setProperty('--blue', SET.accent);
  if (SET.wall === 'none') delete $('main').dataset.wall; else $('main').dataset.wall = SET.wall;
}
const WALLS = [['none', 'None', 'var(--bg)'], ['sky', 'Sky', 'linear-gradient(#bfe0ff,#fff)'], ['sunset', 'Sunset', 'linear-gradient(#ffc2a3,#fff1d6)'], ['mint', 'Mint', 'linear-gradient(#b8f0d6,#f4fff9)'], ['grape', 'Grape', 'linear-gradient(#dcc6ff,#fbf7ff)'], ['night', 'Night', 'linear-gradient(#1b2350,#04060f)']];
let MUTED = load('ping-muted', []);
function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } }
applySettings();

/* ---------- helpers ---------- */
const name = id => id === S.me ? 'You' : (S.users[id]?.name || 'Someone');
const face = id => S.users[id]?.emoji || '🙂';
const fmtT = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate() };
const fmtDay = t => { const k = dayKey(t), n = Date.now(); if (k === dayKey(n)) return 'Today'; if (k === dayKey(n - 864e5)) return 'Yesterday'; if (n - t < 6 * 864e5) return new Date(t).toLocaleDateString([], { weekday: 'long' }); return new Date(t).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) };
const shortT = t => { if (!t) return ''; const k = dayKey(t); if (k === dayKey(Date.now())) return fmtT(t); if (k === dayKey(Date.now() - 864e5)) return 'Yesterday'; if (Date.now() - t < 6 * 864e5) return new Date(t).toLocaleDateString([], { weekday: 'long' }); return new Date(t).toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' }) };
const dur = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const linkify = t => esc(t).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,!?)\]'"]/g, u => `<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`);
const onlyEmoji = s => !!s && /\p{Extended_Pictographic}/u.test(s) && /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s)+$/u.test(s) && [...s.replace(/\s/g, '')].length <= 6;
const safeImg = s => typeof s === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,/.test(s) ? s : '';
const safeAud = s => typeof s === 'string' && /^data:audio\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,/i.test(s) ? s : '';
const callText = c => c.missed ? `Missed ${c.video ? 'video' : 'voice'} call` : `${c.video ? 'Video' : 'Voice'} call · ${dur(c.dur || 0)}`;
const preview = m => m.mv ? '🎮 Made a move' : m.game ? '🎮 Tic-tac-toe' : m.poll ? '📊 ' + (m.text || 'Poll') : m.loc ? '📍 Location' : m.call ? '📞 ' + callText(m.call) : m.audio ? '🎤 Voice message' : m.img ? '📷 Photo' + (m.text ? ': ' + m.text : '') : (m.text || '');
function toast(t, ms = 3000) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms) }
function banner(t) { const b = $('banner'); b.textContent = t; b.hidden = !t }
function errMsg(e, what) {
  if (e?.code === 'permission-denied') return `Couldn't ${what}. If your message has a blocked word, change it and try again.`;
  if (e?.code === 'unavailable') return `Couldn't ${what} — you look offline.`;
  return `Couldn't ${what}.`;
}

/* ---------- email / phone ---------- */
const normEmail = s => s.trim().toLowerCase();
const normPhone = s => { let d = s.replace(/\D/g, ''); if (d.length === 10) d = '1' + d; return d };
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
const isPhone = s => s.replace(/\D/g, '').length >= 7 && !/[a-z@]/i.test(s);
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ping-v1:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
const maskE = e => { const [u, d] = e.split('@'); return (u[0] || '') + '•••@' + d };
const maskP = p => '•••-•••-' + p.slice(-4);
// Ping numbers: everyone gets their own 6-digit number
const fmtNum = n => n ? String(n).slice(0, 3) + ' ' + String(n).slice(3) : '';
const numOf = id => S.users[id]?.num || '';
async function lookup(q) {
  const d = String(q).replace(/\D/g, '');
  if (!d) return { err: 'Type a Ping number.' };
  if (d.length !== 6) return { err: 'Ping numbers have 6 digits.' };
  if (d === numOf(S.me)) return { err: "That's your own Ping number!" };
  return { ids: Object.keys(S.users).filter(id => id !== S.me && S.users[id].num === d) };
}
const randNum = () => String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
// claims a free number and saves the profile in one go (the database refuses numbers someone already has)
async function saveWithNumber(p) {
  if (p.num) return F.setDoc(F.doc(db, 'pingUsers', S.me), p);
  const taken = new Set(Object.values(S.users).map(u => u.num));
  let last;
  for (let i = 0; i < 8; i++) {
    let n; do n = randNum(); while (taken.has(n));
    try {
      const b = F.writeBatch(db);
      b.set(F.doc(db, 'pingNumbers', n), { uid: S.me, t: Date.now() });
      b.set(F.doc(db, 'pingUsers', S.me), { ...p, num: n });
      await b.commit(); return;
    } catch (e) { last = e; taken.add(n) }
  }
  throw last;
}

/* ---------- sounds ---------- */
function ac() { try { return S.ac || (S.ac = new AudioContext()) } catch { return null } }
function tone(freqs, len = .18, vol = .06) {
  const a = ac(); if (!a) return; if (a.state === 'suspended') a.resume().catch(() => { });
  let t = a.currentTime;
  for (const f of freqs) { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(a.destination); o.start(t); o.stop(t + len + .02); t += len * .8 }
}
const blipSend = () => SET.sounds && tone([700, 1300], .12, .05);
const blipGet = () => SET.sounds && tone([1200, 900], .14, .05);
const TONES = {
  classic: ['Classic', () => tone([880, 660, 880, 660], .22, .09), 2200],
  marimba: ['Marimba', () => tone([523, 659, 784, 659, 784, 1047], .16, .1), 2000],
  chime: ['Chime', () => tone([1319, 988, 784], .5, .07), 2400],
  retro: ['Retro phone', () => { tone([440, 480, 440, 480, 440, 480, 440, 480], .06, .08); setTimeout(() => tone([440, 480, 440, 480, 440, 480, 440, 480], .06, .08), 450) }, 2600],
  arcade: ['Arcade', () => tone([523, 784, 1047, 1568, 1047, 1568], .09, .07), 1600],
  pulse: ['Pulse', () => tone([660, 660, 660], .14, .09), 1500],
  lullaby: ['Lullaby', () => tone([392, 523, 659, 523], .35, .07), 2800],
  custom: ['My own sound', null, 0]
};
function customTone() { try { return localStorage.getItem('ping-ringtone') || '' } catch { return '' } }
function playTone(id, loop) {
  if (id === 'custom' && customTone()) {
    const a = S.toneEl || (S.toneEl = new Audio()); a.src = customTone(); a.loop = loop; a.currentTime = 0; a.play().catch(() => { }); return;
  }
  const t = TONES[id] || TONES.classic; if (!t[1]) return TONES.classic[1]();
  t[1]();
}
function ring(kind) {
  stopRing();
  if (!SET.ring) { if (kind === 'in') navigator.vibrate?.([300, 200, 300]); return }
  if (kind === 'in') {
    const id = SET.tone || 'classic';
    navigator.vibrate?.([300, 200, 300]);
    if (id === 'custom' && customTone()) { playTone('custom', true); S.ringT = setInterval(() => navigator.vibrate?.([300, 200, 300]), 2500); return }
    const t = TONES[id]?.[1] ? TONES[id] : TONES.classic;
    t[1](); S.ringT = setInterval(() => { t[1](); navigator.vibrate?.([300, 200, 300]) }, t[2]);
  } else { const once = () => tone([440, 480], .9, .04); once(); S.ringT = setInterval(once, 3000) }
}
function stopRing() { clearInterval(S.ringT); S.ringT = 0; if (S.toneEl) { S.toneEl.pause(); S.toneEl.currentTime = 0 } }

/* ---------- boot ---------- */
async function boot() {
  try {
    const [app, au, fs] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
    A = au; F = fs;
    const ap = app.initializeApp(firebaseConfig);
    auth = A.getAuth(ap); db = F.getFirestore(ap);
  } catch { showSignin("Couldn't load Ping. Check your internet and refresh."); return }
  try { await A.getRedirectResult(auth) } catch (e) { showSignin('Sign-in failed: ' + (e.code || e.message)) }
  A.onAuthStateChanged(auth, u => u ? start(u) : showSignin());
}
function showSignin(err) {
  stopAll(); $('splash').hidden = true; document.documentElement.classList.remove('was-in'); try { localStorage.removeItem('ping-signedin') } catch { }
  $('app').hidden = true; $('signin').hidden = false;
  $('siErr').hidden = !err; $('siErr').textContent = err || '';
}
$('gSign').addEventListener('click', async () => {
  ac();
  if (!A) return;
  const p = new A.GoogleAuthProvider();
  try { await A.signInWithPopup(auth, p) }
  catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e?.code)) { try { await A.signInWithRedirect(auth, p) } catch (e2) { showSignin('Sign-in failed: ' + (e2.code || e2.message)) } }
    else if (e?.code !== 'auth/popup-closed-by-user') showSignin('Sign-in failed: ' + (e.code || e.message));
  }
});
function stopAll() { for (const u of S.unsubs) try { u() } catch { } S.unsubs = []; if (S.unsubMsgs) S.unsubMsgs(); if (S.unsubTy) S.unsubTy(); S.unsubMsgs = S.unsubTy = null }

async function start(u) {
  stopAll();
  S.me = u.uid; S.email = u.email || ''; S.gName = u.displayName || '';
  $('signin').hidden = true; $('splash').hidden = true; $('app').hidden = false;
  try { localStorage.setItem('ping-signedin', '1') } catch { }
  drawMe(); drawRooms(); drawMsgs();
  const { collection, query, where, limit, onSnapshot, doc, getDoc } = F;
  // everyone's public profile (names, pictures, scrambled email/phone for lookup)
  S.unsubs.push(onSnapshot(query(collection(db, 'pingUsers'), limit(3000)), snap => {
    const U = {}; snap.forEach(d => { const v = d.data(); if (typeof v.name === 'string') U[d.id] = v });
    S.users = U; drawMe(); drawRooms(); drawMsgs(false); drawHeader();
  }, e => banner(e.code === 'permission-denied' ? 'Ping needs its security rules turned on — see ping/SETUP.md.' : 'Could not load people.')));
  // my chats
  S.unsubs.push(onSnapshot(query(collection(db, 'pingChats'), where('members', 'array-contains', S.me)), snap => {
    for (const ch of snap.docChanges()) {
      const c = ch.doc.data();
      if (ch.type !== 'removed' && c.lastBy && c.lastBy !== S.me && !BLOCKED.includes(c.lastBy) && c.lastT > S.bootT && c.lastT > (S.lastNote?.[ch.doc.id] || 0)) {
        (S.lastNote ||= {})[ch.doc.id] = c.lastT;
        const open = ch.doc.id === S.cur && !document.hidden;
        if (!open && !MUTED.includes(ch.doc.id)) { blipGet(); notify(ch.doc.id, c) }
      }
    }
    S.chats = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => Array.isArray(c.members));
    sortChats(); drawRooms(); drawHeader();
    if (S.pending && S.chats.some(c => c.id === S.pending)) { const p = S.pending; S.pending = null; openRoom(p) }
    else if (S.cur && !S.chats.some(c => c.id === S.cur)) { S.cur = null; closeRoom() }
    if (S.cur) markRead();
  }, e => banner(e.code === 'permission-denied' ? 'Ping needs its security rules turned on — see ping/SETUP.md.' : 'Could not load chats.')));
  // incoming calls
  const onCalls = snap => snap.forEach(d => { const c = d.data(); if (c.status === 'ringing' && !S.seenCalls.has(d.id) && Math.abs(Date.now() - (c.t || 0)) < 60000) { S.seenCalls.add(d.id); incoming(d.id, c) } });
  S.unsubs.push(onSnapshot(query(collection(db, 'pingCalls'), where('to', '==', S.me), where('status', '==', 'ringing')), onCalls, e => {
    if (e.code === 'permission-denied') { banner("Calls are blocked — paste Ping's Firebase rules (see ping/SETUP.md)."); return }
    S.unsubs.push(onSnapshot(query(collection(db, 'pingCalls'), where('to', '==', S.me)), onCalls, () => banner("Couldn't listen for calls. Refresh Ping.")));
  }));
  setupPush();
  // first visit: set up profile
  try {
    const mine = await getDoc(doc(db, 'pingUsers', S.me));
    if (!mine.exists()) openProfile(true);
    else if (!mine.data().num) saveWithNumber({ ...mine.data(), eh: '', eMask: '', ph: '', pMask: '' }).then(() => toast('You now have a Ping number! See Settings', 4000)).catch(() => { });
  } catch (e) { if (e.code === 'permission-denied') banner('Ping needs its security rules turned on — see ping/SETUP.md.') }
}
function sortChats() {
  S.chats.sort((a, b) => (S.pins.includes(b.id) - S.pins.includes(a.id)) || (b.lastT || 0) - (a.lastT || 0));
}
function notify(id, c) {
  document.title = '💬 New message · Ping'; clearTimeout(S.titleT); S.titleT = setTimeout(() => document.title = 'Ping', 6000);
  if (!SET.notif || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try { const n = new Notification(c.dm ? name(c.lastBy) : `${c.name}`, { body: (c.dm ? '' : name(c.lastBy) + ': ') + (c.last || ''), tag: id }); n.onclick = () => { focus(); openRoom(id); n.close() } } catch { }
}

/* ---------- conversation list ---------- */
const chatOf = id => S.chats.find(c => c.id === id);
const other = c => c.members.find(x => x !== S.me) || S.me;
const title = c => c.dm ? name(other(c)) : (c.name || 'Group');
const pic = c => c.dm ? face(other(c)) : (c.emoji || '💬');
const blockedChat = c => c.dm && BLOCKED.includes(other(c));
const unread = c => c.id !== S.cur && c.lastT && c.lastBy && c.lastBy !== S.me && c.lastT > (c.read?.[S.me] || 0);
function drawRooms() {
  if (!S.introDone && S.chats.length) { S.introDone = true; $('rooms').classList.add('intro'); setTimeout(() => $('rooms').classList.remove('intro'), 1200) }
  const all = S.chats.filter(c => !blockedChat(c)), list = all.filter(c => !S.q || title(c).toLowerCase().includes(S.q) || (c.last || '').toLowerCase().includes(S.q));
  const n = all.filter(unread).length; document.title = n ? `(${n}) Ping` : 'Ping';
  if (!all.length) { $('rooms').innerHTML = '<li class="empty-side">No messages yet.<br>Tap the pencil or the keypad and type a friend’s Ping number.</li>'; return }
  $('rooms').innerHTML = list.map(c => `<li><button data-id="${esc(c.id)}" aria-current="${c.id === S.cur}">${unread(c) ? '<span class="unread" aria-label="Unread"></span>' : ''}<span class="av">${esc(pic(c))}</span><span class="txt"><span class="hd"><span class="rn">${S.pins.includes(c.id) ? '<span class="pin">📌 </span>' : ''}${esc(title(c))}</span><span class="rt">${MUTED.includes(c.id) ? '<span class="muteic">🔕</span> ' : ''}${esc(shortT(c.lastT))} ›</span></span><span class="rl">${c.last ? esc((c.lastBy && c.lastBy !== S.me && !c.dm ? name(c.lastBy) + ': ' : '') + c.last) : 'No messages yet'}</span></span></button></li>`).join('') || '<li class="empty-side">No results</li>';
}
$('rooms').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) openRoom(b.dataset.id) });
$('find').addEventListener('input', e => { S.q = e.target.value.trim().toLowerCase(); drawRooms() });

/* ---------- open chat ---------- */
function activeText(id) {
  const u = S.users[id]; if (!u || u.hideSeen || !u.seen) return '';
  const a = Date.now() - u.seen;
  if (a < 150000) return 'Active now';
  if (a < 3600e3) return 'Active ' + Math.round(a / 60e3) + 'm ago';
  if (a < 864e5) return 'Active ' + Math.round(a / 3600e3) + 'h ago';
  return '';
}
setInterval(() => { if (S.cur) drawHeader() }, 30000);
function drawPin(c) {
  const p = c?.pinned, el = $('pinbar');
  if (!p?.id) { el.hidden = true; el.innerHTML = ''; return }
  el.hidden = false;
  el.innerHTML = `<div class="pinbar"><span role="button" tabindex="0" data-gopin="${esc(p.id)}">📌 <b>${esc(name(p.by))}:</b> ${esc(p.text)}</span><button type="button" class="xbtn" data-unpin aria-label="Unpin">✕</button></div>`;
}
$('pinbar').addEventListener('click', e => {
  if (e.target.closest('[data-unpin]')) return F.updateDoc(F.doc(db, 'pingChats', S.cur), { pinned: null }).catch(er => toast(errMsg(er, 'unpin')));
  const g = e.target.closest('[data-gopin]'); if (!g) return;
  const el = document.querySelector(`[data-m="${CSS.escape(g.dataset.gopin)}"]`);
  if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash') } else toast('That message is too old to show');
});
function drawHeader() {
  const c = chatOf(S.cur);
  drawPin(c);
  $('main').style.setProperty('--blue', c && ACCENTS.some(([x]) => x === c.color) ? c.color : SET.accent);
  if (!c) { $('tAv').textContent = '💬'; $('tName').textContent = 'Ping'; $('tSub').textContent = ''; $('callBtns').hidden = true; return }
  $('tAv').textContent = pic(c); $('tName').textContent = title(c);
  $('tSub').textContent = c.dm ? activeText(other(c)) : c.members.length + ' people';
  $('callBtns').hidden = !c.dm;
}
function openRoom(id) {
  const c = chatOf(id); if (!c) return;
  S.cur = id; S.openT = Date.now(); S.drawnFor = null; $('app').classList.add('chat'); closeMenu(); setCtx(null); stopTyping();
  drawHeader(); $('msg').disabled = false;
  if (matchMedia('(min-width:761px)').matches) $('msg').focus();
  drawRooms();
  if (S.unsubMsgs) S.unsubMsgs(); if (S.unsubTy) S.unsubTy();
  S.msgs = []; S.typers = []; drawMsgs();
  const { collection, query, orderBy, limit, onSnapshot } = F;
  S.unsubMsgs = onSnapshot(query(collection(db, 'pingChats', id, 'messages'), orderBy('t', 'desc'), limit(300)), snap => {
    if (S.cur !== id) return;
    S.msgs = snap.docs.map(d => ({ id: d.id, ...d.data() })).map(m => ({ ...m, text: typeof m.text === 'string' ? m.text : '' })).reverse();
    drawMsgs(false); markRead();
  }, e => banner(errMsg(e, 'load messages')));
  S.unsubTy = onSnapshot(collection(db, 'pingChats', id, 'typing'), snap => {
    if (S.cur !== id) return;
    S.typers = snap.docs.filter(d => d.id !== S.me).map(d => ({ id: d.id, t: d.data().t || 0 }));
    drawTyping();
  }, () => { });
  markRead();
}
function closeRoom() {
  $('side').classList.remove('back-anim'); void $('side').offsetWidth; $('side').classList.add('back-anim');
  $('app').classList.remove('chat'); stopTyping();
  if (S.unsubMsgs) S.unsubMsgs(); if (S.unsubTy) S.unsubTy(); S.unsubMsgs = S.unsubTy = null;
  S.cur = null; S.msgs = []; drawHeader(); drawRooms(); drawMsgs(); $('msg').disabled = true;
}
$('back').addEventListener('click', closeRoom);
function markRead() {
  const c = chatOf(S.cur); if (!c || document.hidden) return;
  if ((c.read?.[S.me] || 0) >= (c.lastT || 0)) return;
  if (S.readBusy) return; S.readBusy = true;
  F.updateDoc(F.doc(db, 'pingChats', c.id), { ['read.' + S.me]: Date.now() }).catch(() => { }).finally(() => S.readBusy = false);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { markRead(); document.title = 'Ping'; drawRooms() } });

/* ---------- draw messages ---------- */
function drawMsgs(stick = true) {
  const box = $('msgs'), c = chatOf(S.cur);
  if (!c) { box.innerHTML = `<div class="hello"><p class="big">💬</p><h3>Ping</h3><p>${S.chats.length ? 'Pick a conversation, or start a new one.' : 'Type a friend’s 6-digit Ping number to text or call them, or start a group.'}</p><button class="cta" type="button" data-new>New Message</button></div>`; return }
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  if (!S.msgs.length) { box.innerHTML = `<div class="hello"><p class="big">${esc(pic(c))}</p><h3>${esc(title(c))}</h3><p>No messages yet. Say hi!</p></div><div id="typing"></div>`; drawTyping(); return }
  const M = S.msgs.filter(m => !m.mv); let out = '';
  const seen = S.seenIds ||= new Set(), firstDraw = S.drawnFor !== c.id;
  if (firstDraw) { seen.clear(); S.drawnFor = c.id }
  const an = id => { const fresh = !firstDraw && !seen.has(id); seen.add(id); return fresh ? ' anim' : '' };
  const G = gamesFrom(S.msgs);
  M.forEach((m, i) => {
    const p = M[i - 1], n = M[i + 1], mine = m.by === S.me;
    const newStamp = !p || dayKey(p.t) !== dayKey(m.t) || m.t - p.t > 15 * 60e3;
    if (newStamp) out += `<div class="stamp"><b>${esc(fmtDay(m.t))}</b> ${esc(fmtT(m.t))}</div>`;
    if (m.call) {
      out += `<button type="button" class="callrow${m.call.missed ? ' miss' : ''}${an(m.id)}" data-recall="${m.call.video ? 1 : 0}">${m.call.video ? SVG_VID : SVG_PHONE} ${esc(callText(m.call))}</button>`;
      return;
    }
    const first = newStamp || p.by !== m.by || p.call;
    const last = !n || n.by !== m.by || n.call || dayKey(n.t) !== dayKey(m.t) || n.t - m.t > 15 * 60e3;
    if (!mine && first && !c.dm) out += `<div class="who">${esc(name(m.by))}</div>`;
    const img = safeImg(m.img), aud = safeAud(m.audio), poll = m.poll && Array.isArray(m.poll.o) ? m.poll : null, loc = m.loc && isFinite(m.loc.lat) && isFinite(m.loc.lng) ? m.loc : null;
    const big = !img && !aud && !poll && !loc && !m.reply && !m.fwd && onlyEmoji(m.text);
    const re = Object.entries(m.re || {}).filter(([, v]) => TAPS.includes(v));
    const counts = {}; re.forEach(([, v]) => counts[v] = (counts[v] || 0) + 1);
    const reH = re.length ? `<span class="re">${Object.entries(counts).map(([k, ct]) => esc(k) + (ct > 1 ? ct : '')).join(' ')}</span>` : '';
    const fw = m.fwd ? '<span class="fwd">↪ Forwarded</span>' : '';
    const q = m.reply ? `<span class="q"><b>${esc(name(m.reply.by))}</b>${esc(m.reply.text)}</span>` : '';
    let body, cls = 'bub';
    if (m.game === 'ttt') {
      const g = G[m.id] || tttState(m, []);
      const st = g.win ? (g.win === S.me ? 'You win! 🎉' : name(g.win) + ' wins!') : g.draw ? "It's a draw 🤝" : g.turn === S.me ? 'Your turn' : g.turn ? 'Waiting for ' + name(g.turn) + '…' : 'Anyone can play O — tap a square!';
      const canPlay = !g.win && !g.draw && (g.turn === S.me || (!g.turn && m.by !== S.me));
      body = `<span class="ttt"><b>🎮 Tic-tac-toe</b><span class="grid">${g.b.map((v, k) => `<button type="button" data-cell="${k}" ${!canPlay || v ? 'disabled' : ''} class="${g.line?.includes(k) ? 'win' : ''}" aria-label="Square ${k + 1}${v ? ' ' + v : ''}">${v}</button>`).join('')}</span><span class="tstat">${esc(st)}</span></span>`;
      if (last) cls += ' tail';
    }
    else if (poll) {
      const votes = Object.entries(m.re || {}).filter(([, v]) => /^p[0-3]$/.test(v)), tot = votes.length, myv = m.re?.[S.me];
      body = `<span class="poll"><b>📊 ${esc(m.text)}</b>${poll.o.slice(0, 4).map((o, k) => { const n = votes.filter(([, v]) => v === 'p' + k).length, pc = tot ? Math.round(n / tot * 100) : 0; return `<button type="button" class="popt" data-vote="${k}" aria-pressed="${myv === 'p' + k}"><i style="width:${pc}%"></i><span><span>${esc(o)}</span><span>${n}</span></span></button>` }).join('')}<span class="pmeta">${tot} vote${tot === 1 ? '' : 's'} · tap to vote</span></span>`;
      if (last) cls += ' tail';
    }
    else if (loc) { const u = `https://www.google.com/maps?q=${(+loc.lat).toFixed(5)},${(+loc.lng).toFixed(5)}`; body = `${fw}<a class="loc" href="${u}" target="_blank" rel="noopener"><span class="pinic">📍</span><span><b>${mine ? 'My' : esc(name(m.by)) + "'s"} location</b><small>Open in Maps ›</small></span></a>`; if (last) cls += ' tail' }
    else if (img) { body = `${fw}<img src="${img}" alt="Photo from ${esc(name(m.by))}" loading="lazy">${m.text ? `<span class="cap">${linkify(m.text)}</span>` : ''}`; cls += ' pic' }
    else if (aud) { body = `${q}<audio controls preload="metadata" src="${aud}"></audio>`; if (last) cls += ' tail' }
    else { body = `${fw}${q}${linkify(m.text)}${m.edited ? '<span class="ed">Edited</span>' : ''}`; if (big) cls += ' big'; else if (last) cls += ' tail' }
    out += `<div class="row${an(m.id)}${mine ? ' mine' : ''}${first && !newStamp && mine ? ' gap' : ''}${re.length ? ' hasre' : ''}">${mine ? '' : `<span class="face${last ? '' : ' hide'}">${esc(face(m.by))}</span>`}<div class="${cls}" data-m="${esc(m.id)}" tabindex="0" role="button" title="${esc(fmtT(m.t))} · tap for reactions">${reH}${body}</div></div>`;
  });
  const lm = [...M].reverse().find(m => !m.call);
  if (lm && lm.by === S.me && M[M.length - 1] === lm) {
    let st = 'Delivered';
    if (c.dm) { const r = c.read?.[other(c)] || 0; if (r >= lm.t && !S.users[other(c)]?.noRead && !S.users[S.me]?.noRead) st = 'Read ' + fmtT(r) }
    else if (!S.users[S.me]?.noRead) { const rs = c.members.filter(x => x !== S.me && !S.users[x]?.noRead && (c.read?.[x] || 0) >= lm.t).length; if (rs) st = `Read by ${rs}` }
    out += `<div class="deliv">${esc(st)}</div>`;
  }
  box.innerHTML = out + '<div id="typing"></div>';
  drawTyping();
  const fx = M.find(m => m.fx === 'confetti' && m.t > (S.openT || 0) - 1500 && !(S.played ||= new Set()).has(m.id));
  if (fx) { S.played.add(fx.id); confetti() }
  if (stick || near) box.scrollTop = box.scrollHeight;
}
function drawTyping() {
  const el = $('typing'); if (!el) return;
  const ty = S.typers.filter(t => Date.now() - t.t < 8000);
  el.innerHTML = ty.length ? `<span class="face">${esc(face(ty[0].id))}</span><span class="dots"><i></i><i></i><i></i></span><span class="tyn">${esc(ty.map(t => name(t.id)).join(', '))}</span>` : '';
}
setInterval(drawTyping, 3000);
$('msgs').addEventListener('click', e => {
  if (e.target.closest('[data-new]')) return openNew();
  const rc = e.target.closest('[data-recall]'); if (rc) return startCall(rc.dataset.recall === '1');
  if (e.target.closest('audio') || e.target.closest('.loc') || e.target.closest('.bub a')) return;
  const cell = e.target.closest('[data-cell]');
  if (cell) { const g = cell.closest('[data-m]').dataset.m; send({ mv: { g, i: +cell.dataset.cell } }); return }
  const pv = e.target.closest('[data-vote]');
  if (pv) { const id = pv.closest('[data-m]').dataset.m, m = S.msgs.find(x => x.id === id); if (m) { const k = 'p' + pv.dataset.vote, re = { ...(m.re || {}) }; if (re[S.me] === k) delete re[S.me]; else re[S.me] = k; F.updateDoc(F.doc(db, 'pingChats', S.cur, 'messages', id), { re }).catch(er => toast(errMsg(er, 'vote'))) } return }
  const b = e.target.closest('[data-m]');
  if (b) {
    e.stopPropagation();
    const id = b.dataset.m;
    if (S.tapId === id && Date.now() - S.tapAt < 320) {
      clearTimeout(S.tapT); S.tapId = null;
      const m = S.msgs.find(x => x.id === id);
      if (m && !m.poll && !m.game) { if (m.re?.[S.me] !== '❤️') react(m, '❤️'); heart(e.clientX, e.clientY) }
      return;
    }
    S.tapId = id; S.tapAt = Date.now(); clearTimeout(S.tapT);
    S.tapT = setTimeout(() => { S.tapId = null; openMenu(id, b) }, 300);
  }
});
$('msgs').addEventListener('keydown', e => { const b = e.target.closest('[data-m]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMenu(b.dataset.m, b) } });

/* ---------- message menu ---------- */
function openMenu(id, el) {
  const m = S.msgs.find(x => x.id === id); if (!m) return;
  S.menuId = id; const mine = m.by === S.me, my = m.re?.[S.me];
  $('tbs').innerHTML = TAPS.map(t => `<button type="button" data-tb="${t}" aria-pressed="${my === t}" aria-label="React ${t}">${t}</button>`).join('');
  $('tbs').hidden = !!m.poll;
  const mn = $('menu');
  mn.querySelector('[data-act=edit]').hidden = !mine || !!m.img || !!m.audio || !!m.poll || !!m.loc;
  mn.querySelector('[data-act=fwd]').hidden = !!m.poll || !!m.game;
  $('tbs').hidden = !!m.poll || !!m.game;
  mn.querySelector('[data-act=del]').hidden = !mine;
  mn.querySelector('[data-act=copy]').hidden = !m.text;
  mn.hidden = false;
  const r = el.getBoundingClientRect(), h = mn.offsetHeight, w = mn.offsetWidth;
  let top = r.top - h - 8; if (top < 8) top = Math.min(r.bottom + 8, innerHeight - h - 8);
  let left = mine ? r.right - w : r.left; left = Math.max(8, Math.min(left, innerWidth - w - 8));
  mn.style.top = top + 'px'; mn.style.left = left + 'px';
}
function closeMenu() { $('menu').hidden = true; S.menuId = null }
document.addEventListener('click', e => { if (!$('menu').hidden && !e.target.closest('#menu')) closeMenu() });
$('menu').addEventListener('click', e => {
  const m = S.msgs.find(x => x.id === S.menuId); if (!m) return closeMenu();
  const tb = e.target.closest('[data-tb]');
  if (tb) { react(m, tb.dataset.tb); return closeMenu() }
  const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
  closeMenu();
  if (a === 'reply') setCtx({ type: 'reply', id: m.id, by: m.by, text: preview(m).slice(0, 120) });
  if (a === 'edit') { setCtx({ type: 'edit', id: m.id }); $('msg').value = m.text; syncSend() }
  if (a === 'fwd') openForward(m);
  if (a === 'pinmsg') F.updateDoc(F.doc(db, 'pingChats', S.cur), { pinned: { id: m.id, by: m.by, text: preview(m).slice(0, 120) } }).then(() => toast('Pinned for everyone in this chat')).catch(er => toast(errMsg(er, 'pin that')));
  if (a === 'copy') navigator.clipboard?.writeText(m.text).then(() => toast('Copied')).catch(() => { });
  if (a === 'del') F.deleteDoc(F.doc(db, 'pingChats', S.cur, 'messages', m.id)).catch(e => toast(errMsg(e, 'delete that')));
});
function react(m, t) {
  const re = { ...(m.re || {}) }; if (re[S.me] === t) delete re[S.me]; else re[S.me] = t;
  F.updateDoc(F.doc(db, 'pingChats', S.cur, 'messages', m.id), { re }).catch(e => toast(errMsg(e, 'react')));
}
function setCtx(c) {
  S.ctx = c; $('ctx').hidden = !c; if (!c) return;
  $('ctxT').innerHTML = c.type === 'reply' ? `Replying to <b>${esc(name(c.by))}</b>: ${esc(c.text)}` : '<b>Editing message</b>';
  $('msg').focus();
}
$('ctxX').addEventListener('click', () => { if (S.ctx?.type === 'edit') { $('msg').value = ''; syncSend() } setCtx(null) });

/* ---------- sending ---------- */
async function send(extra, cid = S.cur) {
  const c = chatOf(cid); if (!c) return;
  const t = Date.now(), m = { by: S.me, text: '', t, ...extra };
  if (cid === S.cur && S.ctx?.type === 'reply') { m.reply = { id: S.ctx.id, by: S.ctx.by, text: S.ctx.text }; setCtx(null) }
  try {
    const mref = await F.addDoc(F.collection(db, 'pingChats', c.id, 'messages'), m);
    if (!m.mv && !m.call) pingServer('/ping/msg', { chatId: c.id, msgId: mref.id });
    await F.updateDoc(F.doc(db, 'pingChats', c.id), { last: preview(m).slice(0, 90), lastBy: S.me, lastT: t, ['read.' + S.me]: t });
    if (!m.call) blipSend();
    if (m.fx === 'confetti') { S.played ||= new Set(); confetti() }
  } catch (e) { toast(errMsg(e, 'send that'), 4500); if (m.text && !extra.img && !$('msg').value) { $('msg').value = m.text; syncSend() } }
}
function syncSend() {
  const has = !!$('msg').value.trim(), b = $('sendBtn');
  b.classList.toggle('mic', !has); b.type = has ? 'submit' : 'button';
  b.setAttribute('aria-label', has ? 'Send' : 'Record a voice message');
  b.innerHTML = has ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
}
// typing indicator
let tyT = 0, tyLast = 0;
function typing() {
  if (!S.cur) return;
  if (Date.now() - tyLast > 3000) { tyLast = Date.now(); F.setDoc(F.doc(db, 'pingChats', S.cur, 'typing', S.me), { t: Date.now() }).catch(() => { }) }
  clearTimeout(tyT); tyT = setTimeout(stopTyping, 4000);
}
function stopTyping() { clearTimeout(tyT); if (tyLast && S.cur) F.deleteDoc(F.doc(db, 'pingChats', S.cur, 'typing', S.me)).catch(() => { }); tyLast = 0 }
$('msg').addEventListener('input', () => { syncSend(); $('msg').value ? typing() : stopTyping() });
$('composer').addEventListener('submit', e => {
  e.preventDefault(); const v = $('msg').value.trim(); if (!v || !S.cur) return;
  $('msg').value = ''; syncSend(); $('emoBar').classList.remove('on'); stopTyping();
  if (S.ctx?.type === 'edit') { const id = S.ctx.id; setCtx(null); F.updateDoc(F.doc(db, 'pingChats', S.cur, 'messages', id), { text: v, edited: true }).catch(er => toast(errMsg(er, 'edit that'))); return }
  send({ text: v });
});
$('sendBtn').addEventListener('click', () => { if ($('sendBtn').type === 'button') startRec() });
$('emoPick').innerHTML = QUICK.map(x => `<button type="button">${x}</button>`).join('');
$('emoT').addEventListener('click', () => $('emoBar').classList.toggle('on'));
$('emoPick').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || $('msg').disabled) return; $('msg').value += b.textContent; syncSend(); $('msg').focus() });

/* ---------- photos (shrunk to fit inside a message) ---------- */
$('picBtn').addEventListener('click', e => {
  if (!S.cur) return; e.stopPropagation();
  const at = $('attach'); if (!at.hidden) return at.hidden = true;
  at.hidden = false; const r = $('picBtn').getBoundingClientRect();
  at.style.left = Math.max(8, r.left) + 'px'; at.style.top = (r.top - at.offsetHeight - 8) + 'px';
});
document.addEventListener('click', e => { if (!e.target.closest('#attach')) $('attach').hidden = true });
$('attach').addEventListener('click', e => {
  const a = e.target.closest('[data-at]')?.dataset.at; if (!a) return; $('attach').hidden = true;
  if (a === 'photo') $('picIn').click();
  if (a === 'loc') shareLoc();
  if (a === 'poll') { ['pollQ', 'po0', 'po1', 'po2', 'po3'].forEach(i => $(i).value = ''); $('pollModal').classList.add('on'); $('pollQ').focus() }
  if (a === 'draw') openDraw();
  if (a === 'ttt') send({ game: 'ttt', text: 'Tic-tac-toe' });
  if (a === 'fx') { const v = $('msg').value.trim(); if (!v) { toast('Type a message first, then send it with confetti 🎉'); return $('msg').focus() } $('msg').value = ''; syncSend(); stopTyping(); send({ text: v, fx: 'confetti' }) }
});
function shareLoc() {
  if (!navigator.geolocation) return toast("This browser can't share location.");
  toast('Finding your location…');
  navigator.geolocation.getCurrentPosition(p => send({ loc: { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) } }), () => toast('Location is blocked. Allow it in your browser to share.'), { enableHighAccuracy: true, timeout: 15000 });
}
$('pollX').addEventListener('click', () => $('pollModal').classList.remove('on'));
$('pollModal').addEventListener('click', e => { if (e.target.id === 'pollModal') $('pollModal').classList.remove('on') });
$('pollForm').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('pollQ').value.trim(), o = ['po0', 'po1', 'po2', 'po3'].map(i => $(i).value.trim()).filter(Boolean);
  if (!q || o.length < 2) return toast('Add a question and at least 2 choices.');
  $('pollModal').classList.remove('on'); send({ text: q, poll: { o } });
});
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti';
  const E = ['🎉', '🎊', '✨', '🥳', '⭐', '💙'];
  box.innerHTML = Array.from({ length: 60 }, () => `<i style="left:${Math.random() * 100}%;animation-duration:${2 + Math.random() * 2}s;animation-delay:${Math.random() * .8}s">${E[Math.floor(Math.random() * E.length)]}</i>`).join('');
  document.body.append(box); setTimeout(() => box.remove(), 5000);
}
function openForward(m) {
  const list = S.chats.filter(c => !blockedChat(c));
  $('info').innerHTML = `<h3>Forward to…</h3><div class="list">${list.map(c => `<button type="button" class="mem" data-fto="${esc(c.id)}"><span class="av">${esc(pic(c))}</span><span><b>${esc(title(c))}</b></span></button>`).join('')}</div><div class="acts" style="justify-content:flex-end"><button type="button" class="ghost" data-i="close">Cancel</button></div>`;
  S.fwdMsg = m; $('iModal').classList.add('on');
}
$('picIn').addEventListener('change', async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f || !S.cur) return;
  try {
    toast('Sending photo…');
    const bmp = await createImageBitmap(f);
    let side = 1280, q = .78, url = '';
    for (let i = 0; i < 7; i++) {
      const sc = Math.min(1, side / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      url = cv.toDataURL('image/jpeg', q);
      if (url.length < 400000) break;
      side *= .8; q = Math.max(.5, q - .06);
    }
    if (url.length >= 440000) return toast('That photo is too big to send.');
    const cap = $('msg').value.trim(); $('msg').value = ''; syncSend();
    await send({ img: url, text: cap });
  } catch { toast("Couldn't open that photo.") }
});

/* ---------- voice messages ---------- */
async function startRec() {
  if (!S.cur || S.rec) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast("This browser can't record voice messages.");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { return toast('Ping needs microphone permission to record.') }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 });
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  S.rec = { rec, stream, chunks, t0: Date.now(), send: false };
  rec.onstop = async () => {
    stream.getTracks().forEach(t => t.stop());
    const r = S.rec; S.rec = null; clearInterval(S.recT);
    $('recBar').hidden = true; $('composer').hidden = false;
    if (!r.send) return;
    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
    const url = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob) });
    if (url.length > 440000) return toast('That voice message is too long.');
    send({ audio: url });
  };
  rec.start(250);
  $('composer').hidden = true; $('recBar').hidden = false; $('recT').textContent = '0:00';
  S.recT = setInterval(() => { const s = (Date.now() - S.rec.t0) / 1000; $('recT').textContent = dur(s) + ' / 1:30'; if (s >= 90) stopRec(true) }, 250);
}
function stopRec(sendIt) { if (!S.rec) return; S.rec.send = sendIt; S.rec.rec.stop() }
$('recX').addEventListener('click', () => stopRec(false));
$('recSend').addEventListener('click', () => stopRec(true));

/* ---------- new message / group ---------- */
function setMode(m) { S.mode = m; document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m)); $('pPane').hidden = m !== 'person'; $('gPane').hidden = m !== 'group'; $('createBtn').hidden = m !== 'group'; (m === 'person' ? $('to') : $('roomName')).focus() }
document.querySelector('.seg').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode) });
function openNew() { $('modal').classList.add('on'); $('to').value = ''; $('found').innerHTML = recentPeople(); $('roomName').value = ''; $('gTo').value = ''; S.gPeople = []; drawChips(); $('gMiss').hidden = true; S.pickEmo = '💬'; drawEmo(); setMode('person') }
function personBtn(id) { const p = S.users[id] || {}; return `<button type="button" data-dm="${esc(id)}"><span class="av">${esc(p.emoji || '🙂')}</span><span><b>${esc(p.name || 'Someone')}</b><small>${p.num ? 'Ping # ' + esc(fmtNum(p.num)) : ''}</small></span></button>` }
function recentPeople() {
  const ids = [...new Set(S.chats.flatMap(c => c.members))].filter(id => id !== S.me && S.users[id]).slice(0, 6);
  return ids.length ? '<p class="miss" style="margin:4px 0 0">Recent</p>' + ids.map(personBtn).join('') : '';
}
function drawEmo() { $('roomEmo').innerHTML = EMO.map(x => `<button type="button" aria-pressed="${x === S.pickEmo}">${x}</button>`).join('') }
$('roomEmo').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.pickEmo = b.textContent; drawEmo() } });
$('newBtn').addEventListener('click', openNew);
$('cancel').addEventListener('click', () => $('modal').classList.remove('on'));
for (const id of ['modal', 'pModal', 'iModal']) $(id).addEventListener('click', e => { if (e.target.id === id && (id !== 'pModal' || S.users[S.me])) $(id).classList.remove('on') });
addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); $('dialModal').classList.remove('on'); $('drawModal').classList.remove('on'); $('attach').hidden = true; $('pollModal').classList.remove('on'); closeSettings(); $('modal').classList.remove('on'); $('iModal').classList.remove('on'); if (S.users[S.me]) $('pModal').classList.remove('on') } });
async function doFind() {
  const r = await lookup($('to').value), f = $('found');
  if (r.err) { f.innerHTML = `<p class="miss">${esc(r.err)}</p>`; return }
  if (!r.ids.length) { f.innerHTML = '<p class="miss">Nobody has that Ping number. Check it, or send your friend the link to Ping so they can get one!</p>'; return }
  f.innerHTML = r.ids.map(personBtn).join('');
}
$('findBtn').addEventListener('click', doFind);
$('to').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doFind() } });
$('found').addEventListener('click', e => { const b = e.target.closest('[data-dm]'); if (b) startDM(b.dataset.dm) });
async function startDM(o) {
  $('modal').classList.remove('on'); $('iModal').classList.remove('on');
  const mem = [S.me, o].sort(), id = 'dm_' + mem.join('__');
  if (chatOf(id)) return openRoom(id);
  const t = Date.now();
  try { S.pending = id; await F.setDoc(F.doc(db, 'pingChats', id), { dm: true, members: mem, name: '', emoji: '', by: S.me, t, lastT: t, last: '', read: {} }) }
  catch (e) { S.pending = null; toast(errMsg(e, 'start that chat')) }
}
function drawChips() { $('gList').innerHTML = S.gPeople.map((id, i) => `<span>${esc(face(id))} ${esc(name(id))}<button type="button" data-rm="${i}" aria-label="Remove">✕</button></span>`).join('') }
$('gList').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { S.gPeople.splice(+b.dataset.rm, 1); drawChips() } });
async function addPerson() {
  const r = await lookup($('gTo').value), m = $('gMiss');
  if (r.err || !r.ids.length) { m.hidden = false; m.textContent = r.err || 'Nobody has that Ping number.'; return }
  m.hidden = true; for (const id of r.ids) if (!S.gPeople.includes(id)) S.gPeople.push(id); $('gTo').value = ''; drawChips(); $('gTo').focus();
}
$('gAdd').addEventListener('click', addPerson);
$('gTo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addPerson() } });
$('newForm').addEventListener('submit', async e => {
  e.preventDefault(); if (S.mode === 'person') return doFind();
  const n = $('roomName').value.trim(); if (!n) return $('roomName').focus();
  if (!S.gPeople.length) { $('gMiss').hidden = false; $('gMiss').textContent = 'Add at least one person to your group.'; return }
  const ref = F.doc(F.collection(db, 'pingChats')), t = Date.now();
  $('modal').classList.remove('on');
  try { S.pending = ref.id; await F.setDoc(ref, { dm: false, members: [S.me, ...S.gPeople], name: n, emoji: S.pickEmo, by: S.me, t, lastT: t, last: '', read: {} }) }
  catch (er) { S.pending = null; toast(errMsg(er, 'make that group')) }
});

/* ---------- chat details ---------- */
$('midBtn').addEventListener('click', openInfo);
$('info').addEventListener('input', e => {
  if (e.target.id !== 'iSearch') return;
  const q = e.target.value.trim().toLowerCase(), res = $('iRes');
  if (q.length < 2) { res.innerHTML = ''; return }
  const hits = S.msgs.filter(m => (m.text || '').toLowerCase().includes(q)).slice(-30).reverse();
  res.innerHTML = hits.length ? hits.map(m => `<button type="button" data-goto="${esc(m.id)}"><small>${esc(name(m.by))} · ${esc(shortT(m.t))}</small>${esc(m.text.slice(0, 120))}</button>`).join('') : '<p class="miss">No messages found</p>';
});
function openInfo() {
  const c = chatOf(S.cur); if (!c) return;
  const pinned = S.pins.includes(c.id);
  let h = `<div class="ihead"><div class="av">${esc(pic(c))}</div><h4>${esc(title(c))}</h4>`;
  if (c.dm) { const p = S.users[other(c)] || {}; h += `<small>${p.num ? 'Ping # ' + esc(fmtNum(p.num)) : ''}</small>` } else h += `<small>${c.members.length} people</small>`;
  h += `</div><div class="qa">${c.dm ? `<button type="button" data-i="audio">${SVG_PHONE}Call</button><button type="button" data-i="video">${SVG_VID}Video</button>` : ''}<button type="button" data-i="pin">📌<span>${pinned ? 'Unpin' : 'Pin'}</span></button><button type="button" data-i="mute">${MUTED.includes(c.id) ? '🔔' : '🔕'}<span>${MUTED.includes(c.id) ? 'Unmute' : 'Mute'}</span></button></div><label>Chat color (everyone in the chat sees it)</label><span class="dotc" id="iColor">${ACCENTS.map(([x, nm]) => `<button type="button" data-ccol="${x}" style="background:${x}" aria-label="${nm}" aria-pressed="${(c.color || '') === x}"></button>`).join('')}</span><label for="iSearch">Search this chat</label><input id="iSearch" type="search" placeholder="Find a message"><div class="srch" id="iRes"></div>`;
  if (!c.dm) {
    h += `<label for="gRename">Group name</label><div class="tor"><input id="gRename" maxlength="40" value="${esc(c.name || '')}"><button type="button" class="ghost" data-i="rename">Save</button></div>`;
    h += `<label>People</label><div class="list">${c.members.map(id => `<div class="mem"><span class="av">${esc(face(id))}</span><span><b>${esc(name(id))}</b><small>${numOf(id) ? 'Ping # ' + esc(fmtNum(numOf(id))) : ''}</small></span></div>`).join('')}</div>`;
    h += `<label for="gAdd2">Add someone by Ping number</label><div class="tor"><input id="gAdd2" placeholder="6-digit Ping number" inputmode="numeric" maxlength="7"><button type="button" class="ghost" data-i="add">Add</button></div><p class="miss" id="gAddMiss" hidden></p>`;
  }
  h += `<div class="acts">${c.dm ? `<button type="button" class="ghost red" data-i="block">${BLOCKED.includes(other(c)) ? 'Unblock' : 'Block'} ${esc(name(other(c)))}</button>` : '<button type="button" class="ghost red" data-i="leave">Leave group</button>'}<button type="button" class="cta" data-i="close">Done</button></div>`;
  $('info').innerHTML = h; $('iModal').classList.add('on');
}
$('info').addEventListener('click', async e => {
  const cc = e.target.closest('[data-ccol]');
  if (cc) { F.updateDoc(F.doc(db, 'pingChats', S.cur), { color: cc.dataset.ccol }).then(() => setTimeout(openInfo, 300)).catch(er => toast(errMsg(er, 'change the color'))); return }
  const ft = e.target.closest('[data-fto]');
  if (ft && S.fwdMsg) {
    const m = S.fwdMsg, x = { fwd: true, text: m.text || '' }; if (m.img) x.img = m.img; if (m.audio) x.audio = m.audio; if (m.loc) x.loc = m.loc;
    S.fwdMsg = null; $('iModal').classList.remove('on'); await send(x, ft.dataset.fto); toast('Forwarded to ' + title(chatOf(ft.dataset.fto))); return;
  }
  const hit = e.target.closest('[data-goto]');
  if (hit) { $('iModal').classList.remove('on'); const el = document.querySelector(`[data-m="${CSS.escape(hit.dataset.goto)}"]`); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash') } return }
  const a = e.target.closest('[data-i]')?.dataset.i; if (!a) return;
  const c = chatOf(S.cur); if (!c) return;
  const ref = F.doc(db, 'pingChats', c.id);
  if (a === 'close') $('iModal').classList.remove('on');
  if (a === 'audio' || a === 'video') { $('iModal').classList.remove('on'); startCall(a === 'video') }
  if (a === 'mute') { MUTED = MUTED.includes(c.id) ? MUTED.filter(x => x !== c.id) : [...MUTED, c.id]; save('ping-muted', MUTED); drawRooms(); openInfo(); toast(MUTED.includes(c.id) ? 'Muted — no sounds or pop-ups from this chat' : 'Unmuted') }
  if (a === 'pin') { S.pins = S.pins.includes(c.id) ? S.pins.filter(x => x !== c.id) : [c.id, ...S.pins]; save('ping-pins', S.pins); sortChats(); drawRooms(); openInfo() }
  if (a === 'rename') { const n = $('gRename').value.trim(); if (!n) return; F.updateDoc(ref, { name: n }).then(() => toast('Renamed')).catch(er => toast(errMsg(er, 'rename'))) }
  if (a === 'add') {
    const r = await lookup($('gAdd2').value), m = $('gAddMiss');
    if (r.err || !r.ids.length) { m.hidden = false; m.textContent = r.err || 'Nobody has that Ping number.'; return }
    const mem = [...new Set([...c.members, ...r.ids])];
    F.updateDoc(ref, { members: mem }).then(() => { toast('Added'); setTimeout(openInfo, 300) }).catch(er => toast(errMsg(er, 'add them')));
  }
  if (a === 'block') { toggleBlock(other(c)); $('iModal').classList.remove('on'); if (BLOCKED.includes(other(c))) closeRoom() }
  if (a === 'leave') {
    if (!$('info').dataset.sure) { $('info').dataset.sure = 1; e.target.textContent = 'Tap again to leave'; return }
    delete $('info').dataset.sure;
    $('iModal').classList.remove('on');
    F.updateDoc(ref, { members: c.members.filter(x => x !== S.me) }).then(() => toast('You left the group')).catch(er => toast(errMsg(er, 'leave')));
  }
});

/* ---------- profile ---------- */
function drawFaces() { $('pEmo').innerHTML = FACES.map(x => `<button type="button" aria-pressed="${x === S.pickFace}">${x}</button>`).join('') }
$('pEmo').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.pickFace = b.textContent; drawFaces() } });
function openProfile(first) {
  const p = S.users[S.me];
  $('pTitle').textContent = first ? 'Welcome to Ping' : 'Your profile';
  $('pName').value = p?.name || S.gName.split(' ')[0] || '';
  $('pNum').textContent = p?.num ? fmtNum(p.num) : 'You get one when you save'; $('pCopy').hidden = !p?.num;
  $('pCancel').hidden = !p; $('signOut').hidden = first;
  S.pickFace = p?.emoji || '😀'; drawFaces(); drawNotif();
  $('pNote').textContent = 'Give your Ping number to friends so they can text and call you. Your email stays private.';
  $('pModal').classList.add('on'); $('pName').focus();
}
function drawNotif() {
  const b = $('notifBtn');
  if (!('Notification' in window)) { b.textContent = 'Not available in this browser'; b.disabled = true; return }
  b.disabled = Notification.permission !== 'default';
  b.textContent = Notification.permission === 'granted' ? 'On ✓' : Notification.permission === 'denied' ? 'Blocked — turn on in browser settings' : 'Turn on notifications';
}
$('notifBtn').addEventListener('click', () => Notification.requestPermission().then(drawNotif));
$('me').addEventListener('click', () => S.me && openSettings());

/* ---------- settings ---------- */
function toggleBlock(id) {
  BLOCKED = BLOCKED.includes(id) ? BLOCKED.filter(x => x !== id) : [...BLOCKED, id];
  save('ping-blocked', BLOCKED); drawRooms();
  toast(BLOCKED.includes(id) ? name(id) + ' is blocked. Their messages and calls won\'t reach you.' : name(id) + ' is unblocked.');
  if ($('sModal').classList.contains('on')) drawSettings();
}
function seg(el, v) { el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)) }
function drawSettings() {
  const p = S.users[S.me] || {};
  $('sAv').textContent = p.emoji || '🙂'; $('sName').textContent = p.name || S.gName || 'Set up your profile';
  $('sSub').textContent = p.num ? 'Ping # ' + fmtNum(p.num) : 'Name and picture';
  $('sNum').textContent = p.num ? fmtNum(p.num) : '—'; $('sCopy').hidden = !p.num;
  seg($('sTheme'), SET.theme); seg($('sSize'), SET.size);
  $('sColor').innerHTML = ACCENTS.map(([c, n]) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="${n}" aria-pressed="${SET.accent === c}"></button>`).join('');
  const perm = 'Notification' in window ? Notification.permission : 'none';
  $('sNotif').checked = SET.notif && perm === 'granted'; $('sNotif').disabled = perm === 'none';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !(matchMedia('(display-mode: standalone)').matches || navigator.standalone);
  $('sNotifSub').textContent = perm === 'denied' ? 'Blocked in your browser settings — allow notifications for this site there' : perm === 'none' || S.pushState === 'unsupported' ? (ios ? 'On iPhone, install Ping to your home screen first (see top of Settings)' : 'Not available in this browser') : S.pushState === 'on' ? 'On — calls and messages pop up even when Ping is closed' : S.pushState === 'noserver' ? 'Works while Ping is open. Pop-ups when closed need the Ping server turned on (ping/SETUP.md)' : 'Calls and messages pop up, even when Ping is closed';
  $('sWall').innerHTML = WALLS.map(([v, n, bg]) => `<button type="button" data-w="${v}" style="background:${bg};${v === 'none' ? 'box-shadow:inset 0 0 0 1px var(--line)' : ''}" aria-label="${n} wallpaper" aria-pressed="${SET.wall === v}"></button>`).join('');
  $('sSeen').checked = !p.hideSeen; $('sSeen').disabled = !S.users[S.me];
  $('sSounds').checked = SET.sounds; $('sRing').checked = SET.ring;
  $('sTone').innerHTML = Object.entries(TONES).filter(([k]) => k !== 'custom' || customTone()).map(([k, [n]]) => `<option value="${k}"${(SET.tone || 'classic') === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  $('sToneUp').textContent = customTone() ? 'Change' : 'Upload';
  $('sQual').innerHTML = Object.entries(QUAL).map(([k, [n]]) => `<option value="${k}"${(QUAL[SET.qual] ? SET.qual : 'smooth') === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  $('sReceipts').checked = !p.noRead; $('sReceipts').disabled = !S.users[S.me];
  $('sBlockedN').textContent = BLOCKED.length + ' ›';
  $('sBlocked').innerHTML = BLOCKED.length ? BLOCKED.map(id => `<div class="srow"><span style="display:flex;gap:10px;align-items:center"><span class="av" style="width:34px;height:34px;font-size:17px">${esc(face(id))}</span>${esc(S.users[id]?.name || 'Someone')}</span><button type="button" class="ghost" data-unblock="${esc(id)}">Unblock</button></div>`).join('') : '<div class="srow"><small>Nobody is blocked. Block someone from a chat\'s details.</small></div>';
  $('sEmail').textContent = S.email;
}
function openSettings() { drawSettings(); $('sModal').hidden = false; $('sModal').classList.add('on') }
function closeSettings() { $('sModal').classList.remove('on') }
function setSet(k, v) { SET[k] = v; save('ping-set', SET); applySettings(); drawSettings(); drawMsgs(false) }
$('sTheme').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setSet('theme', b.dataset.v) });
$('sSize').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) setSet('size', b.dataset.v) });
$('sColor').addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) setSet('accent', b.dataset.c) });
$('sSounds').addEventListener('change', e => { setSet('sounds', e.target.checked); if (e.target.checked) blipSend() });
$('sRing').addEventListener('change', e => setSet('ring', e.target.checked));
$('sQual').addEventListener('change', e => setSet('qual', e.target.value));
$('sTone').addEventListener('change', e => { setSet('tone', e.target.value); stopRing(); playTone(e.target.value, false) });
$('sTonePlay').addEventListener('click', () => { stopRing(); playTone(SET.tone || 'classic', false) });
$('sToneUp').addEventListener('click', () => $('sToneIn').click());
$('sToneIn').addEventListener('change', e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  if (f.size > 1.5e6) return toast('That sound is too big — pick one under 1.5 MB (a short clip works best).', 5000);
  const fr = new FileReader();
  fr.onload = () => { try { localStorage.setItem('ping-ringtone', fr.result); setSet('tone', 'custom'); stopRing(); playTone('custom', false); toast('Your ringtone is set! 🎵') } catch { toast("Couldn't save that sound — try a shorter one.") } };
  fr.readAsDataURL(f);
});
$('sNotif').addEventListener('change', async e => {
  if (e.target.checked && Notification.permission === 'default') await Notification.requestPermission();
  setSet('notif', e.target.checked && Notification.permission === 'granted');
  if (SET.notif) setupPush();
});
async function patchProfile(patch) {
  const p = S.users[S.me]; if (!p) return;
  try { await F.setDoc(F.doc(db, 'pingUsers', S.me), { ...p, ...patch }) } catch (er) { toast(errMsg(er, 'save that')); drawSettings() }
}
$('sReceipts').addEventListener('change', e => patchProfile({ noRead: !e.target.checked }));
const copyNum = () => { const n = numOf(S.me); if (n) navigator.clipboard?.writeText(n).then(() => toast('Copied your Ping number ' + fmtNum(n))).catch(() => toast('Your Ping number is ' + fmtNum(n))) };
$('sCopy').addEventListener('click', copyNum);
$('pCopy').addEventListener('click', copyNum);
$('sBlockedBtn').addEventListener('click', () => { $('sBlocked').hidden = !$('sBlocked').hidden });
$('sBlocked').addEventListener('click', e => { const b = e.target.closest('[data-unblock]'); if (b) toggleBlock(b.dataset.unblock) });
$('sProfile').addEventListener('click', () => { closeSettings(); openProfile(false) });
$('sSignOut').addEventListener('click', () => { closeSettings(); A.signOut(auth) });
$('sDone').addEventListener('click', closeSettings);
$('sWall').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) setSet('wall', b.dataset.w) });
$('sSeen').addEventListener('change', e => patchProfile(e.target.checked ? { hideSeen: false, seen: Date.now() } : { hideSeen: true }));
// "Active now": let friends know you're here (once a minute while Ping is open)
setInterval(() => { const p = S.users[S.me]; if (p && !p.hideSeen && !document.hidden && (!p.seen || Date.now() - p.seen > 55000)) F.setDoc(F.doc(db, 'pingUsers', S.me), { ...p, seen: Date.now() }).catch(() => { }) }, 20000);
$('sModal').addEventListener('click', e => { if (e.target.id === 'sModal') closeSettings() });
$('pCancel').addEventListener('click', () => $('pModal').classList.remove('on'));
$('signOut').addEventListener('click', () => { $('pModal').classList.remove('on'); A.signOut(auth) });
$('pForm').addEventListener('submit', async e => {
  e.preventDefault();
  const n = $('pName').value.trim();
  if (!n) return $('pName').focus();
  const old = S.users[S.me] || {}, first = !old.num;
  const p = { name: n, emoji: S.pickFace, eh: '', eMask: '', ph: '', pMask: '', t: Date.now(), ...(old.num ? { num: old.num } : {}), ...(old.noRead ? { noRead: true } : {}), ...(old.hideSeen ? { hideSeen: true } : {}) };
  try {
    await saveWithNumber(p); $('pModal').classList.remove('on');
    toast(first ? 'Welcome! Your Ping number is ready — see Settings' : 'Profile saved', 4000);
    if (first) setTimeout(() => { if (numOf(S.me)) openSettings() }, 1200);
  }
  catch (er) { $('pNote').textContent = errMsg(er, 'save your profile') + (er?.code === 'permission-denied' ? ' Try a different name.' : '') }
});
function drawMe() {
  const p = S.users[S.me];
  $('meAv').textContent = p?.emoji || '🙂';
  $('meName').textContent = p?.name || S.gName || 'Set up your profile';
  $('meSub').textContent = p ? (p.num ? 'Ping # ' + fmtNum(p.num) : 'Settings') : 'Tap to set up';
}

/* ============ CALLS (WebRTC, Firestore does the hand-shake) ============ */
const callBusy = () => !!S.call;
function showCallUI(who, video, status, incoming) {
  $('callUI').hidden = false; $('callUI').classList.remove('vidon'); $('callUI').classList.add('ringing');
  $('cAv').textContent = face(who); $('cName').textContent = name(who); $('cStat').textContent = status;
  $('cIn').hidden = !incoming; $('cOn').hidden = incoming;
  $('cCam').hidden = !video; $('cFlip').hidden = !video || !/android|iphone|ipad|mobile/i.test(navigator.userAgent); $('cShare').hidden = !video || !navigator.mediaDevices?.getDisplayMedia || /android|iphone|ipad|mobile/i.test(navigator.userAgent); $('cShare').setAttribute('aria-pressed', 'false'); $('cShare').lastChild.textContent = 'Share screen'; $('fxPick').hidden = true; $('cMute').setAttribute('aria-pressed', 'false'); $('cCam').setAttribute('aria-pressed', 'false');
  $('cMute').lastChild.textContent = 'Mute'; $('cCam').lastChild.textContent = 'Camera off';
}
function hideCallUI() { $('rImg').hidden = true; if ($('rImg').src.startsWith('blob:')) URL.revokeObjectURL($('rImg').src); $('rImg').removeAttribute('src'); $('cSound').hidden = true; $('callUI').hidden = true; $('rVid').srcObject = null; $('lVid').srcObject = null; $('rAud').srcObject = null; $('rVid').hidden = $('lVid').hidden = true }
async function getMedia(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('nomedia');
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: video ? camVideo(S.facing) : false });
}
async function iceConfig() {
  if (S.ice && Date.now() - S.ice.at < 3600e3) return S.ice.cfg;
  const r = await Promise.race([pingServer('/ping/turn', {}), new Promise(res => setTimeout(() => res(null), 3500))]);
  const cfg = r?.iceServers?.length ? { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...r.iceServers] } : ICE;
  S.relay = !!r?.relay; S.ice = { at: Date.now(), cfg };
  return cfg;
}
function makePC(callId, video) {
  const pc = new RTCPeerConnection(S.ice?.cfg || ICE), C = S.call;
  C.remote = new MediaStream();
  pc.ontrack = e => {
    if (e.streams[0]) e.streams[0].getTracks().forEach(t => C.remote.addTrack(t)); else C.remote.addTrack(e.track);
    $('rAud').srcObject = C.remote; $('rAud').play?.().catch(() => { $('cSound').hidden = false });
    if (video) { $('rVid').srcObject = C.remote; $('rVid').hidden = false; $('callUI').classList.add('vidon') }
  };
  C.paths = { mine: new Set(), theirs: new Set() };
  pc.onicecandidate = e => { if (!e.candidate) return; C.paths.mine.add(e.candidate.type || (/ typ (\w+)/.exec(e.candidate.candidate) || [])[1]); const c = { from: S.me, c: e.candidate.toJSON() }; C.ready ? F.addDoc(F.collection(db, 'pingCalls', callId, 'cands'), c).catch(() => { }) : C.candQ.push(c) };
  const up = () => { if (!C.startAt && S.call === C) { C.startAt = Date.now(); stopRing(); tick(); $('callUI').classList.remove('ringing') } };
  pc.oniceconnectionstatechange = () => { const s = pc.iceConnectionState; if (s === 'checking' && !C.startAt && !C.relay) $('cStat').textContent = 'Connecting… (finding a path)'; if (s === 'connected' || s === 'completed') up(); if (s === 'failed' && !pc.connectionState) startRelay() };
  pc.onconnectionstatechange = () => {
    const s = pc.connectionState;
    if (s === 'connected' && !C.startAt) { C.startAt = Date.now(); stopRing(); tick(); $('callUI').classList.remove('ringing') }
    if (s === 'connected') { boostVideo(pc); showQuality(C) }
    if (s === 'disconnected' && C.startAt) { $('cStat').textContent = 'Reconnecting…'; clearTimeout(C.dropT); C.dropT = setTimeout(() => { if (S.call === C && pc.connectionState !== 'connected' && !C.relay) startRelay() }, 6000) }
    if (s === 'connected' && C.startAt) tick();
    if (s === 'failed') startRelay()
  };
  C.local.getTracks().forEach(t => pc.addTrack(t, C.local));
  if (video) { $('lVid').srcObject = C.local; $('lVid').hidden = false }
  return pc;
}
/* ---------- Ping relay: when a direct connection is impossible, the call goes through Ping's own server ---------- */
const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor() { super(); this.out = new Int16Array(640); this.n = 0; this.acc = 0; this.cnt = 0; this.t = 0; this.ratio = sampleRate / 16000 }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]; if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i]; this.cnt++; this.t += 1;
      if (this.t >= this.ratio) { this.t -= this.ratio; const v = Math.max(-1, Math.min(1, this.acc / this.cnt)); this.acc = 0; this.cnt = 0;
        this.out[this.n++] = v * 32767; if (this.n === 640) { this.port.postMessage(this.out.slice()); this.n = 0 } }
    }
    return true;
  }
}
class Play extends AudioWorkletProcessor {
  constructor() { super(); this.N = 48000; this.rb = new Float32Array(this.N); this.w = 0; this.r = 0; this.go = false; this.step = 16000 / sampleRate;
    this.port.onmessage = e => { const d = e.data; for (let i = 0; i < d.length; i++) this.rb[(this.w++) % this.N] = d[i] / 32768;
      if (this.w - this.r > 12800) this.r = this.w - 4000; if (!this.go && this.w - this.r >= 3200) this.go = true } }
  process(_, outputs) {
    const out = outputs[0][0];
    for (let k = 0; k < out.length; k++) {
      if (!this.go || this.w - this.r < 2) { out[k] = 0; if (this.go && this.w - this.r < 2) this.go = false; continue }
      const i = Math.floor(this.r), f = this.r - i; out[k] = this.rb[i % this.N] * (1 - f) + this.rb[(i + 1) % this.N] * f; this.r += this.step;
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor('ping-cap', Cap); registerProcessor('ping-play', Play);`;
async function startRelay() {
  const C = S.call; if (!C || C.relay || !C.id) return;
  C.relay = { live: false };
  clearTimeout(C.connT);
  $('cStat').textContent = 'Connecting through the Ping relay…';
  F.updateDoc(F.doc(db, 'pingCalls', C.id), { relay: true }).catch(() => { });
  try { C.pc?.close() } catch { }
  const u = await pushUrl();
  if (!u || S.call !== C) return failCall();
  let ws;
  try { ws = new WebSocket(u.replace(/^http/, 'ws') + '/ping/relay') } catch { return failCall() }
  ws.binaryType = 'arraybuffer'; C.relay.ws = ws;
  C.relay.giveUp = setTimeout(() => { if (S.call === C && !C.relay.live) failCall() }, 25000);
  ws.onopen = async () => { try { ws.send(JSON.stringify({ idToken: await auth.currentUser.getIdToken(), callId: C.id })) } catch { failCall() } };
  ws.onmessage = e => {
    if (S.call !== C) return;
    if (typeof e.data === 'string') {
      let m = {}; try { m = JSON.parse(e.data) } catch { }
      if ((m.t === 'ok' && m.peers > 0) || m.t === 'peer') relayLive(C);
      if (m.t === 'bye' && C.relay.live) { toast(name(C.role === 'caller' ? C.to : C.from) + ' left the call'); hangUp('ended') }
      if (m.t === 'err') failCall();
      if (m.t === 'fx') flyFx(m.e);
      return;
    }
    const b = new Uint8Array(e.data);
    if (b[0] === 1 && C.relay.play) C.relay.play.port.postMessage(new Int16Array(e.data.slice(1)));
    if (b[0] === 2) { const img = $('rImg'), old = img.src; img.src = URL.createObjectURL(new Blob([b.subarray(1)], { type: 'image/jpeg' })); img.hidden = false; $('callUI').classList.add('vidon'); if (old.startsWith('blob:')) URL.revokeObjectURL(old) }
  };
  ws.onclose = () => { if (S.call === C) { if (C.relay.live) hangUp('ended'); else failCall() } };
}
async function relayLive(C) {
  if (C.relay.live) return; C.relay.live = true; clearTimeout(C.relay.giveUp);
  C.startAt ||= Date.now(); stopRing(); tick(); $('callUI').classList.remove('ringing');
  try {
    const ctx = C.relay.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume().catch(() => { $('cSound').hidden = false });
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })));
    const src = ctx.createMediaStreamSource(new MediaStream(C.local.getAudioTracks()));
    const cap = new AudioWorkletNode(ctx, 'ping-cap'), play = new AudioWorkletNode(ctx, 'ping-play', { outputChannelCount: [2] });
    const mute = ctx.createGain(); mute.gain.value = 0;
    src.connect(cap).connect(mute).connect(ctx.destination);
    play.connect(ctx.destination); C.relay.play = play;
    cap.port.onmessage = e => { const ws = C.relay.ws; if (ws?.readyState !== 1 || ws.bufferedAmount > 120000) return; const pcm = e.data, out = new Uint8Array(1 + pcm.byteLength); out[0] = 1; out.set(new Uint8Array(pcm.buffer), 1); ws.send(out) };
  } catch { toast("Your browser couldn't start the sound for this call.") }
  // video: small pictures a few times a second
  if (C.video && C.local.getVideoTracks().length) {
    const cv = document.createElement('canvas'), v = $('lVid');
    C.relay.vid = setInterval(() => {
      const ws = C.relay.ws, t = C.local.getVideoTracks()[0];
      if (ws?.readyState !== 1 || !t?.enabled || ws.bufferedAmount > 60000 || C.relay.busy || !v.videoWidth) return;
      C.relay.busy = true; setTimeout(() => C.relay.busy = false, 90);
      const sc = Math.min(1, 400 / Math.max(v.videoWidth, v.videoHeight)); cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
      cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
      cv.toBlob(b => b && b.arrayBuffer().then(ab => { const o = new Uint8Array(1 + ab.byteLength); o[0] = 2; o.set(new Uint8Array(ab), 1); if (ws.readyState === 1) ws.send(o) }), 'image/jpeg', .55);
    }, 100);
  }
}
function stopRelay(C) {
  const R = C?.relay; if (!R) return;
  clearTimeout(R.giveUp); clearInterval(R.vid);
  try { R.ws?.close() } catch { } try { R.ctx?.close() } catch { }
}
// ask for smooth 60 fps, high quality video on direct calls
const QUAL = { smooth: ['Smooth (recommended)', 1280, 720, 2000000, 30], '1080': ['Full HD 1080p', 1920, 1080, 4500000, 30], '4k': ['4K (needs a 4K camera + very fast internet)', 3840, 2160, 14000000, 30] };
const qual = () => QUAL[SET.qual] || QUAL.smooth;
const camVideo = facing => { const q = qual(); return { facingMode: facing || 'user', width: { ideal: q[1] }, height: { ideal: q[2] }, frameRate: { ideal: q[4], max: 60 } } };
function boostVideo(pc) {
  for (const sn of pc.getSenders()) {
    if (sn.track?.kind !== 'video') continue;
    try { sn.track.contentHint = S.call?.sharing ? 'detail' : 'motion' } catch { }
    const p = sn.getParameters(); if (!p.encodings?.length) p.encodings = [{}];
    p.encodings[0].maxFramerate = 30; p.encodings[0].maxBitrate = qual()[3]; p.encodings[0].scaleResolutionDownBy = 1; p.degradationPreference = 'balanced';
    sn.setParameters(p).catch(() => { });
  }
}
const FX = ['❤️', '😂', '👍', '🔥', '😮', '🎉', '👋', '💀'];
function setupDC(C, dc) { C.dc = dc; dc.onmessage = e => { try { const m = JSON.parse(e.data); if (m.t === 'fx') flyFx(m.e) } catch { } } }
function flyFx(e) {
  if (!FX.includes(e) || $('callUI').hidden) return;
  const el = document.createElement('div'); el.className = 'fxfly'; el.textContent = e;
  el.style.left = (15 + Math.random() * 70) + 'vw'; el.style.top = '65vh';
  document.body.append(el); setTimeout(() => el.remove(), 2500);
}
function sendFx(e) {
  const C = S.call; if (!C) return; flyFx(e);
  const msg = JSON.stringify({ t: 'fx', e });
  if (C.relay?.ws?.readyState === 1) C.relay.ws.send(msg); else if (C.dc?.readyState === 'open') C.dc.send(msg);
}
$('fxPick').innerHTML = FX.map(e => `<button type="button" data-fx="${e}" aria-label="Send ${e}">${e}</button>`).join('');
$('cFx').addEventListener('click', () => $('fxPick').hidden = !$('fxPick').hidden);
$('fxPick').addEventListener('click', e => { const b = e.target.closest('[data-fx]'); if (b) sendFx(b.dataset.fx) });

// flip between front and back camera
$('cFlip').addEventListener('click', async () => {
  const C = S.call; if (!C?.local || C.sharing) return;
  S.facing = S.facing === 'environment' ? 'user' : 'environment';
  try {
    const ns = await navigator.mediaDevices.getUserMedia({ video: camVideo(S.facing) });
    const nt = ns.getVideoTracks()[0], old = C.local.getVideoTracks()[0];
    await swapVideo(C, nt); C.local.removeTrack(old); old.stop(); C.local.addTrack(nt);
    $('lVid').srcObject = C.local; $('lVid').style.transform = S.facing === 'user' ? 'scaleX(-1)' : 'none';
  } catch { toast("Couldn't switch camera."); S.facing = S.facing === 'environment' ? 'user' : 'environment' }
});
async function swapVideo(C, track) {
  const sn = C.pc?.getSenders().find(x => x.track?.kind === 'video');
  if (sn && !C.relay) { await sn.replaceTrack(track); boostVideo(C.pc) }
}
// share your screen (computers)
$('cShare').addEventListener('click', async () => {
  const C = S.call; if (!C?.local) return;
  if (C.sharing) return stopShare(C);
  try {
    const ds = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } }, audio: false });
    const st = ds.getVideoTracks()[0]; C.sharing = st; await swapVideo(C, st);
    $('lVid').srcObject = ds; $('lVid').style.transform = 'none'; $('lVid').hidden = false;
    $('cShare').setAttribute('aria-pressed', 'true'); $('cShare').lastChild.textContent = 'Stop sharing';
    st.onended = () => stopShare(C);
  } catch { }
});
async function stopShare(C) {
  const st = C.sharing; if (!st) return; C.sharing = null; st.stop();
  const cam = C.local.getVideoTracks()[0]; if (cam) await swapVideo(C, cam);
  $('lVid').srcObject = C.local; $('lVid').style.transform = S.facing === 'environment' ? 'none' : 'scaleX(-1)';
  $('cShare').setAttribute('aria-pressed', 'false'); $('cShare').lastChild.textContent = 'Share screen';
}

// recent calls (kept on this device)
function addRecent(C, missed) {
  const who = C.role === 'caller' ? C.to : C.from;
  const R = load('ping-recents', []); R.unshift({ who, out: C.role === 'caller', video: !!C.video, missed: !!missed, t: Date.now(), dur: C.startAt ? Math.round((Date.now() - C.startAt) / 1000) : 0 });
  save('ping-recents', R.slice(0, 30));
}
function drawRecents() {
  const R = load('ping-recents', []).filter(r => S.users[r.who]).slice(0, 15);
  $('recents').innerHTML = R.length ? '<b>Recent calls</b>' + R.map(r => `<button type="button" data-recent="${esc(r.who)}" data-v="${r.video ? 1 : 0}"><span class="av">${esc(face(r.who))}</span><span style="flex:1"><span class="${r.missed && !r.out ? 'miss' : ''}">${esc(name(r.who))}</span><small>${r.out ? '↗ Outgoing' : r.missed ? '↙ Missed' : '↙ Incoming'} ${r.video ? 'video' : 'voice'} · ${esc(shortT(r.t))}${r.dur ? ' · ' + dur(r.dur) : ''}</small></span>${r.video ? SVG_VID : SVG_PHONE}</button>`).join('') : '';
}
$('recents').addEventListener('click', e => { const b = e.target.closest('[data-recent]'); if (b) callPerson(b.dataset.recent, b.dataset.v === '1') });
function showQuality(C) {
  clearInterval(C.qT);
  C.qT = setInterval(() => {
    if (S.call !== C || !C.video) return clearInterval(C.qT);
    const v = $('rVid'); if (!v.videoHeight) return;
    const h = Math.min(v.videoWidth, v.videoHeight), tag = h >= 2000 ? '4K' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : h + 'p';
    $('cStat').textContent = dur((Date.now() - C.startAt) / 1000) + ' · ' + tag;
  }, 1000);
}
function failCall() {
  if (!S.call) return;
  const P = S.call.paths || { mine: new Set(), theirs: new Set() };
  const why = S.call.relay ? "the Ping relay couldn't link you up — check both internet connections and make sure both have the newest Ping (close and reopen it)"
    : !P.theirs.size ? "the other device never sent its connection info — make sure both have the newest Ping (refresh both)"
    : "the connection was blocked";
  toast("Call couldn't connect: " + why + '.', 9000);
  hangUp('ended');
}
function flushCands(callId) { const C = S.call; C.ready = true; for (const c of C.candQ) F.addDoc(F.collection(db, 'pingCalls', callId, 'cands'), c).catch(() => { }); C.candQ = [] }
function listenCands(callId) {
  const C = S.call;
  C.unsubC = F.onSnapshot(F.collection(db, 'pingCalls', callId, 'cands'), snap => {
    snap.docChanges().forEach(ch => {
      const d = ch.doc.data(); if (ch.type !== 'added' || d.from === S.me || !d.c) return;
      C.paths?.theirs.add((/ typ (\w+)/.exec(d.c.candidate || '') || [])[1]);
      if (C.pc.remoteDescription) C.pc.addIceCandidate(d.c).catch(() => { }); else C.pendIce.push(d.c);
    });
  }, () => { });
}
function tick() { clearInterval(S.tickT); S.tickT = setInterval(() => { if (S.call?.startAt && !(S.call.qT && $('rVid').videoHeight)) $('cStat').textContent = dur((Date.now() - S.call.startAt) / 1000) }, 500) }

async function startCall(video) {
  const c = chatOf(S.cur); if (!c?.dm) return;
  if (callBusy()) return toast("You're already in a call.");
  const to = other(c);
  ac();
  S.call = { id: null, to, from: S.me, chat: c.id, video, role: 'caller', candQ: [], pendIce: [], ready: false };
  showCallUI(to, video, 'Calling…', false);
  const permT = setTimeout(() => { if (S.call?.role === 'caller' && !S.call.pc) $('cStat').textContent = `Tap "Allow" to let Ping use your microphone${video ? ' and camera' : ''}` }, 2500);
  try { [S.call.local] = await Promise.all([getMedia(video), iceConfig()]) }
  catch { hideCallUI(); S.call = null; return toast((video ? 'Ping needs camera and microphone permission to call.' : 'Ping needs microphone permission to call.') + ' Allow it from the 🔒 next to the website address.', 7000) }
  clearTimeout(permT); if (!S.call) return;
  const ref = F.doc(F.collection(db, 'pingCalls')); S.call.id = ref.id;
  const pc = S.call.pc = makePC(ref.id, video);
  setupDC(S.call, pc.createDataChannel('fx'));
  try {
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    await F.setDoc(ref, { from: S.me, to, video, chat: c.id, status: 'ringing', offer: { type: offer.type, sdp: offer.sdp }, t: Date.now() });
  } catch (e) { toast(e?.code === 'permission-denied' ? "Calls are blocked by Firebase — paste Ping's rules (ping/SETUP.md)." : errMsg(e, 'start the call'), 6000); return cleanupCall() }
  flushCands(ref.id); listenCands(ref.id); ring('out');
  pingServer('/ping/ring', { callId: ref.id });
  S.call.unsubDoc = F.onSnapshot(ref, async snap => {
    const d = snap.data(); if (!d || !S.call || S.call.id !== ref.id) return;
    if (d.seenAt && !d.answer && !S.call.startAt) $('cStat').textContent = 'Ringing…';
    if (d.answer && !pc.currentRemoteDescription) {
      $('cStat').textContent = 'Connecting…';
      S.call.connT = setTimeout(() => { if (S.call?.id === ref.id && !S.call.startAt) startRelay() }, 9000);
      await pc.setRemoteDescription(d.answer).catch(() => { });
      S.call.pendIce.forEach(x => pc.addIceCandidate(x).catch(() => { })); S.call.pendIce = [];
    }
    if (d.relay && S.call && !S.call.relay && d.answer) startRelay();
    if (d.status === 'declined') { toast(name(to) + ' is busy'); finish(true) }
    if (d.status === 'ended') finish(false);
  }, () => { });
  setTimeout(() => { if (S.call?.id === ref.id && !S.call.startAt && $('cStat').textContent === 'Calling…') { const seen = S.users[to]?.seen || 0; $('cStat').textContent = Date.now() - seen < 150000 ? 'Calling…' : `Calling… ${name(to)} isn't in Ping right now — it'll pop up if they turned on notifications` } }, 6000);
  S.call.noAns = setTimeout(() => { if (S.call?.id === ref.id && !S.call.startAt) { F.updateDoc(ref, { status: 'missed' }).catch(() => { }); toast('No answer'); finish(true) } }, 45000);
}
function incoming(id, d) {
  if (BLOCKED.includes(d.from)) { F.updateDoc(F.doc(db, 'pingCalls', id), { status: 'declined' }).catch(() => { }); return }
  if (callBusy()) { F.updateDoc(F.doc(db, 'pingCalls', id), { status: 'declined' }).catch(() => { }); return }
  S.call = { id, to: S.me, from: d.from, chat: d.chat, video: !!d.video, role: 'callee', offer: d.offer, candQ: [], pendIce: [], ready: true };
  showCallUI(d.from, !!d.video, `Ping ${d.video ? 'video' : 'voice'} call…`, true);
  F.updateDoc(F.doc(db, 'pingCalls', id), { seenAt: Date.now() }).catch(() => { });
  ring('in');
  document.title = '📞 Incoming call · Ping';
  if (SET.notif && document.hidden && 'Notification' in window && Notification.permission === 'granted') { try { const n = new Notification('📞 ' + name(d.from) + ' is calling', { body: 'Open Ping to answer', tag: 'call' }); n.onclick = () => { focus(); n.close() } } catch { } }
  S.call.unsubDoc = F.onSnapshot(F.doc(db, 'pingCalls', id), snap => {
    const x = snap.data(); if (!x || S.call?.id !== id) return;
    if (x.relay && S.call.accepted && !S.call.relay) startRelay();
    if (x.status === 'accepted' && !S.call.accepted) { toast('Answered on another device'); return cleanupCall() }
    if (x.status === 'ended' || x.status === 'missed') { if (!S.call.startAt && !S.call.accepted) toast('Missed call from ' + name(d.from)); cleanupCall() }
  }, () => { });
  S.call.giveUp = setTimeout(() => { if (S.call?.id === id && !S.call.accepted) cleanupCall() }, 46000);
}
$('cAccept').addEventListener('click', async () => {
  const C = S.call; if (!C || C.role !== 'callee') return;
  C.accepted = true; stopRing(); document.title = 'Ping';
  $('cIn').hidden = true; $('cOn').hidden = false; $('cStat').textContent = 'Starting your microphone…';
  const permT = setTimeout(() => { if (S.call === C && !C.pc) $('cStat').textContent = `Tap "Allow" to let Ping use your microphone${C.video ? ' and camera' : ''} (look near the top of your screen)` }, 2500);
  try { [C.local] = await Promise.all([getMedia(C.video), iceConfig()]) }
  catch {
    if (C.video) { try { C.local = await getMedia(false); C.video = false; $('cCam').hidden = true; toast('Camera blocked — joined with voice only') } catch { } }
    if (!C.local) { clearTimeout(permT); toast('Ping needs microphone permission to answer. Allow it from the 🔒 next to the website address.', 7000); return hangUp('declined') }
  }
  clearTimeout(permT); if (S.call !== C) return;
  $('cStat').textContent = 'Connecting…';
  const pc = C.pc = makePC(C.id, C.video);
  pc.ondatachannel = e => setupDC(C, e.channel);
  try {
    await pc.setRemoteDescription(C.offer);
    const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
    C.connT = setTimeout(() => { if (S.call === C && !C.startAt) startRelay() }, 9000);
    await F.updateDoc(F.doc(db, 'pingCalls', C.id), { answer: { type: ans.type, sdp: ans.sdp }, status: 'accepted', at: Date.now() });
    listenCands(C.id);
  } catch (e) { toast(errMsg(e, 'answer')); return hangUp('ended') }
  try { if (S.chats.some(c => c.id === C.chat) && S.cur !== C.chat) openRoom(C.chat) } catch { }
});
$('cDecline').addEventListener('click', () => hangUp('declined'));
$('cSound').addEventListener('click', () => { S.call?.relay?.ctx?.resume(); $('rAud').play().then(() => $('cSound').hidden = true).catch(() => { $('cSound').hidden = !!S.call?.relay }) });
$('cEnd').addEventListener('click', () => hangUp('ended'));
$('cMute').addEventListener('click', () => {
  const C = S.call; if (!C?.local) return;
  const on = $('cMute').getAttribute('aria-pressed') !== 'true';
  C.local.getAudioTracks().forEach(t => t.enabled = !on);
  $('cMute').setAttribute('aria-pressed', on); $('cMute').lastChild.textContent = on ? 'Unmute' : 'Mute';
});
$('cCam').addEventListener('click', () => {
  const C = S.call; if (!C?.local) return;
  const off = $('cCam').getAttribute('aria-pressed') !== 'true';
  C.local.getVideoTracks().forEach(t => t.enabled = !off);
  $('cCam').setAttribute('aria-pressed', off); $('cCam').lastChild.textContent = off ? 'Camera on' : 'Camera off';
  $('lVid').hidden = off;
});
function hangUp(status) {
  const C = S.call; if (!C) return;
  if (C.id) F.updateDoc(F.doc(db, 'pingCalls', C.id), { status, endedAt: Date.now() }).catch(() => { });
  finish(status !== 'ended' || !C.startAt);
}
// the caller writes the call into the chat when it's over
function finish(missed) {
  const C = S.call; if (!C) return;
  addRecent(C, !C.startAt); C.recentDone = true;
  if (C.role === 'caller' && C.chat) {
    const secs = C.startAt ? (Date.now() - C.startAt) / 1000 : 0;
    send({ call: { video: C.video, dur: Math.round(secs), missed: !C.startAt } }, C.chat);
  }
  cleanupCall();
}
function cleanupCall() {
  const C = S.call; if (!C) return;
  if (C.role === 'callee' && !C.recentDone) { C.recentDone = true; addRecent(C, !C.startAt) }
  if (C.sharing) { try { C.sharing.stop() } catch { } }
  $('fxPick').hidden = true;
  stopRing(); clearInterval(S.tickT); clearInterval(C.qT); clearTimeout(C.noAns); clearTimeout(C.dropT); clearTimeout(C.giveUp); clearTimeout(C.connT);
  try { C.unsubDoc?.() } catch { } try { C.unsubC?.() } catch { }
  try { C.pc?.close() } catch { }
  stopRelay(C);
  C.local?.getTracks().forEach(t => t.stop());
  S.call = null; hideCallUI(); document.title = 'Ping';
}
$('aCall').addEventListener('click', () => startCall(false));
$('vCall').addEventListener('click', () => startCall(true));
addEventListener('pagehide', () => { if (S.call?.id) F.updateDoc(F.doc(db, 'pingCalls', S.call.id), { status: 'ended' }).catch(() => { }) });

/* ---------- tic-tac-toe (each move is its own little hidden message) ---------- */
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function tttState(gm, moves) {
  const g = { b: Array(9).fill(''), x: gm.by, o: null, turn: null, win: null, line: null, draw: false };
  let next = 'X';
  for (const mv of moves.sort((a, b) => a.t - b.t)) {
    const i = mv.mv.i; if (g.win || g.draw || !(i >= 0 && i < 9) || g.b[i]) continue;
    if (next === 'X' && mv.by !== g.x) continue;
    if (next === 'O') { if (mv.by === g.x) continue; if (g.o && mv.by !== g.o) continue; g.o ||= mv.by }
    g.b[i] = next;
    const ln = LINES.find(l => l.every(k => g.b[k] === next));
    if (ln) { g.win = mv.by; g.line = ln } else if (g.b.every(Boolean)) g.draw = true;
    next = next === 'X' ? 'O' : 'X';
  }
  // X starts; the person who made the game goes first
  if (!g.win && !g.draw) g.turn = next === 'X' ? g.x : g.o;
  return g;
}
function gamesFrom(all) {
  const out = {}, moves = {};
  for (const m of all) if (m.mv && typeof m.mv.g === 'string') (moves[m.mv.g] ||= []).push(m);
  for (const m of all) if (m.game === 'ttt') out[m.id] = tttState(m, moves[m.id] || []);
  return out;
}
function heart(x, y) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const h = document.createElement('div'); h.className = 'heart'; h.textContent = '❤️';
  h.style.left = (x - 30) + 'px'; h.style.top = (y - 40) + 'px'; document.body.append(h); setTimeout(() => h.remove(), 900);
}

/* ---------- drawing ---------- */
const DCOLS = ['#000000', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#0a84ff', '#af52de', '#ffffff'];
const D = { col: '#000000', size: 8, strokes: [], cur: null };
function openDraw() {
  D.strokes = []; D.cur = null;
  $('dCol').innerHTML = DCOLS.map(c => `<button type="button" data-dc="${c}" style="background:${c};${c === '#ffffff' ? 'box-shadow:inset 0 0 0 1px #ccc' : ''}" aria-label="Color ${c}" aria-pressed="${c === D.col}"></button>`).join('');
  $('dSize').innerHTML = [4, 8, 16, 30].map(z => `<button type="button" data-ds="${z}" aria-label="Brush ${z}" aria-pressed="${z === D.size}"><i style="width:${Math.max(4, z / 1.4)}px;height:${Math.max(4, z / 1.4)}px"></i></button>`).join('');
  redraw(); $('drawModal').classList.add('on');
}
function redraw() {
  const cv = $('drawC'), x = cv.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.lineCap = x.lineJoin = 'round';
  for (const s of [...D.strokes, D.cur].filter(Boolean)) {
    x.strokeStyle = s.c; x.lineWidth = s.w; x.beginPath();
    s.p.forEach(([px, py], k) => k ? x.lineTo(px, py) : x.moveTo(px, py));
    if (s.p.length === 1) x.lineTo(s.p[0][0] + .1, s.p[0][1]);
    x.stroke();
  }
}
const dPos = e => { const cv = $('drawC'), r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height] };
$('drawC').addEventListener('pointerdown', e => { $('drawC').setPointerCapture(e.pointerId); D.cur = { c: D.col, w: D.size * 2, p: [dPos(e)] }; redraw() });
$('drawC').addEventListener('pointermove', e => { if (!D.cur) return; D.cur.p.push(dPos(e)); redraw() });
for (const ev of ['pointerup', 'pointercancel']) $('drawC').addEventListener(ev, () => { if (D.cur) { D.strokes.push(D.cur); D.cur = null } });
$('dCol').addEventListener('click', e => { const b = e.target.closest('[data-dc]'); if (b) { D.col = b.dataset.dc; $('dCol').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)) } });
$('dSize').addEventListener('click', e => { const b = e.target.closest('[data-ds]'); if (b) { D.size = +b.dataset.ds; $('dSize').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)) } });
$('dUndo').addEventListener('click', () => { D.strokes.pop(); redraw() });
$('dClear').addEventListener('click', () => { D.strokes = []; redraw() });
$('dX').addEventListener('click', () => $('drawModal').classList.remove('on'));
$('dSend').addEventListener('click', () => {
  if (!D.strokes.length) return toast('Draw something first!');
  let q = .85, url = $('drawC').toDataURL('image/jpeg', q);
  while (url.length > 400000 && q > .4) { q -= .1; url = $('drawC').toDataURL('image/jpeg', q) }
  $('drawModal').classList.remove('on'); send({ img: url });
});

/* ---------- install as an app ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installEvt = e; showInstall() });
function showInstall() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('sInstallG').hidden = standalone || !(S.installEvt || ios);
  if (ios && !S.installEvt) $('sInstallSub').textContent = 'In Safari: tap Share, then "Add to Home Screen"';
}
$('sInstall').addEventListener('click', async () => {
  if (S.installEvt) { S.installEvt.prompt(); const r = await S.installEvt.userChoice.catch(() => null); if (r?.outcome === 'accepted') { S.installEvt = null; showInstall() } }
  else toast('In Safari, tap the Share button, then "Add to Home Screen"', 5000);
});
showInstall();

/* ---------- pop-ups when Ping is closed (Web Push through the push server) ---------- */
async function pushUrl() {
  if (S.pushUrl !== undefined) return S.pushUrl;
  try { S.pushUrl = ((await (await fetch('../weather/push.json', { cache: 'no-store' })).json()).url || '').replace(/\/$/, '') } catch { return '' }
  return S.pushUrl;
}
async function pingServer(path, body) {
  const u = await pushUrl(); if (!u || !auth?.currentUser) return null;
  try { const idToken = await auth.currentUser.getIdToken(); const r = await fetch(u + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, ...body }) }); return r.ok ? r.json() : null } catch { return null }
}
const b64ToU8 = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function setupPush() {
  S.pushState = 'off';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { S.pushState = 'unsupported'; return }
  if (Notification.permission !== 'granted' || !SET.notif) return;
  const u = await pushUrl(); if (!u) { S.pushState = 'noserver'; return }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) { const { key } = await (await fetch(u + '/vapid')).json(); sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) }) }
    const r = await pingServer('/ping/subscribe', { sub: sub.toJSON() });
    S.pushState = r?.ok ? 'on' : 'error';
  } catch { S.pushState = 'error' }
  if ($('sModal').classList.contains('on')) drawSettings();
}

/* ---------- keypad: dial a Ping number ---------- */
const KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['', ''], ['0', '+'], ['⌫', '']];
$('keys').innerHTML = KEYS.map(([k, l]) => k ? `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}${l ? `<small>${l}</small>` : ''}</button>` : '<span></span>').join('');
let DIAL = '';
function drawDial() {
  $('dShow').textContent = DIAL.length > 3 ? DIAL.slice(0, 3) + ' ' + DIAL.slice(3) : DIAL;
  let who = null;
  if (DIAL.length === 6) who = Object.keys(S.users).find(id => id !== S.me && S.users[id].num === DIAL);
  $('dWho').innerHTML = DIAL.length < 6 ? 'Type a 6-digit Ping number' : who ? `${esc(face(who))} <b>${esc(name(who))}</b>` : DIAL === numOf(S.me) ? "That's you!" : 'No one has this number yet';
  for (const b of ['dMsg', 'dCall', 'dVid']) $(b).disabled = !who;
  S.dialWho = who;
  if (SET.sounds && DIAL) tone([500 + (+DIAL.slice(-1) || 0) * 40], .07, .03);
}
function key(k) { if (k === '⌫') DIAL = DIAL.slice(0, -1); else if (DIAL.length < 6) DIAL += k; drawDial() }
$('keys').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) key(b.dataset.k) });
$('dialBtn').addEventListener('click', () => { DIAL = ''; drawDial(); drawRecents(); $('dialModal').classList.add('on') });
$('dClose').addEventListener('click', () => $('dialModal').classList.remove('on'));
$('dDel').addEventListener('click', () => key('⌫'));
$('dialModal').addEventListener('click', e => { if (e.target.id === 'dialModal') $('dialModal').classList.remove('on') });
addEventListener('keydown', e => { if (!$('dialModal').classList.contains('on')) return; if (/^[0-9]$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('⌫'); else if (e.key === 'Enter' && S.dialWho) callPerson(S.dialWho, false) });
async function ensureDM(o) {
  const mem = [S.me, o].sort(), id = 'dm_' + mem.join('__');
  if (chatOf(id)) return id;
  const t = Date.now();
  await F.setDoc(F.doc(db, 'pingChats', id), { dm: true, members: mem, name: '', emoji: '', by: S.me, t, lastT: t, last: '', read: {} });
  for (let i = 0; i < 60 && !chatOf(id); i++) await new Promise(r => setTimeout(r, 100));
  return chatOf(id) ? id : null;
}
async function callPerson(o, video) {
  $('dialModal').classList.remove('on');
  try { const id = await ensureDM(o); if (!id) return toast("Couldn't reach that number."); openRoom(id); if (video !== null) startCall(video) }
  catch (e) { toast(errMsg(e, 'call that number')) }
}
$('dMsg').addEventListener('click', () => S.dialWho && callPerson(S.dialWho, null));
$('dCall').addEventListener('click', () => S.dialWho && callPerson(S.dialWho, false));
$('dVid').addEventListener('click', () => S.dialWho && callPerson(S.dialWho, true));

boot();
