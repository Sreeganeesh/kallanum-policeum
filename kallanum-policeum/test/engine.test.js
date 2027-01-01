import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, ROLES, rolesFor } from '../shared/engine.js';

function setup(n, settings = {}) {
  const clock = { t: 1000 };
  const views = {};
  const room = new Room({ code: '1234', now: () => clock.t, send: (id, m) => { if (m.t === 'state') views[id] = m; } });
  for (let i = 0; i < n; i++) room.addPlayer({ name: `P${i}`, token: `t${i}` });
  Object.assign(room.settings, settings);
  return { room, clock, views, ids: room.players.map((p) => p.id) };
}
const toHunt = (s) => {
  s.room.handle(s.room.hostId, { t: 'start' });
  for (const id of s.ids) s.room.handle(id, { t: 'pick' });
  s.room.handle(s.room.round.policeId, { t: 'announce' });
  assert.equal(s.room.phase, 'hunt');
};
const reveal = (s) => { assert.equal(s.room.phase, 'reveal'); s.clock.t += 7000; s.room.tick(); };

test('every table size has exactly one police and one thief', () => {
  for (let n = 3; n <= 15; n++) {
    const r = rolesFor(n);
    assert.equal(new Set(r).size, n);
    assert.ok(r.includes('police') && r.includes('thief') && r.includes('king'));
  }
});

test('catching the thief: everyone keeps their points, right voters get +10', () => {
  const s = setup(5);
  toHunt(s);
  const r = s.room.round;
  const innocents = s.ids.filter((id) => id !== r.policeId && id !== r.thiefId);
  s.room.handle(innocents[0], { t: 'vote', id: r.thiefId });
  s.room.handle(innocents[1], { t: 'vote', id: innocents[0] });
  s.room.handle(innocents[2], { t: 'vote', id: r.thiefId });
  s.room.handle(r.thiefId, { t: 'vote', id: innocents[0] });
  s.room.handle(r.policeId, { t: 'accuse', id: r.thiefId });
  reveal(s);
  const score = (id) => s.room.get(id).score;
  assert.equal(score(r.policeId), ROLES.police);
  assert.equal(score(r.thiefId), 0);
  assert.equal(score(innocents[0]), ROLES[r.roleOf[innocents[0]]] + 10);
  assert.equal(score(innocents[1]), ROLES[r.roleOf[innocents[1]]]);
});

test('wrong guess: thief takes the police points', () => {
  const s = setup(4, { crowd: false });
  toHunt(s);
  const r = s.room.round;
  s.room.handle(r.policeId, { t: 'accuse', id: s.ids.find((id) => id !== r.policeId && id !== r.thiefId) });
  reveal(s);
  assert.equal(s.room.get(r.policeId).score, 0);
  assert.equal(s.room.get(r.thiefId).score, ROLES.police);
});

test('no accusation before time runs out: thief escapes', () => {
  const s = setup(4);
  toHunt(s);
  s.clock.t += 46000; s.room.tick();
  reveal(s);
  assert.equal(s.room.round.caught, false);
});

test('players never receive secrets they should not see', () => {
  const s = setup(6);
  toHunt(s);
  const r = s.room.round;
  s.room.handle(r.policeId, { t: 'accuse', id: r.thiefId });
  s.room.handle(r.thiefId, { t: 'vote', id: s.ids.find((x) => x !== r.thiefId && x !== r.policeId) });
  for (const id of s.ids) {
    const v = s.views[id];
    assert.equal(v.myRole, r.roleOf[id]);
    assert.equal(v.thiefId, undefined);
    if (id !== r.policeId) assert.equal(v.accused, undefined);
    for (const p of v.players) { assert.equal(p.role, undefined); assert.equal(p.vote, undefined); }
  }
});

test('cheating messages are ignored', () => {
  const s = setup(4);
  s.room.handle(s.ids[1], { t: 'start' });
  assert.equal(s.room.phase, 'lobby');
  s.room.handle(s.ids[0], { t: 'settings', key: 'rounds', value: 9999 });
  s.room.handle(s.ids[0], { t: 'settings', key: '__proto__', value: 1 });
  assert.equal(s.room.settings.rounds, 5);
  toHunt(s);
  const r = s.room.round;
  s.room.handle(r.thiefId, { t: 'accuse', id: r.policeId });
  s.room.handle(r.thiefId, { t: 'vote', id: r.thiefId });
  s.room.handle(r.policeId, { t: 'vote', id: r.thiefId });
  s.room.handle(r.policeId, { t: 'accuse', id: r.policeId });
  assert.equal(r.decided, false);
  assert.deepEqual(r.votes, {});
});

test('two players cannot take the same slip', () => {
  const s = setup(4);
  s.room.handle(s.ids[0], { t: 'start' });
  s.room.handle(s.ids[0], { t: 'pick', slip: 2 });
  s.room.handle(s.ids[1], { t: 'pick', slip: 2 });
  assert.equal(s.room.round.roleOf[s.ids[1]], undefined);
});

test('bot matches of every size finish, even when people leave or drop out', () => {
  for (let n = 3; n <= 15; n++) {
    const s = setup(1, { rounds: 3 });
    while (s.room.players.length < n) s.room.handle(s.ids[0], { t: 'addBot' });
    s.room.handle(s.ids[0], { t: 'start' });
    s.clock.t += 1000;
    if (n % 2) s.room.setConnected(s.ids[0], false); else s.room.removePlayer(s.ids[0]);
    for (let i = 0; i < 3000 && s.room.phase !== 'final'; i++) { s.clock.t += 200; s.room.tick(); }
    assert.equal(s.room.phase, 'final', `n=${n}`);
  }
});

test('host leaving hands the room to someone else; late joiners play from the next round', () => {
  const s = setup(4, { crowd: false });
  toHunt(s);
  s.room.addPlayer({ name: 'Late', token: 'x' });
  const late = s.room.players.at(-1).id;
  assert.equal(s.views[late].myRole, null);
  s.room.removePlayer(s.ids[0]);
  assert.equal(s.room.hostId, s.ids[1]);
  for (let i = 0; i < 400 && s.room.roundNo < 2; i++) { s.clock.t += 500; s.room.tick(); }
  assert.ok(s.room.round.ids.includes(late));
  assert.ok(!s.room.round.ids.includes(s.ids[0]));
});
