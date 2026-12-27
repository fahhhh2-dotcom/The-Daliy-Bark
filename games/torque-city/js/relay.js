// A way round strict networks: when two browsers cannot reach each other directly, their cars travel through public message
// servers instead (MQTT over a web socket). Everything is encrypted with the room code, so only people in the room can read it.
const HOSTS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const E = new TextEncoder(), D = new TextDecoder(), str = (s) => { const b = E.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const packet = (kind, head, body = new Uint8Array(0)) => { const len = []; let n = head.length + body.length; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n); const o = new Uint8Array(1 + len.length + head.length + body.length); o[0] = kind; o.set(len, 1); o.set(head, 1 + len.length); o.set(body, 1 + len.length + head.length); return o; };

/** One server: connects, listens to the room and comes back by itself after a drop. */
class Line {
  constructor(url, room, me, got) { Object.assign(this, { url, room, me, got, up: false, over: false, wait: 1500, heard: new Map() }); this.open(); }
  open() {
    if (this.over) return; let ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this.again(); } ws.binaryType = 'arraybuffer'; let buf = new Uint8Array(0);
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 45, ...str('tq' + this.me.replace(/[^a-z0-9]/gi, '').slice(0, 12) + Math.random().toString(36).slice(2, 8))]));
    ws.onmessage = (e) => { const a = new Uint8Array(e.data), b = new Uint8Array(buf.length + a.length); b.set(buf); b.set(a, buf.length); buf = b; for (;;) { if (buf.length < 2) return; let n = 0, m = 1, i = 1, c; do { if (i >= buf.length) return; c = buf[i++]; n += (c & 127) * m; m *= 128; } while (c & 128); if (buf.length < i + n) return; this.take(buf[0], buf.subarray(i, i + n)); buf = buf.slice(i + n); } };
    ws.onclose = () => { this.up = false; clearInterval(this.ping); this.again(); }; ws.onerror = () => { /* followed by close */ };
  }
  again() { if (this.over) return; setTimeout(() => this.open(), this.wait); this.wait = Math.min(20000, this.wait * 1.7); }
  take(h, b) {
    const k = h >> 4; if (k === 2 && b[1] === 0) this.ws.send(packet(0x82, [0, 1, ...str(this.room + '/+'), 0])); else if (k === 9) { this.up = true; this.wait = 1500; clearInterval(this.ping); this.ping = setInterval(() => this.put(new Uint8Array([0xC0, 0])), 20000); }
    else if (k === 3) { const n = b[0] << 8 | b[1], id = D.decode(b.subarray(2, 2 + n)).slice(this.room.length + 1); if (id && id !== this.me) { this.heard.set(id, Date.now()); this.got(id, b.slice(2 + n + (h & 6 ? 2 : 0))); } }
  }
  put(p) { if (this.ws && this.ws.readyState === 1 && this.ws.bufferedAmount < 60000) this.ws.send(p); }
  say(data) { if (this.up) this.put(packet(0x30, str(this.room + '/' + this.me), data)); }
  close() { this.over = true; this.up = false; clearInterval(this.ping); try { this.ws.close(); } catch (e) { /* was not open */ } }
}

/** heard(id, text) is called for everything the others in the room say. */
export async function relay(code, me, heard, hosts = window.torqueRelay || HOSTS) {
  const S = window.crypto && crypto.subtle; if (!S || !hosts.length) return null; const raw = new Uint8Array(await S.digest('SHA-256', E.encode('torque-city-v1/' + code))), key = await S.importKey('raw', raw.slice(0, 16), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const room = 'tqc1/' + Array.from(raw.slice(16, 28), (b) => b.toString(16).padStart(2, '0')).join(''), got = async (id, b) => { if (b.length < 29 || b.length > 7000 || id.length > 60) return; try { heard(id, D.decode(await S.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, key, b.subarray(12)))); } catch (e) { /* not from this room */ } };
  const L = hosts.map((h) => new Line(h, room, me, got));
  return { get up() { return L.some(l => l.up); }, close() { L.forEach(l => l.close()); },
    /** Say something to the room. ids: who has to hear it, so that one server is enough once everybody is on it. */
    async send(text, ids = []) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, key, E.encode(text))), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); const t = Date.now(), one = ids.length && L.find(l => l.up && ids.every(i => t - (l.heard.get(i) || 0) < 4000)); for (const l of one ? [one] : L) l.say(o); } };
}
