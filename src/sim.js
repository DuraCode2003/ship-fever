// Game rules only: no DOM, no three.js. The view reads this state and drains `events`.
import {
  SEATS, DIRS, BERTHS, OPEN_BERTHS, LOOP, BOARD_FROM, BOARD_TO, ENTRIES,
  boardGeometry,
} from './layout.js';
import { shipCells } from './level.js';
import { arrival, departure, clearWait } from './traffic.js';

const WALK = 0.45, BERTH_FREE_AT = 0.7, LIFT = 2.4, JAM_DELAY = 2.5;
const mod1 = (v) => ((v % 1) + 1) % 1;

export class Sim {
  constructor(level) {
    this.level = level;
    this.geo = boardGeometry(level);
    this.time = 0;
    this.offset = 0;
    this.status = 'playing';
    this.jam = 0;
    this.events = [];
    this.walkers = [];
    this.slots = Array(LOOP.slots).fill(null);
    this.berths = Array.from({ length: BERTHS }, (_, i) => ({ open: i < OPEN_BERTHS, ship: null }));
    this.grid = new Map();
    this.ships = level.ships.map((s) => ({ ...s, hidden: s.fog, state: 'anchored', t: 0, booked: 0, aboard: 0, berth: -1 }));
    for (const s of this.ships) for (const [x, y] of shipCells(s)) this.grid.set(y * level.cols + x, s);
    let q = 0, run = 0;
    this.queue = level.sequence.map((color, id) => {
      if (id && (color !== level.sequence[id - 1] || run >= 6)) { q ^= 1; run = 0; }
      run++;
      return { id, color, q };
    });
    this.reveal();
  }

  emit(type, data) { this.events.push({ type, ...data }); }
  shipAt(x, y) { return x < 0 || y < 0 || x >= this.level.cols || y >= this.level.rows ? null : this.grid.get(y * this.level.cols + x) || null; }

  blocker(ship) {
    const [dx, dy] = DIRS[ship.dir];
    let gap = 0;
    for (let x = ship.x + dx, y = ship.y + dy; x >= 0 && y >= 0 && x < this.level.cols && y < this.level.rows; x += dx, y += dy, gap++) {
      const other = this.shipAt(x, y);
      if (other) return { ship: other, gap };
    }
    return null;
  }

  reveal() {
    for (const s of this.ships) if (s.hidden && s.state === 'anchored' && !this.blocker(s)) { s.hidden = false; this.emit('reveal', { ship: s }); }
  }
  unmoor(ship) { for (const [x, y] of shipCells(ship)) this.grid.delete(y * this.level.cols + x); this.reveal(); }
  freeBerth() { return this.berths.findIndex((b) => b.open && !b.ship); }
  slotPos(i) { return mod1(i / LOOP.slots + this.offset); }

  tap(ship) {
    if (this.status !== 'playing' || ship.state !== 'anchored') return 'ignored';
    const hit = this.blocker(ship);
    if (hit) { this.emit('bump', { ship, other: hit.ship, gap: hit.gap }); return 'blocked'; }
    const berth = this.freeBerth();
    if (berth < 0) { this.emit('full', { ship }); return 'full'; }
    this.berths[berth].ship = ship;
    this.getUnderWay(ship, 'sailing', arrival(ship, this.geo, berth, this.ships.filter((s) => s.state === 'anchored')));
    ship.berth = berth;
    this.unmoor(ship);
    this.emit('sail', { ship });
    return 'sail';
  }

  // Starts a move once the channel is clear of ships already sailing.
  getUnderWay(ship, state, move) {
    const others = this.ships.filter((s) => s !== ship && (s.state === 'sailing' || s.state === 'departing'));
    const wait = clearWait(move, ship.len, others, this.geo);
    Object.assign(ship, { state, move, wait, t: 0, dur: wait + move.dur });
  }

  openBerth() {
    const b = this.berths.findIndex((x) => !x.open);
    if (b < 0 || this.status === 'won') return false;
    this.berths[b].open = true;
    this.resume();
    this.emit('berth', { berth: b });
    return true;
  }
  resume() { if (this.status === 'jammed') this.status = 'playing'; this.jam = 0; }

  board(passenger, ship, from) {
    ship.booked++;
    this.walkers.push({ passenger, ship, t: 0, from });
  }

  // Takes waiting passengers of one colour: the loop first, then the queues.
  collect(ship) {
    for (let i = 0; i < this.slots.length && ship.booked < ship.seats; i++) {
      const p = this.slots[i];
      if (p && p.color === ship.color) { this.slots[i] = null; this.board(p, ship, 'loop'); }
    }
    for (let i = 0; i < this.queue.length && ship.booked < ship.seats;) {
      if (this.queue[i].color === ship.color) this.board(this.queue.splice(i, 1)[0], ship, 'queue');
      else i++;
    }
  }

  canMuster() { return this.status !== 'won' && this.ships.some((s) => s.state === 'docked' && s.booked < s.seats); }
  muster() {
    if (!this.canMuster()) return false;
    for (const s of this.ships) if (s.state === 'docked') this.collect(s);
    this.resume();
    this.emit('muster', {});
    return true;
  }

  canAirlift(ship) { return this.status !== 'won' && ship.state === 'anchored' && !ship.hidden; }
  airlift(ship) {
    if (!this.canAirlift(ship)) return false;
    Object.assign(ship, { state: 'lifting', t: 0, dur: LIFT });
    this.unmoor(ship);
    this.collect(ship);
    this.resume();
    this.emit('airlift', { ship });
    return true;
  }

  // Swaps colours between ships of equal size, so passenger totals still match.
  canRepaint() { return this.status !== 'won' && this.ships.filter((s) => s.state === 'anchored').length > 1; }
  repaint(random = Math.random) {
    if (!this.canRepaint()) return false;
    const pool = this.ships.filter((s) => s.state === 'anchored'), changed = new Set(), fixed = new Set();
    const swap = (a, b) => { [a.color, b.color] = [b.color, a.color]; changed.add(a).add(b); };
    for (const len of Object.keys(SEATS)) {
      const group = pool.filter((s) => s.len === +len);
      for (let i = group.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); if (group[i].color !== group[j].color) swap(group[i], group[j]); }
    }
    // Then give ships that can already leave the colours that are waiting first.
    const want = [...new Set([...this.slots.filter(Boolean), ...this.queue].map((p) => p.color))];
    for (const color of want) {
      const donor = (s) => pool.find((o) => o !== s && !fixed.has(o) && o.len === s.len && o.color === color);
      const s = pool.find((x) => !fixed.has(x) && !this.blocker(x) && (x.color === color || donor(x)));
      if (!s) continue;
      if (s.color !== color) swap(s, donor(s));
      fixed.add(s);
    }
    this.emit('repaint', { ships: [...changed] });
    return changed.size > 0;
  }

  step(dt) {
    if (this.status === 'won') return;
    this.time += dt;
    const before = this.offset;
    this.offset = before + dt / LOOP.lap;

    for (const s of this.ships) {
      if (s.state === 'anchored' || s.state === 'gone') continue;
      s.t += dt;
      if (s.state === 'sailing' && s.t >= s.dur) { s.state = 'docked'; s.t = 0; s.since = this.time; this.emit('dock', { ship: s }); }
      else if (s.state === 'docked' && s.aboard === s.seats) { this.getUnderWay(s, 'departing', departure(s, s.berth)); this.emit('depart', { ship: s }); }
      else if (s.state === 'departing' && s.berth >= 0 && s.t >= s.wait + BERTH_FREE_AT) { this.berths[s.berth].ship = null; s.berth = -1; }
      else if ((s.state === 'departing' || s.state === 'lifting') && s.t >= s.dur) s.state = 'gone';
    }

    const docked = this.ships.filter((s) => s.state === 'docked').sort((a, b) => a.since - b.since);
    for (let i = 0; i < this.slots.length; i++) {
      const base = i / LOOP.slots, pos = mod1(base + this.offset), prev = mod1(base + before);
      const p = this.slots[i];
      if (p) {
        if (pos < BOARD_FROM || pos > BOARD_TO) continue;
        const ship = docked.find((s) => s.color === p.color && s.booked < s.seats);
        if (ship) { this.slots[i] = null; this.board(p, ship, 'loop'); }
      } else if (this.queue.length) {
        // One shared order across both queues keeps the authored sequence intact.
        const e = ENTRIES[this.queue[0].q];
        if (prev < e && pos >= e) this.slots[i] = this.queue.shift();
      }
    }

    this.walkers = this.walkers.filter((w) => {
      w.t += dt / WALK;
      if (w.t < 1) return true;
      w.ship.aboard++;
      this.emit('aboard', { ship: w.ship });
      return false;
    });

    if (this.ships.every((s) => s.state === 'gone')) { this.status = 'won'; this.emit('won', {}); return; }
    if (this.status !== 'playing') return;
    this.jam = this.isStuck() ? this.jam + dt : 0;
    if (this.jam >= JAM_DELAY) { this.status = 'jammed'; this.emit('jammed', {}); }
  }

  isStuck() {
    if (this.walkers.length || this.freeBerth() >= 0) return false;
    const berthed = this.berths.filter((b) => b.ship).map((b) => b.ship);
    if (berthed.some((s) => s.state !== 'docked')) return false;
    if (this.queue.length && this.slots.some((p) => !p)) return false;
    return !this.slots.some((p) => p && berthed.some((s) => s.color === p.color && s.booked < s.seats));
  }
}
