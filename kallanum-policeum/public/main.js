import { Room, ROLES, COLORS, EMOTES, GAMES, needed, MAX_PLAYERS, CROWD_BONUS, cleanName } from 'engine';
import { Scene } from './scene.js';
import { t, getLang, setLang } from './i18n.js';
import * as audio from './audio.js';
import { HauntView } from './haunt.js';
import { Voice } from './voice.js';

const SOLO = !!window.KP_SOLO; // the single-file build has no server behind it
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return localStorage.getItem(`kp.${k}`); } catch { return null; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(`kp.${k}`) : localStorage.setItem(`kp.${k}`, v); } catch {} },
};

// Small DOM builder. Text always goes in as text, so player names can never inject HTML.
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'c') el.style.setProperty('--c', v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

// ---------- state ----------
let net = null, haunt = null, voice = null, view = null, prevKey = '', deadlineAt = null, lastTick = null;
const ui = { name: store.get('name') ?? '', code: '', picked: null, slipOpen: false, slipNew: false, busy: false, leaveArmed: false };
const urlCode = new URLSearchParams(location.search).get('room');
if (/^\d{4}$/.test(urlCode ?? '')) ui.code = urlCode;

// ---------- 3D (the game stays playable from the panel if WebGL is missing) ----------
let scene;
try {
  scene = new Scene($('stage'), $('labels'), {
    onSlip: (i) => { audio.unlock(); net?.send({ t: 'pick', slip: i }); },
    onPlayer: (id) => { audio.unlock(); choose(id); },
  });
} catch (e) {
  console.warn('3D is unavailable', e);
  scene = new Proxy({}, { get: () => () => {} });
}

// ---------- connections ----------
function onMessage(m) {
  if (m.t === 'state') {
    ui.busy = false;
    view = m;
    deadlineAt = m.remaining === null ? null : performance.now() + m.remaining;
    onState();
  } else if (m.t === 'joined') {
    store.set('seat', JSON.stringify({ code: m.code, token: m.token }));
    history.replaceState(null, '', `?room=${m.code}`);
    voice ??= new Voice({
      send: (x) => net?.send(x), ice: m.ice, onChange: voiceChanged,
      onProblem: (kind, id) => toast(t(`vp_${kind}`, id && view ? nameOf(id) : ''), false, 7000),
    });
    voice.meId = m.id;
    voice.announce(); // after a dropped connection, go straight back into voice
  } else if (m.t === 'h') haunt?.snapshot(m);
  else if (m.t === 'hev') haunt?.event(m, toast);
  else if (m.t === 'voice') voice?.update(m.peers);
  else if (m.t === 'rtc') voice?.onSignal(m);
  else if (m.t === 'emote') (haunt ?? scene).bubble(m.id, t(`em_${m.e}`));
  else if (m.t === 'error' || m.t === 'kicked') { goHome(); toast(t(`err_${m.error ?? 'kicked'}`)); }
}

function online(first) {
  let ws, closed = false, tries = 0, timer;
  const open = (hello) => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => { tries = 0; toast(''); ws.send(JSON.stringify(hello)); };
    ws.onmessage = (e) => { if (!closed) onMessage(JSON.parse(e.data)); };
    ws.onclose = (e) => {
      if (closed) return;
      if (e.code === 4000) { goHome(true); return toast(t('err_replaced')); }
      toast(t('reconnecting'), true);
      const seat = JSON.parse(store.get('seat') ?? 'null');
      timer = setTimeout(() => open(view && seat ? { t: 'rejoin', ...seat } : hello), Math.min(8000, 600 * 2 ** tries++));
    };
  };
  open(first);
  return {
    send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); },
    close: (keepSeat) => { closed = true; clearTimeout(timer); if (!keepSeat && ws.readyState === 1) ws.send('{"t":"leave"}'); ws.close(); },
  };
}

function practice(name) {
  let me = null;
  const room = new Room({ code: '', send: (id, m) => { if (id === me) setTimeout(onMessage, 0, structuredClone(m)); } });
  me = room.addPlayer({ name }).player.id;
  for (let i = 0; i < 5; i++) room.addPlayer({ bot: true });
  const timer = setInterval(() => room.tick(), 200);
  return { local: true, send: (m) => room.handle(me, m), close: () => clearInterval(timer) };
}

function enter(kind) {
  audio.unlock();
  const name = cleanName(ui.name);
  if (!name && kind !== 'practice') { toast(t('err_name')); return $('name').focus(); }
  if (kind === 'join' && !/^\d{4}$/.test(ui.code)) { toast(t('err_code')); return $('code').focus(); }
  store.set('name', name);
  net?.close();
  if (kind === 'practice') net = practice(name || t('you'));
  else {
    ui.busy = true;
    net = online(kind === 'create' ? { t: 'create', name } : { t: 'join', code: ui.code, name });
    toast(t('connecting'), true);
    render();
  }
}

function goHome(keepSeat = false) {
  voice?.close();
  voice = null;
  endHaunt();
  net?.close(keepSeat);
  net = view = deadlineAt = null;
  ui.busy = ui.leaveArmed = false;
  prevKey = '';
  if (!keepSeat) store.set('seat', null);
  if (!SOLO) history.replaceState(null, '', location.pathname);
  scene.endSweep();
  attract();
  render();
}

// ---------- reacting to the game ----------
const player = (id) => view.players.find((p) => p.id === id);
const nameOf = (id) => player(id)?.name ?? '?';

function endHaunt() {
  if (!haunt) return;
  haunt.stop();
  haunt = null;
  audio.setSpooky(false);
}
function showHaunt() {
  if (!haunt && scene.renderer) {
    audio.setSpooky(true);
    haunt = new HauntView(scene, {
      meId: view.meId, send: (m) => net?.send(m), loud: () => !!voice?.mic && (voice.meter?.level() ?? 0) > 0.06,
      names: (id, full) => { const p = player(id); return full ? { name: p?.name ?? '', color: p?.color ?? '#94a3b8' } : p?.name ?? '?'; },
    });
    haunt.start(view.haunt);
  }
}

function onState() {
  const v = view, key = `${v.phase}:${v.round}`, fresh = key !== prevKey;
  prevKey = key;
  audio.setMode(v.settings.audio);
  if (v.phase === 'haunt') { showHaunt(); return render(); }
  endHaunt();
  const seats = v.players.filter((p) => p.playing || ['lobby', 'final', 'hauntEnd'].includes(v.phase));
  scene.setPlayers(seats, v.meId);
  document.body.classList.toggle('crowded', seats.length > 8);
  if (fresh) {
    ui.picked = null;
    if (v.phase === 'pick' || v.phase === 'peek' || v.phase === 'lobby' || v.phase === 'hauntEnd') {
      if (v.phase !== 'peek' || v.settings.slips === 'auto') { ui.slipOpen = false; scene.resetPose(); }
      scene.endSweep();
    }
  }
  scene.setSlips(['pick', 'peek', 'hunt'].includes(v.phase) ? v.slips : null, v.phase === 'pick' && !v.myRole && !!player(v.meId)?.playing);
  const roles = {};
  if (v.phase === 'result') for (const p of v.players) if (p.role) roles[p.id] = p.role;
  if (v.policeId && v.phase !== 'result') roles[v.policeId] = 'police';
  scene.setRoles(roles);
  if (fresh) {
    if (v.phase === 'pick' || v.phase === 'peek') audio.play('slip');
    if (v.phase === 'hunt') audio.play('whistle');
    if (v.phase === 'reveal') {
      const ms = Math.max(0, Math.min(4300, v.remaining - 1500));
      const ids = seats.map((p) => p.id).filter((id) => id !== v.policeId);
      if (v.accused) { scene.sweep(ids, v.accused, ms); audio.play('drumroll', ms / 1000); }
    }
    if (v.phase === 'result') { scene.endSweep(); scene.showResult(v.caught, v.thiefId); audio.play(v.caught ? 'caught' : 'escaped'); }
    if (v.phase === 'hauntEnd') { audio.play(v.result.out ? 'win' : 'escaped'); if (v.result.out) scene.burst(); }
    if (v.phase === 'final') { scene.podium(ranked().map((p) => p.id)); audio.play('win'); }
  }
  render();
  if (fresh) $('panel').scrollTop = 0;
}

const ranked = () => [...view.players].sort((a, b) => b.score - a.score);
const canSuspect = () => {
  if (view?.phase !== 'hunt' || !player(view.meId)?.playing) return false;
  return view.meId === view.policeId ? !view.decided : view.crowd;
};
function choose(id) {
  if (!canSuspect() || id === view.meId || id === view.policeId) return;
  audio.play('vote');
  ui.picked = id;
  if (view.meId !== view.policeId) net.send({ t: 'vote', id });
  render();
}

function voiceChanged(talkOnly) {
  if (!voice || !view) return;
  (haunt ?? scene).setVoice(new Set(voice.list.filter((p) => p.mic).map((p) => p.id)), voice.talking);
  $('mic')?.classList.toggle('talk', voice.talking.has(voice.meId));
  if (!talkOnly) render();
}
async function micButton() {
  audio.unlock();
  if (!voice.joined) return voice.join();
  await voice.toggleMic();
  if (voice && (voice.mic || voice.track)) toast(t(voice.mic ? 'micNowOn' : 'micNowOff'));
}

// ---------- pieces of the panel ----------
const btn = (label, onclick, cls = '', extra = {}) =>
  h(`button.btn${cls}`, { type: 'button', k: label, onclick: () => { audio.unlock(); audio.play('tap'); onclick(); }, ...extra }, label);

function slipCard() {
  const role = view.myRole;
  if (!role) return null;
  const toggle = () => { audio.unlock(); audio.play('slip'); ui.slipOpen = !ui.slipOpen; ui.slipNew = true; render(); ui.slipNew = false; };
  const n = ui.slipNew ? '.new' : '';
  return ui.slipOpen
    ? h(`button.slip.${role}${n}`, { type: 'button', k: 'slip', onclick: toggle },
      h('b', null, t(`r_${role}`)), h('span', null, t('points', ROLES[role])), h('small', null, t('hideSlip')))
    : h(`button.slip.shut${n}`, { type: 'button', k: 'slip', onclick: toggle }, h('h3', null, t('openSlip')));
}

function suspects() {
  const sel = ui.picked ?? view.myVote;
  return h('div.suspects', null, view.players.filter((p) => p.playing && p.id !== view.meId && p.id !== view.policeId)
    .map((p) => h('button', { type: 'button', c: p.color, k: p.id, 'aria-pressed': String(p.id === sel), onclick: () => choose(p.id) }, p.name)));
}

const emotes = () => h('div.emotes', { role: 'group', 'aria-label': t('say') },
  EMOTES.map((e) => h('button', { type: 'button', k: e, onclick: () => { audio.unlock(); net.send({ t: 'emote', e }); } }, t(`em_${e}`))));

const SCREENS = {
  home() {
    const name = h('input', { id: 'name', maxlength: 14, autocomplete: 'nickname', value: ui.name, oninput: (e) => { ui.name = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') enter(SOLO ? 'practice' : ui.code ? 'join' : 'create'); } });
    const code = h('input.code', { id: 'code', inputmode: 'numeric', maxlength: 4, autocomplete: 'off', placeholder: '0000', value: ui.code, oninput: (e) => { ui.code = e.target.value = e.target.value.replace(/\D/g, ''); }, onkeydown: (e) => { if (e.key === 'Enter') enter('join'); } });
    const invited = ui.code.length === 4, busy = { disabled: ui.busy };
    const joinRow = h('div.row', { style: 'align-items:end' }, h('label.field.grow', null, t('roomCode'), code), btn(t('join'), () => enter('join'), invited ? '' : '.alt', busy));
    const createBtn = btn(t('create'), () => enter('create'), invited ? '.alt' : '', busy);
    return [
      h('div', null, h('h1', null, t('title')), h('p.muted', null, t('tagline'))),
      h('label.field', null, t('yourName'), name),
      SOLO ? btn(t('solo'), () => enter('practice')) : [invited ? [joinRow, createBtn] : [createBtn, joinRow], btn(t('practice'), () => enter('practice'), '.link', busy)],
    ];
  },

  lobby() {
    const v = view, host = v.hostId === v.meId, game = v.settings.game, need = needed(game) - v.players.length;
    const link = `${location.origin}/?room=${v.code}`;
    const share = async () => {
      try {
        if (navigator.share) await navigator.share({ title: t('title'), url: link });
        else { await navigator.clipboard.writeText(link); toast(t('copied')); }
      } catch (e) { if (e.name !== 'AbortError') toast(link); }
    };
    const opt = (key, values) => h('div.opt', null, h('h3', null, t(`set_${key}`)), h('div.seg', { role: 'group', 'aria-label': t(`set_${key}`) },
      values.map((x) => h('button', { type: 'button', k: key + x, disabled: !host, 'aria-pressed': String(v.settings[key] === x), onclick: () => { audio.play('tap'); net.send({ t: 'settings', key, value: x }); } },
        typeof x === 'number' && x ? (key === 'time' ? `${x}s` : String(x)) : t(`opt_${x}`)))));
    return [
      net.local ? h('h2', null, t('practiceRoom')) : h('div.row', null,
        h('div.grow', null, h('h3', null, t('roomCode')), h('div.code-big', null, v.code), btn(t('share'), share, '.link', { style: 'padding-left:0' })),
        h('div', null, h('img.qr', { src: `/qr.svg?room=${v.code}`, alt: t('scan'), width: 96, height: 96 }))),
      voice && h('div.voice.row', null,
        h('div.grow', null, h('h3', null, t('voiceTitle')), h('p.muted', null, voice.list.length ? t('voiceOn', voice.list.length) : t('voiceBody'))),
        voice.joined ? btn(t('voiceLeave'), () => voice.leave(), '.alt') : btn(t('voiceJoin'), micButton, '.alt')),
      h('div.games', { role: 'group', 'aria-label': t('chooseGame') }, GAMES.map((g) => h(`button.game.${g}`, { type: 'button', k: `game-${g}`, disabled: !host, 'aria-pressed': String(g === game), onclick: () => { audio.unlock(); audio.play('tap'); net.send({ t: 'settings', key: 'game', value: g }); } },
        h('b', null, t(`g_${g}`)), h('small', null, t(`gd_${g}`))))),
      host ? btn(need > 0 ? t('needMore', need) : t('start'), () => net.send({ t: 'start' }), '', { disabled: need > 0 }) : h('p', null, t('waitHost', nameOf(v.hostId))),
      h('h3', null, `${t('players')} ${v.players.length}/${MAX_PLAYERS}`),
      h('ul.people', null, v.players.map((p) => h('li', { c: p.color },
        h('span.nm', null, p.name, [p.id === v.meId && t('you'), p.id === v.hostId && !net.local && t('host'), p.bot && t('bot'), !p.online && t('offline')].filter(Boolean).slice(0, 2).map((s, i) => (i ? null : h('small', null, s)))),
        host && p.id !== v.meId && h('button', { type: 'button', 'aria-label': t('remove', p.name), onclick: () => net.send({ t: 'kick', id: p.id }) }, '×')))),
      host && v.players.length < MAX_PLAYERS && btn(t('addBot'), () => net.send({ t: 'addBot' }), '.alt'),
      game === 'haunt' ? [opt('level', ['easy', 'normal', 'scary']), !net.local && opt('ears', [true, false])]
        : [opt('rounds', [3, 5, 7, 10]), opt('time', [30, 45, 90, 0]), opt('slips', ['pick', 'auto']), opt('crowd', [true, false])],
      opt('audio', ['music', 'sfx', 'off']),
    ];
  },

  haunt() { return scene.renderer ? [] : [h('p', null, '3D (WebGL) is not available in this browser.')]; },

  hauntEnd() {
    const r = view.result, clock = `${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')}`;
    return [
      h('div', null, h(`h2.${r.out ? 'good' : 'bad'}`, null, r.out === r.n ? t('hEndAll') : r.out ? t('hEndSome', r.out, r.n) : t('hEndNone')), h('p', null, t('hEndBody', r.lit, r.lamps, clock))),
      view.hostId === view.meId ? btn(t('backLobby'), () => net.send({ t: 'again' })) : h('p', null, t('waitAgain', nameOf(view.hostId))),
      h('table', null, h('tbody', null, [...r.rows].sort((a, b) => b.out - a.out || b.saves - a.saves || b.lamps - a.lamps).map((p) => h(`tr${p.id === view.meId ? '.me' : ''}`, { c: p.color },
        h('td', null, h('b', null, p.name), h('small', null, t('hRow', p.lamps, p.saves, p.stuns))), h(`td.num.${p.out ? 'good' : 'bad'}`, null, t(p.out ? 'hRowOut' : 'hRowIn')))))),
      emotes(),
    ];
  },

  pick() {
    const left = view.players.filter((p) => p.playing && !p.done).length;
    if (view.myRole) return [h('h3', null, t('pickedWait', left)), slipCard(), emotes()];
    return [h('h2', null, t('pickTitle')), h('p', null, t('pickBody')), btn(t('pickForMe'), () => net.send({ t: 'pick' }), '.alt')];
  },

  peek() {
    const police = view.myRole === 'police';
    return [slipCard(), police && ui.slipOpen ? btn(t('announce'), () => net.send({ t: 'announce' })) : h('p', null, t('keepSecret'), ' ', !police && t('waitPolice')), emotes()];
  },

  hunt() {
    const v = view;
    if (v.meId === v.policeId) {
      if (v.decided) return [h('h2', null, t('decided', nameOf(v.accused))), emotes()];
      return [h('div', null, h('h2', null, t('huntPolice')), h('p.muted', null, t('huntPoliceBody'))), suspects(),
        btn(ui.picked ? t('accuse', nameOf(ui.picked)) : t('chooseOne'), () => net.send({ t: 'accuse', id: ui.picked }), '.sticky', { disabled: !ui.picked }), emotes()];
    }
    return [h('div', null, h('h2', null, t('huntCrowd', nameOf(v.policeId))),
      h('p.muted', null, v.decided && v.crowd ? t('policeDecided') : !v.crowd ? t('huntNoVote') : v.myRole === 'thief' && ui.slipOpen ? t('huntThiefBody') : t('huntCrowdBody'))),
    v.crowd && suspects(), emotes(), slipCard()];
  },

  reveal() { return [h('h2', null, t(view.accused ? 'revealTitle' : 'revealNone')), emotes()]; },

  result() {
    const v = view, last = v.round >= v.rounds;
    const rows = v.players.filter((p) => p.role).sort((a, b) => b.score - a.score);
    return [
      h('div', null, h(`h2.${v.caught ? 'good' : 'bad'}`, null, t(v.caught ? 'caught' : 'escaped')),
        h('p', null, v.caught ? t('caughtBody', nameOf(v.policeId), nameOf(v.thiefId)) : t('escapedBody', ROLES.police, nameOf(v.thiefId)))),
      v.hostId === v.meId ? btn(t(last ? 'toFinal' : 'next'), () => net.send({ t: 'next' })) : h('p.muted', null, last ? '' : t('nextSoon')),
      h('table', null, h('tbody', null, rows.map((p) => h(`tr${p.id === v.meId ? '.me' : ''}`, { c: p.color },
        h('td', null, h('b', null, p.name), h('small', null, t(`r_${p.role}`))),
        h('td.num', null, `+${p.gain}`, p.bonus ? h('small.good', null, t('bonus', p.bonus)) : null),
        h('td.num.total', null, p.score))))),
      emotes(),
    ];
  },

  final() {
    const v = view, rows = ranked(), top = rows.filter((p) => p.score === rows[0].score);
    return [
      h('h2', null, top.length > 1 ? t('tie', top.map((p) => p.name).join(', ')) : t('wins', rows[0].name)),
      v.hostId === v.meId ? btn(t('again'), () => net.send({ t: 'again' })) : h('p', null, t('waitAgain', nameOf(v.hostId))),
      v.awards.length > 0 && h('ul.awards', null, v.awards.map((a) => h('li', null, h('b', null, t(`aw_${a.key}`)), h('span.muted', null, `${a.ids.slice(0, 3).map(nameOf).join(', ')}${a.ids.length > 3 ? '…' : ''} ×${a.n}`)))),
      h('table', null, h('tbody', null, rows.map((p) => h(`tr${p.id === v.meId ? '.me' : ''}`, { c: p.color }, h('td', null, h('b', null, `${1 + rows.filter((x) => x.score > p.score).length}. ${p.name}`)), h('td.num.total', null, p.score))))),
      emotes(),
    ];
  },
};

// ---------- drawing ----------
const ICON = {
  mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21',
  micOff: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21M3.500 3.500l17 17',
  exit: 'M10 4H5v16h5M9 12h11M16 8l4 4-4 4',
  on: 'M4 9v6h4l5 4V5L8 9H4zM16 8.500a5 5 0 010 7M18.500 6a8.500 8.500 0 010 12',
  off: 'M4 9v6h4l5 4V5L8 9H4zM16.500 9.500l5 5M21.500 9.500l-5 5',
};
function icon(d) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', d);
  for (const [k, v] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' })) p.setAttribute(k, v);
  s.append(p); return s;
}

let leaveTimer;
function renderBar() {
  const v = view, muted = audio.isMuted();
  const leave = () => {
    if (ui.leaveArmed) return goHome();
    ui.leaveArmed = true; toast(t('leaveSure'));
    clearTimeout(leaveTimer); leaveTimer = setTimeout(() => { ui.leaveArmed = false; }, 2500);
  };
  $('bar').replaceChildren(...[
    h('span.where', null, v?.round && v.phase !== 'final' ? t('round', v.round, v.rounds) : ''),
    h('span.clock', { id: 'clock', role: 'timer', hidden: true }),
    v && voice && h(`button.chip${voice.mic ? '.live' : ''}`, { id: 'mic', type: 'button', 'aria-label': t(!voice.joined ? 'voiceJoin' : voice.mic ? 'micOff' : 'micOn'), onclick: micButton }, icon(voice.mic ? ICON.mic : ICON.micOff)),
    v && h('button.chip', { type: 'button', 'aria-label': t('leave'), onclick: leave }, icon(ICON.exit)),
    h(`button.chip${(v?.round && v.phase !== 'final') || v?.phase === 'haunt' ? '.help' : ''}`, { type: 'button', 'aria-label': t('help'), onclick: showHelp }, '?'),
    h('button.chip', { type: 'button', 'aria-label': t(muted ? 'unmute' : 'mute'), onclick: () => { audio.unlock(); audio.setMuted(!muted); voice?.setOutputMuted(!muted); renderBar(); } }, icon(muted ? ICON.off : ICON.on)),
    h('button.chip', { type: 'button', lang: getLang() === 'en' ? 'und-Mlym' : 'en', onclick: () => { setLang(getLang() === 'en' ? 'ml' : 'en'); haunt?.relabel(); render(); } }, getLang() === 'en' ? 'മലയാളം' : 'English'),
  ].filter(Boolean));
  clock();
}

// An update from another player must not replace a button while a finger is on it, or the tap is lost.
let held = false, stale = false;
$('panel').addEventListener('pointerdown', () => { held = true; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => {
  held = false;
  setTimeout(() => { if (stale && !held) render(); });
});

function render() {
  if (held) { stale = true; return; }
  stale = false;
  const panel = $('panel'), a = document.activeElement;
  const keep = panel.contains(a) ? (a.id ? `#${a.id}` : a.getAttribute('k') && `[k="${CSS.escape(a.getAttribute('k'))}"]`) : null;
  const caret = a?.selectionStart;
  let kids;
  if (!view) kids = SCREENS.home();
  else if (view.round && view.phase !== 'final' && !player(view.meId)?.playing) kids = [h('h2', null, t('round', view.round, view.rounds)), h('p', null, t('watching')), emotes()];
  else kids = SCREENS[view.phase]();
  panel.className = view ? view.phase : 'home';
  panel.replaceChildren(...kids.flat(9).filter(Boolean));
  if (keep) { const el = panel.querySelector(keep); el?.focus({ preventScroll: true }); if (caret != null) try { el?.setSelectionRange?.(caret, caret); } catch {} }
  const pickable = canSuspect() ? view.players.filter((p) => p.playing && p.id !== view.meId && p.id !== view.policeId).map((p) => p.id) : [];
  scene.setSelectable(pickable, pickable.length ? ui.picked ?? view.myVote : view?.phase === 'hunt' ? view.policeId : null);
  document.title = `${t('title')}${view?.code ? ` (${view.code})` : ''}`;
  renderBar();
  if (voice && view) (haunt ?? scene).setVoice(new Set(voice.list.filter((p) => p.mic).map((p) => p.id)), voice.talking);
  layout();
}

function clock() {
  const el = $('clock');
  if (!el) return;
  const show = deadlineAt !== null && ['pick', 'peek', 'hunt', 'result'].includes(view?.phase);
  el.hidden = !show;
  if (!show) return;
  const s = Math.max(0, Math.ceil((deadlineAt - performance.now()) / 1000));
  el.textContent = s;
  el.classList.toggle('low', s <= 5 && view.phase !== 'result');
  if (s <= 5 && s > 0 && s !== lastTick && view.phase === 'hunt') audio.play('tick');
  lastTick = s;
}
setInterval(clock, 200);

function layout() {
  const b = $('panel').getBoundingClientRect(), side = b.top < 5 && b.width < innerWidth - 50;
  scene.setInsets({ top: side ? 70 : 66, bottom: side ? 40 : Math.round(b.height) + 24, left: side ? Math.round(b.width) : 0 });
}
new ResizeObserver(layout).observe($('panel'));
addEventListener('resize', layout);

let toastT;
function toast(msg, stay = false, ms = 3200) {
  clearTimeout(toastT);
  $('toast').textContent = msg;
  if (msg && !stay) toastT = setTimeout(() => { $('toast').textContent = ''; }, ms);
}

function showHelp() {
  const d = $('help'), spooky = view?.settings.game === 'haunt';
  d.replaceChildren(...[h('h2', null, t(spooky ? 'g_haunt' : view ? 'g_police' : 'help')),
    h('ol', null, [1, 2, 3, 4, 5, 6].map((i) => h('li', null, t(`${spooky ? 'hh' : 'help'}${i}`, ROLES.police)))),
    !spooky && h('div.roles', null, Object.entries(ROLES).sort((a, b) => b[1] - a[1]).map(([r, p]) => h('div', null, h('span', null, t(`r_${r}`)), h('b', null, p)))),
    h('button.btn', { type: 'button', onclick: () => d.close(), style: 'width:100%' }, t('close'))].filter(Boolean));
  d.showModal();
}

// Toys in costume around the table while nobody is playing.
function attract() {
  document.body.classList.remove('crowded');
  const cast = ['king', 'farmer', 'thief', 'drummer', 'police', 'queen', 'cook'];
  scene.setSlips(null, false);
  scene.setPlayers(cast.map((r, i) => ({ id: `x${i}`, name: '', color: COLORS[(i * 4 + 2) % 15], playing: true })), 'none');
  scene.resetPose();
  scene.setRoles(Object.fromEntries(cast.map((r, i) => [`x${i}`, r])));
}

setLang(getLang());
attract();
render();
// Come back to the same seat after a refresh.
const seat = JSON.parse(store.get('seat') ?? 'null');
if (!SOLO && seat && (!ui.code || ui.code === seat.code)) { ui.busy = true; net = online({ t: 'rejoin', ...seat }); toast(t('connecting'), true); render(); }
