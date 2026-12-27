import { SEATS, DIRS, COLORS } from './layout.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function settings(n) {
  const rough = n > 4 && n % 5 === 0;
  const s = Math.min(1, (n - 1) / 24);
  return {
    rough,
    cols: Math.min(10, 6 + Math.floor((n + 1) / 2)),
    rows: Math.min(12, 6 + Math.floor((n + 1) / 2)),
    ships: Math.round(8 + 28 * Math.min(1, (n - 1) / 12) + (rough ? 4 : 0)),
    colors: Math.min(COLORS.length, 3 + Math.floor(n / 2.5) + (rough ? 1 : 0)),
    fog: n < 6 ? 0 : 0.1 + 0.2 * s,
    // Ships the passenger order expects to be docked together. Always below the 4 free berths.
    open: n < 3 ? 2 : 3,
    run: n < 4 ? 4 : 2,
  };
}

export const shipCells = (s) => {
  const [dx, dy] = DIRS[s.dir];
  return Array.from({ length: s.len }, (_, k) => [s.x - dx * k, s.y - dy * k]);
};

export function makeLevel(n) {
  const cfg = settings(n), { cols, rows } = cfg;
  const rand = rng(n * 7919 + 17), pick = (a) => a[Math.floor(rand() * a.length)];
  const grid = new Set(), key = (x, y) => y * cols + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
  const free = (x, y) => inside(x, y) && !grid.has(key(x, y));

  // Each new ship must have clear water past all earlier ones, so undoing the
  // placement order is always a valid way to empty the harbour.
  const ships = [];
  while (ships.length < cfg.ships) {
    const wanted = pick([2, 2, 3, 3, 4]);
    let best = null, bestScore = Infinity;
    for (const len of [wanted, 3, 2]) {
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) for (let dir = 0; dir < 4; dir++) {
        const s = { x, y, dir, len };
        const cells = shipCells(s);
        if (!cells.every(([a, b]) => free(a, b))) continue;
        const [dx, dy] = DIRS[dir];
        let a = x + dx, b = y + dy, clear = true;
        while (inside(a, b)) { if (grid.has(key(a, b))) { clear = false; break; } a += dx; b += dy; }
        if (!clear) continue;
        const mid = cells[len >> 1];
        const score = Math.hypot(mid[0] + 0.5 - cols / 2, mid[1] + 0.5 - rows / 2) + rand() * 1.8;
        if (score < bestScore) { bestScore = score; best = s; }
      }
      if (best) break;
    }
    if (!best) break;
    shipCells(best).forEach(([a, b]) => grid.add(key(a, b)));
    ships.push({ id: ships.length, ...best, seats: SEATS[best.len] });
  }

  // Colours follow the solution so ships that are docked together usually differ.
  const solution = ships.map((s) => s.id).reverse(), recent = [];
  for (const id of solution) {
    const options = [...Array(cfg.colors).keys()].filter((c) => !recent.includes(c));
    ships[id].color = pick(options);
    ships[id].fog = rand() < cfg.fog;
    recent.push(ships[id].color);
    if (recent.length >= Math.min(cfg.open, cfg.colors - 1)) recent.shift();
  }

  const order = [...solution], open = [], sequence = [];
  while (order.length || open.length) {
    while (open.length < cfg.open && order.length) { const s = ships[order.shift()]; open.push({ color: s.color, left: s.seats }); }
    const o = pick(open), run = Math.min(o.left, cfg.run + 2 * Math.floor(rand() * 2));
    for (let i = 0; i < run; i++) sequence.push(o.color);
    if (!(o.left -= run)) open.splice(open.indexOf(o), 1);
  }
  return { n, cols, rows, rough: cfg.rough, open: cfg.open, ships, solution, sequence };
}
