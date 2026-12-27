import * as THREE from 'three';
import {
  DIRS, BERTHS, CHANNEL_Z, QUAY_Z, LOOP, BERTH_BOW_Z, berthX, berthZ, shipCenter, samplePath, loopPoint, queuePoint,
} from './layout.js';
import { buildShip, buildCrowd, buildHelicopter, buildPort, buildBerthLock, labelMaterial, passengerColors } from './models.js';

const MAX_PEOPLE = 160, QUEUE_SHOWN = 20;
const HEADING = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const turnTo = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

const WATER = {
  uniforms: { t: { value: 0 }, base: { value: new THREE.Color('#49b3c4') }, light: { value: new THREE.Color('#7ed0d8') }, deep: { value: new THREE.Color('#3799b0') } },
  vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `
    uniform float t; uniform vec3 base, light, deep; varying vec2 p;
    vec2 h(vec2 q){ return fract(sin(vec2(dot(q,vec2(127.1,311.7)),dot(q,vec2(269.5,183.3))))*43758.5); }
    float cells(vec2 q){ vec2 i=floor(q), f=fract(q); float a=9., b=9.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=.5+.42*sin(t*.7+6.28*h(i+g)); float d=length(g+o-f); if(d<a){b=a;a=d;} else b=min(b,d); }
      return b-a; }
    void main(){
      float swell = .5+.5*sin(p.x*.35+t*.25)*sin(p.y*.28-t*.2);
      vec3 c = mix(deep, base, .55+.45*swell);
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

    this.scene.add(new THREE.HemisphereLight('#fff8ea', '#6fa6ad', 1.35));
    const sun = new THREE.DirectionalLight('#fff0d2', 2.0);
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
    this.scene.add(this.water, shade, buildPort());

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
    this.clock = 0;
  }

  load(sim, price) {
    this.sim = sim;
    this.fleet.clear();
    this.locks.clear();
    this.people = new Map();
    this.anim = new Map();
    this.models = new Map();
    for (const s of sim.ships) {
      const m = buildShip(s);
      this.models.set(s, m);
      this.anim.set(s, { rot: HEADING[s.dir], heel: 0, bump: 0, pop: 0 });
      this.fleet.add(m);
    }
    this.lockModels = Array.from({ length: BERTHS }, (_, i) => { const l = buildBerthLock(i, price); this.locks.add(l); return l; });
    this.repaint();
    this.resize();
  }
  repaint() { for (const [s, m] of this.models) m.userData.paint(s.color, s.hidden, this.symbols); }
  setSymbols(on) { this.symbols = on; if (this.models) this.repaint(); }

  // Pulls the camera back until the port and the whole anchorage fit between the HUD bars.
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    const cam = this.camera, g = this.sim.geo;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    const halfW = Math.max(g.w / 2 + 1.35, 5.75), near = g.h + 1.4;
    const pts = [[-halfW, 0, near], [halfW, 0, near], [-5.75, 0, QUAY_Z], [5.75, 0, QUAY_Z], [-5, 3, -12], [5, 3, -12]].map((p) => new THREE.Vector3(...p));
    const hi = 1 - (2 * this.pads.top) / h, lo = -1 + (2 * this.pads.bottom) / h;
    const pitch = 1.03, v = new THREE.Vector3();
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
  }

  pick(x, y) {
    this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    const at = (height) => this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    const g = this.sim.geo;
    for (const k of [0.6, 0.2]) {
      const p = at(k * g.cell), s = this.sim.shipAt(Math.floor((p.x + g.w / 2) / g.cell), Math.floor(p.z / g.cell));
      if (s) return { ship: s };
    }
    const p = at(0.4);
    if (p.z > QUAY_Z - 0.6 && p.z < CHANNEL_Z - 0.4) for (let i = 0; i < BERTHS; i++) if (Math.abs(p.x - berthX(i)) < 0.73) return { berth: i };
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
    const [cx, cz] = shipCenter(s, g), [dx, dz] = DIRS[s.dir];
    let x = cx, z = cz, y = 0, rot = HEADING[s.dir], scale = g.cell, heel = 0;
    const home = s.berth >= 0 ? s.berth : a.berth;
    if (s.state === 'anchored') {
      if (a.bump > 0) {
        a.bump = Math.max(0, a.bump - dt * 3.4);
        const reach = (a.gap + 0.2) * g.cell, out = Math.sin(a.bump * Math.PI);
        x += dx * reach * out; z += dz * reach * out;
      }
    } else if (s.state === 'sailing') {
      a.berth = s.berth;
      const k = clamp01(s.t / s.dur), p = samplePath(s.path, (0.25 * k + 0.75 * ease(k)) * s.path.length);
      x = p.x; z = p.z; scale = g.cell + (1 - g.cell) * k;
      const want = Math.atan2(-p.dx, -p.dz);
      const next = turnTo(a.rot, want, 1 - Math.exp(-dt * 14));
      heel = still ? 0 : Math.max(-0.3, Math.min(0.3, (next - a.rot) / Math.max(dt, 0.001) * 0.045));
      rot = next;
    } else if (s.state === 'docked') {
      x = berthX(home); z = berthZ(s.len); scale = 1; rot = turnTo(a.rot, 0, 1 - Math.exp(-dt * 12));
    } else if (s.state === 'departing') {
      // Back out into the channel, then sail off on the nearer side.
      const side = berthX(home) < 0 ? -1 : 1, back = clamp01(s.t / 0.8), away = clamp01((s.t - 0.65) / (s.dur - 0.65));
      z = berthZ(s.len) + (CHANNEL_Z + 0.1 - berthZ(s.len)) * ease(back);
      x = berthX(home) + side * away * away * 17; scale = 1;
      rot = turnTo(0, side * -Math.PI / 2, ease(clamp01((s.t - 0.4) / 0.6)));
      heel = still ? 0 : side * 0.16 * Math.sin(clamp01((s.t - 0.4) / 0.8) * Math.PI);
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
    const { label } = m.userData;
    const busy = s.state === 'docked' || s.state === 'sailing';
    label.visible = busy || (s.state === 'anchored' && s.hidden);
    if (label.visible) label.material = s.hidden ? labelMaterial('?') : labelMaterial(String(s.seats - s.aboard));
  }

  placePeople(dt) {
    const { sim, people, crowd, dummy } = this, seen = new Set();
    let n = 0;
    const markCount = crowd.marks.map(() => 0);
    const put = (p, x, z, y, snap, rot) => {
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
      if (this.symbols) {
        dummy.position.y += 0.82; dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        crowd.marks[p.color].setMatrixAt(markCount[p.color]++, dummy.matrix);
      }
      n++;
    };
    sim.slots.forEach((p, i) => { if (p) { const at = sim.slotPos(i), [x, z] = loopPoint(at), v = people.get(p.id); if (v) v.join = Math.min(1, (v.join || 0) + dt * 2.5); put(p, x, z, 0.56, v && v.join >= 1); } });
    const count = [0, 0];
    for (const p of sim.queue) {
      const i = count[p.q]++;
      if (i < QUEUE_SHOWN) put(p, ...queuePoint(p.q, i), 0.52, false);
      else if (count[p.q ^ 1] > QUEUE_SHOWN) break;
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
