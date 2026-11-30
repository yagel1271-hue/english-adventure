// Speech: text-to-speech and speech recognition, using what the browser offers (no API keys, no cost).
// Everything goes through this module so the provider can be replaced later
// (for example by pre-recorded audio files) without touching the games.

let voices: SpeechSynthesisVoice[] = [];
let preferredURI: string | undefined;
let rate = 0.85;
let heEnabled = false;

const synth: SpeechSynthesis | undefined = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
function loadVoices() {
  if (synth) voices = synth.getVoices();
}
loadVoices();
synth?.addEventListener?.('voiceschanged', loadVoices);

export function configureAudio(o: { voiceURI?: string; rate?: number; heVoice?: boolean }) {
  preferredURI = o.voiceURI;
  if (o.rate) rate = o.rate;
  if (o.heVoice !== undefined) heEnabled = o.heVoice;
}

export function englishVoices(): SpeechSynthesisVoice[] {
  loadVoices();
  return voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
}

/** Higher is better: natural/neural voices first, then good network voices, then the rest. */
export function voiceScore(v: SpeechSynthesisVoice): number {
  const n = v.name;
  let s = v.lang === 'en-US' ? 3 : v.lang === 'en-GB' ? 2.5 : 1;
  if (/natural/i.test(n)) s += 12;
  if (/neural|premium|enhanced/i.test(n)) s += 10;
  if (/online/i.test(n)) s += 5;
  if (/Google US English/.test(n)) s += 8;
  if (/Google UK English Female/.test(n)) s += 7;
  if (/Samantha|Ava|Allison|Susan/.test(n)) s += 6;
  if (/Aria|Jenny|Guy|Ana|Michelle|Emma/.test(n)) s += 6;
  if (/Zira|David|Mark|Hazel/.test(n)) s += 2;
  if (/Novelty|Bad News|Bells|Boing|Bubbles|Cellos|Wobble|Whisper|Zarvox|Trinoids|Albert|Jester|Organ|Superstar|Bahh|Hysterical/i.test(n)) s -= 30;
  return s;
}

export function rankedEnglishVoices(): SpeechSynthesisVoice[] {
  return [...englishVoices()].sort((a, b) => voiceScore(b) - voiceScore(a));
}

function pickEnglish(): SpeechSynthesisVoice | undefined {
  const en = englishVoices();
  if (preferredURI) {
    const v = en.find((x) => x.voiceURI === preferredURI);
    if (v) return v;
  }
  return rankedEnglishVoices()[0];
}

function localFallback(): SpeechSynthesisVoice | undefined {
  return rankedEnglishVoices().find((v) => v.localService);
}

export function ttsSupported() {
  return !!synth;
}

export function hebrewVoiceAvailable() {
  loadVoices();
  return voices.some((v) => v.lang.toLowerCase().startsWith('he') || v.lang.toLowerCase().startsWith('iw'));
}

let speakToken = 0;
// Chrome pauses long speech after ~15 s unless nudged.
setInterval(() => { if (synth?.speaking && !synth.paused) { synth.pause(); synth.resume(); } }, 10000);

function speakRaw(text: string, lang: string, r: number, voice?: SpeechSynthesisVoice, pitch = 1.05, retry = true): Promise<void> {
  return new Promise((resolve) => {
    if (!synth || !text) return resolve();
    const token = ++speakToken;
    const wasBusy = synth.speaking || synth.pending;
    synth.cancel();
    const go = () => {
      if (token !== speakToken) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang ?? lang;
      u.rate = r;
      u.pitch = pitch;
      u.volume = 1;
      if (voice) u.voice = voice;
      let done = false, started = false;
      const end = () => { if (!done) { done = true; resolve(); } };
      u.onstart = () => { started = true; };
      u.onend = end;
      u.onerror = (e) => {
        // a network voice failed (offline): try once more with a voice that lives on the computer
        if (retry && !started && e.error !== 'interrupted' && e.error !== 'canceled') {
          done = true;
          speakRaw(text, lang, r, localFallback(), pitch, false).then(resolve);
        } else end();
      };
      synth.speak(u);
      // some browsers silently drop the first utterance: try again once if it never started
      setTimeout(() => {
        if (!started && !done && retry && token === speakToken && !synth.speaking) {
          done = true;
          speakRaw(text, lang, r, voice, pitch, false).then(resolve);
        }
      }, 900);
      setTimeout(end, 2500 + text.length * 180); // safety: some browsers never fire onend
    };
    // Chrome drops speech that starts right after cancel(): wait a moment
    if (wasBusy) setTimeout(go, 80);
    else go();
  });
}

/** Say English text. slow = for repeating a sentence carefully. */
export function sayEn(text: string, slow = false, voice?: { pitch: number; rate: number }) {
  const short = text.trim().split(/\s+/).length <= 2;
  const r = slow ? 0.6 : voice ? voice.rate * (rate / 0.85) : short ? Math.min(rate, 0.8) : rate;
  return speakRaw(text, 'en-US', r, pickEnglish(), voice?.pitch ?? 1.0);
}

export function sayHe(text: string) {
  if (!heEnabled) return Promise.resolve();
  return sayHeNow(text);
}
export function sayHeNow(text: string) {
  const v = voices.find((x) => x.lang.toLowerCase().startsWith('he') || x.lang.toLowerCase().startsWith('iw'));
  return speakRaw(text, 'he-IL', 1, v);
}

export function stopSpeech() {
  synth?.cancel();
}

// ---------------- speech recognition ----------------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRec = any;
function RecCtor(): AnyRec {
  const w = window as AnyRec;
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

export function recognitionSupported() {
  return !!RecCtor();
}

/** Listen once. Resolves with up to 5 guesses (empty array if nothing was heard). */
export function listenOnce(timeoutMs = 7000): Promise<string[]> {
  return new Promise((resolve) => {
    const C = RecCtor();
    if (!C) return resolve([]);
    stopSpeech();
    const rec = new C();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    rec.continuous = false;
    let finished = false;
    const finish = (r: string[]) => { if (!finished) { finished = true; try { rec.stop(); } catch { /* */ } resolve(r); } };
    rec.onresult = (e: AnyRec) => {
      const out: string[] = [];
      for (let i = 0; i < e.results.length; i++) for (let j = 0; j < e.results[i].length; j++) out.push(e.results[i][j].transcript);
      finish(out);
    };
    rec.onerror = () => finish([]);
    rec.onend = () => finish([]);
    setTimeout(() => finish([]), timeoutMs);
    try { rec.start(); } catch { finish([]); }
  });
}
