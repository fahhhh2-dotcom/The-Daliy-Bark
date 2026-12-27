// Interface: saved choices, input devices, dashboard and the round map.
export const $ = (id) => document.getElementById(id);
const KEY = 'torque-city-1';

// ---------------------------------------------------------------- choices kept in this browser
export const save = { v: 1, car: 'gt', time: 'cycle', looks: {}, units: 'mph', quality: 'auto', vol: 80, music: 55, fps: false, best: {}, cash: 0, parts: {}, won: {}, laps: 2, route: 'park', cam: 0, help: true, mouse: false, quick: 1, rumble: true };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private window: start fresh */ }
if (save.v < 2) { save.v = 2; save.time = 'cycle'; } if (save.v < 3) { save.v = 3; if (!save.music) save.music = 55; }      // the moving day arrived in the second version
export const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* nothing to do */ } };

/** Row of toggle buttons. */
export function seg(el, items, get, set) {
  el.replaceChildren(...items.map(([v, label]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = v; b.onclick = () => { set(v); mark(); }; return b; }));
  const mark = () => { for (const b of el.children) b.setAttribute('aria-pressed', String(get()) === b.dataset.v); }; mark(); return mark;
}

// ---------------------------------------------------------------- input: keyboard, gamepad, touch
export class Input {
  constructor(on) {
    this.k = {}; this.on = on; this.t = { steer: 0, gas: 0, brake: 0, hand: 0, boost: 0 }; this.pad = {}; this.touch = false; const M = { ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hand', ShiftLeft: 'boost', ShiftRight: 'boost', KeyX: 'boost', KeyN: 'boost', KeyH: 'horn', KeyB: 'back' }, A = { KeyC: 'cam', KeyR: 'reset', Escape: 'pause', KeyP: 'photo', KeyM: 'map', KeyG: 'mate', KeyT: 'music', KeyY: 'back1', KeyF: 'full', KeyE: 'use', Enter: 'use' };
    addEventListener('keydown', (e) => { if (e.target.matches && e.target.matches('input:not([type=range])')) return; const d = document.body.dataset.screen === 'drive'; if (M[e.code] || A[e.code]) this.using(false); if (M[e.code]) { if (d) e.preventDefault(); this.k[M[e.code]] = 1; } else if (A[e.code] && !e.repeat) { if (d) e.preventDefault(); this.on(A[e.code]); } });
    addEventListener('keyup', (e) => { if (M[e.code]) this.k[M[e.code]] = 0; }); this.m = { x: .5, seen: false, gas: 0, brake: 0 }; const v = $('view'), but = (e, d) => { if (!save.mouse || e.pointerType === 'touch') return; if (e.button === 0) this.m.gas = d; if (e.button === 2) this.m.brake = d; };
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { this.m.x = e.clientX / innerWidth; this.m.seen = true; } }); v.addEventListener('pointerdown', (e) => but(e, 1)); addEventListener('pointerup', (e) => but(e, 0)); v.addEventListener('contextmenu', (e) => { if (save.mouse) e.preventDefault(); });
    addEventListener('blur', () => { this.m.gas = this.m.brake = 0; this.k = {}; this.t = { steer: 0, gas: 0, brake: 0, hand: 0, boost: 0 }; });
    addEventListener('touchstart', () => { this.useTouch(); this.using(false); }, { passive: true }); addEventListener('mousedown', () => this.using(false)); if (matchMedia('(pointer:coarse)').matches) this.useTouch();
    for (const [id, f] of [['t-gas', 'gas'], ['t-brk', 'brake'], ['t-hb', 'hand'], ['t-nos', 'boost']]) { const b = $(id), s = (v) => (e) => { e.preventDefault(); this.t[f] = v; if (v && b.setPointerCapture) try { b.setPointerCapture(e.pointerId); } catch (x) { /* pointer already gone */ } b.style.outline = v ? '4px solid rgba(244,243,239,.8)' : ''; }; b.addEventListener('pointerdown', s(1)); b.addEventListener('pointerup', s(0)); b.addEventListener('pointercancel', s(0)); }
    const st = $('t-steer'), kn = st.firstElementChild; let id = null; const mv = (e) => { const r = st.getBoundingClientRect(), x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - .5) * 2.4)); this.t.steer = -Math.sign(x) * Math.abs(x) ** 1.35; kn.style.transform = `translateX(${x * (r.width / 2 - 30)}px)`; };
    st.addEventListener('pointerdown', (e) => { e.preventDefault(); id = e.pointerId; try { st.setPointerCapture(id); } catch (x) { /* pointer already gone */ } mv(e); }); st.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); const up = (e) => { if (e.pointerId === id) { id = null; this.t.steer = 0; kn.style.transform = ''; } }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  }
  /** Hints on screen follow what was used last: the controller, or keys, mouse and touch. */
  using(pad) { if (!!this.padOn === pad) return; this.padOn = pad; document.body.classList.toggle('pad', pad); this.on(pad ? 'pad' : 'keys'); }
  /** Controller buttons. While driving they act; on every other screen they move a highlight around, like a console menu. */
  poll(dt) {
    let g = null; try { for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p && p.connected && p.buttons.length > 9) { g = p; if (p.buttons.some(b => b.pressed)) break; } } catch (e) { /* not available here */ } this.g = g; if (!g) return;
    const B = (i) => !!(g.buttons[i] && g.buttons[i].value > .5), was = this.pad, hit = (i) => B(i) && !was[i], drive = document.body.dataset.screen === 'drive', any = g.buttons.some(b => b.pressed) || Math.abs(g.axes[0] || 0) > .5 || Math.abs(g.axes[1] || 0) > .5;
    const scr = document.body.dataset.screen; if (scr !== this.lastScr) { this.lastScr = scr; this.rest = scr === 'result' ? .8 : .2; } this.rest = Math.max(0, (this.rest || 0) - dt);
    if (any) { this.on('wake'); if (!this.padOn) { this.ps = /054c|dual\s?sense|dual\s?shock|playstation|^wireless controller/i.test(g.id); this.ps5 = /0ce6|0df2|dual\s?sense/i.test(g.id); this.using(true); if (!drive) { for (let i = 0; i < g.buttons.length; i++) was[i] = B(i); this.dirK = 'first'; this.dirT = .5; return; } } }      // the first press only wakes it up
    if (drive) { for (const [i, a] of [[2, 'use'], [3, 'cam'], [9, 'pause'], [8, 'reset'], [12, 'use'], [13, 'map'], [17, 'map'], [15, 'music'], [14, 'back1']]) if (hit(i)) this.on(a); }
    else {
      const x = (B(15) ? 1 : 0) - (B(14) ? 1 : 0) || (Math.abs(g.axes[0] || 0) > .55 ? Math.sign(g.axes[0]) : 0), y = (B(13) ? 1 : 0) - (B(12) ? 1 : 0) || (Math.abs(g.axes[1] || 0) > .55 ? Math.sign(g.axes[1]) : 0);
      if (x || y) { const k = x + ',' + y; if (k !== this.dirK) { this.dirK = k; this.dirT = .36; this.go(x, y); } else if ((this.dirT -= dt) <= 0) { this.dirT = .11; this.go(x, y); } } else this.dirK = '';
      if (this.rest > 0) { /* a button mashed at the finish line must not pick anything */ } else if (hit(0)) { const e = document.activeElement; if (e && this.stops().includes(e)) e.click(); else this.go(0, 1); } else if (hit(1) || hit(9)) this.on('pause'); if (hit(4)) this.on('prev'); if (hit(5)) this.on('next');
    }
    for (let i = 0; i < g.buttons.length; i++) was[i] = B(i);
  }
  stops() { const s = document.getElementById(document.body.dataset.screen); return s ? [...s.querySelectorAll('button:not(:disabled),input:not([type=color]):not([type=text]),a[href]')].filter(e => e.id !== 'o-name' && e.id !== 'o-code' && e.id !== 'f-code' && e.offsetParent) : []; }
  /** Move the highlight to the nearest control in that direction; sliders take left and right themselves. */
  go(x, y) {
    const L = this.stops(); if (!L.length) return; const c = L.includes(document.activeElement) ? document.activeElement : null; if (!c) { (L.find(e => e.classList.contains('go')) || L[0]).focus(); return; }
    if (x && c.type === 'range') { const span = c.max - c.min; c.value = +c.value + x * span / 20; c.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const r = c.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let best = null, bd = 1e9; for (const e of L) { if (e === c) continue; const q = e.getBoundingClientRect(), ex = Math.max(q.left, Math.min(cx, q.right)), ey = Math.max(q.top, Math.min(cy, q.bottom)), a = x ? (x > 0 ? q.left - r.right : r.left - q.right) : (y > 0 ? q.top - r.bottom : r.top - q.bottom), o = x ? Math.abs((q.top + q.bottom) / 2 - cy) : Math.abs(ex - cx) + Math.abs((q.left + q.right) / 2 - cx) * .15; if (a < -6) continue; const d = Math.max(0, a) + o * 2.4; if (d < bd) { bd = d; best = e; } } if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
  }
  /** Shake the controller, where the browser can. */
  shake(strong, weak, ms) { const v = this.g && this.g.vibrationActuator; if (!v || !save.rumble || !v.playEffect) return; try { v.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {}); } catch (e) { /* not supported */ } }
  names() { return this.ps ? { a: '✕', b: '○', x: '□', y: '△', lt: 'L2', rt: 'R2', lb: 'L1', rb: 'R1', back: 'Create', start: 'Options' } : { a: 'A', b: 'B', x: 'X', y: 'Y', lt: 'LT', rt: 'RT', lb: 'LB', rb: 'RB', back: 'View', start: 'Menu' }; }
  useTouch() { if (this.touch) return; this.touch = true; document.body.classList.add('touch'); }
  read() {
    const k = this.k, t = this.t, o = { steer: (k.left ? 1 : 0) - (k.right ? 1 : 0), gas: k.gas ? 1 : 0, brake: k.brake ? 1 : 0, hand: !!k.hand, boost: !!k.boost, horn: !!k.horn, back: !!k.back, analog: false };
    if (save.mouse && this.m.seen && !this.touch) { const m = this.m, x = (m.x - .5) * 2.7, a = Math.max(0, Math.min(1, (Math.abs(x) - .05) / .95)); if (!o.steer) { o.steer = -Math.sign(x) * a ** 1.25; o.analog = true; } o.gas = Math.max(o.gas, m.gas); o.brake = Math.max(o.brake, m.brake); }
    if (this.touch) { if (t.steer) { o.steer = t.steer; o.analog = true; } o.gas = Math.max(o.gas, t.gas); o.brake = Math.max(o.brake, t.brake); o.hand ||= !!t.hand; o.boost ||= !!t.boost; if (t.boost) o.gas = 1; }
    const g = this.g; if (g) { const b = (i) => g.buttons[i] ? g.buttons[i].value : 0, x = g.axes[0] || 0, dz = Math.abs(x) < .12 ? 0 : (Math.abs(x) - .12) / .88 * Math.sign(x); if (dz) { o.steer = -dz * (.45 + .55 * Math.abs(dz)); o.analog = true; } if (b(14)) o.steer = 1; if (b(15)) o.steer = -1; o.gas = Math.max(o.gas, b(7)); o.brake = Math.max(o.brake, b(6)); o.hand ||= b(0) > .5; o.boost ||= b(1) > .5 || b(5) > .5; o.horn ||= b(10) > .5; o.back ||= b(4) > .5; const rx = g.axes[2] || 0; o.look = Math.abs(rx) > .15 ? rx : 0; }
    return o;
  }
}
export const KEYS = [['Steer and drive', 'Arrows or WASD'], ['Drift (handbrake)', 'Space'], ['Nitro', 'Shift or X'], ['Camera, first person', 'C'], ['Look back', 'B'], ['Horn', 'H'], ['Start a mission or race, next line', 'E'], ['Back on the road', 'R'], ['Map', 'M'], ['Go to your friend', 'G'], ['Radio, next station', 'T'], ['Photo mode', 'P'], ['Full screen', 'F'], ['Pause', 'Esc']];
export const PADKEYS = (n) => [['Steer', 'Left stick'], ['Go', n.rt], ['Brake and reverse', n.lt], ['Drift', n.a], ['Nitro', `${n.b} or ${n.rb}`], ['Start a mission or race, next line', n.x], ['Camera, first person', n.y], ['Look around', 'Right stick'], ['Look back', n.lb], ['Map', 'Down on the pad'], ['Radio', 'Left and right on the pad'], ['Horn', 'Press left stick'], ['Back on the road', n.back], ['Pause', n.start]];

// ---------------------------------------------------------------- dashboard
export class Dash {
  constructor() { this.rev = $('rev'); this.len = this.rev.getTotalLength(); this.rev.style.strokeDasharray = this.len; this.c = {}; this.ptT = 0; this.msgT = 0; }
  put(id, v) { if (this.c[id] !== v) { this.c[id] = v; $(id).textContent = v; } }
  frame(v, nitro, units, dt) {
    const s = Math.round(v.speed * (units === 'mph' ? 2.23694 : 3.6)), E = v.s.engine, x = Math.max(0, Math.min(1, v.rpm / (E.red * 1.04))); this.put('spd', s); this.put('unit', units === 'mph' ? 'mph' : 'km/h'); this.put('gear', v.gear === 0 ? 'R' : v.speed < .4 ? 'N' : v.gear); this.rev.style.strokeDashoffset = this.len * (1 - x); this.rev.style.stroke = x > .93 ? '#ff4a3d' : '#f4f3ef'; $('nos').firstElementChild.style.transform = `scaleX(${nitro.toFixed(3)})`; $('t-nos').style.setProperty('--n', nitro.toFixed(3));
    if (this.ptT > 0 && (this.ptT -= dt) <= 0) $('pts').style.opacity = 0; if (this.msgT > 0 && (this.msgT -= dt) <= 0) $('msg').style.opacity = 0;
  }
  points(main, sub, t = 1.2) { const p = $('pts'); p.firstChild ? 0 : p.append('', document.createElement('small')); p.firstChild.nodeValue = main; p.lastChild.textContent = sub || ''; p.style.opacity = 1; this.ptT = t; }
  msg(t, d = 1.4, count) { const m = $('msg'); m.textContent = t; m.classList.toggle('count', !!count); m.style.opacity = 1; this.msgT = d; }
  top(rows) { const k = JSON.stringify(rows); if (this.c.top === k) return; this.c.top = k; $('top').replaceChildren(...rows.map(([a, b]) => { const d = document.createElement('div'), s = document.createElement('b'); s.textContent = b; d.append(s, a); return d; })); }
}

// ---------------------------------------------------------------- map
export class MiniMap {
  constructor(city, land) {
    this.cv = $('map'); if (land) this.country(city, land); this.g = this.cv.getContext('2d'); const S = this.S = 1.6, n = this.n = Math.round(1000 * S), c = this.base = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.translate(n / 2, n / 2); g.scale(S, S); g.fillStyle = '#2a2d30'; g.fillRect(-500, -500, 1000, 1000); g.fillStyle = '#20465a'; g.fillRect(-500, city.shore, 1000, 500); g.fillStyle = '#2f5a35'; g.fillRect(-156, -101, 202, 202); g.fillStyle = '#2b6078'; g.beginPath(); city.pond.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.fill(); g.fillStyle = '#3d4145'; for (const s of city.solid) if (Math.abs(s[0]) < 440) g.fillRect(s[0], s[1], s[2] - s[0], s[3] - s[1]);
    g.lineCap = g.lineJoin = 'round'; for (const [col, w] of [['#0f1012', 21], ['#c9cac6', 15]]) { g.strokeStyle = col; for (const e of city.edges) { if (e.k === 'country' || e.k === 'bridge') continue; g.lineWidth = e.k === 'park' ? w * .6 : w; g.beginPath(); e.p.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.stroke(); } }
  }
  /** The land across the bay, painted once from its heights and woods. */
  country(city, L) {
    const { X0, Z0, NX, NZ, SEA } = L.dim, n = (NX - 1) / 2 + 1, m = (NZ - 1) / 2 + 1, c = this.land = document.createElement('canvas'); c.width = n; c.height = m; this.lb = [X0, Z0, (NX - 1) * 2, (NZ - 1) * 2]; const g = c.getContext('2d'), im = g.createImageData(n, m), d = im.data; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * 2 * NX + i * 2, h = L.H[k], o = (j * n + i) * 4, up = i && j ? L.H[k] - L.H[k - 2 * NX - 2] : 0; let q = h < SEA ? [32, 70, 90] : h < .8 ? [150, 136, 98] : [54 + h * .4, 92 + h * .15, 52 + h * .4]; if (h >= .8) { const w = L.wood[k]; q = q.map(v => v * (1 - .36 * w) * (1 - Math.max(-.35, Math.min(.35, up * .10)))); if (L.field[k] >= 0) q = [120, 112, 62]; } d[o] = q[0]; d[o + 1] = q[1]; d[o + 2] = q[2]; d[o + 3] = 255; } g.putImageData(im, 0, 0); this.lr = city.edges.filter(e => e.k === 'country' || e.k === 'bridge'); this.strip = L.strip;
  }
  draw(p, o) {
    const g = this.g, W = this.cv.width, k = 1.32 - Math.min(.5, p.speed / 120); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, W); g.save(); g.beginPath(); g.arc(W / 2, W / 2, W / 2, 0, 7); g.clip(); g.fillStyle = this.land && p.z > 60 ? '#20465a' : '#1c1f22'; g.fillRect(0, 0, W, W); g.translate(W / 2, W * .62); g.scale(k, k); g.rotate(p.yaw + Math.PI); g.translate(-p.x, -p.z); if (p.z < 760 || !this.land) g.drawImage(this.base, -500, -500, 1000, 1000);
    if (this.land && p.z > 60) { const b = this.lb; g.drawImage(this.land, ...b); if (this.strip) { g.fillStyle = '#85878a'; g.fillRect(this.strip.x0, this.strip.z - 17, this.strip.x1 - this.strip.x0, 34); } g.lineCap = g.lineJoin = 'round'; for (const [col, w] of [['#0f1012', 15], ['#d9dad6', 10]]) { g.strokeStyle = col; for (const e of this.lr) { let a = 1e9; for (let i = 0; i < e.p.length; i += 8) a = Math.min(a, Math.hypot(e.p[i][0] - p.x, e.p[i][1] - p.z)); if (a > 330) continue; g.lineWidth = e.k === 'bridge' ? w * 1.7 : w; g.beginPath(); e.p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[1])); g.stroke(); } } }
    if (o.path) { g.strokeStyle = '#ff4338'; g.lineWidth = 7 / k; g.lineJoin = 'round'; g.beginPath(); o.path.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[1])); g.stroke(); }
    const dot = (x, z, c, r) => { g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(x, z, (r + 2.2) / k, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(x, z, r / k, 0, 7); g.fill(); }; for (const r of o.ramps || []) { g.fillStyle = '#ffd84a'; g.beginPath(); g.moveTo(r.x, r.z - 8 / k); g.lineTo(r.x + 7 / k, r.z + 6 / k); g.lineTo(r.x - 7 / k, r.z + 6 / k); g.fill(); } for (const c of o.cars || []) dot(c.x, c.z, c.c || '#fff', c.r || 6); if (o.goal) dot(o.goal[0], o.goal[1], '#3dffc0', 11); g.restore();
    // rivals: gold coins, and the nearest one is always shown at the rim
    if (o.cash && o.cash.length) { const near = o.cash.map(c => [Math.hypot(c.x - p.x, c.z - p.z), c]).sort((a, b) => a[0] - b[0]); near.forEach(([D, c], i) => { const dx = c.x - p.x, dz = c.z - p.z, a = Math.atan2(dx, dz) - p.yaw; let x = W / 2 - Math.sin(a) * D * k, y = W * .62 - Math.cos(a) * D * k; const u = x - W / 2, v = y - W / 2, m = Math.hypot(u, v), lim = W * .435; if (m > lim) { if (i) return; x = W / 2 + u / m * lim; y = W / 2 + v / m * lim; } g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(x, y, 18, 0, 7); g.fill(); g.fillStyle = '#ffc62e'; g.beginPath(); g.arc(x, y, 14.5, 0, 7); g.fill(); g.fillStyle = '#231a00'; g.font = '800 23px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', x, y + 1.5); }); }
    for (const c of o.icons || []) { const dx = c.x - p.x, dz = c.z - p.z, D = Math.hypot(dx, dz) * k, a = Math.atan2(dx, dz) - p.yaw; let x = W / 2 - Math.sin(a) * D, y = W * .62 - Math.cos(a) * D; const u = x - W / 2, v = y - W / 2, m = Math.hypot(u, v), lim = W * .435; if (m > lim) { if (!c.e) continue; x = W / 2 + u / m * lim; y = W / 2 + v / m * lim; } const r = c.t ? 15 : 9; g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(x, y, r + 3.5, 0, 7); g.fill(); g.fillStyle = c.c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); if (c.t) { g.fillStyle = '#1b1400'; g.font = '800 22px "Barlow Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c.t, x, y + 1.5); } }
    for (const c of o.mates || []) { const dx = c.x - p.x, dz = c.z - p.z, D = Math.hypot(dx, dz) * k; if (D < W * .42) continue; const a = Math.atan2(dx, dz) - p.yaw, x = W / 2 - Math.sin(a) * W * .435, y = W / 2 - Math.cos(a) * W * .435; g.fillStyle = '#f4f3ef'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.fillStyle = c.c; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); }      // friends beyond the edge
    if (o.goal) { const dx = o.goal[0] - p.x, dz = o.goal[1] - p.z, a = Math.atan2(dx, dz) - p.yaw; if (Math.hypot(dx, dz) * k > W * .40) { const x = W / 2 - Math.sin(a) * W * .43, y = W / 2 - Math.cos(a) * W * .43; g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.fillStyle = '#3dffc0'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); } }
    g.fillStyle = '#0c0d0e'; g.strokeStyle = '#0c0d0e'; g.lineWidth = 7; g.lineJoin = 'round'; const y = W * .62; g.beginPath(); g.moveTo(W / 2, y - 20); g.lineTo(W / 2 + 14, y + 15); g.lineTo(W / 2, y + 8); g.lineTo(W / 2 - 14, y + 15); g.closePath(); g.stroke(); g.fillStyle = '#ffffff'; g.fill();
  }
}
export const clock = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
export const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');

/** Fill the whole display. Browsers may refuse, in which case nothing changes. */
export const fullscreen = {
  ok: !!document.fullscreenEnabled,
  async toggle() { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } } catch (e) { /* not allowed here */ } },
};
