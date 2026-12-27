// How ships move, and how they keep clear of each other. Pure geometry: the rules wait on
// these times and the view draws these poses, so what is tested is what is seen.
import { DIRS, CHANNEL_Z, BERTH_BOW_Z, berthX, berthZ, shipCenter, makePath, samplePath, seaSide } from './layout.js';

const SAIL_SPEED = 11, BACK_SPEED = 6.5, AWAY = 16, CLEARANCE = 0, TICK = 0.03, MAX_WAIT = 6;
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => t * t * (3 - 2 * t);
const HEADING = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
// Hull ends follow the path a little inboard of bow and stern, like a wheelbase.
const reach = (len) => (len - 0.16) * 0.4;

// Finds a way round the board that touches no anchored ship and stays on screen. A long ship
// cannot turn at full size between packed rows, so it draws in while rounding the board,
// by as little as will do, and is back to full size at its berth.
export function arrival(ship, g, berth, anchored = []) {
  const [x, z] = shipCenter(ship, g), [dx, dz] = DIRS[ship.dir], bx = berthX(berth), from = reach(ship.len) * g.cell, to = reach(ship.len);
  const start = [x - dx * from, z - dz * from], end = [[bx, CHANNEL_Z], [bx, berthZ(ship.len) - to]];
  const near = anchored.filter((s) => s !== ship).map((s) => [shipPose(s, g), s.len]);
  const build = (mid, dip) => {
    const path = makePath([start, ...mid, ...end]);
    return { kind: 'arrive', path, len: ship.len, cell: g.cell, from, to, dip, dur: (path.length - from - to) / SAIL_SPEED + 0.4 };
  };
  if (ship.dir === 0) return build([[x, CHANNEL_Z]], 1);
  const sides = ship.dir === 1 ? [1] : ship.dir === 3 ? [-1] : (x || bx) < 0 ? [-1, 1] : [1, -1];
  let best, least = Infinity;
  for (let dip = 1; dip > 0.44; dip -= 0.1) {
    const beam = 0.4 * g.cell * dip;
    for (let off = beam + 0.1; off < 2.6; off += 0.15) for (const sign of sides) {
      const s = sign * (g.w / 2 + off);
      if (g.w / 2 + off + beam > seaSide(g, g.z)) continue;
      for (let deep = ship.dir === 2 ? beam + 0.1 : 9; deep < 9.1; deep += 0.15) {
        const low = g.z + g.h + deep;
        if (ship.dir === 2 && low + beam > g.sea.low) break;
        const move = build(ship.dir === 2 ? [[x, low], [s, low], [s, CHANNEL_Z]] : [[s, z], [s, CHANNEL_Z]], dip);
        const fault = trouble(move, near, g, least);
        if (fault <= 0) return move;
        if (fault < least) { least = fault; best = move; }
      }
    }
  }
  return best;
}
// How far a move strays off screen or into an anchored ship; stops once it is worse than `limit`.
function trouble(move, near, g, limit) {
  let worst = 0;
  for (let t = 0; t <= move.dur && worst < limit; t += 0.04) {
    const p = poseOf(move, t), l = (move.len - 0.16) / 2 * p.scale, w = 0.4 * p.scale, s = Math.abs(Math.sin(p.rot)), c = Math.abs(Math.cos(p.rot));
    worst = Math.max(worst, Math.abs(p.x) + l * s + w * c * 0.6 - seaSide(g, p.z), p.z + l * c + w * s * 0.6 - g.sea.low);
    for (const [q, len] of near) worst = Math.max(worst, overlap(p, move.len, q, len) - 0.04);
  }
  return worst;
}

// Reverse out of the berth into the channel, then sail off forwards on the nearer side.
export function departure(ship, berth) {
  const bx = berthX(berth), side = bx < 0 ? -1 : 1, h = reach(ship.len);
  const path = makePath([[bx, berthZ(ship.len) - h], [bx, CHANNEL_Z], [bx - side * (2 * h + 1), CHANNEL_Z]]);
  const back = path.length / BACK_SPEED + 0.25;
  return { kind: 'depart', path, len: ship.len, side, h, back, dur: back + 1.3 };
}

const between = (front, rear, scale) => {
  const dx = front.x - rear.x, dz = front.z - rear.z;
  return { x: (front.x + rear.x) / 2, z: (front.z + rear.z) / 2, rot: Math.atan2(-dx, -dz), scale };
};
export function poseOf(m, time) {
  if (m.kind === 'arrive') {
    const k = clamp01(time / m.dur), run = m.path.length - m.from - m.to, gone = (0.3 * k + 0.7 * ease(k)) * run;
    const small = 1 - (1 - m.dip) * ease(clamp01(gone / 1.6)) * ease(clamp01((run - gone) / 4));
    const h = (m.from + (m.to - m.from) * k) * small, scale = (m.cell + (1 - m.cell) * k) * small, s = m.from + gone;
    return between(samplePath(m.path, s + h), samplePath(m.path, s - h), scale);
  }
  const k = ease(clamp01(time / m.back)), s = m.h + k * (m.path.length - 2 * m.h);
  const p = between(samplePath(m.path, s - m.h), samplePath(m.path, s + m.h), 1);
  p.x += m.side * clamp01((time - m.back) / (m.dur - m.back)) ** 2 * AWAY;
  return p;
}

export function shipPose(ship, g, t = ship.t) {
  if (ship.state === 'sailing' || ship.state === 'departing') return poseOf(ship.move, t - ship.wait);
  if (ship.state === 'docked') return { x: berthX(ship.berth), z: berthZ(ship.len), rot: 0, scale: 1 };
  const [x, z] = shipCenter(ship, g);
  return { x, z, rot: HEADING[ship.dir], scale: g.cell };
}

// How deeply two hulls overlap; zero or less means clear water between them.
export function overlap(a, la, b, lb) {
  const ra = (la - 0.16) / 2 * a.scale, rb = (lb - 0.16) / 2 * b.scale, dx = a.x - b.x, dz = a.z - b.z;
  if (Math.hypot(dx, dz) > ra + rb + 1) return -1;
  const wa = 0.4 * a.scale, wb = 0.4 * b.scale, sa = Math.sin(a.rot), ca = Math.cos(a.rot), sb = Math.sin(b.rot), cb = Math.cos(b.rot);
  let depth = Infinity;
  for (const [x, z] of [[sa, ca], [ca, -sa], [sb, cb], [cb, -sb]]) {
    const ext = ra * Math.abs(sa * x + ca * z) + wa * Math.abs(ca * x - sa * z) + rb * Math.abs(sb * x + cb * z) + wb * Math.abs(cb * x - sb * z);
    depth = Math.min(depth, ext - Math.abs(dx * x + dz * z));
  }
  return depth;
}

// The shortest wait that keeps this move clear of every ship already under way.
// If nothing is fully clear, the wait with the least contact wins, sooner rather than later.
export function clearWait(move, len, others, g) {
  let best = 0, bestCost = Infinity;
  for (let wait = 0; wait < MAX_WAIT && wait * 0.05 < bestCost; wait += 0.1) {
    let worst = 0;
    for (const o of others) {
      const end = Math.max(wait + move.dur, o.wait + o.move.dur - o.t);
      for (let t = 0; t <= end; t += TICK) {
        if (o.state === 'departing' && o.t + t >= o.wait + o.move.dur) break;
        if (move.kind === 'depart' && t >= wait + move.dur) break;
        worst = Math.max(worst, overlap(poseOf(move, t - wait), len, shipPose(o, g, o.t + t), o.len));
      }
      if (worst > 0 && worst + wait * 0.05 >= bestCost) break;
    }
    if (worst <= 0) return wait;
    if (worst + wait * 0.05 < bestCost) { bestCost = worst + wait * 0.05; best = wait; }
  }
  return best;
}
