// Gentle background music and nature sounds, generated in code (no audio files).
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let timer: number | undefined;
let on = false;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.05;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function note(freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 1) {
  const c = ac();
  if (!c || !master) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];
const CHORDS = [[0, 2, 4], [3, 5, 7], [4, 6, 1], [3, 5, 0]];

/** Start the music. `night` makes it softer and adds crickets instead of birds. */
export function startMusic(isNight: () => boolean) {
  if (on) return;
  on = true;
  let bar = 0;
  const tick = () => {
    const c = ac();
    if (!c || !on) return;
    const t0 = c.currentTime + 0.05;
    const chord = CHORDS[bar % CHORDS.length];
    note(SCALE[chord[0]] / 2, t0, 3.2, 'triangle', 0.5);
    for (let i = 0; i < 8; i++) {
      if (Math.random() < 0.3) continue;
      const deg = chord[Math.floor(Math.random() * 3)] + (Math.random() < 0.3 ? 2 : 0);
      note(SCALE[deg % SCALE.length] * (Math.random() < 0.2 ? 2 : 1), t0 + i * 0.4, 0.5, 'sine', 0.35);
    }
    if (isNight()) for (let i = 0; i < 6; i++) note(4200, t0 + Math.random() * 3, 0.03, 'square', 0.04);
    else if (Math.random() < 0.6) { const b = t0 + Math.random() * 2; note(2400, b, 0.08, 'sine', 0.12); note(2900, b + 0.1, 0.08, 'sine', 0.1); }
    bar++;
  };
  tick();
  timer = window.setInterval(tick, 3200);
}

export function stopMusic() {
  on = false;
  clearInterval(timer);
}
