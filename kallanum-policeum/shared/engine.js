// Game rules. Runs on the server for online rooms and in the browser for practice mode.
// Nothing here touches the network: the owner passes in `send(playerId, message)`.

import { Haunt, LEVELS } from './haunt.js';

export const MIN_PLAYERS = 3;
export const GAMES = ['police', 'haunt'];
export const needed = (game) => (game === 'haunt' ? 1 : MIN_PLAYERS);
export const MAX_PLAYERS = 15;
export const CROWD_BONUS = 10;

// Order matters: a game with N players uses police, thief and then the first N-2 others.
export const ROLES = {
  police: 70, thief: 0, king: 100, queen: 90, minister: 80, general: 75,
  merchant: 60, doctor: 55, teacher: 50, poet: 45, farmer: 40,
  boatman: 35, fisher: 30, cook: 25, drummer: 20,
};
const ROLE_ORDER = Object.keys(ROLES);
export const rolesFor = (n) => ROLE_ORDER.slice(0, n);

export const COLORS = ['#e5484d', '#f5a524', '#3b82f6', '#22a06b', '#d946ef', '#06b6d4', '#f97316',
  '#84cc16', '#8b5cf6', '#ec4899', '#14b8a6', '#eab308', '#94a3b8', '#a16207', '#f1f5f9'];
const BOT_NAMES = ['Ammu', 'Kuttan', 'Unni', 'Chinnu', 'Appu', 'Paru', 'Thankan', 'Meenu',
  'Shanku', 'Kunju', 'Mani', 'Leela', 'Babu', 'Sheela', 'Raju'];
export const EMOTES = ['notme', 'itsyou', 'hmm', 'laugh', 'shock', 'hurry'];
const CALLS = ['help', 'here', 'come']; // quick shouts in the haunted house

export const DEFAULT_SETTINGS = { game: 'police', level: 'normal', ears: true, rounds: 5, time: 45, slips: 'pick', crowd: true, audio: 'music' };
const ALLOWED = {
  game: GAMES, level: Object.keys(LEVELS), ears: [true, false],
  rounds: [3, 5, 7, 10], time: [30, 45, 90, 0], slips: ['pick', 'auto'],
  crowd: [true, false], audio: ['music', 'sfx', 'off'],
};

const T = { pick: 20000, peek: 15000, afterAccuse: 10000, reveal: 6000, result: 20000, grace: 8000 };

const rnd = (n) => {
  const limit = Math.floor(0x100000000 / n) * n;
  const a = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(a); while (a[0] >= limit);
  return a[0] % n;
};
const choose = (a) => a[rnd(a.length)];
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export const cleanName = (s) =>
  [...String(s ?? '').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069<>]/gu, '').trim()].slice(0, 14).join('');

const newStats = () => ({ catches: 0, escapes: 0, sharp: 0, royal: 0, blamed: 0 });

export class Room {
  constructor({ code, send, now = Date.now }) {
    Object.assign(this, { code, send, now });
    this.players = [];
    this.settings = { ...DEFAULT_SETTINGS };
    this.phase = 'lobby';
    this.roundNo = 0;
    this.round = null;
    this.haunt = null;
    this.deadline = null;
    this.hostId = null;
    this.seq = 0;
    this.auto = new Map();
  }

  // ---------- people ----------
  get(id) { return this.players.find((p) => p.id === id); }
  present() { return this.players.filter((p) => !p.left); }

  addPlayer({ name, bot = false, token = null }) {
    if (this.present().length >= MAX_PLAYERS) return { error: 'full' };
    const used = new Set(this.present().map((p) => p.name.toLowerCase()));
    let n = cleanName(name) || 'Player';
    if (bot) n = BOT_NAMES.find((b) => !used.has(b.toLowerCase())) ?? 'Bot';
    for (let i = 2, base = n; used.has(n.toLowerCase()); i++) n = `${[...base].slice(0, 11).join('')} ${i}`;
    const colors = new Set(this.present().map((p) => p.color));
    const p = {
      id: `p${++this.seq}`, token, name: n, bot, connected: true, goneAt: 0, left: false,
      color: COLORS.find((c) => !colors.has(c)) ?? COLORS[0], score: 0, stats: newStats(),
    };
    this.players.push(p);
    if (!this.hostId && !bot) this.hostId = p.id;
    if (this.phase === 'haunt') this.haunt.add(p.id); // late friends walk straight in
    this.broadcast();
    return { player: p };
  }

  setConnected(id, on) {
    const p = this.get(id);
    if (!p || p.left) return;
    p.connected = on;
    p.goneAt = on ? 0 : this.now();
    this.fixHost();
    this.broadcast();
  }

  removePlayer(id) {
    const p = this.get(id);
    if (!p) return;
    p.left = true;
    p.connected = false;
    // Mid-round the seat is played automatically, so the round can still finish.
    if (!this.inRound()) this.players = this.players.filter((x) => !x.left);
    this.fixHost();
    this.broadcast();
  }

  fixHost() {
    const h = this.get(this.hostId);
    if (h && !h.left && h.connected) return;
    const next = this.players.find((p) => !p.bot && !p.left && p.connected);
    if (next) this.hostId = next.id;
  }

  humansOnline() { return this.players.filter((p) => !p.bot && !p.left && p.connected).length; }
  inRound() { return !['lobby', 'final', 'hauntEnd'].includes(this.phase); }

  // ---------- messages from players ----------
  handle(id, m) {
    const p = this.get(id);
    if (!p || p.left || !m || typeof m !== 'object') return;
    const host = id === this.hostId;
    const r = this.round;
    const playing = r && r.ids.includes(id);
    switch (m.t) {
      case 'settings':
        if (host && this.phase === 'lobby' && Object.hasOwn(ALLOWED, m.key) && ALLOWED[m.key].includes(m.value)) {
          this.settings[m.key] = m.value;
          this.broadcast();
        }
        break;
      case 'addBot': if (host && this.phase === 'lobby') this.addPlayer({ bot: true }); break;
      case 'kick':
        if (host && this.phase === 'lobby' && m.id !== id && this.get(m.id)) {
          if (!this.get(m.id).bot) this.send(m.id, { t: 'kicked' });
          this.removePlayer(m.id);
        }
        break;
      case 'start':
        if (host && this.phase === 'lobby' && this.present().length >= needed(this.settings.game)) {
          if (this.settings.game === 'haunt') this.startHaunt(); else this.startMatch();
        }
        break;
      case 'pick': if (playing) this.pick(id, Number.isInteger(m.slip) ? m.slip : null); break;
      case 'announce': if (this.phase === 'peek' && r.roleOf[id] === 'police') this.startHunt(); break;
      case 'accuse': if (playing) this.accuse(id, m.id); break;
      case 'vote': if (playing) this.vote(id, m.id); break;
      case 'next': if (host && this.phase === 'result') this.nextRound(); break;
      case 'mv': if (this.phase === 'haunt') this.haunt.input(id, m); break;
      case 'nail': if (this.phase === 'haunt') this.haunt.throwNail(id); break;
      case 'again': if (host && ['final', 'hauntEnd'].includes(this.phase)) this.toLobby(); break;
      case 'emote':
        if ((EMOTES.includes(m.e) || CALLS.includes(m.e)) && this.now() - (p.emoteAt ?? 0) > 900) {
          p.emoteAt = this.now();
          this.emit({ t: 'emote', id, e: m.e });
        }
        break;
    }
  }

  // ---------- flow ----------
  enter(phase, ms) {
    this.phase = phase;
    this.deadline = ms ? this.now() + ms : null;
    this.auto.clear();
    const [lo, hi] = { pick: [700, 4500], peek: [2500, 5000], hunt: [4000, 12000] }[phase] ?? [0, 1];
    for (const id of this.round?.ids ?? []) this.auto.set(id, this.now() + lo + rnd(hi - lo));
    this.broadcast();
  }

  startHaunt() {
    this.round = null;
    this.haunt = new Haunt({
      ids: this.present().map((p) => p.id), level: this.settings.level, ears: this.settings.ears,
      emit: (m) => this.emit(m),
      isBot: (id) => { const p = this.get(id); return !p || this.isAuto(p); },
    });
    this.lastStep = this.now();
    this.enter('haunt');
    this.emit(this.haunt.snapshot());
  }

  endHaunt() {
    this.result = this.haunt.results();
    for (const r of this.result.rows) { const p = this.get(r.id); Object.assign(r, { name: p?.name ?? '?', color: p?.color ?? '#999' }); }
    this.haunt = null;
    this.players = this.players.filter((p) => !p.left);
    this.enter('hauntEnd');
  }

  isAuto(p) { return p.bot || p.left || (!p.connected && this.now() - p.goneAt > T.grace); }

  startMatch() {
    for (const p of this.players) { p.score = 0; p.stats = newStats(); }
    this.roundNo = 0;
    this.nextRound();
  }

  nextRound() {
    this.players = this.players.filter((p) => !p.left);
    if (this.roundNo >= this.settings.rounds || this.players.length < MIN_PLAYERS) {
      this.round = null;
      return this.enter('final');
    }
    this.roundNo++;
    const ids = this.players.map((p) => p.id);
    this.round = {
      ids, slips: shuffle(rolesFor(ids.length)), taken: ids.map(() => null), roleOf: {},
      policeId: null, thiefId: null, accused: null, decided: false, votes: {}, gains: {}, bonus: {}, caught: false,
      // With three players the King can always work out the Thief, so the bonus would be free.
      crowd: this.settings.crowd && ids.length > 3,
    };
    if (this.settings.slips === 'auto') { this.dealRest(); this.enter('peek', T.peek); }
    else this.enter('pick', T.pick);
  }

  pick(id, slip) {
    const r = this.round;
    if (this.phase !== 'pick' || r.roleOf[id]) return;
    const free = r.taken.flatMap((x, i) => (x ? [] : [i]));
    if (slip === null) slip = choose(free);
    if (!free.includes(slip)) return; // someone else was faster
    this.give(id, slip);
    if (free.length === 1) this.enter('peek', T.peek);
    else this.broadcast();
  }

  give(id, slip) {
    const r = this.round;
    const role = r.slips[slip];
    r.taken[slip] = id;
    r.roleOf[id] = role;
    if (role === 'police') r.policeId = id;
    if (role === 'thief') r.thiefId = id;
    if (role === 'king' || role === 'queen') this.get(id).stats.royal++;
  }

  dealRest() {
    const r = this.round;
    const free = shuffle(r.taken.flatMap((x, i) => (x ? [] : [i])));
    for (const id of r.ids) if (!r.roleOf[id]) this.give(id, free.pop());
  }

  startHunt() { this.enter('hunt', this.settings.time * 1000); }

  suspects(voter) {
    const r = this.round;
    return r.ids.filter((x) => x !== r.policeId && x !== voter);
  }

  accuse(id, target) {
    const r = this.round;
    if (this.phase !== 'hunt' || id !== r.policeId || r.decided || !this.suspects(id).includes(target)) return;
    r.accused = target;
    r.decided = true;
    const cap = this.now() + T.afterAccuse;
    this.deadline = this.deadline ? Math.min(this.deadline, cap) : cap;
    if (!this.maybeReveal()) this.broadcast();
  }

  vote(id, target) {
    const r = this.round;
    if (this.phase !== 'hunt' || !r.crowd || id === r.policeId || !this.suspects(id).includes(target)) return;
    r.votes[id] = target;
    if (!this.maybeReveal()) this.broadcast();
  }

  maybeReveal() {
    const r = this.round;
    if (!r.decided || (r.crowd && Object.keys(r.votes).length < r.ids.length - 1)) return false;
    this.enter('reveal', T.reveal);
    return true;
  }

  finishRound() {
    const r = this.round;
    r.caught = r.accused === r.thiefId;
    for (const id of r.ids) {
      const role = r.roleOf[id];
      let gain = ROLES[role];
      if (!r.caught && role === 'police') gain = 0;
      if (!r.caught && role === 'thief') gain = ROLES.police;
      const sharp = r.crowd && role !== 'thief' && role !== 'police' && r.votes[id] === r.thiefId;
      r.gains[id] = gain;
      r.bonus[id] = sharp ? CROWD_BONUS : 0;
      const p = this.get(id);
      p.score += gain + r.bonus[id];
      if (sharp) p.stats.sharp++;
    }
    if (r.caught) this.get(r.policeId).stats.catches++;
    else {
      this.get(r.thiefId).stats.escapes++;
      if (r.accused) this.get(r.accused).stats.blamed++;
    }
    this.enter('result', T.result);
  }

  toLobby() {
    this.round = null;
    this.roundNo = 0;
    this.players = this.players.filter((p) => !p.left && (p.bot || p.connected));
    for (const p of this.players) p.score = 0;
    this.enter('lobby');
  }

  awards() {
    return ['catches', 'escapes', 'sharp', 'royal', 'blamed'].flatMap((key) => {
      const best = Math.max(0, ...this.present().map((p) => p.stats[key]));
      return best ? [{ key, n: best, ids: this.present().filter((p) => p.stats[key] === best).map((p) => p.id) }] : [];
    });
  }

  // ---------- clock: call a few times a second ----------
  tick() {
    const now = this.now();
    if (this.phase === 'haunt') {
      this.haunt.step((now - this.lastStep) / 1000);
      this.lastStep = now;
      if (this.haunt.over) this.endHaunt(); else this.emit(this.haunt.snapshot());
      return;
    }
    if (!this.inRound()) {
      for (const p of [...this.players]) if (!p.bot && !p.connected && now - p.goneAt > 45000) this.removePlayer(p.id);
      return;
    }
    if (this.deadline && now >= this.deadline) {
      switch (this.phase) {
        case 'pick': this.dealRest(); return this.enter('peek', T.peek);
        case 'peek': return this.startHunt();
        case 'hunt': return this.enter('reveal', T.reveal); // no accusation: the Thief gets away
        case 'reveal': return this.finishRound();
        case 'result': return this.nextRound();
      }
    }
    const phase = this.phase;
    for (const id of this.round.ids) {
      if (this.phase !== phase) return;
      const p = this.get(id);
      if (this.isAuto(p) && now >= this.auto.get(id)) this.autoPlay(id);
    }
  }

  autoPlay(id) {
    const r = this.round;
    if (this.phase === 'pick') this.pick(id, null);
    else if (this.phase === 'peek' && id === r.policeId) this.startHunt();
    else if (this.phase === 'hunt') {
      if (id === r.policeId) this.accuse(id, choose(this.suspects(id)));
      else if (r.crowd && !r.votes[id]) {
        this.vote(id, choose(this.suspects(id)));
        if (this.get(id).bot && rnd(3) === 0) this.emit({ t: 'emote', id, e: choose(EMOTES) });
      }
    }
  }

  // ---------- what each player is allowed to see ----------
  viewFor(id) {
    const r = this.round;
    const open = this.phase === 'result';
    const v = {
      t: 'state', code: this.code, phase: this.phase, round: this.roundNo, rounds: this.settings.rounds,
      settings: this.settings, hostId: this.hostId, meId: id,
      remaining: this.deadline ? Math.max(0, this.deadline - this.now()) : null,
      players: this.present().map((p) => {
        const inR = !!r && r.ids.includes(p.id);
        const o = { id: p.id, name: p.name, color: p.color, bot: p.bot, online: p.bot || p.connected, score: p.score, playing: inR };
        if (inR && this.phase === 'pick') o.done = !!r.roleOf[p.id];
        if (inR && this.phase === 'hunt') o.done = p.id === r.policeId ? r.decided : !!r.votes[p.id];
        if (inR && open) Object.assign(o, { role: r.roleOf[p.id], gain: r.gains[p.id], bonus: r.bonus[p.id], vote: r.votes[p.id] ?? null });
        return o;
      }),
    };
    if (r) {
      v.slips = r.taken;
      v.crowd = r.crowd;
      v.myRole = r.roleOf[id] ?? null;
      v.myVote = r.votes[id] ?? null;
      if (['hunt', 'reveal', 'result'].includes(this.phase)) { v.policeId = r.policeId; v.decided = r.decided; }
      if (id === r.policeId || this.phase === 'reveal' || open) v.accused = r.accused;
      if (open) { v.caught = r.caught; v.thiefId = r.thiefId; }
    }
    if (this.haunt) v.haunt = this.haunt.setup();
    if (this.phase === 'hauntEnd') v.result = this.result;
    if (this.phase === 'final') v.awards = this.awards();
    return v;
  }

  emit(msg) { for (const p of this.players) if (!p.bot && !p.left && p.connected) this.send(p.id, msg); }
  broadcast() { for (const p of this.players) if (!p.bot && !p.left && p.connected) this.send(p.id, this.viewFor(p.id)); }
}
