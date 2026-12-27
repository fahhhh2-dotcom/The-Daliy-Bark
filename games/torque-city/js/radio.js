// The car radio. Every station runs by the clock: change back to one and the song has moved on, and friends hear the same thing.
import { save, store, $ } from './ui.js?v=1798394097';
const { min, max, random, floor, round } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, pick = (a) => a[random() * a.length | 0];
/** say: what the host says between songs. {t} is the title, {l} the one before. */
export const STATIONS = [
  { id: 'owl', n: 'Night Owl FM', f: '101.3', c: '#ff4338', who: 'm', say: ['Night Owl FM. We drive when they sleep.', 'This is Night Owl FM, one oh one point three. Eyes open, foot down.', 'You are up late with Night Owl FM. So is the police. Be careful.'] },
  { id: 'rock', n: 'Garage Rock', f: '106.6', c: '#ff8a1f', who: 'm', songs: [['rock1', 'Full Tank', 75], ['rock2', 'Pier Nine', 74]], say: ['Garage Rock, one oh six point six. If it is too loud, buy a bigger car!', 'That was {l}. This is {t}. Turn it up!', 'This one is called {t}. We recorded it in an actual garage. Sorry, neighbors.', 'Garage Rock! Two guitars, one bucket, no manners. Here is {t}.'] },
  { id: 'sky', n: 'Big Sky Country', f: '94.5', c: '#ffc62e', who: 'm', songs: [['sky1', 'Dust and Daylight', 81], ['sky2', 'Two Lane Town', 77]], say: ['Big Sky Country, ninety four point five. Roll those windows down.', 'That was {l}. And here comes {t}. My dog loves this one.', 'This one goes out to everybody stuck behind a tractor today. {t}.', 'You are listening to Big Sky Country, coming to you live from a barn. A nice barn.'] },
  { id: 'funk', n: 'Funk 45', f: '104.5', c: '#e06bff', who: 'm', songs: [['funk1', 'Groove Forty-Five', 90], ['funk2', 'Parking Ticket', 99]], say: ['Funk Forty-Five. If your foot is not tapping, check the brakes.', 'Smooth. That was {l}. Now get ready for {t}.', 'This is {t}. I wrote it while I was waiting for a tow truck.', 'One oh four point five, Funk Forty-Five. The bass is not broken. It is supposed to do that.'] },
  { id: 'neon', n: 'Neon Nights', f: '88.6', c: '#3dd7ff', who: 'f', songs: [['neon1', 'Harbor Lights', 81], ['neon2', 'Midnight Exit', 76]], say: ['Neon Nights, eighty eight point six. Sunglasses on. Yes, even at night.', 'That was {l}. Next up, {t}.', 'Keep driving. This is {t}, on Neon Nights.', 'The city looks better with this music on. This is {t}.'] },
  { id: 'chill', n: 'Chill 99', f: '99.1', c: '#7be0a5', who: 'f', songs: [['chill1', 'Rain on the Roof', 81], ['chill2', 'Slow Sunday', 74]], say: ['Chill ninety nine. No rush. Well, maybe a little rush.', 'That was {l}. And this is {t}. Breathe in. Breathe out. Watch the road.', 'You are listening to Chill ninety nine. Somewhere, a cat is asleep on a warm car.', 'This is {t}. Drive like nobody is chasing you.'] },
  { id: 'talk', n: 'Torque Talk', f: '1160 AM', c: '#f4f3ef', bed: ['chill2', 'With Gus and Lola', 74] },
  { id: 'mine', n: 'My Songs', f: 'USB', c: '#9db8ff' }, { id: 'off', n: 'Radio off', f: '', c: '#8b8f95' }];
const TALK = [
  [['m', 'Good morning, Torque City! Or good evening. We have no windows in here.'], ['f', 'We have one window, Gus. You put a filing cabinet in front of it.']], [['f', 'Traffic report. There is traffic. Back to you, Gus.'], ['m', 'Thank you, Lola. Very helpful.']],
  [['m', 'A caller says an owl stole his sandwich on Owl Mountain.'], ['f', 'That is why it is called Owl Mountain, Gus.']], [['f', 'Today in history: the Night Owl Bridge opened, and four minutes later somebody raced a truck across it.'], ['m', 'I said I was sorry.']],
  [['m', 'This hour is brought to you by Slice House. Slice House. It is pizza. What more do you want?']], [['f', "This hour is brought to you by Benny's Garage. If Benny cannot fix it, it was probably a boat."]],
  [['m', 'Weather now. Look up. That is the weather.'], ['f', 'Gus, that is not a forecast.'], ['m', 'And yet it has never been wrong.']], [['f', 'Lost and found. One left shoe, eleven hubcaps, and a goose. The goose is fine. The goose is in charge now.']],
  [['m', 'Farmers ask drivers to slow down near the Red Barn. The sheep are very easily impressed.']], [['f', 'The city wants to remind you that a red light is not a suggestion.'], ['m', 'It is more of a conversation starter.']],
  [['m', 'Reminder. The ramp at River Jump is not an official road.'], ['f', 'It is the best road, Gus.']], [['f', 'A seagull at Pier Nine has learned to say, nice car. It says it to everybody.']],
  [['m', 'Crown Tower has a new elevator. It only goes up. They are working on it.']], [['f', 'Question of the day. What is the best car horn? Caller one said beep. Caller two just honked for nine minutes.'], ['m', 'Caller two makes a good point.']],
  [['m', 'They say somebody in this city only drives at night and has never lost a race. They call that driver the Night Owl.'], ['f', 'I heard it is somebody who runs a restaurant.'], ['m', 'Now you are just being silly.']], [['f', 'Corner Coffee. Coffee so strong, it has its own parking space.']],
  [['m', 'If you parked a blue van in front of a fire hydrant, congratulations. Your van is now very clean.']], [['f', 'The lighthouse keeper says the ships are fine, but could somebody please bring snacks.']],
  [['m', 'We asked ten people if they like our show. Seven said, what show. Two said no. And one was my mom.'], ['f', 'What did your mom say?'], ['m', 'She was one of the two.']], [['f', 'Somebody asked why the windmill turns. It is because of the wind, Kevin.']],
  [['m', 'Tonight at eight, a documentary about traffic cones. Tomorrow at eight, more traffic cones.']]];
/** Things Gus and Lola notice about you. Each gives lines, or nothing. */
const NEWS = [
  (g, r) => r.top > 105 && [['m', `Somebody in a ${g.P.s.name} was just seen doing ${round(r.top)} miles an hour.`], ['f', 'If that was you, wow. Also, please do not.']], (g) => g.st.time.rain > .3 && [['f', 'It is raining in Torque City. We know, because our roof leaks.'], ['m', 'It is a water feature, Lola.']],
  (g) => g.st.time.night > .6 && [['m', 'It is late, everybody. Turn your lights on. The ones on the car.']], (g) => g.dmg && g.dmg.total > .5 && [['f', `If you see a ${g.P.s.name} that looks like it lost a fight with a wall, wave. That driver has had a day.`]],
  (g) => g.net.driving.length && [['m', `Hello to ${g.net.driving[0].name} and ${save.name}, out driving together. That is friendship.`], ['f', 'That is two people who cannot park, Gus.']], (g) => g.P.z > 460 && [['f', 'Nice day for a drive in the country. Fresh air, green hills, no parking meters.']]];

export class Radio {
  constructor(sound) { this.s = sound; if (!STATIONS.some(q => q.id === save.radio)) save.radio = 'owl'; this.mine = []; this.mi = 0; this.i = 0; this.sh = 0; this.top = 0; this.q = []; this.wait = 2; this.shelf(); }
  get st() { return STATIONS.find(q => q.id === save.radio); }
  get list() { return STATIONS.filter(q => q.id !== 'talk' || (window.speechSynthesis && save.voices !== false)); }
  /** Name, song and color for the screen in the car and the sign on yours. */
  face() { const s = this.st, on = save.music > 0; if (!on) return { n: 'Radio off', f: '', c: '#8b8f95', t: '' }; const m = this.mine[this.mi], t = s.id === 'owl' ? { race: 'Street Heat', chase: 'Blue Lights' }[this.s.md] || 'Night Drive' : s.id === 'mine' ? m ? m.n : 'Add songs in the settings' : s.bed ? s.bed[1] : s.songs ? s.songs[this.i % s.songs.length][1] : ''; return { n: s.n, f: s.f, c: s.c, t }; }
  /** Wire it up as soon as sound is allowed. */
  plug() {
    const S = this.s, c = S.ctx; if (this.el || !c) return; const a = this.el = new Audio(); a.preload = 'auto'; this.g = c.createGain(); this.g.gain.value = 0; try { c.createMediaElementSource(a).connect(this.g); } catch (e) { this.el = null; return; } this.g.connect(S.mF); this.an = c.createAnalyser(); this.an.fftSize = 256; this.an.smoothingTimeConstant = .72; S.mD.connect(this.an); this.lv = new Uint8Array(this.an.frequencyBinCount);
    a.onended = () => this.next1(); a.onerror = () => { if (a.src && save.radio !== 'owl' && save.radio !== 'off' && this.bad !== a.src) { this.bad = a.src; setTimeout(() => this.next1(), 900); } }; this.play(true);
  }
  /** Loudness of 14 bands, 0 to 1. */
  bars() { const o = []; if (!this.an || !this.s.ok()) return Array(14).fill(.04); this.an.getByteFrequencyData(this.lv); for (let i = 0; i < 14; i++) { const a = floor(1.36 ** i), b = max(a + 1, floor(1.36 ** (i + 1))); let m = 0; for (let k = a; k < b && k < 128; k++) m = max(m, this.lv[k]); o.push(max(.04, (m / 255) ** 1.6)); } return o; }
  /** Turn the dial. d: 1 next, -1 back. The first press after it was off only switches it on. */
  turn(d) { const L = this.list; if (!(save.music > 0)) { save.music = 55; $('s-mus').value = 55; this.s.vol.music = .55; if (save.radio === 'off') save.radio = 'owl'; } else save.radio = L[(L.indexOf(this.st) + d + L.length) % L.length].id; store(); this.s.start(); this.hiss(); this.play(); this.show(); }
  tune(id) { save.radio = id; if (!(save.music > 0) && id !== 'off') { save.music = 55; $('s-mus').value = 55; this.s.vol.music = .55; } store(); this.s.start(); this.hiss(); this.play(); }
  /** A bit of static and a whistle between stations. */
  hiss() { const S = this.s; if (!S.ok()) return; const t = S.ctx.currentTime; S.ns(t, .34, 1900, .6, .16 * min(1, save.music / 60), 'bandpass', S.out, 3400); S.tone(t + .03, 900 + random() * 900, .26, .012, 'sine', S.out, 2300 + random() * 900); }
  play(first) {
    const S = this.s, s = this.st, on = save.music > 0 && s.id !== 'off'; S.playMusic(on, s.id === 'owl'); if (!this.el) return; const c = S.ctx, t = c.currentTime; S.mO.gain.setTargetAtTime(s.id === 'owl' ? 1 : 0, t + (first ? 0 : .12), .05); this.g.gain.cancelScheduledValues(t); this.g.gain.setValueAtTime(0, t); this.hush(); this.q = []; this.wait = s.id === 'talk' ? 1.6 : 0; this.lastT = '';
    if (!on || s.id === 'owl') { this.el.pause(); if (on && !first && random() < .5) this.host(.7); return; } if (s.id === 'mine') { if (!this.mine.length) { this.el.pause(); return; } this.mi %= this.mine.length; this.load(this.mine[this.mi].u, this.mt || 0); return; }
    const L = s.bed ? [s.bed] : s.songs, all = L.reduce((a, q) => a + q[2], 0); let p = (Date.now() / 1000 + s.n.length * 37) % all, i = 0; while (p >= L[i][2]) p -= L[i++][2]; this.i = i; this.load(this.file(L[i][0]), p); if (!first && !s.bed && random() < .6) this.host(.9);
  }
  file(n) { return this.s.base + 'r-' + n + '.mp3?v=' + (window.TQV || 2); }
  load(u, at) { const a = this.el, k = this.key = u; a.src = u; const go = () => { if (this.key !== k) return; if (at > .5 && at < (a.duration || 1e9) - 4) a.currentTime = at; a.play().catch(() => {}); this.level(.25); }; if (a.readyState > 0 && a.duration) go(); else a.onloadedmetadata = go; }
  level(t = .12) { if (this.g) this.g.gain.setTargetAtTime((this.st.bed ? .32 : this.st.id === 'mine' ? .92 : 1.55) * (this.talking && !this.st.bed ? .38 : 1), this.s.ctx.currentTime, t); }
  /** The song is over. */
  next1() { const s = this.st; if (s.id === 'mine') { this.mt = 0; if (!this.mine.length) return; this.mi = (this.mi + 1) % this.mine.length; this.load(this.mine[this.mi].u, 0); this.quick = 3; return; } const L = s.bed ? [s.bed] : s.songs; if (!L) return; this.was = L[this.i % L.length][1]; this.i = (this.i + 1) % L.length; this.load(this.file(L[this.i][0]), 0); if (!s.bed) { this.host(.4); this.quick = 3; } }
  // ---------------------------------------------------------------- voices
  /** The host of a music station says something, unless somebody in the story is talking. */
  host(wait) { const s = this.st; if (!s.say) return; let l = pick(s.say); if (/\{l\}/.test(l) && !this.was) l = s.say[0]; this.q = [[s.who, l.replace('{t}', this.face().t).replace('{l}', this.was || '')]]; this.wait = wait; }
  voice(k) { const all = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)), good = all.filter(v => /natural|google|premium|enhanced/i.test(v.name)), V = good.length ? good : all, f = V.filter(v => /female|aria|jenny|zira|michelle|ana|samantha|libby|sonia|google us/i.test(v.name)), m = V.filter(v => /\bmale|guy|david|mark|christopher|eric|roger|steffan|ryan|daniel|uk english male/i.test(v.name)), L = k === 'f' ? f : m; return L[L.length - 1] || V[k === 'f' ? 0 : V.length - 1]; }
  speak([who, text]) { try { const u = new SpeechSynthesisUtterance(text); u.voice = this.voice(who); u.volume = clamp(save.vol / 100 * (.35 + save.music / 85), 0, 1); u.rate = 1.04; u.pitch = who === 'f' ? 1.08 : .88; const end = () => { if (this.u !== u) return; this.u = null; this.talking = false; this.wait = this.q.length ? .25 : 3 + random() * 4; this.level(.4); }; u.onend = u.onerror = end; this.u = u; this.talking = true; this.till = 3 + text.length * .1; this.level(.1); speechSynthesis.speak(u); } catch (e) { this.talking = false; } }
  hush() { if (this.talking) { this.u = null; this.talking = false; try { speechSynthesis.cancel(); } catch (e) { /* no voices here */ } } }
  /** Every frame. */
  update(dt, g) {
    if (this.sh > 0 && (this.sh -= dt) <= 0) $('radio').hidden = true; if (this.quick && (this.quick -= dt) <= 0) this.quick = 0; if (!this.el || !(save.music > 0)) return; this.top = max(this.top - dt * .7, g.P ? g.P.speed * 2.237 : 0);
    if (this.talking && (this.till -= dt) < 0) { this.u = null; this.talking = false; this.level(.4); } if (save.radio === 'mine' && this.el.currentTime) this.mt = this.el.currentTime;
    if (!window.speechSynthesis || save.voices === false) return; const J = g.jobs, free = g.scr === 'drive' && !J.line && !J.film && !J.lines.length && !J.hot && !g.over && (g.mode === 'free' || save.radio === 'talk'); if (!free) { if (this.talking && (J.line || J.film || g.scr !== 'drive')) { if (J.line || J.film) { this.u = null; this.talking = false; this.level(.2); } else this.hush(); this.q = []; this.wait = 5; } return; }
    if (this.talking || (this.wait -= dt) > 0) return; if (this.q.length) { this.speak(this.q.shift()); return; } if (save.radio !== 'talk') { this.wait = 1e9; return; }
    let l = null; if (random() < .4) { const n = NEWS[random() * NEWS.length | 0], k = NEWS.indexOf(n); if (k !== this.ln) { l = n(g, this) || null; if (l) this.ln = k; } } if (!l) { if (!this.deck || !this.deck.length) this.deck = [...TALK].sort(() => random() - .5); l = this.deck.pop(); } this.q = l.map(a => [...a]);
  }
  /** The sign that says what is on. */
  show(sec = 3.4) { const f = this.face(); $('r-f').textContent = f.f || '–'; $('r-f').style.background = f.c; $('r-n').textContent = f.n; $('r-s').textContent = f.t; $('radio').hidden = false; this.sh = sec; }
  rest(on) { if (!this.el) return; if (on) { this.el.pause(); this.hush(); } else if (save.music > 0 && !['owl', 'off'].includes(save.radio) && this.el.src) this.el.play().catch(() => {}); }
  // ---------------------------------------------------------------- your own songs: they stay in this browser
  db() { return this.dbp ||= new Promise((ok, no) => { const r = indexedDB.open('torque-radio', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs', { autoIncrement: true }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
  async shelf() { try { const d = await this.db(), all = await new Promise((ok, no) => { const r = d.transaction('songs').objectStore('songs').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); for (const s of all) this.mine.push({ n: s.n, u: URL.createObjectURL(s.b) }); if (this.count) this.count(); if (save.radio === 'mine' && this.el) this.play(true); } catch (e) { /* private window: songs last until the page closes */ } }
  async add(files) {
    let n = 0; for (const b of files) { if (!/^audio\//.test(b.type) && !/\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i.test(b.name)) continue; const s = { n: b.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 60) || 'Song' }; this.mine.push({ ...s, u: URL.createObjectURL(b) }); n++; try { const d = await this.db(); await new Promise((ok, no) => { const t = d.transaction('songs', 'readwrite'); t.objectStore('songs').add({ ...s, b }); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); } catch (e) { /* no room to keep it: it still plays now */ } }
    if (n) { this.mi = this.mine.length - n; this.mt = 0; this.tune('mine'); this.show(4); } if (this.count) this.count(); return n;
  }
  async wipe() { for (const s of this.mine) URL.revokeObjectURL(s.u); this.mine = []; this.mi = 0; this.mt = 0; try { const d = await this.db(); d.transaction('songs', 'readwrite').objectStore('songs').clear(); } catch (e) { /* nothing kept */ } if (save.radio === 'mine') this.tune('owl'); if (this.count) this.count(); }
}
