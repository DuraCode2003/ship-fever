import * as THREE from 'three';
import {
  DIRS, BERTHS, CHANNEL_Z, QUAY_Z, LOOP, BERTH_BOW_Z, berthX, loopPoint, queuePoint,
} from './layout.js';
import { shipPose } from './traffic.js';
import { kindOf } from './fleet.js';
import { THEMES, themeFor } from './themes.js';
import { buildShip, buildCrowd, buildHelicopter, buildPort, buildBerthLock, labelMaterial, passengerColors } from './models.js';

const MAX_PEOPLE = 160, QUEUE_SHOWN = 20;
const MAX_ZOOM = 2.4;
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

const WATER = {
  uniforms: { t: { value: 0 }, base: { value: new THREE.Color('#49b3c4') }, light: { value: new THREE.Color('#7ed0d8') }, deep: { value: new THREE.Color('#3799b0') }, shallow: { value: new THREE.Color('#49b3c4') }, shore: { value: 0 } },
  vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `
    uniform float t, shore; uniform vec3 base, light, deep, shallow; varying vec2 p;
    vec2 h(vec2 q){ return fract(sin(vec2(dot(q,vec2(127.1,311.7)),dot(q,vec2(269.5,183.3))))*43758.5); }
    float cells(vec2 q){ vec2 i=floor(q), f=fract(q); float a=9., b=9.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=.5+.42*sin(t*.7+6.28*h(i+g)); float d=length(g+o-f); if(d<a){b=a;a=d;} else b=min(b,d); }
      return b-a; }
    void main(){
      float swell = .5+.5*sin(p.x*.35+t*.25)*sin(p.y*.28-t*.2);
      vec3 c = mix(deep, base, .55+.45*swell);
      // Shallows: pale along the beach, with drifting sandbanks further out.
      float bank = sin(p.x*.23+1.3)*sin(p.y*.19+.6)+.5*sin(p.x*.41-p.y*.33);
      float pale = max(1.-smoothstep(0.,4.5,5.35-p.y+.5*sin(p.x*.8)), .5*smoothstep(.55,1.2,bank));
      c = mix(c, shallow, pale*shore*.8);
      c = mix(c, light, (1.-smoothstep(.03,.09,cells(p*.85)))*.45);
      gl_FragColor = vec4(c,1.);
      #include <colorspace_fragment>
    }`,
};

export class View {
  constructor(canvas, reduced) {
    this.reduced = reduced;
    this.symbols = false;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#49b3c4');
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 160);

    this.ambient = new THREE.HemisphereLight();
    this.scene.add(this.ambient);
    const sun = (this.sun = new THREE.DirectionalLight());
    sun.position.set(-9, 20, 6);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 17, bottom: -17, near: 1, far: 50 });
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);

    this.water = new THREE.Mesh(new THREE.PlaneGeometry(120, 90), new THREE.ShaderMaterial(WATER));
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = -0.06;
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.2 }));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = -0.03;
    shade.receiveShadow = true;
    this.scene.add(this.water, shade);
    this.setTheme(THEMES[0]);

    this.crowd = buildCrowd(MAX_PEOPLE);
    this.scene.add(this.crowd.body, this.crowd.head, this.crowd.cap, ...this.crowd.marks);
    this.heli = buildHelicopter();
    this.scene.add(this.heli);
    this.fleet = new THREE.Group();
    this.locks = new THREE.Group();
    this.scene.add(this.fleet, this.locks);
    this.puffs = Array.from({ length: 40 }, () => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 }));
      m.visible = false; m.userData.life = 0;
      this.scene.add(m);
      return m;
    });
    this.dummy = new THREE.Object3D();
    this.ray = new THREE.Raycaster();
    this.pads = { top: 0, bottom: 0 };
    // The part of the full picture on screen: magnification and its centre, both from 0 to 1.
    this.zoom = { k: 1, x: 0.5, y: 0.5 };
    this.goal = { ...this.zoom };
    this.clock = 0;
  }

  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    if (this.port) { this.scene.remove(this.port); this.port.traverse((o) => o.geometry?.dispose()); }
    this.scene.add((this.port = buildPort(theme)));
    const u = this.water.material.uniforms, w = theme.water;
    for (const k of ['base', 'light', 'deep', 'shallow']) u[k].value.set(w[k]);
    u.shore.value = w.shore;
    this.scene.background.set(w.base);
    this.ambient.color.set(theme.sky); this.ambient.groundColor.set(theme.bounce); this.ambient.intensity = theme.ambient;
    this.sun.color.set(theme.sun); this.sun.intensity = theme.sunlight;
  }

  load(sim, price) {
    this.sim = sim;
    this.setTheme(themeFor(sim.level.n));
    this.fleet.clear();
    this.locks.clear();
    this.people = new Map();
    this.anim = new Map();
    this.models = new Map();
    for (const s of sim.ships) {
      const m = buildShip(kindOf(sim.level.n, s));
      this.models.set(s, m);
      this.anim.set(s, { rot: null, heel: 0, bump: 0, pop: 0 });
      this.fleet.add(m);
    }
    this.lockModels = Array.from({ length: BERTHS }, (_, i) => { const l = buildBerthLock(i, price); this.locks.add(l); return l; });
    this.repaint();
    this.goal = { k: 1, x: 0.5, y: 0.5 };
    this.zoom = { ...this.goal };
    this.resize();
  }
  repaint() { for (const [s, m] of this.models) m.userData.paint(s.color, s.hidden, this.symbols); }
  setSymbols(on) { this.symbols = on; if (this.models) this.repaint(); }

  // Pulls the camera back until the passenger queues, port and ships fit between the HUD bars.
  // The terminal behind the queues is only scenery, so it may slip under the header.
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    const cam = this.camera, g = this.sim.geo;
    cam.clearViewOffset();
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    const halfW = g.sea.side, near = g.sea.low;
    const pts = [[-halfW, 0, near], [halfW, 0, near], [-5.3, 0, QUAY_Z], [5.3, 0, QUAY_Z], [-3, 1.3, LOOP.z - 2.5], [3, 1.3, LOOP.z - 2.5]].map((p) => new THREE.Vector3(...p));
    const hi = 1 - (2 * this.pads.top) / h, lo = -1 + (2 * this.pads.bottom) / h;
    const pitch = 1.06, v = new THREE.Vector3();
    let z = 0, near_ = 12, far_ = 110;
    for (let i = 0; i < 26; i++) {
      const d = (near_ + far_) / 2;
      let top, bottom, side;
      for (let k = 0; k < 6; k++) {
        cam.position.set(0, Math.sin(pitch) * d, z + Math.cos(pitch) * d);
        cam.lookAt(0, 0, z);
        cam.updateMatrixWorld();
        top = -9; bottom = 9; side = 0;
        for (const p of pts) { v.copy(p).project(cam); top = Math.max(top, v.y); bottom = Math.min(bottom, v.y); side = Math.max(side, Math.abs(v.x)); }
        z += ((hi + lo) / 2 - (top + bottom) / 2) * d * 0.26;
      }
      if (side <= 1 && top - bottom <= hi - lo) far_ = d; else near_ = d;
    }
    // Where the ships sit in the full picture, for the zoom button.
    const box = { x0: 1, x1: 0, y0: 1, y1: 0 };
    const edge = g.z + g.h + 0.15;
    for (const [x, y, zz] of [[-1, 0, edge], [1, 0, edge], [-1, 0.8, g.z - 0.2], [1, 0.8, g.z - 0.2]]) {
      v.set(x * (g.w / 2 + 0.15), y, zz).project(cam);
      const px = (v.x + 1) / 2, py = (1 - v.y) / 2;
      box.x0 = Math.min(box.x0, px); box.x1 = Math.max(box.x1, px); box.y0 = Math.min(box.y0, py); box.y1 = Math.max(box.y1, py);
    }
    this.board = box;
    this.applyZoom();
  }

  get zoomed() { return this.goal.k > 1.02; }
  // Fills the screen's width with ships. Taller boards scroll by dragging.
  toggleZoom() {
    const b = this.board, mid = (b.y0 + b.y1) / 2;
    this.goal = this.zoomed ? { k: 1, x: 0.5, y: 0.5 } : { k: Math.min(MAX_ZOOM, Math.max(1.5, 1 / (b.x1 - b.x0))), x: (b.x0 + b.x1) / 2, y: mid };
    this.clampZoom(this.goal);
  }
  // Magnifies about a screen point, so what is under the fingers stays there.
  zoomBy(factor, px, py) {
    const z = this.goal, k = Math.max(1, Math.min(MAX_ZOOM, z.k * factor)), fx = px / innerWidth - 0.5, fy = py / innerHeight - 0.5;
    z.x += fx / z.k - fx / k; z.y += fy / z.k - fy / k; z.k = k;
    this.clampZoom(z);
    this.zoom = { ...z };
    this.applyZoom();
  }
  pan(dx, dy) {
    const z = this.goal;
    z.x -= dx / innerWidth / z.k; z.y -= dy / innerHeight / z.k;
    this.clampZoom(z);
    this.zoom = { ...z };
    this.applyZoom();
  }
  clampZoom(z) {
    const half = 0.5 / z.k, top = this.pads.top / innerHeight / z.k, low = this.pads.bottom / innerHeight / z.k;
    z.x = Math.max(half, Math.min(1 - half, z.x));
    // The far edges may scroll clear of the HUD bars.
    if (z.k > 1.001) z.y = Math.max(half - top * 0.2, Math.min(1 - half + low * 0.2, z.y)); else z.y = 0.5;
  }
  applyZoom() {
    const w = innerWidth, h = innerHeight, { k, x, y } = this.zoom;
    if (k < 1.001) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, (x - 0.5 / k) * w, (y - 0.5 / k) * h, w / k, h / k);
  }
  stepZoom(dt) {
    const z = this.zoom, t = this.goal;
    if (z.k === t.k && z.x === t.x && z.y === t.y) return;
    const e = this.reduced ? 1 : 1 - Math.exp(-dt * 12), near = Math.abs(z.k - t.k) + Math.abs(z.x - t.x) + Math.abs(z.y - t.y) < 0.002;
    for (const a of ['k', 'x', 'y']) z[a] = near ? t[a] : z[a] + (t[a] - z[a]) * e;
    this.applyZoom();
  }

  pick(x, y) {
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    const at = (height) => this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    const g = this.sim.geo;
    for (const k of [0.5, 0.2]) {
      const p = at(k * g.cell), s = this.sim.shipAt(Math.floor((p.x + g.w / 2) / g.cell) + g.x0, Math.floor((p.z - g.z) / g.cell) + g.y0);
      if (s) return { ship: s };
    }
    const p = at(0.4);
    if (p.z > QUAY_Z - 0.6 && p.z < CHANNEL_Z - 1) for (let i = 0; i < BERTHS; i++) if (Math.abs(p.x - berthX(i)) < 0.73) return { berth: i };
    return null;
  }

  // Screen position of a ship, for the tutorial pointer.
  screen(ship) {
    const v = this.models.get(ship).position.clone().project(this.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }

  bump(ship, gap) { const a = this.anim.get(ship); a.bump = 1; a.gap = gap; }
  pop(ship) { this.anim.get(ship).pop = 1; }
  puff(x, y, z, n = 6) {
    for (const m of this.puffs) {
      if (!n) break;
      if (m.userData.life > 0) continue;
      n--;
      m.userData.life = 1;
      m.userData.v = [(Math.random() - 0.5) * 1.6, 0.8 + Math.random(), (Math.random() - 0.5) * 1.6];
      m.position.set(x, y, z);
      m.visible = true;
    }
  }

  placeShip(s, dt) {
    const m = this.models.get(s), a = this.anim.get(s), g = this.sim.geo, still = this.reduced;
    if (s.state === 'gone') { m.visible = false; return; }
    const [dx, dz] = DIRS[s.dir], pose = shipPose(s, g), under = (s.state === 'sailing' || s.state === 'departing') && s.t > s.wait;
    const { x: cx, z: cz, rot, scale } = pose;
    let x = cx, z = cz, y = 0, heel = 0;
    if (under && !still && a.rot !== null) heel = Math.max(-0.22, Math.min(0.22, turnTo(0, rot - a.rot, 1) / Math.max(dt, 0.001) * 0.05));
    if (s.state === 'anchored') {
      if (a.bump > 0) {
        a.bump = Math.max(0, a.bump - dt * 3.4);
        const push = (a.gap + 0.12) * g.cell, out = Math.sin(a.bump * Math.PI);
        x += dx * push * out; z += dz * push * out;
      }
    } else if (s.state === 'lifting') {
      const up = clamp01((s.t - 0.7) / 0.7), off = clamp01((s.t - 1.2) / 1.2);
      y = ease(up) * 4 + off * 2; x = cx + off * off * 18; z = cz - off * off * 6;
      const come = 1 - ease(clamp01(s.t / 0.7));
      this.heli.visible = s.t < s.dur - 0.05;
      this.heli.position.set(x - come * 14, y + 3.6 + come * 3, z);
    }
    a.rot = rot;
    a.heel += (heel - a.heel) * Math.min(1, dt * 10);
    a.pop = Math.max(0, a.pop - dt * 4);
    if (!still && y === 0) y = Math.sin(this.clock * 1.6 + s.id * 1.7) * 0.025;
    m.position.set(x, y, z);
    m.rotation.set(0, rot, a.heel + (still ? 0 : Math.sin(this.clock * 1.2 + s.id) * 0.012));
    m.scale.setScalar(scale * (1 + 0.07 * Math.sin(a.pop * Math.PI)));
    const { label, symbol } = m.userData;
    symbol.rotation.y = -rot; // marks stay upright whichever way the ship points
    label.visible = s.state === 'docked' || s.state === 'sailing';
    if (label.visible) label.material = labelMaterial(String(s.seats - s.aboard));
  }

  placePeople(dt) {
    const { sim, people, crowd, dummy } = this, seen = new Set();
    let n = 0;
    const markCount = crowd.marks.map(() => 0);
    const put = (p, x, z, y, snap, rot, marked = true) => {
      if (n >= MAX_PEOPLE) return;
      let v = people.get(p.id);
      if (!v) people.set(p.id, (v = { x, z, y, rot: 0 }));
      const k = snap ? 1 : 1 - Math.exp(-dt * 9), mx = x - v.x, mz = z - v.z;
      const moving = Math.hypot(mx, mz) > 0.015;
      if (rot === undefined && moving) rot = Math.atan2(mx, mz);
      v.x += mx * k; v.z += mz * k; v.y += (y - v.y) * k;
      if (rot !== undefined) v.rot = turnTo(v.rot, rot, Math.min(1, dt * 10));
      seen.add(p.id);
      const hop = moving && !this.reduced ? Math.abs(Math.sin(this.clock * 9 + p.id)) * 0.06 : 0;
      dummy.position.set(v.x, v.y + hop, v.z);
      dummy.rotation.set(0, v.rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      for (const m of [crowd.body, crowd.head, crowd.cap]) m.setMatrixAt(n, dummy.matrix);
      crowd.body.setColorAt(n, passengerColors[p.color]);
      crowd.cap.setColorAt(n, passengerColors[p.color]);
      if (this.symbols && marked) {
        dummy.position.y += 0.82; dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        crowd.marks[p.color].setMatrixAt(markCount[p.color]++, dummy.matrix);
      }
      n++;
    };
    sim.slots.forEach((p, i) => { if (p) { const at = sim.slotPos(i), [x, z] = loopPoint(at), v = people.get(p.id); if (v) v.join = Math.min(1, (v.join || 0) + dt * 2.5); put(p, x, z, 0.56, v && v.join >= 1); } });
    // In a queue only the first of each colour group carries the symbol.
    const count = [0, 0], last = [-1, -1];
    for (const p of sim.queue) {
      const i = count[p.q]++;
      if (i < QUEUE_SHOWN) put(p, ...queuePoint(p.q, i), 0.52, false, undefined, last[p.q] !== p.color);
      else if (count[p.q ^ 1] > QUEUE_SHOWN) break;
      last[p.q] = p.color;
    }
    for (const w of sim.walkers) {
      if (!w.start) { const v = people.get(w.passenger.id), [x, z] = queuePoint(w.passenger.q, QUEUE_SHOWN); w.start = v ? [v.x, v.y, v.z] : [x, 0.5, z]; }
      const m = this.models.get(w.ship).position, t = clamp01(w.t), [x, y, z] = w.start;
      const gangway = w.ship.state === 'lifting' ? m.z : Math.max(m.z - w.ship.len / 2 + 0.7, BERTH_BOW_Z);
      put(w.passenger, x + (m.x - x) * t, z + (gangway - z) * t, y + (m.y + 0.45 - y) * t + Math.sin(t * Math.PI) * 0.7, true, Math.atan2(m.x - x, gangway - z));
    }
    for (const id of people.keys()) if (!seen.has(id)) people.delete(id);
    for (const m of [crowd.body, crowd.head, crowd.cap]) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    if (n) crowd.body.instanceColor.needsUpdate = crowd.cap.instanceColor.needsUpdate = true;
    crowd.marks.forEach((m, c) => { m.count = markCount[c]; m.visible = this.symbols; m.instanceMatrix.needsUpdate = true; });
  }

  render(dt) {
    this.clock += dt;
    this.stepZoom(dt);
    if (!this.reduced) this.water.material.uniforms.t.value = this.clock;
    this.heli.visible = false;
    this.heli.userData.rotor.rotation.y += dt * 26;
    for (const s of this.sim.ships) this.placeShip(s, dt);
    this.placePeople(dt);
    this.lockModels.forEach((l, i) => { l.visible = !this.sim.berths[i].open; });
    for (const m of this.puffs) {
      if (m.userData.life <= 0) continue;
      const l = (m.userData.life -= dt * 1.5), v = m.userData.v;
      m.position.x += v[0] * dt; m.position.y += v[1] * dt; m.position.z += v[2] * dt;
      m.scale.setScalar(1 + (1 - l) * 1.8);
      m.material.opacity = Math.max(0, l) * 0.8;
      m.visible = l > 0;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
