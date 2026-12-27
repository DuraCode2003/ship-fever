import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, LOOP, LOOP_LEN, QUAY_Z, BERTHS, berthX, loopPoint, queuePoint } from './layout.js';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, ...extra });
export const M = {
  white: mat('#fffaf0'), glass: mat('#1d3b52', { roughness: 0.25 }), wood: mat('#b98150'), woodDark: mat('#8a5c38'),
  stone: mat('#d9cfbb'), stoneDark: mat('#a99d88'), paving: mat('#ece0c8'), belt: mat('#5b6b78'), beltEdge: mat('#f4e7c5'),
  navy: mat('#12324a'), signal: mat('#ffc928'), red: mat('#cf4a3c'), roof: mat('#c8664a'), leaf: mat('#5d9b57'), rock: mat('#8d8a80'),
  skin: mat('#f3c9a0'), rope: mat('#d8bd8a'),
  fog: mat('#aebcc4'), foam: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42, depthWrite: false }),
};
const hull = COLORS.map((c) => mat(c.hex));
const deck = COLORS.map((c) => mat(new THREE.Color(c.hex).lerp(new THREE.Color('#ffffff'), 0.05)));
export const passengerColors = COLORS.map((c) => new THREE.Color(c.hex));

const flat = (g) => (g.index ? g.toNonIndexed() : g);
const merge = (list) => mergeGeometries(list.map(flat));
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
const tube = (r1, r2, h, x, y, z, n = 14) => new THREE.CylinderGeometry(r1, r2, h, n).translate(x, y + h / 2, z);

function outline(len, beam, grow = 0) {
  const L = len / 2 + grow, b = beam / 2 + grow, s = new THREE.Shape();
  // Shape y becomes -z once laid flat, so the bow is at +y.
  s.moveTo(-b * 0.82, -L);
  s.lineTo(b * 0.82, -L);
  s.quadraticCurveTo(b, -L, b, -L + 0.2);
  s.lineTo(b, L - 0.62);
  s.quadraticCurveTo(b * 0.92, L - 0.2, 0, L);
  s.quadraticCurveTo(-b * 0.92, L - 0.2, -b, L - 0.62);
  s.lineTo(-b, -L + 0.2);
  s.quadraticCurveTo(-b, -L, -b * 0.82, -L);
  return s;
}
function slab(len, beam, y, h, grow = 0) {
  return new THREE.ExtrudeGeometry(outline(len, beam, grow), { depth: h, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(0, y, 0);
}
function arrow(y, z, k) {
  const s = new THREE.Shape();
  [[0, 0.3], [0.27, -0.02], [0.1, -0.02], [0.1, -0.3], [-0.1, -0.3], [-0.1, -0.02], [-0.27, -0.02]].forEach(([a, b], i) => (i ? s.lineTo(a * k, b * k) : s.moveTo(a * k, b * k)));
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, z);
}

// Per hull length: geometry by material role. Units are board cells, bow toward -z.
function shipParts(cells) {
  const len = cells - 0.16, beam = 0.8;
  const p = { hull: [slab(len, beam, 0, 0.3)], white: [slab(len, beam, 0.3, 0.06, 0.02)], deck: [slab(len, beam, 0.36, 0.03, -0.05)], glass: [], arrow: [], foam: [slab(len, beam, 0.01, 0.01, 0.1)] };
  const cabin = (w, h, d, z, y) => {
    p.white.push(box(w, h, d, 0, y, z));
    p.glass.push(box(w + 0.02, h * 0.42, d - 0.12, 0, y + h * 0.36, z), box(w - 0.12, h * 0.42, d + 0.02, 0, y + h * 0.36, z));
    p.deck.push(box(w + 0.05, 0.05, d + 0.05, 0, y + h, z));
  };
  if (cells === 2) {
    cabin(0.54, 0.3, 0.86, 0.22, 0.38);
    p.hull.push(tube(0.09, 0.11, 0.26, 0, 0.7, 0.52));
    p.arrow.push(arrow(0.74, 0.12, 0.85));
  } else if (cells === 3) {
    cabin(0.6, 0.3, 1.7, 0.3, 0.38);
    cabin(0.5, 0.22, 1.0, 0.2, 0.73);
    p.hull.push(tube(0.09, 0.12, 0.3, -0.13, 0.75, 0.92), tube(0.09, 0.12, 0.3, 0.13, 0.75, 0.92));
    p.arrow.push(arrow(1.01, 0.2, 1));
  } else {
    cabin(0.64, 0.3, 2.7, 0.3, 0.38);
    cabin(0.56, 0.24, 2.1, 0.3, 0.73);
    cabin(0.46, 0.2, 1.1, -0.1, 1.02);
    p.hull.push(tube(0.13, 0.16, 0.42, 0, 1.0, 0.72), tube(0.13, 0.16, 0.42, 0, 1.0, 1.12));
    for (const x of [-0.36, 0.36]) for (const z of [-0.5, 0, 0.5, 1]) p.hull.push(box(0.1, 0.09, 0.3, x, 0.7, z));
    p.arrow.push(arrow(1.28, -0.1, 1.1));
  }
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, merge(v)]));
}
const PARTS = { 2: shipParts(2), 3: shipParts(3), 4: shipParts(4) };
const TOP = { 2: 0.8, 3: 1.07, 4: 1.34 };

function drawTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const poly = (n, r, turn = 0, inner = 1) => (g, s) => {
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = turn + (i / n) * Math.PI * 2, k = i % 2 ? r * inner : r; g.lineTo(s / 2 + Math.cos(a) * k * s, s / 2 + Math.sin(a) * k * s); }
  g.closePath();
};
const rect = (x, y, w, h) => (g, s) => { g.beginPath(); g.rect(x * s, y * s, w * s, h * s); };
const H = Math.PI / 2;
const SYMBOLS = [
  poly(40, 0.27), poly(4, 0.34, H / 2), poly(3, 0.36, -H), poly(4, 0.36, -H), poly(10, 0.37, -H, 0.42),
  rect(0.2, 0.4, 0.6, 0.2), rect(0.4, 0.2, 0.2, 0.6), poly(6, 0.32, 0),
  (g, s) => { g.beginPath(); g.rect(0.4 * s, 0.18 * s, 0.2 * s, 0.64 * s); g.rect(0.18 * s, 0.4 * s, 0.64 * s, 0.2 * s); }, poly(3, 0.36, H),
];
const badge = (draw) => drawTexture(96, (g, s) => {
  g.fillStyle = '#12324a'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.49, 0, 7); g.fill();
  g.fillStyle = '#fff'; draw(g, s);
});
export const symbolMaterials = SYMBOLS.map((d) => new THREE.MeshBasicMaterial({ map: badge((g, s) => { d(g, s); g.fill(); }), transparent: true, alphaTest: 0.4 }));
const symbolGeo = new THREE.PlaneGeometry(0.46, 0.46).rotateX(-Math.PI / 2);

const labels = new Map();
export function labelMaterial(text, fill = '#12324a', ink = '#fdf8ec') {
  const key = text + fill;
  if (!labels.has(key)) labels.set(key, new THREE.SpriteMaterial({ depthTest: false, map: drawTexture(128, (g, s) => {
    g.fillStyle = fill; g.beginPath(); g.roundRect(6, 20, s - 12, s - 40, 26); g.fill();
    g.fillStyle = ink; g.font = '800 78px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const [a, b] = text.split('|');
    if (b) { g.font = '800 40px "Barlow Condensed", sans-serif'; g.fillText(a, s / 2, 42); g.font = '800 54px "Barlow Condensed", sans-serif'; g.fillText(b, s / 2, 84); }
    else g.fillText(text, s / 2, s / 2 + 5);
  }) }));
  return labels.get(key);
}

export function buildShip(ship) {
  const g = new THREE.Group(), parts = {};
  for (const [k, geo] of Object.entries(PARTS[ship.len])) {
    const m = new THREE.Mesh(geo, k === 'white' || k === 'arrow' ? M.white : k === 'glass' ? M.glass : M.foam);
    m.castShadow = k === 'hull' || k === 'white' || k === 'deck';
    m.receiveShadow = k !== 'foam';
    g.add((parts[k] = m));
  }
  const symbol = new THREE.Mesh(symbolGeo, symbolMaterials[0]);
  symbol.position.set(0, ship.len === 2 ? 0.42 : 0.44, -ship.len / 2 + 0.55);
  const label = new THREE.Sprite(labelMaterial('?'));
  label.position.y = TOP[ship.len] + 0.5;
  label.scale.setScalar(0.85);
  label.renderOrder = 5;
  g.add(symbol, label);
  g.userData = {
    label, symbol,
    paint(color, hidden, symbols) {
      parts.hull.material = hidden ? M.fog : hull[color];
      parts.deck.material = hidden ? M.fog : deck[color];
      parts.arrow.material = hidden || COLORS[color].name === 'cream' ? M.navy : M.white;
      symbol.material = symbolMaterials[color];
      symbol.visible = symbols && !hidden;
    },
  };
  return g;
}

export function buildCrowd(max) {
  const inst = (geo, material, n = max) => {
    const m = new THREE.InstancedMesh(geo, material, n);
    m.frustumCulled = false; m.castShadow = true; m.count = 0;
    return m;
  };
  const body = inst(new THREE.CapsuleGeometry(0.135, 0.2, 4, 10).translate(0, 0.24, 0), mat('#ffffff'));
  body.setColorAt(0, new THREE.Color());
  const head = inst(new THREE.SphereGeometry(0.115, 12, 8).translate(0, 0.55, 0), M.skin);
  const cap = inst(new THREE.SphereGeometry(0.125, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.57, 0), body.material);
  cap.setColorAt(0, new THREE.Color());
  const marks = symbolMaterials.map((m) => { const x = inst(new THREE.PlaneGeometry(0.36, 0.36).rotateX(-0.95), m); x.castShadow = false; return x; });
  return { body, head, cap, marks };
}

export function buildHelicopter() {
  const g = new THREE.Group();
  const add = (geo, m) => { const x = new THREE.Mesh(geo, m); x.castShadow = true; g.add(x); return x; };
  add(new THREE.SphereGeometry(0.55, 16, 12).scale(0.8, 0.8, 1.2), M.signal);
  add(new THREE.SphereGeometry(0.42, 14, 10).scale(0.85, 0.8, 1).translate(0, 0.08, -0.34), M.glass);
  add(merge([box(0.14, 0.14, 1.3, 0, 0, 1.1), box(0.06, 0.5, 0.26, 0, 0, 1.65)]), M.signal);
  add(merge([box(0.07, 0.07, 1.3, -0.4, -0.65, 0), box(0.07, 0.07, 1.3, 0.4, -0.65, 0)]), M.navy);
  g.userData.rotor = add(merge([box(3, 0.04, 0.16, 0, 0.55, 0), box(0.16, 0.04, 3, 0, 0.55, 0)]), M.navy);
  add(tube(0.015, 0.015, 2, 0, -2.4, 0, 5), M.navy);
  g.visible = false;
  return g;
}

function loopRibbon(inner, outer) {
  const shape = new THREE.Shape(), hole = new THREE.Path();
  const at = (p, off) => { const [x, z] = loopPoint(p), cx = Math.max(-LOOP.half, Math.min(LOOP.half, x)); const k = (LOOP.r + off) / LOOP.r; return [cx + (x - cx) * k, -(LOOP.z + (z - LOOP.z) * k)]; };
  for (let i = 0; i <= 120; i++) { const a = at(i / 120, outer), b = at(i / 120, inner); if (i) { shape.lineTo(...a); hole.lineTo(...b); } else { shape.moveTo(...a); hole.moveTo(...b); } }
  shape.holes.push(hole);
  return shape;
}

export function buildPort() {
  const g = new THREE.Group();
  const add = (geo, m, shadow = true) => { const x = new THREE.Mesh(geo, m); x.castShadow = shadow; x.receiveShadow = true; g.add(x); return x; };
  const raise = (shape, h, y) => new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0);

  // Quay: its top is y = 0.5 and passengers stand on it.
  add(box(130, 0.9, 40, 0, -0.42, QUAY_Z - 20), M.paving);
  add(box(130, 0.12, 0.3, 0, 0.42, QUAY_Z - 0.12), M.stone);
  add(merge(Array.from({ length: 68 }, (_, i) => box(0.9, 0.02, 0.16, -64 + i * 1.9, 0.54, QUAY_Z - 0.14))), M.signal, false);
  add(merge(Array.from({ length: 88 }, (_, i) => new THREE.TorusGeometry(0.17, 0.075, 6, 12).translate(-64.24 + i * 1.46, 0.16, QUAY_Z + 0.06))), M.navy);

  // Finger piers between berths.
  const deckBoards = [], posts = [];
  for (let i = 0; i <= BERTHS; i++) {
    const x = (i - BERTHS / 2) * 1.46;
    deckBoards.push(box(0.3, 0.12, 3.1, x, 0.3, QUAY_Z + 1.55));
    for (const z of [0.7, 1.9, 3]) posts.push(tube(0.08, 0.08, 0.75, x, -0.2, QUAY_Z + z, 8));
  }
  add(merge(deckBoards), M.wood);
  add(merge(posts), M.woodDark);

  // Passenger loop and queue lanes.
  add(raise(loopRibbon(-0.36, 0.36), 0.06, 0.48), M.beltEdge, false);
  add(raise(loopRibbon(-0.29, 0.29), 0.08, 0.48), M.belt, false);
  const lanes = [];
  for (const q of [0, 1]) { const s = q ? 1 : -1; lanes.push(box(0.5, 0.03, 1.1, s * 2.2, 0.48, LOOP.z - LOOP.r - 0.75), box(60, 0.03, 0.5, s * (2.2 + 29.75), 0.48, LOOP.z - LOOP.r - 1.1)); }
  add(merge(lanes), M.stoneDark, false);
  // Planted island inside the loop.
  add(raise(loopRibbon(-1.2499, -0.62), 0.1, 0.48), M.stone);
  add(merge([-2.6, -1.3, 0, 1.3, 2.6].map((x) => new THREE.IcosahedronGeometry(0.3, 1).translate(x, 0.78, LOOP.z))), M.leaf);

  // Terminal hall with a clock tower.
  const tz = -12.3;
  add(merge([box(7.6, 1.5, 1.7, 0, 0.48, tz), box(1.3, 2.7, 1.5, 0, 0.48, tz + 0.2)]), M.white);
  add(merge([box(8, 0.2, 2.1, 0, 1.98, tz), new THREE.ConeGeometry(1.15, 0.9, 4).rotateY(Math.PI / 4).translate(0, 3.6, tz + 0.2)]), M.roof);
  add(merge([-3.1, -2.3, -1.5, 1.5, 2.3, 3.1].map((x) => box(0.5, 0.8, 0.06, x, 0.75, tz + 0.86))), M.glass, false);
  add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24).rotateX(Math.PI / 2).translate(0, 2.55, tz + 0.97), M.beltEdge, false);
  add(merge([box(0.06, 0.3, 0.04, 0, 2.55, tz + 1.02), box(0.24, 0.06, 0.04, 0.1, 2.52, tz + 1.02)]), M.navy, false);

  // Lighthouse on the left.
  const lx = -6.3, lz = -6.7;
  for (let i = 0; i < 5; i++) add(tube(0.46 - i * 0.045, 0.505 - i * 0.045, 0.55, lx, 0.48 + i * 0.55, lz), i % 2 ? M.white : M.red);
  add(tube(0.4, 0.4, 0.08, lx, 3.23, lz), M.navy);
  add(tube(0.2, 0.2, 0.36, lx, 3.3, lz), M.signal);
  add(new THREE.ConeGeometry(0.33, 0.34, 14).translate(lx, 3.83, lz), M.red);

  // Gantry crane and container stacks on the right.
  const cx = 7.5, cz = -7.4;
  add(merge([box(0.16, 3, 0.16, cx - 0.6, 0.48, cz - 0.7), box(0.16, 3, 0.16, cx + 0.6, 0.48, cz - 0.7), box(0.16, 3, 0.16, cx - 0.6, 0.48, cz + 0.7), box(0.16, 3, 0.16, cx + 0.6, 0.48, cz + 0.7), box(1.4, 0.2, 1.7, cx, 3.4, cz), box(0.3, 0.24, 4.6, cx, 3.6, cz + 0.9), box(0.05, 1.4, 0.05, cx, 2.2, cz + 2.4)]), M.navy);
  add(box(0.6, 0.45, 0.5, cx, 3.05, cz - 0.4), M.signal);
  const muted = [mat('#7d95a3'), mat('#b7a27f'), mat('#92a58c')];
  [[9.6, 0, -7], [9.6, 0.62, -7], [9.6, 0, -8], [11.1, 0, -7.4], [-8.6, 0, -7.2], [-8.6, 0.62, -7.2], [-10, 0, -7.9]].forEach(([x, y, z], i) => add(box(1.3, 0.6, 0.62, x, 0.48 + y, z), muted[i % 3]));

  // Trees and rocks for the wide view.
  const crowns = [], trunks = [], rocks = [];
  for (const x of [-30, -26.5, -23.5, -20.5, -17.5, 17.5, 20.5, 23.5, 26.5, 30, -15, -12.5, -10, -7.6, -5.4, 5.4, 7.6, 10, 12.5, 15]) { trunks.push(tube(0.08, 0.1, 0.6, x, 0.48, tz - 0.3, 6)); crowns.push(new THREE.IcosahedronGeometry(0.62, 1).translate(x, 1.5, tz - 0.3)); }
  add(merge(trunks), M.woodDark); add(merge(crowns), M.leaf);
  for (const [x, z, r] of [[-11, 3, 0.9], [-12, 3.9, 0.6], [12, 8, 1], [11.2, 8.9, 0.6], [-14, 11, 1.1], [15, 1, 0.8]]) rocks.push(new THREE.IcosahedronGeometry(r, 0).translate(x, 0.05, z));
  add(merge(rocks), M.rock);
  return g;
}

export function buildBerthLock(i, price) {
  const g = new THREE.Group();
  const chain = new THREE.Mesh(merge([box(1.16, 0.08, 0.08, 0, 0.42, 0), box(0.12, 0.3, 0.1, -0.36, 0.3, 0), box(0.12, 0.3, 0.1, 0.36, 0.3, 0)]), M.signal);
  chain.castShadow = true;
  chain.position.z = QUAY_Z + 3.05;
  const sign = new THREE.Sprite(labelMaterial(`OPEN|${price}`, '#ffc928', '#12324a'));
  sign.position.set(0, 0.9, QUAY_Z + 1.7);
  sign.scale.setScalar(1.3);
  g.add(chain, sign);
  g.position.x = berthX(i);
  return g;
}
export { queuePoint, LOOP_LEN };
