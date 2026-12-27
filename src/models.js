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

const both = { side: THREE.DoubleSide };
const L = {
  leaf: mat('#4f9a55'), frond: mat('#3f9150', both), frondLight: mat('#63ad54', both), trunk: mat('#a57b4d'),
  thatch: mat('#d3a75c'), thatchDark: mat('#a67c3d'), coral: mat('#f0806a'), coralBoth: mat('#f0806a', both), whiteBoth: mat('#fffaf0', both),
};
const themed = new Map();
function themeMaterials(t) {
  if (!themed.has(t.id)) themed.set(t.id, Object.fromEntries(['ground', 'kerb', 'lane', 'path', 'pathEdge', 'pier', 'post'].map((k) => [k, mat(t[k])])));
  return themed.get(t.id);
}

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

// Geometry by material role. Units are board cells, bow toward -z. `top` places the seat label
// and `mark` the colour symbol, which must never cover the arrow.
const base = (len, beam = 0.8) => ({
  hull: [slab(len, beam, 0, 0.3)], white: [slab(len, beam, 0.3, 0.06, 0.02)], deck: [slab(len, beam, 0.36, 0.03, -0.05)],
  glass: [], arrow: [], foam: [slab(len, beam, 0.01, 0.01, 0.1)],
});
function cabin(p, w, h, d, z, y) {
  p.white.push(box(w, h, d, 0, y, z));
  p.glass.push(box(w + 0.02, h * 0.42, d - 0.12, 0, y + h * 0.36, z), box(w - 0.12, h * 0.42, d + 0.02, 0, y + h * 0.36, z));
  p.deck.push(box(w + 0.05, 0.05, d + 0.05, 0, y + h, z));
}
const SHIPS = {
  tug() {
    const p = base(1.84);
    cabin(p, 0.54, 0.24, 0.74, 0.32, 0.38);
    p.hull.push(tube(0.08, 0.1, 0.2, 0, 0.64, 0.6));
    p.arrow.push(arrow(0.68, 0.24, 0.95));
    return { p, top: 0.74, mark: [0.43, -0.55] };
  },
  // Low and open: a long foredeck, raked windscreen, bench and twin outboards.
  speedboat() {
    const p = base(1.84);
    p.deck.push(slab(1.2, 0.6, 0.39, 0.05).translate(0, 0, -0.2), box(0.58, 0.14, 0.42, 0, 0.38, 0.62));
    p.glass.push(box(0.6, 0.2, 0.05).rotateX(0.55).translate(0, 0.4, 0.14), box(0.5, 0.03, 0.24, 0, 0.39, 0.28));
    p.white.push(box(0.05, 0.12, 0.62, -0.33, 0.38, 0.45), box(0.05, 0.12, 0.62, 0.33, 0.38, 0.45), box(0.48, 0.09, 0.1, 0, 0.38, 0.38));
    p.hull.push(box(0.17, 0.3, 0.2, -0.17, 0.12, 0.88), box(0.17, 0.3, 0.2, 0.17, 0.12, 0.88));
    p.arrow.push(arrow(0.45, -0.3, 0.95));
    return { p, top: 0.65, mark: [0.55, 0.6] };
  },
  ferry() {
    const p = base(2.84);
    cabin(p, 0.6, 0.3, 1.7, 0.3, 0.38);
    cabin(p, 0.5, 0.22, 1.0, 0.2, 0.73);
    p.hull.push(tube(0.09, 0.12, 0.3, -0.13, 0.75, 0.92), tube(0.09, 0.12, 0.3, 0.13, 0.75, 0.92));
    p.arrow.push(arrow(1.01, 0.2, 1));
    return { p, top: 1.07, mark: [0.43, -0.99] };
  },
  // Mast and sail sit aft and stay low enough that they never cross the arrow from the camera's angle.
  sailboat() {
    const p = base(2.84);
    p.white.push(tube(0.035, 0.045, 0.85, 0, 0.38, 0.4, 8), box(0.05, 0.05, 0.98, 0, 0.56, 0.82));
    const sail = new THREE.Shape();
    sail.moveTo(0.04, 0); sail.lineTo(0.95, 0); sail.quadraticCurveTo(0.6, 0.34, 0.04, 0.62);
    p.hull.push(new THREE.ExtrudeGeometry(sail, { depth: 0.05, bevelEnabled: false }).rotateY(-Math.PI / 2).rotateY(0.16).translate(0.02, 0.6, 0.4));
    p.white.push(box(0.5, 0.12, 0.78, 0, 0.38, 0.8));
    p.glass.push(box(0.52, 0.05, 0.6, 0, 0.41, 0.8));
    p.deck.push(box(0.44, 0.03, 0.72, 0, 0.5, 0.8));
    p.arrow.push(arrow(0.4, -0.24, 1.1));
    return { p, top: 1.15, mark: [0.42, -0.94] };
  },
  liner() {
    const p = base(3.84);
    cabin(p, 0.64, 0.3, 2.7, 0.3, 0.38);
    cabin(p, 0.56, 0.24, 2.1, 0.3, 0.73);
    cabin(p, 0.46, 0.2, 1.1, -0.1, 1.02);
    p.hull.push(tube(0.13, 0.16, 0.42, 0, 1.0, 0.72), tube(0.13, 0.16, 0.42, 0, 1.0, 1.12));
    for (const x of [-0.36, 0.36]) for (const z of [-0.5, 0, 0.5, 1]) p.hull.push(box(0.1, 0.09, 0.3, x, 0.7, z));
    p.arrow.push(arrow(1.28, -0.1, 1.1));
    return { p, top: 1.34, mark: [0.43, -1.46] };
  },
};
// Tall ships hid the row behind them, so upper decks are kept low.
const SQUASH = { liner: 0.66, ferry: 0.78 };
const PARTS = Object.fromEntries(Object.entries(SHIPS).map(([kind, make]) => {
  const { p, top, mark } = make(), squash = SQUASH[kind] || 1;
  for (const list of Object.values(p)) for (const geo of list) geo.scale(1, squash, 1);
  return [kind, { top: top * squash, mark: [mark[0] * squash + 0.01, mark[1]], geo: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, merge(v)])) }];
}));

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
const fogMark = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, map: badge((g, s) => {
  g.font = '800 84px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', s / 2, s / 2 + 6);
}) });
const symbolGeo = new THREE.PlaneGeometry(0.7, 0.7).rotateX(-Math.PI / 2);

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

export function buildShip(kind) {
  const { geo: geos, top, mark } = PARTS[kind];
  const g = new THREE.Group(), parts = {};
  for (const [k, geo] of Object.entries(geos)) {
    const m = new THREE.Mesh(geo, k === 'white' || k === 'arrow' ? M.white : k === 'glass' ? M.glass : M.foam);
    m.castShadow = k === 'hull' || k === 'white' || k === 'deck';
    m.receiveShadow = k !== 'foam';
    g.add((parts[k] = m));
  }
  const symbol = new THREE.Mesh(symbolGeo, symbolMaterials[0]);
  symbol.position.set(0, ...mark);
  const label = new THREE.Sprite(labelMaterial('?'));
  // Clear of the mark: over the stern, or over the bow when the mark is aft.
  label.position.set(0, top + 0.1, mark[1] > 0 ? -0.4 : -mark[1]);
  label.scale.setScalar(0.85);
  label.renderOrder = 5;
  g.add(symbol, label);
  g.userData = {
    label, symbol,
    paint(color, hidden, symbols) {
      parts.hull.material = hidden ? M.fog : hull[color];
      parts.deck.material = hidden ? M.fog : deck[color];
      parts.arrow.material = hidden || COLORS[color].name === 'cream' ? M.navy : M.white;
      // The mark is painted on the foredeck, beside the arrow and never over it.
      symbol.material = hidden ? fogMark : symbolMaterials[color];
      symbol.scale.setScalar(hidden ? 1 : 0.75);
      symbol.visible = hidden || symbols;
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
  const marks = symbolMaterials.map((m) => { const x = inst(new THREE.PlaneGeometry(0.375, 0.375).rotateX(-0.95), m); x.castShadow = false; return x; });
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

export function buildPort(theme) {
  const g = new THREE.Group(), T = themeMaterials(theme);
  const add = (geo, m, shadow = true) => { const x = new THREE.Mesh(geo, m); x.castShadow = shadow; x.receiveShadow = true; g.add(x); return x; };
  const raise = (shape, h, y) => new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0);

  // The quay top is y = 0.5 and passengers stand on it.
  add(box(130, 0.9, 40, 0, -0.42, QUAY_Z - 20), T.ground);

  // Finger piers between berths.
  const deckBoards = [], posts = [];
  for (let i = 0; i <= BERTHS; i++) {
    const x = (i - BERTHS / 2) * 1.46;
    deckBoards.push(box(0.3, 0.12, 3.1, x, 0.3, QUAY_Z + 1.55));
    for (const z of [0.7, 1.9, 3]) posts.push(tube(0.08, 0.08, 0.75, x, -0.2, QUAY_Z + z, 8));
  }
  add(merge(deckBoards), T.pier);
  add(merge(posts), T.post);

  // Passenger loop and queue lanes.
  add(raise(loopRibbon(-0.36, 0.36), 0.06, 0.48), T.pathEdge, false);
  add(raise(loopRibbon(-0.29, 0.29), 0.08, 0.48), T.path, false);
  const lanes = [];
  for (const q of [0, 1]) { const s = q ? 1 : -1; lanes.push(box(0.5, 0.03, 1.1, s * 2.2, 0.48, LOOP.z - LOOP.r - 0.75), box(60, 0.03, 0.5, s * (2.2 + 29.75), 0.48, LOOP.z - LOOP.r - 1.1)); }
  add(merge(lanes), T.lane, false);

  DECOR[theme.id]({ add, raise, T });
  return g;
}

function homeDecor({ add, raise, T }) {
  // Stone kerb with fenders.
  add(box(130, 0.12, 0.3, 0, 0.42, QUAY_Z - 0.12), T.kerb);
  add(merge(Array.from({ length: 68 }, (_, i) => box(0.9, 0.02, 0.16, -64 + i * 1.9, 0.54, QUAY_Z - 0.14))), M.signal, false);
  add(merge(Array.from({ length: 88 }, (_, i) => new THREE.TorusGeometry(0.17, 0.075, 6, 12).translate(-64.24 + i * 1.46, 0.16, QUAY_Z + 0.06))), M.navy);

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
}

// A leaning trunk with seven drooping fronds.
function palm(x, z, h, lean, out, y = 0.45) {
  const steps = 6;
  let px = 0;
  for (let i = 0; i < steps; i++) {
    const t = i / steps, nx = lean * ((i + 1) / steps) ** 2, dy = h / steps;
    out.trunk.push(new THREE.CylinderGeometry(0.1 - t * 0.035, 0.125 - t * 0.035, dy * 1.12, 7).rotateZ(-Math.atan2(nx - px, dy)).translate(x + (px + nx) / 2, y + dy * (i + 0.5), z));
    px = nx;
  }
  const crown = [x + lean, y + h, z], turn = x * 1.7 + z;
  for (let i = 0; i < 7; i++) {
    const len = 1.05 + 0.2 * Math.sin(i * 2.3 + x), f = new THREE.PlaneGeometry(0.42, len, 2, 6), p = f.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / len + 0.5, side = p.getX(k) * Math.sin(Math.PI * (0.12 + 0.88 * t)) * 1.1;
      p.setXYZ(k, side, 0.1 + 0.34 * t - 0.95 * t * t - Math.abs(side) * 0.45, t * len);
    }
    f.rotateY(turn + (i / 7) * Math.PI * 2).translate(...crown).computeVertexNormals();
    out[i % 2 ? 'frond' : 'frondLight'].push(f);
  }
  for (const a of [0, 2.1, 4.2]) out.nut.push(new THREE.SphereGeometry(0.09, 7, 5).translate(crown[0] + Math.cos(a) * 0.13, crown[1] - 0.06, z + Math.sin(a) * 0.13));
}

function lagoonDecor({ add, raise, T }) {
  const trees = { trunk: [], frond: [], frondLight: [], nut: [] };
  const plant = (...a) => palm(...a.slice(0, 4), trees, a[4]);

  // Boardwalk along the water, in planks of two tones, with roped mooring posts.
  const planks = [[], []];
  for (let i = 0; i < 160; i++) planks[(i * 7) % 3 ? 0 : 1].push(box(0.68, 0.1, 1.02, -56 + i * 0.7, 0.42, QUAY_Z - 0.46));
  add(merge(planks[0]), T.pier); add(merge(planks[1]), T.kerb);
  const posts = [], ropes = [];
  for (let i = -38; i <= 38; i++) { const x = (i + 0.5) * 1.46; posts.push(tube(0.1, 0.1, 0.95, x, -0.2, QUAY_Z + 0.02, 9)); ropes.push(tube(0.125, 0.125, 0.12, x, 0.56, QUAY_Z + 0.02, 9)); }
  add(merge(posts), T.post); add(merge(ropes), M.white);

  // Low planting inside the loop: flowers stay white so they never read as passengers.
  add(raise(loopRibbon(-1.2499, -0.62), 0.1, 0.48), T.pathEdge);
  const bush = [], bloom = [];
  for (const [x, r] of [[-2.9, 0.26], [-2.2, 0.33], [-1, 0.28], [-0.3, 0.34], [0.5, 0.27], [1.6, 0.33], [2.3, 0.26], [3, 0.3]]) {
    bush.push(new THREE.IcosahedronGeometry(r, 1).scale(1.2, 0.8, 1).translate(x, 0.68, LOOP.z));
    for (const a of [0.4, 2.4, 4.5]) bloom.push(new THREE.IcosahedronGeometry(0.055, 0).translate(x + Math.cos(a) * r * 0.75, 0.68 + r * 0.62, LOOP.z + Math.sin(a) * r * 0.55));
  }
  add(merge(bush), L.leaf); add(merge(bloom), M.white);

  // Open terminal pavilion under a stepped thatch roof.
  const tz = -12.3, posts2 = [], thatch = [], hem = [];
  for (const x of [-3.5, -2.1, -0.7, 0.7, 2.1, 3.5]) for (const z of [-0.7, 0.8]) posts2.push(tube(0.08, 0.09, 1.35, x, 0.48, tz + z, 8));
  const roof = (w, d, h, x, y, z) => {
    const s = new THREE.Shape();
    s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0.12, h); s.lineTo(-0.12, h);
    return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - w / 2, y, z);
  };
  thatch.push(roof(8.4, 2.7, 1.0, 0, 1.78, tz), roof(3, 1.9, 0.85, 0, 2.5, tz + 0.1));
  hem.push(box(8.5, 0.1, 2.8, 0, 1.72, tz), box(3.1, 0.09, 2, 0, 2.44, tz + 0.1));
  add(box(8.2, 0.12, 2.3, 0, 0.48, tz), T.pier);
  add(merge([box(6.4, 0.55, 0.3, 0, 0.6, tz - 0.2), box(6.6, 0.07, 0.45, 0, 1.15, tz - 0.2)]), M.white);

  // Beach huts either side.
  for (const x of [-7.4, 7.4, -15.5, 15.5]) {
    add(merge([box(1.5, 0.1, 1.5, x, 0.78, tz + 0.3), ...[-0.6, 0.6].flatMap((a) => [-0.3, 0.9].map((b) => tube(0.06, 0.06, 0.4, x + a, 0.42, tz + b, 6)))]), T.post);
    add(box(1.25, 0.85, 1.1, x, 0.86, tz + 0.2), M.white);
    add(merge([box(0.34, 0.6, 0.04, x - 0.25, 0.88, tz + 0.76), box(0.32, 0.3, 0.04, x + 0.28, 1.15, tz + 0.76)]), T.pier, false);
    thatch.push(new THREE.ConeGeometry(1.3, 0.95, 4).rotateY(Math.PI / 4).translate(x, 2.16, tz + 0.2));
    hem.push(box(1.88, 0.08, 1.88, x, 1.66, tz + 0.2));
  }
  add(merge(posts2), T.post); add(merge(thatch), L.thatch); add(merge(hem), L.thatchDark);

  // Lifeguard tower on the left, parasols and loungers around it and on the right.
  const lx = -6.1, lz = -7.5;
  add(merge([...[-0.4, 0.4].flatMap((a) => [-0.4, 0.4].map((b) => tube(0.05, 0.07, 1.5, lx + a, 0.45, lz + b, 6))), box(1.15, 0.09, 1.15, lx, 1.92, lz), box(0.36, 0.06, 1.5).rotateX(0.75).translate(lx, 1.1, lz + 1)]), T.post);
  add(merge([box(0.8, 0.62, 0.7, lx, 2, lz - 0.1)]), M.white);
  add(box(0.6, 0.28, 0.05, lx, 2.2, lz + 0.26), M.glass, false);
  add(box(1.12, 0.09, 1.12, lx, 2.62, lz), L.coral);
  const canopy = [[], []], poles = [], lounge = [];
  for (const [x, z] of [[6, -7.7], [7.6, -6.9], [-9.3, -6.8], [10.6, -7.8], [-11, -8.2], [12.2, -7.2], [-13, -7.2]]) {
    poles.push(tube(0.035, 0.035, 1.25, x, 0.48, z, 6));
    for (let i = 0; i < 8; i++) canopy[i % 2].push(new THREE.ConeGeometry(0.72, 0.34, 2, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4).translate(x, 1.78, z));
    lounge.push(box(0.34, 0.1, 0.9, x + 0.55, 0.6, z + 0.35), box(0.34, 0.08, 0.36).rotateX(-0.6).translate(x + 0.55, 0.74, z - 0.12));
  }
  add(merge(poles), M.white); add(merge(canopy[0]), L.coralBoth); add(merge(canopy[1]), L.whiteBoth); add(merge(lounge), M.white);

  // Palms: tall ones frame the port, clear of the loop and the queues.
  [[-5.3, -13.4, 2.5, -0.5], [5.2, -13.5, 2.8, 0.5], [-9.4, -12.9, 2.6, -0.4], [9.5, -12.8, 2.3, 0.6], [-7.3, -6.5, 2.3, -0.7], [8.8, -6.5, 2.1, 0.6],
    [-12.2, -9, 2.8, -0.5], [12.2, -9.3, 2.5, 0.5], [-13.4, -13, 2.7, 0.4], [13.2, -13, 2.9, -0.4], [-18, -8, 2.7, 0.6], [18, -8.6, 2.7, -0.5], [-21, -12.6, 2.8, 0.4], [21, -12.4, 2.5, -0.6], [-26, -9, 2.8, 0.5], [26, -10, 2.8, 0.5]].forEach((a) => plant(...a));
  const hills = [];
  for (let i = -9; i <= 9; i++) hills.push(new THREE.IcosahedronGeometry(2.1, 2).scale(1.3, 0.5 + 0.12 * Math.sin(i * 2.1), 0.8).translate(i * 3.4, 0.4, -17 - Math.cos(i * 1.7) * 0.6));
  add(merge(hills), L.leaf);

  // Sand islets out in the lagoon. They stay well outside the ships' channel.
  const sand = [], stones = [];
  for (const [x, z, r] of [[-10.8, 3.4, 1.5], [11.4, 7.6, 1.7], [-13.5, 11.5, 1.4], [15.5, 0.6, 1.3]]) {
    sand.push(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.25, 0.24, 0.9).translate(x, -0.06, z));
    plant(x - 0.2, z, 1.9, x < 0 ? -0.5 : 0.5, 0.2);
    stones.push(new THREE.IcosahedronGeometry(0.28, 0).translate(x + r * 0.7, 0.12, z + 0.5), new THREE.IcosahedronGeometry(0.18, 0).translate(x + r * 0.95, 0.08, z + 0.2));
  }
  add(merge(sand), T.ground); add(merge(stones), M.rock);
  add(merge(trees.trunk), L.trunk); add(merge(trees.frond), L.frond); add(merge(trees.frondLight), L.frondLight); add(merge(trees.nut), M.woodDark);
}
const DECOR = { home: homeDecor, lagoon: lagoonDecor };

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
