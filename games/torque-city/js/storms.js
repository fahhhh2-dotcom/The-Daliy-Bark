// Now and then a tornado crosses the hills in free drive. It follows the clock, so friends in a room meet the same one.
import { Twister, far } from './acts.js?v=1798402255';
import { Path } from './traffic.js?v=1798402255';
import { $ } from './ui.js?v=1798402255';
import { cash, earn } from './rivals.js?v=1798402255';
const { hypot, floor, sin, cos, atan2, min, max, round, ceil, PI } = Math;
export const EVERY = 480, LAST = 165, LEAD = 45;      // seconds: from one to the next, how long it stays, how long after the start of a round it comes
const WAYS = [
  [[395, 1240], [440, 1320], [505, 1400], [545, 1500], [490, 1590], [400, 1660], [320, 1770], [250, 1850], [150, 1870], [60, 1840]],
  [[-300, 1010], [-180, 1080], [-60, 1190], [60, 1290], [190, 1330], [300, 1260], [400, 1190], [520, 1180], [620, 1260]],
  [[620, 1980], [500, 1930], [380, 1950], [260, 1900], [160, 1800], [120, 1680], [180, 1560], [270, 1450], [340, 1330]],
  [[-520, 1240], [-400, 1290], [-290, 1350], [-180, 1400], [-60, 1380], [70, 1390], [180, 1450], [300, 1510], [420, 1480]],
];
export class Storms {
  constructor(g) { this.g = g; this.seen = -1; this.no = -1; this.T = null; this.sum = 0; this.left = 0; }
  /** The storm of the moment: its number and how many seconds it has been going. */
  now() { const t = (this.at ?? Date.now()) / 1000, i = floor(t / EVERY), p = t - i * EVERY - LEAD; return p >= 0 && p < LAST ? { i, p } : null; }
  way(i) { const w = WAYS[i % WAYS.length]; return i % 8 > 3 ? [...w].reverse() : w; }
  offer(dt) {
    if (this.T) return null; const s = this.now(); if (!s || LAST - s.p < 60 || this.no === s.i) return null;
    if (this.seen !== s.i) { this.seen = s.i; this.left = 28; this.g.sound.alarm(); this.g.dash.points('Tornado warning', 'It is coming over the hills', 3.4); }
    if ((this.left -= dt) < 0) { this.no = s.i; return null; }
    return { id: 'storm' + s.i, title: 'Tornado in the hills!', sub: 'Get close and film it. The closer you are, the more it pays.', label: 'Go there', go: () => this.go() };
  }
  flash() { const F = $('flash'); F.classList.remove('on'); void F.offsetWidth; F.classList.add('on'); this.g.sound.thunder(.9); }
  go() {
    const g = this.g, J = g.jobs, P = g.P, s = this.now(); if (!s) { g.dash.points('The storm is gone', '', 2); return; } this.no = s.i; this.sum = 0; this.out = 0; g.mark = null;
    const W = this.way(s.i), L = new Path(W), v = L.L / LAST, d = min(L.L - 4, v * s.p), q = L.at(d); J.sky('storm'); const T = this.T = J.join(new Twister(J, W, v)); T.x = q[0]; T.z = q[1]; T.i = max(1, L.s.findIndex(a => a > d)); T.y = g.w.height(T.x, T.z); T.fade = .55; this.flash();
    if (hypot(T.x - P.x, T.z - P.z) > 380) {      // a road near its path, looking at it
      let b = null, bs = 1e9; for (let k = 0; k < 24; k++) { const a = q[2] + (k % 2 ? 1 : -1) * k / 24 * PI, r = 150 + (k % 3) * 45, x = T.x + sin(a) * r, z = T.z + cos(a) * r; if (z < 900) continue; const n = g.roads.nearest(x, z, atan2(T.x - x, T.z - z)), e = hypot(n.x - T.x, n.z - T.z), c = Math.abs(e - 185) + k * 2; if (e > 125 && c < bs) { bs = c; b = n; } }
      if (b) { P.reset(b.x, b.z, b.yaw); g.tr.clear(); g.tr.fresh = true; g.camSnap = true; g.st.post.first = true; }
    }
    g.dash.points('Get close and film it', 'Not too close', 3);
  }
  /** Every frame in free drive. */
  tick(dt) {
    const g = this.g, J = g.jobs, T = this.T; if (!T) return; if (!J.cast.includes(T)) { this.T = null; return; }
    if (this.out > 0) { if ((this.out -= dt) <= 0) { this.flash(); J.cast.splice(J.cast.indexOf(T), 1); T.gone(); J.sky(null); this.T = null; } return; }
    if (T.d === undefined) return; const s = this.now(), d = T.d, rate = T.fade < .5 ? 0 : d < 55 ? 34 : d < 95 ? 20 : d < 175 ? 9 : 0; this.sum += rate * dt;
    if (!s || s.i !== this.no || d > 1100) return this.done(); g.dash.top([['Storm', ceil(LAST - s.p) + ' s'], ['Distance', far(d)], ['You earn', cash(round(this.sum))]]); if (d < 40) g.dash.msg('Too close!', .3); else if (d > 280) g.dash.msg('Get closer', .3);
  }
  done() { const g = this.g, n = round(this.sum / 10) * 10; this.T.mode = 'leave'; this.out = 5; if (n > 0) { earn(n); g.jobs.xp(min(200, round(n / 8))); g.sound.win(); g.dash.points('+' + cash(n), 'Your pictures of the storm', 3.6); } }
}
