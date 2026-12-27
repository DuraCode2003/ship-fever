// Every sound is synthesised, so the game ships no audio files.
let ctx, out, on = true;
export function unlock() {
  if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume();
}
export const setSound = (v) => { on = v; };
function tone(freq, at, len, { type = 'sine', gain = 0.2, to = freq, cut = 4000 } = {}) {
  if (!ctx || !on) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  f.type = 'lowpass'; f.frequency.value = cut;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
}
let step = 0, last = 0;
export const sfx = {
  sail: () => tone(330, 0, 0.16, { type: 'triangle', to: 520 }),
  bump: () => { tone(120, 0, 0.16, { type: 'square', gain: 0.14, to: 60, cut: 500 }); },
  full: () => { tone(220, 0, 0.1, { type: 'triangle' }); tone(175, 0.1, 0.16, { type: 'triangle' }); },
  aboard: () => { const now = performance.now(); step = now - last > 500 ? 0 : Math.min(step + 1, 14); if (now - last < 45) return; last = now; tone(520 * 2 ** (step / 12), 0, 0.09, { gain: 0.1 }); },
  depart: () => { for (const f of [147, 185, 220]) tone(f, 0, 0.75, { type: 'sawtooth', gain: 0.07, cut: 700 }); },
  tool: () => [440, 554, 659].forEach((f, i) => tone(f, i * 0.06, 0.18, { type: 'triangle' })),
  won: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.35, { type: 'triangle', gain: 0.22 })),
  jammed: () => [294, 262, 208].forEach((f, i) => tone(f, i * 0.17, 0.3, { type: 'triangle' })),
};
