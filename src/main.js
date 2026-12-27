import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './style.css';
import iconGear from 'lucide-static/icons/settings.svg?raw';
import iconCoin from 'lucide-static/icons/anchor.svg?raw';
import iconShip from 'lucide-static/icons/ship.svg?raw';
import iconMuster from 'lucide-static/icons/users.svg?raw';
import iconPaint from 'lucide-static/icons/paint-roller.svg?raw';
import iconZoom from 'lucide-static/icons/zoom-in.svg?raw';
import iconLift from 'lucide-static/icons/helicopter.svg?raw';
import { makeLevel } from './level.js';
import { Sim } from './sim.js';
import { View } from './view.js';
import { HARBOURS_PER_THEME, themeFor } from './themes.js';
import { sfx, setSound, unlock } from './audio.js';

const BERTH_PRICE = 60, TOOL_PRICE = 40, KEY = 'ship-fever';
const TOOLS = {
  muster: { name: 'Muster', icon: iconMuster },
  repaint: { name: 'Repaint', icon: iconPaint },
  airlift: { name: 'Airlift', icon: iconLift },
};
const fresh = { level: 1, coins: 60, tools: { muster: 2, repaint: 2, airlift: 2 }, sound: true, symbols: false };
let save = structuredClone(fresh);
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { ...save, ...s, tools: { ...save.tools, ...s.tools } }; } catch { /* unreadable save: start fresh */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } };

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let view;
try { view = new View($('scene'), reduced); } catch (e) {
  $('dialogTitle').textContent = 'Cannot draw the harbour';
  $('dialogText').textContent = 'Ship Fever needs WebGL. Turn on hardware acceleration or try another browser.';
  $('top').hidden = true;
  $('dialog').oncancel = (ev) => ev.preventDefault();
  $('dialog').showModal();
  throw e;
}
let sim, armed = false, paused = false, hint = '', hintUntil = 0, saidMatch = false;

$('gear').innerHTML = iconGear;
$('coinIcon').innerHTML = iconCoin;
$('shipIcon').innerHTML = iconShip;
for (const [id, t] of Object.entries(TOOLS)) {
  const b = document.createElement('button');
  b.className = 'tool'; b.id = id;
  b.innerHTML = `${t.icon}<span>${t.name}</span><b></b>`;
  b.onclick = () => useTool(id);
  $('tools').append(b);
}

const zoomButton = document.createElement('button');
zoomButton.className = 'tool'; zoomButton.id = 'zoom';
zoomButton.innerHTML = `${iconZoom}<span>Zoom</span>`;
zoomButton.setAttribute('aria-label', 'Zoom in on the ships');
zoomButton.onclick = () => { view.toggleZoom(); showZoom(); };
$('tools').append(zoomButton);
function showZoom() { zoomButton.setAttribute('aria-pressed', view.zoomed); }

function hud() {
  $('level').textContent = `Harbour ${save.level}`;
  $('rough').hidden = !sim.level.rough;
  $('coins').textContent = save.coins;
  $('left').textContent = sim.ships.filter((s) => s.state === 'anchored').length;
  for (const id of Object.keys(TOOLS)) {
    const b = $(id), n = save.tools[id];
    b.querySelector('b').innerHTML = n ? n : `${iconCoin}${TOOL_PRICE}`;
    b.classList.toggle('priced', !n);
    b.setAttribute('aria-label', `${TOOLS[id].name}, ${n ? `${n} left` : `costs ${TOOL_PRICE} coins`}`);
    b.setAttribute('aria-pressed', id === 'airlift' && armed);
  }
}
function say(text, seconds = 2.2) { hint = text; hintUntil = performance.now() + seconds * 1000; $('hint').textContent = text; $('hint').classList.add('show'); }

function start() {
  sim = new Sim(makeLevel(save.level));
  armed = paused = saidMatch = false;
  closeDialog();
  view.setSymbols(save.symbols);
  measureHud();
  view.load(sim, BERTH_PRICE);
  showZoom();
  sim.events.length = 0;
  hud();
  $('hint').classList.remove('show');
  if (save.level === 1) say('Tap a ship with clear water ahead of its bow', 60);
  else if (save.level === 6) say('Fogbound ships show their colour once their path is clear', 6);
  else if (save.level % HARBOURS_PER_THEME === 1) say(themeFor(save.level).name, 3);
  else if (sim.level.rough) say('Rough seas: a tougher harbour', 3);
}

// On wide screens the HUD sits at the sides, so the harbour gets the full height.
function measureHud() {
  const wide = matchMedia('(min-aspect-ratio: 5/4)').matches;
  view.pads = wide ? { top: 8, bottom: 12 } : { top: $('top').offsetHeight + 2, bottom: $('tools').offsetHeight + 4 };
}

function pay(price) {
  if (save.coins < price) { say(`You need ${price} coins`); sfx.full(); return false; }
  save.coins -= price;
  return true;
}
function spendTool(id) { if (save.tools[id] > 0) save.tools[id]--; else save.coins -= TOOL_PRICE; store(); }
function canAfford(id) { return save.tools[id] > 0 || save.coins >= TOOL_PRICE; }

function useTool(id) {
  unlock();
  if (paused || sim.status === 'won') return false;
  if (id === 'airlift' && armed) { armed = false; $('hint').classList.remove('show'); hud(); return false; }
  if (!canAfford(id)) { say(`You need ${TOOL_PRICE} coins`); sfx.full(); return false; }
  let used = false;
  if (id === 'muster') { used = sim.muster(); if (!used) say('Dock a ship first, then muster its passengers'); }
  if (id === 'repaint') { used = sim.repaint(); if (!used) say('Repaint needs two anchored ships of the same size'); }
  if (id === 'airlift') { armed = true; if (sim.status === 'jammed') sim.resume(); say('Tap any ship you can see the colour of', 30); }
  if (used) { spendTool(id); sfx.tool(); }
  hud();
  return used || armed;
}

function buyBerth() {
  if (sim.berths.every((b) => b.open) || !pay(BERTH_PRICE)) return false;
  sim.openBerth(); store(); sfx.tool(); say('Berth opened'); hud();
  return true;
}

// One finger taps a ship, or pans when zoomed in. Two fingers pinch.
const touches = new Map();
let dragged = false;
$('scene').addEventListener('pointerdown', (e) => {
  unlock();
  if (!touches.size) dragged = false;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (touches.size > 1) dragged = true;
  try { $('scene').setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
});
$('scene').addEventListener('pointermove', (e) => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const spread = () => { const [a, b] = [...touches.values()]; return [Math.hypot(a.x - b.x, a.y - b.y) || 1, (a.x + b.x) / 2, (a.y + b.y) / 2]; };
  const before = touches.size === 2 && spread(), dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (before) {
    const after = spread();
    view.zoomBy(after[0] / before[0], after[1], after[2]);
    view.pan(after[1] - before[1], after[2] - before[2]);
    showZoom();
  } else if (dragged || Math.hypot(p.x - p.x0, p.y - p.y0) > 10) {
    if (!dragged) { dragged = true; if (view.zoomed) view.pan(p.x - p.x0, p.y - p.y0); } else if (view.zoomed) view.pan(dx, dy);
  }
});
$('scene').addEventListener('pointercancel', (e) => { touches.delete(e.pointerId); dragged = true; });
$('scene').addEventListener('pointerup', (e) => {
  if (!touches.delete(e.pointerId) || dragged) return;
  tapAt(e.clientX, e.clientY);
});
$('scene').addEventListener('wheel', (e) => { e.preventDefault(); view.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); showZoom(); }, { passive: false });

function tapAt(x, y) {
  if (paused || sim.status !== 'playing') return;
  const hit = view.pick(x, y);
  if (!hit) return;
  if (hit.berth !== undefined) { if (!sim.berths[hit.berth].open) buyBerth(); return; }
  if (armed) {
    if (!sim.airlift(hit.ship)) { say('The crew needs to see its colour first'); sfx.full(); return; }
    armed = false; spendTool('airlift'); sfx.tool(); $('hint').classList.remove('show'); hud();
    return;
  }
  sim.tap(hit.ship);
}

function react(e) {
  const p = e.ship && view.models.get(e.ship)?.position;
  if (e.type === 'sail') { sfx.sail(); view.pop(e.ship); hud(); if (save.level === 1) $('hint').classList.remove('show'); }
  if (e.type === 'bump') { sfx.bump(); view.bump(e.ship, e.gap); view.pop(e.other); }
  if (e.type === 'full') { sfx.full(); view.pop(e.ship); say('All berths are taken'); }
  if (e.type === 'dock' && save.level === 1 && !saidMatch) { saidMatch = true; say('Passengers board ships in their own colour', 5); }
  if (e.type === 'aboard') { sfx.aboard(); view.pop(e.ship); }
  if (e.type === 'depart') { sfx.depart(); view.puff(p.x, 1.6, p.z + 0.6); }
  if (e.type === 'reveal' || e.type === 'repaint') { view.repaint(); for (const s of e.ships || [e.ship]) { view.pop(s); const q = view.models.get(s).position; view.puff(q.x, 0.8, q.z, 2); } }
  if (e.type === 'airlift') hud();
  if (e.type === 'jammed') jammedDialog();
  if (e.type === 'won') wonDialog();
}

let returnFocus;
function dialog(title, text, actions, dismiss) {
  const d = $('dialog');
  $('dialogTitle').textContent = title;
  $('dialogText').textContent = text;
  $('dialogText').hidden = !text;
  $('dialogBody').replaceChildren(...actions.map((a) => {
    if (a instanceof Node) return a;
    const b = document.createElement('button');
    b.className = a.primary ? 'button primary' : 'button';
    b.textContent = a.label; b.disabled = !!a.disabled; b.onclick = a.run;
    return b;
  }));
  d.oncancel = (e) => { e.preventDefault(); dismiss?.(); };
  if (!d.open) { returnFocus = document.activeElement; d.showModal(); }
}
function closeDialog() { if ($('dialog').open) { $('dialog').close(); returnFocus?.focus?.(); } }

function wonDialog() {
  sfx.won();
  const reward = sim.level.rough ? 40 : 25;
  save.coins += reward; save.level++;
  const gift = save.level % 5 === 1;
  if (gift) for (const id in save.tools) save.tools[id]++;
  store();
  $('coins').textContent = save.coins;
  setTimeout(() => dialog('Harbour cleared', `+${reward} coins${gift ? ' and one of each tool' : ''}`, [{ label: 'Next harbour', primary: true, run: start }]), reduced ? 0 : 350);
}
function jammedDialog() {
  sfx.jammed();
  armed = false;
  const locked = sim.berths.some((b) => !b.open);
  const tool = (id, label) => ({ label: `${label} (${save.tools[id] ? `${save.tools[id]} left` : `${TOOL_PRICE} coins`})`, run: () => { if (useTool(id)) closeDialog(); } });
  const list = [];
  if (locked) list.push({ label: `Open a berth (${BERTH_PRICE} coins)`, primary: save.coins >= BERTH_PRICE, disabled: save.coins < BERTH_PRICE, run: () => { if (buyBerth()) closeDialog(); } });
  if (canAfford('muster') && sim.canMuster()) list.push(tool('muster', 'Muster passengers'));
  if (canAfford('airlift') && sim.ships.some((s) => sim.canAirlift(s))) list.push(tool('airlift', 'Airlift a ship'));
  list.push({ label: 'Start again', primary: !list.some((a) => a.primary), run: start });
  dialog('Harbour jammed', 'Every berth is full and nobody waiting matches a docked ship.', list, () => {});
}
function toggle(label, value, change) {
  const l = document.createElement('label');
  l.className = 'toggle';
  l.innerHTML = '<span></span><input type="checkbox" role="switch">';
  l.firstChild.textContent = label;
  l.lastChild.checked = value;
  l.lastChild.onchange = (e) => { change(e.target.checked); store(); };
  return l;
}
$('gear').onclick = () => {
  unlock();
  if (sim.status !== 'playing') return;
  paused = true;
  const resume = () => { paused = false; closeDialog(); };
  dialog('Paused', '', [
    toggle('Sound', save.sound, (v) => { save.sound = v; setSound(v); }),
    toggle('Colour symbols', save.symbols, (v) => { save.symbols = v; view.setSymbols(v); }),
    { label: 'Resume', primary: true, run: resume },
    { label: 'Start again', run: start },
  ], resume);
};

setSound(save.sound);
addEventListener('resize', () => { measureHud(); view.resize(); view.clampZoom(view.goal); showZoom(); });
document.fonts.load('800 78px "Barlow Condensed"').finally(() => {
  start();
  let last = performance.now();
  view.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    tick(dt, now);
  });
});
function tick(dt, now) {
  if (armed) sim.jam = 0; // choosing a ship to airlift must not trip the jam timer
  if (!paused) sim.step(dt);
  for (const e of sim.events.splice(0)) react(e);
  if (hint && now > hintUntil) { hint = ''; $('hint').classList.remove('show'); }
  view.render(paused ? 0 : dt);
}
if (import.meta.env.DEV) window.__game = { get sim() { return sim; }, view, save, start, store, tick };
