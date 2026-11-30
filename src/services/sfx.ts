// Short game sounds, generated in code (no sound files).
let ctx: AudioContext | null = null;
let on = true;
export function setSfx(v: boolean) { on = v; }

function ac() {
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.08) {
  const c = ac();
  if (!c || !on) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t = c.currentTime + start;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  click: () => tone(660, 0, 0.05, 'square', 0.04),
  correct: () => { tone(660, 0, 0.1); tone(880, 0.09, 0.16); },
  wrong: () => { tone(220, 0, 0.15, 'triangle', 0.1); tone(196, 0.12, 0.2, 'triangle', 0.08); },
  coin: () => { tone(988, 0, 0.06, 'square', 0.05); tone(1319, 0.06, 0.12, 'square', 0.05); },
  unlock: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.18)),
  win: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.2)),
  place: () => tone(180, 0, 0.08, 'triangle', 0.12),
  flip: () => tone(520, 0, 0.05, 'sine', 0.08),
  swing: () => { tone(900, 0, 0.06, 'sawtooth', 0.05); tone(500, 0.04, 0.08, 'sawtooth', 0.04); tone(260, 0.09, 0.08, 'triangle', 0.05); },
};
