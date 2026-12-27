// Shared world geometry. x is right, z is toward the player, the board's top edge is z = BOARD_Z.
export const COLORS = [
  { name: 'red', hex: '#e23b3b' }, { name: 'blue', hex: '#2b5fd9' },
  { name: 'yellow', hex: '#ffd02b' }, { name: 'green', hex: '#2f9e44' },
  { name: 'purple', hex: '#8b4bd1' }, { name: 'orange', hex: '#ff8426' },
  { name: 'pink', hex: '#ff8fc0' }, { name: 'brown', hex: '#85543a' },
  { name: 'cream', hex: '#fff3d6' }, { name: 'slate', hex: '#38404d' },
];
export const SEATS = { 2: 4, 3: 6, 4: 10 };
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west

export const BERTHS = 7;
export const OPEN_BERTHS = 4;
// Free berths sit in the middle; the locked ones are at the ends.
export const BERTH_SLOTS = [2, 3, 4, 1, 5, 0, 6];
export const berthX = (i) => (BERTH_SLOTS[i] - 3) * 1.46;
export const BERTH_BOW_Z = -5.1;
export const QUAY_Z = -5.35;
export const CHANNEL_Z = 0.1;
export const BOARD_Z = 2.05;
export const berthZ = (len) => BERTH_BOW_Z + len / 2;

// Passenger loop: a stadium. Distance 0 is the left end of the straight beside the berths.
export const LOOP = { half: 3.4, r: 1.25, z: -8.1, slots: 36, lap: 8 };
const S = LOOP.half * 2, A = Math.PI * LOOP.r;
export const LOOP_LEN = 2 * S + 2 * A;
export const BOARD_FROM = 0, BOARD_TO = S / LOOP_LEN;
export const ENTRIES = [(S + A + LOOP.half + 2.2) / LOOP_LEN, (S + A + LOOP.half - 2.2) / LOOP_LEN];

export function loopPoint(p) {
  let d = (((p % 1) + 1) % 1) * LOOP_LEN;
  const { half, r, z } = LOOP;
  if (d < S) return [-half + d, z + r];
  d -= S;
  if (d < A) { const a = Math.PI / 2 - d / r; return [half + Math.cos(a) * r, z + Math.sin(a) * r]; }
  d -= A;
  if (d < S) return [half - d, z - r];
  d -= S;
  const a = -Math.PI / 2 - d / r;
  return [-half + Math.cos(a) * r, z + Math.sin(a) * r];
}

// Queue 0 comes in from the left, queue 1 from the right.
export function queuePoint(q, i) {
  const side = q ? 1 : -1, z0 = LOOP.z - LOOP.r;
  const d = 0.55 + i * 0.42;
  if (d < 1.1) return [side * 2.2, z0 - d];
  return [side * (2.2 + d - 1.1), z0 - 1.1];
}

const SEA_SIDE = 0.9, SEA_LOW = 0.9;
// Perspective shows a little more width the further away the water is.
export const seaSide = (g, z) => g.sea.side + 0.045 * (g.sea.low - z);

// The board is scaled to the water the ships really use, not to the whole generator grid.
// Empty rows and columns block nothing, so the puzzle is unchanged and every ship is drawn larger.
export function boardGeometry(level) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of level.ships) {
    const [dx, dy] = DIRS[s.dir], tx = s.x - dx * (s.len - 1), ty = s.y - dy * (s.len - 1);
    x0 = Math.min(x0, s.x, tx); x1 = Math.max(x1, s.x, tx); y0 = Math.min(y0, s.y, ty); y1 = Math.max(y1, s.y, ty);
  }
  const cols = x1 - x0 + 1, rows = y1 - y0 + 1, cell = Math.min(10.6 / cols, 13.6 / rows, 1.4);
  const w = cols * cell, h = rows * cell;
  // Open water the camera always shows: ships under way stay inside it.
  return { cell, x0, y0, w, h, z: BOARD_Z, sea: { side: w / 2 + SEA_SIDE, low: BOARD_Z + h + SEA_LOW } };
}

export function shipCenter(ship, g) {
  const [dx, dz] = DIRS[ship.dir];
  // ship.x, ship.y is the bow cell; the hull trails behind it.
  const back = (ship.len - 1) / 2;
  return [(ship.x - g.x0 + 0.5 - dx * back) * g.cell - g.w / 2, g.z + (ship.y - g.y0 + 0.5 - dz * back) * g.cell];
}

// Rounds the corners of a polyline and records distances so it can be sampled at even speed.
export function makePath(points, radius = 0.25) {
  const pts = points.filter((p, i) => !i || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 1e-4);
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(radius, la / 2, lc / 2);
    const p = [b[0] + (a[0] - b[0]) * r / la, b[1] + (a[1] - b[1]) * r / la];
    const q = [b[0] + (c[0] - b[0]) * r / lc, b[1] + (c[1] - b[1]) * r / lc];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], u * u * p[1] + 2 * u * t * b[1] + t * t * q[1]]);
    }
  }
  if (pts.length > 1) out.push(pts[pts.length - 1]);
  const d = [0];
  for (let i = 1; i < out.length; i++) d.push(d[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  return { pts: out, d, length: d[d.length - 1] };
}

export function samplePath(path, dist) {
  const { pts, d } = path, s = Math.max(0, Math.min(path.length, dist));
  let i = 1;
  while (i < d.length - 1 && d[i] < s) i++;
  const a = pts[i - 1], b = pts[i], t = (s - d[i - 1]) / (d[i] - d[i - 1] || 1);
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: b[0] - a[0], dz: b[1] - a[1] };
}
