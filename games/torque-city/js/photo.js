// Photo mode: the world stands still, the camera goes anywhere, and the picture can be saved.
import { $, save, store, seg } from './ui.js?v=1798495156';
import { TIMES } from './stage.js?v=1798495156';
const { sin, cos, abs, min, max, hypot, atan2, PI } = Math, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;

export class Photo {
  constructor(g) {
    this.g = g; const el = $('photo'), T = new Map(); let pinch = 0;
    const ui = (e) => e.target.closest && e.target.closest('#ph-bar');
    el.addEventListener('pointerdown', (e) => { if (ui(e)) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* pointer already gone */ } T.set(e.pointerId, [e.clientX, e.clientY]); el.classList.add('hold'); });
    el.addEventListener('pointermove', (e) => { const a = T.get(e.pointerId); if (!a) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; T.set(e.pointerId, [e.clientX, e.clientY]); if (T.size > 1) { const [p, q] = [...T.values()], d = hypot(p[0] - q[0], p[1] - q[1]); if (pinch) this.r = clamp(this.r * pinch / d, 1.2, 60); pinch = d; return; } const k = this.fov / 60; this.yaw -= dx * .0052 * k; this.pitch = clamp(this.pitch + dy * .0042 * k, -.35, 1.45); });
    const up = (e) => { T.delete(e.pointerId); pinch = 0; if (!T.size) el.classList.remove('hold'); if (!ui(e) && !g.input.touch) $('ph-go').focus({ preventScroll: true }); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.r = clamp(this.r * Math.exp(e.deltaY * .0011), 1.2, 60); }, { passive: false });
    $('ph-zoom').oninput = () => { this.fov = lerp(76, 14, $('ph-zoom').value / 100); }; $('ph-tilt').oninput = () => { this.tilt = $('ph-tilt').value / 57.3; };
    $('ph-back').onclick = () => this.close(); $('ph-go').onclick = () => this.snap();
    this.mark = seg($('ph-time'), Object.entries(TIMES).filter(([, t]) => !t.cycle).map(([k, t]) => [k, t.label]), () => this.sky, (v) => { g.sound.blip(); this.sky = v; g.st.setTime(v, g.w); g.fx.setTime(g.st.time); });
  }
  open(from) {
    const g = this.g, P = g.P, c = g.st.cam.position; this.from = from; g.paused = true; g.sound.horn(false); this.sky = ''; this.mark(); this.off = [0, 0, 0]; this.tilt = 0; $('ph-tilt').value = 0; $('ph-zoom').value = 42; this.fov = lerp(76, 14, .42); this.bk = save.car === 'bike' ? .75 : .7;
    if (g.wasIn) { g.hero.inside(false, P, 1 / 60, save.units); document.body.classList.remove('inside'); g.wasIn = false; }
    // begin where the driving camera was, unless that was inside the car
    const dx = c.x - P.x, dz = c.z - P.z, d = hypot(dx, dz); if (d > 3) { this.yaw = atan2(dx, dz); this.r = clamp(d, 4, 12); this.pitch = clamp(atan2(c.y - P.y - this.bk, d), .04, .6); } else { this.yaw = P.yaw + .7; this.r = 6.4; this.pitch = .12; }
    $('ph-tip').textContent = g.input.padOn ? 'Right stick looks around. L2 and R2 move the camera closer and further away.' : g.input.touch ? 'Drag to look around. Pinch to get closer.' : 'Drag to look around, scroll to get closer. WASD moves the camera.'; $('ph-pic').hidden = true; g.screen('photo'); g.st.post.first = true;
  }
  close() { const g = this.g; if (this.sky) { if (g.jobs.skyIs) g.jobs.sky(g.jobs.skyIs); else g.time(save.time); } g.camSnap = true; g.st.post.first = true; if (this.from === 'pause') { g.screen('pause'); return; } g.resume(); }
  tick(dt) {
    const g = this.g, P = g.P, w = g.w, c = g.st.cam, k = g.input.k, pad = g.input.padOn && g.input.g, ax = (i) => { const v = pad ? pad.axes[i] || 0 : 0; return abs(v) > .16 ? v : 0; }, bt = (i) => pad && pad.buttons[i] ? pad.buttons[i].value : 0;
    this.yaw -= ax(2) * dt * 2; this.pitch = clamp(this.pitch + ax(3) * dt * 1.4, -.35, 1.45); this.r = clamp(this.r * Math.exp((bt(6) - bt(7)) * dt * 1.4), 1.2, 60);
    const f = (k.gas ? 1 : 0) - (k.brake ? 1 : 0), s = (k.right ? 1 : 0) - (k.left ? 1 : 0), v = 4.5 * dt * (k.boost ? 3 : 1), O = this.off, fx = -sin(this.yaw), fz = -cos(this.yaw); O[0] += (fx * f - fz * s) * v; O[2] += (fz * f + fx * s) * v; const l = hypot(O[0], O[2]); if (l > 30) { O[0] *= 30 / l; O[2] *= 30 / l; }
    const tx = P.x + O[0], tz = P.z + O[2], ty = max(P.y, w.height(tx, tz) - .4) + this.bk, dir = [sin(this.yaw) * cos(this.pitch), sin(this.pitch), cos(this.yaw) * cos(this.pitch)]; let r = this.r, x, y, z; for (let i = 0; i < 16; i++) { x = tx + dir[0] * r; z = tz + dir[2] * r; y = ty + dir[1] * r; if (r < 1.3 || g.jobs.clear(tx, tz, x, z)) break; r *= .84; }
    y = max(y, max(-1.6, w.height(x, z)) + .22); c.position.set(x, y, z); c.lookAt(tx, ty, tz); c.rotateZ(this.tilt); c.fov = c.aspect < .8 ? min(90, this.fov * 1.4) : this.fov; c.near = .08; c.updateProjectionMatrix();
  }
  /** The picture has to be read in the same moment it was drawn. */
  async snap() {
    const g = this.g; if (this.busy) return; this.busy = true; g.st.draw(g.w, 1e-4, { blur: 0 }); const b = await new Promise(r => { try { $('view').toBlob(r, 'image/jpeg', .94); } catch (e) { r(null); } }); this.busy = false; g.sound.blip(2.2); setTimeout(() => g.sound.blip(1.5), 70);
    const F = $('ph-flash'); F.classList.remove('on'); void F.offsetWidth; F.classList.add('on'); if (!b) { $('ph-tip').textContent = 'This browser does not let games save pictures.'; return; }
    save.pics = (save.pics || 0) + 1; store(); if (this.url) URL.revokeObjectURL(this.url); const u = this.url = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = `torque-city-${save.pics}.jpg`; document.body.append(a); a.click(); a.remove(); const I = $('ph-pic'); I.src = u; I.hidden = false; I.classList.remove('on'); void I.offsetWidth; I.classList.add('on'); $('ph-tip').textContent = 'Saved. Look in your Downloads folder.';
  }
}
