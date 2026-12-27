import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLevel, settings, rng, shipCells } from '../src/level.js';
import { Sim } from '../src/sim.js';
import { SEATS, seaSide } from '../src/layout.js';
import { shipPose, overlap } from '../src/traffic.js';
import { KINDS, kindOf } from '../src/fleet.js';
import { THEMES, themeFor } from '../src/themes.js';

const LEVELS = 60, DT = 1 / 30;
const busy = (sim) => sim.berths.filter((b) => b.ship).length;

function play(level, choose, limit = 1500) {
  const sim = new Sim(level);
  while (sim.status === 'playing' && sim.time < limit) { choose(sim); sim.step(DT); sim.events.length = 0; }
  return sim;
}

test('levels are well formed', () => {
  for (let n = 1; n <= LEVELS; n++) {
    const l = makeLevel(n), cells = l.ships.flatMap(shipCells).map(String);
    assert.equal(new Set(cells).size, cells.length, `level ${n} overlaps`);
    assert.ok(l.ships.length >= settings(n).ships * 0.8, `level ${n} only has ${l.ships.length} ships`);
    const seats = {}, people = {};
    l.ships.forEach((s) => (seats[s.color] = (seats[s.color] || 0) + s.seats));
    l.sequence.forEach((c) => (people[c] = (people[c] || 0) + 1));
    assert.deepEqual(people, seats, `level ${n} seats and passengers differ`);
  }
});

test('every level can be won with the free berths and no boosters', () => {
  for (let n = 1; n <= LEVELS; n++) {
    const level = makeLevel(n);
    let i = 0;
    const sim = play(level, (s) => {
      if (i < level.solution.length && busy(s) < level.open) assert.equal(s.tap(s.ships[level.solution[i++]]), 'sail', `level ${n} step ${i}`);
    });
    assert.equal(sim.status, 'won', `level ${n} ended ${sim.status}`);
  }
});

test('careless play always reaches a result, and boosters keep totals balanced', () => {
  let jams = 0;
  for (let n = 1; n <= 40; n++) {
    const rand = rng(n), level = makeLevel(n);
    const careless = (s) => { const o = s.ships.filter((x) => x.state === 'anchored' && !s.blocker(x)); if (o.length && s.freeBerth() >= 0) s.tap(o[Math.floor(rand() * o.length)]); };
    const sim = play(level, careless);
    assert.ok(['won', 'jammed'].includes(sim.status), `level ${n} hung`);
    if (sim.status === 'jammed') jams++;

    // The same careless player, rescued by boosters at every jam, must be able to finish.
    const s = new Sim(level);
    let uses = 0;
    while (s.status !== 'won' && s.time < 3000) {
      careless(s);
      if (s.status === 'jammed') {
        uses++;
        if (uses % 3 === 0) s.repaint(rand);
        const lift = s.ships.find((x) => s.canAirlift(x));
        if (uses % 2 && lift) s.airlift(lift); else s.muster();
      }
      s.step(DT); s.events.length = 0;
    }
    assert.equal(s.status, 'won', `level ${n} with boosters`);
    assert.ok(s.ships.every((x) => x.aboard === x.seats));
  }
  console.log(`careless player jammed on ${jams} of 40 levels`);
  assert.ok(jams > 5, 'the game should punish careless play');
});

test('blocked ships stay put and extra berths clear a jam', () => {
  const s = new Sim(makeLevel(5));
  const blocked = s.ships.find((x) => s.blocker(x));
  assert.equal(s.tap(blocked), 'blocked');
  assert.equal(blocked.state, 'anchored');
  s.status = 'jammed';
  assert.ok(s.openBerth() && s.openBerth() && s.openBerth());
  assert.equal(s.openBerth(), false);
  assert.equal(s.status, 'playing');
});

test('ship type never changes capacity, and every type appears', () => {
  const lengths = Object.entries(KINDS).flatMap(([len, kinds]) => kinds.map((k) => [k, len]));
  assert.equal(new Set(lengths.map(([k]) => k)).size, lengths.length, 'a ship type belongs to one length only');
  for (const theme of THEMES.keys()) {
    const seen = new Set();
    for (let n = theme * 10 + 1; n <= theme * 10 + 10; n++) for (const s of makeLevel(n).ships) {
      const kind = kindOf(n, s);
      assert.ok(KINDS[s.len].includes(kind));
      assert.equal(s.seats, SEATS[s.len]);
      seen.add(kind);
    }
    assert.equal(seen.size, lengths.length);
  }
});

test('locations change every ten harbours', () => {
  assert.equal(themeFor(1).id, 'home');
  assert.equal(themeFor(10).id, 'home');
  assert.equal(themeFor(11).id, 'lagoon');
  assert.equal(themeFor(20).id, 'lagoon');
  assert.ok(themeFor(999));
});

test('ships under way keep clear of every other ship', () => {
  for (let n = 1; n <= LEVELS; n++) for (const every of [4, 12, 25]) {
    let turn = 0, frame = 0;
    const sim = play(makeLevel(n), (s) => {
      if (frame++ % every === 0 && turn < s.ships.length && busy(s) < s.level.open) s.tap(s.ships[s.level.solution[turn++]]);
      const afloat = s.ships.filter((x) => x.state !== 'gone' && x.state !== 'lifting').map((x) => [x, shipPose(x, s.geo)]);
      const moving = afloat.filter(([x]) => x.state === 'sailing' || x.state === 'departing');
      for (const [a, pa] of moving) for (const [b, pb] of afloat) {
        if (a !== b) assert.ok(overlap(pa, a.len, pb, b.len) < 0.2, `level ${n}: ships ${a.id} (${a.state}) and ${b.id} (${b.state}) collide`);
      }
    });
    assert.equal(sim.status, 'won', `level ${n}`);
  }
});

test('arriving ships stay inside the water the camera shows', () => {
  for (let n = 1; n <= LEVELS; n++) {
    let turn = 0;
    play(makeLevel(n), (s) => {
      if (turn < s.ships.length && busy(s) < s.level.open) s.tap(s.ships[s.level.solution[turn++]]);
      for (const x of s.ships) if (x.state === 'sailing') {
        const p = shipPose(x, s.geo), l = (x.len - 0.16) / 2 * p.scale, w = 0.24 * p.scale, a = Math.abs(Math.sin(p.rot)), c = Math.abs(Math.cos(p.rot));
        assert.ok(Math.abs(p.x) + l * a + w * c < seaSide(s.geo, p.z) + 0.1, `level ${n}: ship ${x.id} leaves the side`);
        assert.ok(p.z + l * c + w * a < s.geo.sea.low + 0.1, `level ${n}: ship ${x.id} goes under the buttons`);
      }
    });
  }
});
