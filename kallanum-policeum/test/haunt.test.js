import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../shared/engine.js';
import { Haunt, blocked, GATE, UP, DOWN, GHOSTED, ESCAPED, KEY_SPOT } from '../shared/haunt.js';

const game = (n = 2, o = {}) => {
  const events = [];
  const h = new Haunt({ ids: Array.from({ length: n }, (_, i) => `p${i + 1}`), emit: (m) => events.push(m), isBot: () => false, ...o });
  for (const y of h.yakshis) y.wait = 1e9;
  const run = (s) => { for (let t = 0; t < s; t += 0.1) h.step(0.1); };
  return { h, events, run, a: h.players.get('p1'), b: h.players.get('p2') };
};
const at = (p, x, y) => Object.assign(p, { x, y });

test('everyone starts on free floor, for every team size', () => {
  const { h } = game(15);
  for (const p of h.all()) assert.ok(!blocked(p.x, p.y), p.id);
});

test('a whole game: lamps, key, gate, escape', () => {
  const { h, run, a, b } = game(2);
  a.act = true;
  for (const l of h.lamps) { at(a, l.x, l.y); run(6.5); }
  assert.equal(h.stage, 1);
  a.act = false; at(a, ...KEY_SPOT); run(0.2);
  assert.deepEqual([h.stage, h.key.by], [2, 'p1']);
  at(a, GATE.x, GATE.y - 0.4); a.act = true; run(6.5);
  assert.equal(h.stage, 3);
  for (const p of [a, b]) at(p, GATE.x, GATE.row + 0.8);
  run(0.2);
  assert.ok(h.over);
  assert.equal(h.results().out, 2);
});

test('caught, rescued, and becoming a ghost when nobody comes', () => {
  const { h, run, a, b } = game(2);
  const y = h.yakshis[0];
  Object.assign(y, { x: b.x, y: b.y, wait: 0, mode: 'roam' });
  at(a, 2.5, 20.5);
  run(0.2);
  assert.equal(b.st, DOWN);
  Object.assign(y, { x: 30, y: 3, mode: 'sleep', wait: 1e9 });
  at(a, b.x, b.y); a.act = true; run(4.5);
  assert.equal(b.st, UP);
  a.act = false;
  Object.assign(b, { st: DOWN, bleed: 1 }); run(1.5);
  assert.equal(b.st, GHOSTED);
});

test('the key drops where its carrier is caught', () => {
  const { h, run, a } = game(2);
  h.stage = 2; h.key = { by: 'p1' };
  at(a, 5, 9.5); Object.assign(h.yakshis[0], { x: 5.3, y: 9.5, wait: 0, mode: 'roam' });
  run(0.1);
  assert.equal(h.stage, 1);
  assert.ok(Math.hypot(h.key.x - 5, h.key.y - 9.5) < 0.1);
});

test('a nail freezes the Yakshi only when she is close', () => {
  const { h, a } = game(1);
  const y = h.yakshis[0]; y.mode = 'roam'; a.nail = true;
  Object.assign(y, { x: 2, y: 2 }); h.throwNail('p1'); assert.equal(a.nail, true);
  Object.assign(y, { x: a.x + 2, y: a.y }); h.throwNail('p1');
  assert.equal(y.mode, 'stun'); assert.equal(a.nail, false);
});

test('no teleporting, walking through walls, or nonsense positions', () => {
  const { h, a } = game(1);
  const { x, y } = a, move = (nx, ny) => h.input('p1', { x: nx, y: ny, a: 0, f: a.fix });
  move(3, 3); move(NaN, 1); move('5', 5); move(x, 40);
  assert.deepEqual([a.x, a.y], [x, y]);
  move(x + 0.3, y); assert.equal(a.x, x + 0.3);
});

test('room flow: pick the game, play with bots, see results, go back', () => {
  const clock = { t: 0 }, seen = [];
  const room = new Room({ code: '1', now: () => clock.t, send: (id, m) => seen.push(m) });
  const me = room.addPlayer({ name: 'A', token: 'x' }).player.id;
  room.handle(me, { t: 'settings', key: 'game', value: 'haunt' });
  for (let i = 0; i < 4; i++) room.handle(me, { t: 'addBot' });
  room.handle(me, { t: 'start' });
  assert.equal(room.phase, 'haunt');
  const late = room.addPlayer({ name: 'Late', token: 'y' }).player.id;
  assert.ok(room.haunt.players.has(late));
  room.removePlayer(late); // a leaver's seat is played by the computer
  room.setConnected(me, false);
  for (let i = 0; i < 9000 && room.phase === 'haunt'; i++) { clock.t += 100; room.tick(); }
  assert.equal(room.phase, 'hauntEnd');
  room.setConnected(me, true);
  assert.equal(seen.at(-1).result.rows.length, 6);
  room.handle(me, { t: 'again' });
  assert.equal(room.phase, 'lobby');
  room.handle(me, { t: 'settings', key: 'game', value: 'police' });
  room.handle(me, { t: 'start' });
  assert.equal(room.phase, 'pick');
});
