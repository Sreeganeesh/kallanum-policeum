// Haunted Tharavadu: a co-operative escape. Runs on the server (and in the browser for practice).
// Players report where they walk; everything that matters (the Yakshi, lamps, rescues, the key) is decided here.

export const W = 33, H = 26;
export const RUN = 3.6, WALK = 1.7, GHOST = 5;
export const UP = 0, DOWN = 1, GHOSTED = 2, ESCAPED = 3;
export const REACH = 1.3, NAIL_RANGE = 5, R = 0.28;

// ---------- the house: a nalukettu, four wings around an open courtyard ----------
const SOLID = new Uint8Array(W * H).fill(1);
const carve = (x0, y0, x1, y1, v = 0) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) SOLID[y * W + x] = v; };
export const ROOMS = [
  [1, 1, 8, 5], [10, 1, 15, 5], [17, 1, 22, 5], [24, 1, 31, 6], [1, 7, 8, 11], [1, 13, 8, 17],
  [24, 8, 31, 12], [24, 14, 31, 17], [1, 19, 8, 23], [24, 19, 31, 23], [10, 19, 22, 23], [10, 7, 22, 17],
];
const DOORS = [
  [9, 3, 9, 4], [4, 6, 5, 6], [16, 3, 16, 4], [12, 6, 13, 6], [19, 6, 20, 6], [23, 3, 23, 4], [27, 7, 28, 7],
  [9, 9, 9, 10], [4, 12, 5, 12], [9, 14, 9, 15], [4, 18, 5, 18], [23, 10, 23, 11], [27, 13, 28, 13], [23, 15, 23, 16],
  [27, 18, 28, 18], [9, 21, 9, 22], [13, 18, 14, 18], [18, 18, 19, 18], [23, 21, 23, 22],
];
for (const r of [...ROOMS, ...DOORS]) carve(...r);
export const PILLARS = [[12, 9], [20, 9], [12, 15], [20, 15], [12, 12], [20, 12], [12, 21], [20, 21]];
export const PROPS = [ // kind, x, y, width, depth
  ['tulsi', 16, 12, 1, 1], ['bed', 1, 1, 2, 3], ['bed', 1, 7, 2, 1], ['chest', 10, 1, 2, 1], ['hearth', 29, 1, 3, 1],
  ['chest', 1, 16, 1, 2], ['table', 27, 10, 2, 1], ['chest', 31, 14, 1, 2], ['bed', 30, 22, 2, 2], ['chest', 1, 23, 3, 1], ['table', 3, 21, 1, 1],
];
for (const [x, y] of PILLARS) carve(x, y, x, y, 1);
for (const [, x, y, w, d] of PROPS) carve(x, y, x + w - 1, y + d - 1, 1);
export const GATE = { x: 16.5, y: 23.6, x0: 15, x1: 17, row: 24 };
export const KEY_SPOT = [20, 2.5];
const LAMPS = [[6.5, 2.5], [13.5, 2.5], [26.5, 4.5], [3.5, 9.5], [6.5, 15.5], [29.5, 9.5], [26.5, 15.5], [6.5, 20.5], [26.5, 20.5]];
const NAILS = [[4.5, 4.5], [11.5, 4.5], [30.5, 4.5], [7.5, 8.5], [3.5, 14.5], [25.5, 11.5], [29.5, 16.5], [2.5, 20.5], [28.5, 21.5], [11.5, 16.5], [21.5, 8.5], [18.5, 4.5]];

export const isSolid = (i, j, open = false) => {
  if (open && i >= GATE.x0 && i <= GATE.x1 && j >= GATE.row) return j >= H;
  return i < 0 || j < 0 || i >= W || j >= H || SOLID[j * W + i] === 1;
};
export const blocked = (x, y, open) =>
  isSolid(Math.floor(x - R), Math.floor(y - R), open) || isSolid(Math.floor(x + R), Math.floor(y - R), open) ||
  isSolid(Math.floor(x - R), Math.floor(y + R), open) || isSolid(Math.floor(x + R), Math.floor(y + R), open);
export function slide(e, dx, dy, open) {
  if (!blocked(e.x + dx, e.y, open)) e.x += dx;
  if (!blocked(e.x, e.y + dy, open)) e.y += dy;
}
export function sees(ax, ay, bx, by) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.2);
  for (let k = 1; k < n; k++) if (isSolid(Math.floor(ax + ((bx - ax) * k) / n), Math.floor(ay + ((by - ay) * k) / n), true)) return false;
  return true;
}
function clearWalk(e, tx, ty, open) {
  const n = Math.ceil(Math.hypot(tx - e.x, ty - e.y) / 0.25);
  for (let k = 1; k <= n; k++) if (blocked(e.x + ((tx - e.x) * k) / n, e.y + ((ty - e.y) * k) / n, open)) return false;
  return true;
}
// Steps from every tile to a target tile.
export function field(tx, ty, open) {
  const d = new Int16Array(W * H).fill(-1), q = [Math.floor(ty) * W + Math.floor(tx)];
  d[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h], x = c % W, y = (c - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (y + dy) * W + x + dx;
      if (!isSolid(x + dx, y + dy, open) && d[n] < 0) { d[n] = d[c] + 1; q.push(n); }
    }
  }
  return d;
}

export const LEVELS = { easy: 0.86, normal: 1, scary: 1.1 };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const mix = (a) => a.map((v) => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const LAMP_SECONDS = 6, REVIVE_SECONDS = 4, GATE_SECONDS = 6, BLEED = 50, ESCAPE = 60, LIMIT = 600;

export class Haunt {
  // isBot(id) says whether the computer should play that seat right now.
  constructor({ ids, level = 'normal', ears = true, emit, isBot }) {
    Object.assign(this, { emit, isBot, ears, power: LEVELS[level] ?? 1 });
    this.time = 0; this.stage = 0; this.gate = 0; this.left = ESCAPE; this.over = false; this.acc = 0;
    this.players = new Map();
    for (const id of ids) this.add(id);
    this.lamps = mix(LAMPS).slice(0, Math.min(9, 4 + Math.floor(ids.length / 2))).map(([x, y]) => ({ x, y, p: 0 }));
    this.nails = mix(NAILS).slice(0, 4 + Math.floor(ids.length / 4)).map(([x, y]) => ({ x, y }));
    this.respawns = [];
    this.key = null; // {x,y} on the floor, or {by:id} when carried
    this.yakshis = Array.from({ length: ids.length >= 9 ? 2 : 1 }, (_, i) => ({
      x: i ? 3.5 : 29.5, y: 3.5, a: 0, mode: 'sleep', wait: 8 + i * 15, goal: null, target: null, lost: 0, think: 0,
    }));
  }

  add(id) {
    if (this.players.has(id)) return;
    const k = this.players.size;
    this.players.set(id, {
      id, x: 13 + (k % 5) * 1.6 + 0.3, y: 20 + Math.floor(k / 5) * 1.1, a: Math.PI, st: UP, run: false, act: false, loud: false, move: false,
      nail: false, prog: 0, bleed: 0, safe: 0, fix: 0, slack: 1.5, lamps: 0, saves: 0, stuns: 0, chased: 0, bot: { think: 0, goal: null, flee: 0 },
    });
  }
  all() { return [...this.players.values()]; }
  standing() { return this.all().filter((p) => p.st === UP); }

  input(id, m) {
    const p = this.players.get(id);
    if (!p || this.over || ![m.x, m.y, m.a].every(Number.isFinite)) return;
    p.act = m.act === true; p.loud = m.loud === true; p.run = m.run === true; p.move = m.move === true;
    if (m.f !== p.fix) return; // sent before the last correction reached this player
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (p.st === DOWN || p.st === ESCAPED) return;
    p.a = m.a;
    const ghost = p.st === GHOSTED;
    if (d > p.slack * (ghost ? 1.5 : 1) || (ghost ? m.x < 0 || m.y < 0 || m.x > W || m.y > H : blocked(m.x, m.y, this.stage === 3))) { p.fix++; return; }
    p.slack -= ghost ? d / 1.5 : d;
    p.x = m.x; p.y = m.y;
  }

  throwNail(id) {
    const p = this.players.get(id);
    if (!p || p.st !== UP || !p.nail) return;
    const y = this.yakshis.filter((v) => v.mode !== 'stun' && gap(v, p) < NAIL_RANGE && sees(p.x, p.y, v.x, v.y)).sort((a, b) => gap(a, p) - gap(b, p))[0];
    if (!y) return this.emit({ t: 'hev', e: 'miss', id });
    p.nail = false; p.stuns++;
    Object.assign(y, { mode: 'stun', wait: 4.5, target: null });
    this.respawns.push(this.time + 18);
    this.emit({ t: 'hev', e: 'stun', id });
  }

  // ---------- one step of the clock ----------
  step(dt) {
    if (this.over) return;
    dt = Math.min(dt, 0.25);
    this.time += dt;
    this.fields = new Map();
    for (const p of this.all()) {
      p.slack = Math.min(2.2, p.slack + dt * RUN * 1.2);
      p.safe = Math.max(0, p.safe - dt);
      if (this.isBot(p.id)) this.playBot(p, dt);
    }
    this.work(dt);
    this.items();
    for (const y of this.yakshis) this.haunt(y, dt);
    for (const p of this.all()) {
      if (p.st === DOWN && !p.helped && (p.bleed -= dt) <= 0) { p.st = GHOSTED; p.fix++; this.emit({ t: 'hev', e: 'ghost', id: p.id }); }
    }
    if (this.stage === 3) {
      this.left -= dt;
      for (const p of this.standing()) if (p.y > GATE.row + 0.5) { p.st = ESCAPED; this.emit({ t: 'hev', e: 'out', id: p.id }); }
    }
    // Once every real player is a ghost, the computer's friends get 25 more seconds, so nobody waits for long.
    const real = this.all().filter((p) => !this.isBot(p.id));
    this.alone = real.length && real.every((p) => p.st === GHOSTED) ? (this.alone ?? 0) + dt : 0;
    if (this.alone > 25 || !this.standing().length || this.left <= 0 || this.time > LIMIT) { this.over = true; this.emit(this.snapshot()); }
  }

  work(dt) {
    for (const p of this.all()) { p.helped = false; p.prog = 0; }
    for (const p of this.standing()) {
      if (!p.act) continue;
      const rate = dt * (this.isBot(p.id) ? 0.4 : 1);
      const hurt = this.all().find((q) => q.st === DOWN && gap(p, q) < REACH);
      if (hurt) {
        hurt.helped = true;
        hurt.heal = (hurt.heal ?? 0) + rate / REVIVE_SECONDS;
        p.prog = hurt.heal;
        if (hurt.heal >= 1) { Object.assign(hurt, { st: UP, heal: 0, safe: 3 }); hurt.fix++; p.saves++; this.emit({ t: 'hev', e: 'saved', id: hurt.id, by: p.id }); }
        continue;
      }
      if (this.key?.by === p.id && Math.hypot(p.x - GATE.x, p.y - GATE.y) < 2.2) {
        p.prog = this.gate = Math.min(1, this.gate + rate / GATE_SECONDS);
        if (this.gate >= 1 && this.stage === 2) { this.stage = 3; this.key = null; this.emit({ t: 'hev', e: 'open' }); }
        continue;
      }
      const lamp = this.lamps.find((l) => l.p < 1 && gap(l, p) < REACH);
      if (!lamp) continue;
      lamp.p = Math.min(1, lamp.p + rate / LAMP_SECONDS);
      p.prog = lamp.p;
      if (lamp.p >= 1) {
        p.lamps++;
        for (const y of this.yakshis) if (['roam', 'search'].includes(y.mode)) Object.assign(y, { mode: 'search', goal: { x: lamp.x, y: lamp.y } }); // light draws her
        this.emit({ t: 'hev', e: 'lamp', id: p.id });
        if (this.lamps.every((l) => l.p >= 1)) { this.stage = 1; this.key = { x: KEY_SPOT[0], y: KEY_SPOT[1] }; this.emit({ t: 'hev', e: 'key' }); }
      }
    }
  }

  items() {
    for (const p of this.standing()) {
      if (this.key && !this.key.by && gap(this.key, p) < 0.8) { this.key = { by: p.id }; this.stage = 2; this.emit({ t: 'hev', e: 'got', id: p.id }); }
      if (p.nail) continue;
      const i = this.nails.findIndex((n) => gap(n, p) < 0.7);
      if (i >= 0) { this.nails.splice(i, 1); p.nail = true; this.emit({ t: 'hev', e: 'nail', id: p.id }); }
    }
    if (this.respawns.length && this.time > this.respawns[0]) {
      this.respawns.shift();
      const [x, y] = pick(NAILS.filter(([a, b]) => !this.nails.some((n) => n.x === a && n.y === b)));
      this.nails.push({ x, y });
    }
  }

  to(x, y) {
    const open = this.stage === 3, k = `${Math.floor(x)},${Math.floor(y)}`;
    if (!this.fields.has(k)) this.fields.set(k, field(x, y, open));
    return this.fields.get(k);
  }
  walk(e, tx, ty, speed, dt) {
    const open = this.stage === 3;
    let gx = tx, gy = ty;
    if (!clearWalk(e, tx, ty, open)) {
      const f = this.to(tx, ty), cx = Math.floor(e.x), cy = Math.floor(e.y), here = f[cy * W + cx];
      let best = here < 0 ? 1e9 : here;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const d = f[(cy + dy) * W + cx + dx] ?? -1;
        if (d >= 0 && d < best) { best = d; gx = cx + dx + 0.5; gy = cy + dy + 0.5; }
      }
    }
    const d = Math.hypot(gx - e.x, gy - e.y);
    if (d < 0.05) return;
    const s = Math.min(d, speed * dt), ox = e.x, oy = e.y;
    slide(e, ((gx - e.x) / d) * s, ((gy - e.y) / d) * s, open);
    if (Math.hypot(e.x - ox, e.y - oy) < s * 0.2) { // caught on a corner: ease back to the middle of the tile
      const mx = Math.floor(e.x) + 0.5 - e.x, my = Math.floor(e.y) + 0.5 - e.y, m = Math.hypot(mx, my) || 1;
      slide(e, (mx / m) * s, (my / m) * s, open);
    }
    e.a = Math.atan2(gx - ox, gy - oy);
  }

  // ---------- the Yakshi ----------
  haunt(y, dt) {
    y.wait -= dt;
    if (['sleep', 'stun', 'laugh'].includes(y.mode)) { if (y.wait > 0) return; y.mode = 'roam'; y.goal = null; }
    const prey = this.standing().filter((p) => p.safe <= 0 && p.y < GATE.row);
    const near = (list) => list.sort((a, b) => gap(a, y) - gap(b, y))[0];
    const seen = near(prey.filter((p) => gap(p, y) < 7 && sees(y.x, y.y, p.x, p.y)));
    if (seen) {
      if (y.mode !== 'chase') this.emit({ t: 'hev', e: 'chase', id: seen.id });
      Object.assign(y, { mode: 'chase', target: seen.id, lost: 0, goal: { x: seen.x, y: seen.y } });
    } else if (y.mode === 'chase') {
      const p = this.players.get(y.target);
      y.lost += dt;
      if (p?.st === UP && y.lost < 1) y.goal = { x: p.x, y: p.y }; // she guesses which way you turned
      if (p?.st !== UP || gap(y, y.goal) < 0.5 || y.lost > 6) { y.mode = 'roam'; y.goal = null; }
    } else {
      const heard = near(prey.filter((p) => (p.run && p.move && gap(p, y) < 5.5) || (this.ears && p.loud && gap(p, y) < 8)));
      if (heard) Object.assign(y, { mode: 'search', goal: { x: heard.x, y: heard.y } });
    }
    if (!y.goal || gap(y, y.goal) < 0.6) {
      let rooms = ROOMS.map(([a, b, c, d]) => ({ x: (a + c) / 2 + 0.5, y: (b + d) / 2 + 0.5 })).filter((r) => !blocked(r.x, r.y) && gap(r, y) > 5);
      if (y.full) { rooms = rooms.filter((r) => gap(r, y) > 11); y.full = false; } // leaves, so friends can come to help
      else if (prey.length && Math.random() < 0.4) { const p = pick(prey); rooms.sort((a, b) => gap(a, p) - gap(b, p)); rooms = rooms.slice(0, 2); }
      y.goal = pick(rooms.length ? rooms : [{ x: 16.5, y: 8.5 }]); y.mode = 'roam';
    }
    const lit = this.lamps.filter((l) => l.p >= 1).length / this.lamps.length;
    const speed = y.mode === 'chase' ? (this.stage >= 3 ? 3.55 : 3.15 + lit * 0.25) : y.mode === 'search' ? 2.7 : 2.1 + lit * 0.4;
    this.walk(y, y.goal.x, y.goal.y, speed * this.power, dt);
    if (y.mode === 'chase') { const p = this.players.get(y.target); if (p) p.chased += dt; }
    const got = prey.find((p) => gap(p, y) < 0.72);
    if (!got) return;
    Object.assign(got, { st: DOWN, bleed: BLEED, heal: 0 }); got.fix++;
    if (this.key?.by === got.id) { this.key = { x: got.x, y: got.y }; this.stage = 1; }
    Object.assign(y, { mode: 'laugh', wait: 3, goal: null, target: null, full: true });
    this.emit({ t: 'hev', e: 'down', id: got.id });
  }

  // ---------- computer-controlled friends ----------
  playBot(p, dt) {
    const b = p.bot;
    p.act = false; p.loud = false; p.move = false;
    if (p.st !== UP) return;
    const y = [...this.yakshis].filter((v) => v.mode !== 'sleep' && v.mode !== 'stun').sort((a, c) => gap(a, p) - gap(c, p))[0];
    const danger = y && gap(y, p) < 5 && y.mode !== 'laugh' && sees(y.x, y.y, p.x, p.y);
    if (danger && p.nail && gap(y, p) < 3 && Math.random() < dt * 1.2) this.throwNail(p.id);
    b.think -= dt; b.flee -= dt;
    if (danger && b.flee <= 0 && !(this.stage === 3 && p.y > 19)) {
      const mine = this.to(p.x, p.y), hers = this.to(y.x, y.y);
      const at = (f, s) => f[Math.floor(s[1]) * W + Math.floor(s[0])];
      const safe = [...LAMPS, ...NAILS].filter((s) => at(mine, s) < at(hers, s) && at(mine, s) > 4).sort((s, q) => (at(hers, q) - at(mine, q)) - (at(hers, s) - at(mine, s)));
      b.goal = safe.length ? { x: safe[0][0], y: safe[0][1] } : null; b.flee = 2.5;
    }
    if (b.flee > 0 && b.goal) { p.run = p.move = true; if (gap(p, b.goal) < 0.4) b.flee = 0; return this.walk(p, b.goal.x, b.goal.y, RUN, dt); }
    if (b.think <= 0) { b.think = 0.5 + Math.random() * 0.4; b.job = this.job(p); }
    const j = b.job;
    if (!j) return;
    if (gap(p, j) < (j.near ?? 0.9)) { p.act = true; p.a = Math.atan2(j.x - p.x, j.y - p.y); return; }
    p.move = true; p.run = !y || gap(y, p) > 6.5 || j.run === true;
    this.walk(p, j.x, j.y, p.run ? RUN * 0.8 : WALK, dt);
  }
  job(p) {
    if (this.stage === 3) return { x: GATE.x, y: H - 0.4, near: 0.1, run: true };
    const mine = this.to(p.x, p.y), steps = (o) => mine[Math.floor(o.y) * W + Math.floor(o.x)];
    const closest = (list) => list.sort((a, b) => steps(a) - steps(b))[0];
    const others = this.standing().filter((q) => q !== p && this.isBot(q.id));
    const mineToDo = (o) => !others.some((q) => q.bot.job && gap(q.bot.job, o) < 0.3);
    const hurt = closest(this.all().filter((q) => q.st === DOWN && mineToDo(q) && !this.yakshis.some((y) => y.mode !== 'stun' && gap(y, q) < 4)));
    if (hurt) return { x: hurt.x, y: hurt.y };
    if (this.key?.by === p.id) return { x: GATE.x, y: GATE.y - 0.2, near: 1 };
    if (this.key && !this.key.by && mineToDo(this.key)) return { x: this.key.x, y: this.key.y, near: 0.1 };
    if (!p.nail) { const n = closest(this.nails.filter((o) => steps(o) < 9 && mineToDo(o))); if (n) return { x: n.x, y: n.y, near: 0.1 }; }
    const dark = this.lamps.filter((l) => l.p < 1);
    const lamp = closest(dark.filter(mineToDo)) ?? closest(dark);
    if (lamp) return { x: lamp.x, y: lamp.y };
    return { x: 13 + Math.random() * 7, y: 20.5, near: 0.5 }; // wait by the gate
  }

  // ---------- what players see ----------
  snapshot() {
    const r = (v) => Math.round(v * 100) / 100;
    return {
      t: 'h', s: this.stage, g: r(this.gate), left: this.stage === 3 ? Math.ceil(this.left) : null,
      p: this.all().map((p) => [p.id, r(p.x), r(p.y), r(p.a), p.st, p.move ? (p.run ? 2 : 1) : 0, r(p.prog), p.fix, p.nail ? 1 : 0, p.st === DOWN ? Math.ceil(p.bleed) : 0]),
      y: this.yakshis.map((y) => [r(y.x), r(y.y), r(y.a), y.mode]),
      l: this.lamps.map((l) => r(l.p)), n: this.nails.map((n) => [n.x, n.y]),
      k: this.key ? (this.key.by ?? [r(this.key.x), r(this.key.y)]) : null,
    };
  }
  setup() { return { lamps: this.lamps.map((l) => [l.x, l.y]) }; }
  results() {
    return { out: this.all().filter((p) => p.st === ESCAPED).length, n: this.players.size, time: Math.round(this.time),
      lit: this.lamps.filter((l) => l.p >= 1).length, lamps: this.lamps.length,
      rows: this.all().map((p) => ({ id: p.id, out: p.st === ESCAPED, lamps: p.lamps, saves: p.saves, stuns: p.stuns, chased: Math.round(p.chased) })) };
  }
}
