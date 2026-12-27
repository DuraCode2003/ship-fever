import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLevel, settings, rng, shipCells } from '../src/level.js';
import { Sim } from '../src/sim.js';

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
