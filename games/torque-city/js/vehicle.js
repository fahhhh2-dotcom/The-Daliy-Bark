// Driving model: a two-axle tyre model with arcade help, plus collisions. Units are metres, seconds, radians.
// yaw 0 faces +z, positive yaw turns left (+x).
const { sin, cos, abs, min, max, atan2, hypot, sign, PI, tan, atan, exp } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G = 9.81, C = 1.45, Bk = 1 / tan(PI / (2 * C));
const tyre = (a, peak) => sin(C * atan(Bk * a / peak));      // 1 at the peak slip angle, falling away after it
const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };

export class Vehicle {
  constructor(spec, info) {
    this.setSpec(spec, info); this.x = 0; this.y = 0; this.z = 0; this.yaw = 0; this.reset(0, 0, 0);
  }
  setSpec(spec, info) { this.s = spec; this.I = info; this.hw = (info.max[1] - info.min[1]) / 2 * .93; this.hl = (info.max[0] - info.min[0]) / 2; this.oz = (info.max[0] + info.min[0]) / 2; this.wb = info.xf - info.xr; this.hk = spec.bike ? 1.5 : this.hl; this.gears = spec.engine.cyl === 6 ? [.20, .36, .55, .78, 1.04] : [.17, .30, .45, .62, .81, 1.04]; }
  reset(x, z, yaw, y = 0) { Object.assign(this, { x, z, y, yaw, vx: 0, vz: 0, vy: 0, r: 0, steer: 0, thr: 0, brk: 0, hand: 0, gear: 1, rpm: this.s.engine.idle, shiftT: 0, air: 0, airT: 0, pitch: 0, roll: 0, vp: 0, vr: 0, heave: 0, vh: 0, gp: 0, gr: 0, spin: [0, 0, 0, 0], drop: [0, 0, 0, 0], beta: 0, slipR: 0, slipF: 0, ax: 0, ay: 0, boost: false, wheelspin: 0, vf: 0, vl: 0, hit: 0, surf: 0, slide: 0, steerIn: 0, vyKeep: 0, land: 0, whe: 0, vw: 0 }); }
  get speed() { return hypot(this.vx, this.vz); }

  /** inp: { steer -1..1 (left positive), gas 0..1, brake 0..1, hand bool, boost bool, power multiplier, help 0..1, quick steering speed }
   *  help is the driving aid: calmer steering at speed, no slides unless the handbrake asks for one, and the car sheds speed by itself in a tight bend. */
  step(dt, inp, world, env) {
    const s = this.s, aid = this.help = inp.help || 0; let sy = sin(this.yaw), cy = cos(this.yaw); const v = hypot(this.vx, this.vz);
    let vf = this.vx * sy + this.vz * cy, vl = this.vx * cy - this.vz * sy;
    // ---- ground under the car
    const hf = this.I.xf, hr = this.I.xr, hx = this.I.track_f * .9;
    const h0 = world.height(this.x + sy * hf + cy * hx, this.z + cy * hf - sy * hx), h1 = world.height(this.x + sy * hf - cy * hx, this.z + cy * hf + sy * hx), h2 = world.height(this.x + sy * hr + cy * hx, this.z + cy * hr - sy * hx), h3 = world.height(this.x + sy * hr - cy * hx, this.z + cy * hr + sy * hx);
    const gy = (h0 + h1 + h2 + h3) / 4, gpT = -atan2((h0 + h1 - h2 - h3) / 2, hf - hr), grT = atan2((h0 + h2 - h1 - h3) / 2, 2 * hx);
    this.surf = world.surface(this.x, this.z);
    const grounded = this.y <= gy + .04;
    if (grounded) {
      const rise = (gy - this.y) / dt; if (this.air && this.vy < -3) { this.vh = this.vy * .5; this.land = min(1, -this.vy / 12); }
      this.vy = clamp(max(rise, this.air ? 0 : -1), -1, 14); if (gy - this.y > .012 && rise > 14) this.vy = 14; this.y = max(gy, this.y - max(1, 1.6 + v * sin(max(0, vf < 0 ? -this.gp : this.gp)) * 1.25) * dt); if (this.y < gy) this.y = gy;      // stays on the road downhill, still flies off sharp crests
      this.air = 0; this.airT = 0;
      const k = 1 - exp(-dt * 16); this.gp += (gpT - this.gp) * k; this.gr += (grT - this.gr) * k; this.vyKeep = lerp(this.vyKeep || 0, v * -sin(gpT) * sign(vf || 1), k);
    } else { if (!this.air) { this.vy = max(this.vy > 0 ? min(this.vy, this.vyKeep || 0) : 0, this.vyKeep || 0); } this.air = 1; this.airT += dt; this.vy -= G * 1.45 * dt; this.y += this.vy * dt; if (this.y < gy) this.y = gy; this.gp += (clamp(-atan2(this.vy, max(v, 8)) * .8, -.5, .5) - this.gp) * min(1, dt * 1.6); this.gr *= 1 - dt; }
    // ---- grip
    const off = this.surf === 2 ? (s.offroad ? .92 : .66) : 1, wet = env.wet ? 1 - .11 * env.wet * (s.offroad ? .6 : 1) : 1; const mu = s.grip * off * wet * (1 + min(.28, v * v * 5e-5)) * (1 + .28 * aid * (1 - .75 * (this.slide || 0)));
    // ---- driver inputs
    const turnIn = abs(inp.steer) > abs(this.steerIn || 0) && inp.steer * (this.steerIn || 0) >= 0, ks = inp.analog ? 14 : (turnIn ? lerp(5.2, lerp(7.0, 3.6, clamp(v / 46, 0, 1)), aid) : lerp(8.5, 11, aid)) * (inp.quick || 1); this.steerIn = (this.steerIn || 0) + clamp(inp.steer - (this.steerIn || 0), -ks * dt, ks * dt);
    this.thr += (inp.gas - this.thr) * min(1, dt * 9); this.brk += (inp.brake - this.brk) * min(1, dt * 14); this.hand += ((inp.hand ? 1 : 0) - this.hand) * min(1, dt * 12);
    const beta = v > 2 ? atan2(vl, abs(vf)) : 0; this.beta = beta;
    const dmax = lerp(.60, .115, Math.pow(clamp(v / 62, 0, 1), .55)); let del = this.steerIn * dmax;
    const drifting = v > 6 && abs(beta) > .07; if (drifting && !this.air) del += clamp(beta * lerp(.72, .95, this.slide || 0), -.6, .6); // the front wheels follow the slide
    const aFree = v > 3 ? atan2(vl + this.r * hf, abs(vf)) : 0; const most = lerp(.20, .142, aid * (1 - min(1, this.hand * 2))); if (v > 5) del = clamp(del, aFree - most, aFree + most); this.steer += (del - this.steer) * min(1, dt * 22);
    // ---- tyres
    let af = 0, ar = 0, axl = 0; const rev = vf < -.5; let driveIn = inp.gas, brakeIn = inp.brake;
    if (vf < 1.2 && inp.brake > .05 && inp.gas < .05) { driveIn = 0; brakeIn = 0; axl -= vf > -13 ? 6.2 * inp.brake : 0; } else if (rev && inp.gas > .05) { brakeIn = inp.gas; driveIn = 0; }
    if (!this.air) {
      const den = max(abs(vf), 2.2), sf = atan2(vl + this.r * hf, den) - this.steer * (rev ? -1 : 1), sr = atan2(vl + this.r * hr, den); this.slipF = sf; this.slipR = sr;
      const P = s.power * (inp.power || 1), top = s.top * (inp.power ? inp.power ** .4 : 1) * (this.boost ? 1.16 : 1) * (this.surf === 2 && !s.offroad ? .55 : 1);
      let drive = 0; if (driveIn > 0 && this.shiftT <= 0) { const lim = mu * G * .74, pw = P * 9.6 / max(v * .62 + 5.2, 7); drive = min(lim, pw) * driveIn * sm(top * 1.02, top * .82, v); this.wheelspin = clamp((pw * driveIn - lim * .9) / lim, 0, 1.4) * sm(16, 2, v) + (abs(sr) > .22 && driveIn > .5 ? .5 : 0); if (s.bike) this.wheelspin *= .12; } else this.wheelspin *= .9;
      const bend = aid * abs(this.steerIn) * sm(13, 32, v) * (1 - min(1, this.hand * 2)); drive *= 1 - .9 * bend; axl -= 8.5 * bend * sign(vf); if (this.boost) drive += 9.5 * sm(top * 1.03, top * .85, v) * (1 - .6 * bend);
      const brake = brakeIn * s.brake * off * wet * sign(vf) * min(1, abs(vf)), hb = this.hand * 5.2 * sign(vf) * min(1, abs(vf) / 2);
      axl += drive - brake - hb - vf * abs(vf) * .00036 * (s.top < 70 ? 1.6 : 1) - vf * (driveIn < .05 && brakeIn < .05 ? .16 : .035) - (this.surf === 2 && !s.offroad ? vf * .22 : 0);
      const load = clamp(this.ax * .014, -.16, .16), use = clamp(abs(drive - brake) / (mu * G), 0, .96), circ = Math.sqrt(1 - use * use * lerp(.62, .22, aid));
      this.slide = clamp((this.slide || 0) + (this.hand > .5 && v > 7 ? dt * 5 : (abs(beta) > lerp(.16, .30, aid) && driveIn > .35 && abs(this.steerIn) > .12 && v > 8 && v < 40 ? dt * 1.2 : -dt * (driveIn > .35 && abs(this.steerIn) > .12 ? lerp(.9, .42, aid) : 2.6))), 0, 1);
      const rearGrip = (1.06 + load - .03 * s.drift) * lerp(1, .42 / s.drift ** .3, this.hand) * lerp(circ, 1, this.slide * .5) * lerp(1, clamp(.80 - .13 * s.drift, .56, .75), this.slide * sm(.62, .42, abs(beta)));
      af = -mu * G * .5 * (1 - load) * tyre(sf, .135) * lerp(1, .9, use); ar = -mu * G * .5 * rearGrip * tyre(sr, .15);
      const low = sm(5.5, 1.2, v); // walking pace: just follow the wheels
      const k2 = (this.hk * .60) ** 2 * (s.mass > 2200 ? 1.25 : 1); let rd = (af * cos(this.steer) * hf - ar * -hr) / k2; rd -= this.r * (1.15 + v * .012 + (drifting ? .9 - .55 * this.slide : 0)); if (this.slide > .1) rd += (this.steerIn * (1.15 + .35 * s.drift) - this.r) * this.slide * 2.0; if (aid && v > 6 && this.hand < .1) rd += (beta * 5.5 - (abs(this.steerIn) < .1 ? this.r * 2.2 : 0)) * aid * (1 - min(1, this.slide * 1.8));
      this.r += rd * dt; const rk = vf * tan(this.steer) / this.wb; this.r = lerp(this.r, rk, low * min(1, dt * 30)); if (low > 0) { const cut = vl * low * min(1, dt * 18); this.vx -= cut * cy; this.vz += cut * sy; af *= 1 - low; ar *= 1 - low; }
      this.r = clamp(this.r, -3.4, 3.4);
    } else { this.r *= 1 - dt * .5; this.wheelspin = 0; }
    if (!this.air && abs(this.gp) > .012) axl += 9.81 * sin(this.gp) * .85;      // gravity along the slope
    const al = af * cos(this.steer) + ar, afx = axl - af * sin(this.steer) * .6;
    this.vx += (afx * sy + al * cy) * dt; this.vz += (afx * cy - al * sy) * dt; this.ax += (afx - this.ax) * min(1, dt * 8); this.ay += (al - this.ay) * min(1, dt * 9);
    if (v < .25 && inp.gas < .05 && inp.brake < .05) { this.vx *= .8; this.vz *= .8; this.r *= .8; }
    this.x += this.vx * dt; this.z += this.vz * dt; this.yaw = wrap(this.yaw + this.r * dt);
    // ---- body motion on its springs
    const pT = clamp(-this.ax * .0052, -.06, .05) * (s.mass > 2200 ? 1.5 : 1), rT = clamp(this.ay * .0052, -.075, .075) * (s.mass > 2200 ? 1.6 : 1); this.vp += ((pT - this.pitch) * 120 - this.vp * 13) * dt; this.pitch += this.vp * dt; 
    if (s.bike) {      // a motorcycle leans into the bend, and its front wheel comes up when it pulls hard
      const lean = this.air ? this.roll : -clamp(atan(v * this.r / 9.81), -.92, .92) * sm(1.5, 6, v), up = this.air ? this.whe : clamp((this.ax - 8.4) * .050, 0, .36) * (1 - .6 * abs(this.steerIn)); this.vr += ((lean - this.roll) * 80 - this.vr * 16) * dt; this.roll += this.vr * dt; this.vw += ((up - this.whe) * 34 - this.vw * 9) * dt; this.whe += this.vw * dt; if (this.whe < 0) { this.whe = 0; this.vw = 0; }
    } else { this.vr += ((rT - this.roll) * 110 - this.vr * 12) * dt; this.roll += this.vr * dt; }
    const rough = this.surf === 2 ? .5 : .12; this.vh += ((-.0 - this.heave) * 170 - this.vh * 14 + (Math.random() - .5) * min(v, 30) * rough) * dt; this.heave = clamp(this.heave + this.vh * dt, -.09, .08);
    // ---- wheels, gears, revs
    const w = vf / this.I.rw; for (let i = 0; i < 4; i++) { const rear = i > 1; let q = w; if (rear) q = this.hand > .5 ? w * .1 : w + this.wheelspin * 30; if (!rear && this.brk > .9 && v > 4) q *= .85; this.spin[i] = (this.spin[i] + q * dt) % (2 * PI); this.drop[i] = this.air ? min(.07, this.drop[i] + dt * .8) : this.drop[i] * (1 - min(1, dt * 14)); }
    const E = s.engine, av = abs(vf) + this.wheelspin * 9, top = s.top; let g = this.gear; if (this.shiftT > 0) this.shiftT -= dt; if (rev) g = 0; else { if (g < 1) g = 1; const r = abs(vf) / (this.gears[g - 1] * top); if (r > .97 && g < this.gears.length && this.shiftT <= 0 && !this.air) { g++; this.shiftT = .13; this.shifted = 1; } else if (g > 1 && abs(vf) < this.gears[g - 2] * top * .72) { g--; this.shifted = -1; } } this.gear = g;
    const rr = g === 0 ? abs(vf) / 14 : av / (this.gears[g - 1] * top); let rt = E.idle + (E.red - E.idle) * clamp(rr, 0, 1.03); if (v < 3 && inp.gas > .1) rt = max(rt, E.idle + (E.red - E.idle) * .45 * inp.gas); if (this.air && inp.gas > .1) rt = E.red * .98; this.rpm += (rt - this.rpm) * min(1, dt * (this.shiftT > 0 ? 9 : 13));
    this.vf = vf; this.vl = vl; this.hit *= 1 - min(1, dt * 5);
  }

  // ---------------------------------------------------------------- collisions
  /** Push out of the solid and lose speed along its normal. rx, rz: contact from the centre. */
  bounce(nx, nz, pen, rx, rz, rest, fric, im = 0, ox = 0, oz = 0) {
    this.x += nx * pen; this.z += nz * pen; const k2 = (this.hk * .62) ** 2, px = this.vx + this.r * rz - ox, pz = this.vz - this.r * rx - oz, vn = px * nx + pz * nz; if (vn >= 0) return 0;
    const c = rz * nx - rx * nz, j = -(1 + rest) * vn / (1 + c * c / k2 + im), tx = -nz, tz = nx, vt = px * tx + pz * tz, jt = clamp(-vt * .5, -fric * j, fric * j), ct = rz * tx - rx * tz;
    this.vx += nx * j + tx * jt; this.vz += nz * j + tz * jt; this.r = clamp(this.r + (c * j + ct * jt) / k2 * .55, -3.2, 3.2); return j;
  }
  corners() { const s = sin(this.yaw), c = cos(this.yaw), cx = this.x + s * this.oz, cz = this.z + c * this.oz, a = this.hw, b = this.hl; this.ccx = cx; this.ccz = cz; return [[c * a + s * b, -s * a + c * b], [-c * a + s * b, s * a + c * b], [c * a - s * b, -s * a - c * b], [-c * a - s * b, s * a - c * b], [s * b, c * b], [-s * b, -c * b], [c * a, -s * a], [-c * a, s * a]]; }
  collideWorld(world, ev) {
    const R = this.hl + .6; let best = 0;
    world.near(this.x, this.z, R, (o) => {
      if (o.box) {
        if (this.x < o.x0 - R || this.x > o.x1 + R || this.z < o.z0 - R || this.z > o.z1 + R || this.y > o.h || (o.y0 !== undefined && this.y < o.y0 - 5)) return;
        const P = this.corners(); let pen = 0, n = null, rx = 0, rz = 0;
        for (const [qx, qz] of P) { const x = this.ccx + qx, z = this.ccz + qz; if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) { const d = [x - o.x0, o.x1 - x, z - o.z0, o.z1 - z]; let i = 0; for (let k = 1; k < 4; k++) if (d[k] < d[i]) i = k; if (d[i] > pen) { pen = d[i]; n = [[-1, 0], [1, 0], [0, -1], [0, 1]][i]; rx = x - this.x; rz = z - this.z; } } }
        if (!n) { const s = sin(this.yaw), c = cos(this.yaw); for (const [wx, wz] of [[o.x0, o.z0], [o.x1, o.z0], [o.x0, o.z1], [o.x1, o.z1]]) { const dx = wx - this.ccx, dz = wz - this.ccz, a = dx * c - dz * s, b = dx * s + dz * c; if (abs(a) < this.hw && abs(b) < this.hl) { const da = this.hw - abs(a), db = this.hl - abs(b); if (da < db) { pen = da; n = [-sign(a) * c, sign(a) * s]; } else { pen = db; n = [-sign(b) * s, -sign(b) * c]; } rx = wx - this.x; rz = wz - this.z; break; } } }
        if (n) { const aid = this.help || 0, j = this.bounce(n[0], n[1], pen, rx, rz, lerp(.22, .10, aid), lerp(.22, .06, aid)); if (aid && j > .15) { const hx = sin(this.yaw), hz = cos(this.yaw), al = -hx * n[1] + hz * n[0], k = al < 0 ? -1 : 1, d = wrap(atan2(-n[1] * k, n[0] * k) - this.yaw); if (abs(d) < 1.0 && hx * n[0] + hz * n[1] < 0) { this.yaw = wrap(this.yaw + d * .34 * aid); this.r *= 1 - .6 * aid; } } if (j > best) { best = j; ev && ev.wall(this, j, this.x + rx, this.z + rz, n[0], n[1]); } }
      } else {
        if (o.down) return; const s = sin(this.yaw), c = cos(this.yaw), dx = o.x - (this.x + s * this.oz), dz = o.z - (this.z + c * this.oz), a = dx * c - dz * s, b = dx * s + dz * c, qa = clamp(a, -this.hw, this.hw), qb = clamp(b, -this.hl, this.hl); let ex = a - qa, ez = b - qb, d = hypot(ex, ez); if (d > o.r || this.y - (o.y || 0) > 1.5) return;
        const v = this.speed; if (o.m && v > o.v) { ev && ev.smash(this, o, v); const f = clamp(o.m / this.s.mass * 1.1, 0, .30); this.vx *= 1 - f; this.vz *= 1 - f; this.r += (a > 0 ? -1 : 1) * f * .8; best = max(best, f * v * .6); return; }
        let nx, nz, pen; if (d > 1e-4) { ex /= d; ez /= d; pen = o.r - d; nx = -(ex * c + ez * s); nz = -(-ex * s + ez * c); } else { const da = this.hw - abs(a), db = this.hl - abs(b); if (da < db) { pen = da + o.r; nx = -sign(a) * c; nz = sign(a) * s; } else { pen = db + o.r; nx = -sign(b) * s; nz = -sign(b) * c; } }
        const rx = s * (qb + this.oz) + c * qa, rz = c * (qb + this.oz) - s * qa, j = this.bounce(nx, nz, pen, rx, rz, .25, .15); if (j > best) { best = j; ev && ev.wall(this, j, this.x + rx, this.z + rz, nx, nz); }
      }
    });
    if (best > .5) this.hit = max(this.hit, min(1, best / 14)); return best;
  }
}

/** Two cars touching. B may be a light traffic car that only has x, z, yaw, vx, vz, r, hw, hl, mass. */
export function carVsCar(A, B, ev) {
  const dx = B.x - A.x, dz = B.z - A.z, R = A.hl + B.hl + .5; if (dx * dx + dz * dz > R * R || abs(A.y - (B.y || 0)) > 1.4) return 0;
  const axes = [[cos(A.yaw), -sin(A.yaw), A.hw], [sin(A.yaw), cos(A.yaw), A.hl], [cos(B.yaw), -sin(B.yaw), B.hw], [sin(B.yaw), cos(B.yaw), B.hl]], ex = (V, x, z) => abs(cos(V.yaw) * x - sin(V.yaw) * z) * V.hw + abs(sin(V.yaw) * x + cos(V.yaw) * z) * V.hl;
  const ax = A.x + sin(A.yaw) * (A.oz || 0), az = A.z + cos(A.yaw) * (A.oz || 0), bx = B.x + sin(B.yaw) * (B.oz || 0), bz = B.z + cos(B.yaw) * (B.oz || 0); let pen = 1e9, n = null;
  for (const [x, z] of axes) { const d = (bx - ax) * x + (bz - az) * z, o = ex(A, x, z) + ex(B, x, z) - abs(d); if (o <= 0) return 0; if (o < pen) { pen = o; n = d > 0 ? [-x, -z] : [x, z]; } }
  // contact: deepest corner of either car along the normal
  const deep = (V, cx, cz, s) => { let b = -1e9, p = null; const S = sin(V.yaw), Cc = cos(V.yaw); for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = cx + Cc * V.hw * i + S * V.hl * j, z = cz - S * V.hw * i + Cc * V.hl * j, d = (x * n[0] + z * n[1]) * s; if (d > b + .05) { b = d; p = [x, z]; } else if (d > b - .05 && p) p = [(p[0] + x) / 2, (p[1] + z) / 2]; } return p; };
  const pa = deep(A, ax, az, -1), pb = deep(B, bx, bz, 1), cx = (pa[0] + pb[0]) / 2, cz = (pa[1] + pb[1]) / 2;
  const ma = A.s ? A.s.mass : A.mass, mb = B.s ? B.s.mass : B.mass, t = mb / (ma + mb), ka = ((A.hk || A.hl) * .62) ** 2, kb = ((B.hk || B.hl) * .62) ** 2; A.x += n[0] * pen * t; A.z += n[1] * pen * t; B.x -= n[0] * pen * (1 - t); B.z -= n[1] * pen * (1 - t);
  const rax = cx - A.x, raz = cz - A.z, rbx = cx - B.x, rbz = cz - B.z, vx = A.vx + A.r * raz - B.vx - B.r * rbz, vz = A.vz - A.r * rax - B.vz + B.r * rbx, vn = vx * n[0] + vz * n[1]; if (vn >= 0) return 0;
  const ca = raz * n[0] - rax * n[1], cb = rbz * n[0] - rbx * n[1], j = -1.28 * vn / (1 / ma + 1 / mb + ca * ca / (ka * ma) + cb * cb / (kb * mb)); const tx = -n[1], tz = n[0], vt = vx * tx + vz * tz, jt = clamp(-vt * .3 / (1 / ma + 1 / mb), -.25 * j, .25 * j);
  A.vx += (n[0] * j + tx * jt) / ma; A.vz += (n[1] * j + tz * jt) / ma; A.r = clamp(A.r + ca * j / (ka * ma) * .7, -3.2, 3.2); B.vx -= (n[0] * j + tx * jt) / mb; B.vz -= (n[1] * j + tz * jt) / mb; B.r = clamp(B.r - cb * j / (kb * mb) * .7, -4, 4);
  const imp = j / ma; if (A.hit !== undefined) A.hit = max(A.hit, min(1, imp / 10)); if (B.hit !== undefined) B.hit = max(B.hit, min(1, j / mb / 10)); ev && ev.crash(A, B, j / min(ma, mb), cx, cz, n[0], n[1]); return imp;
}
export { clamp, lerp, sm, wrap };
