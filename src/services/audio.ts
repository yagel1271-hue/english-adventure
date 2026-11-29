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

function pickEnglish(): SpeechSynthesisVoice | undefined {
  const en = englishVoices();
  if (preferredURI) {
    const v = en.find((x) => x.voiceURI === preferredURI);
    if (v) return v;
  }
  const good = ['Google US English', 'Samantha', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Zira', 'Karen', 'Daniel', 'Google UK English Female'];
  for (const name of good) {
    const v = en.find((x) => x.name.includes(name));
    if (v) return v;
  }
  return en.find((v) => v.lang === 'en-US' && v.localService) ?? en.find((v) => v.lang === 'en-US') ?? en[0];
}

export function ttsSupported() {
  return !!synth;
}

export function hebrewVoiceAvailable() {
  loadVoices();
  return voices.some((v) => v.lang.toLowerCase().startsWith('he') || v.lang.toLowerCase().startsWith('iw'));
}

function speakRaw(text: string, lang: string, r: number, voice?: SpeechSynthesisVoice, pitch = 1.05): Promise<void> {
  return new Promise((resolve) => {
    if (!synth) return resolve();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = r;
    u.pitch = pitch;
    if (voice) u.voice = voice;
    let done = false;
    const end = () => { if (!done) { done = true; resolve(); } };
    u.onend = end;
    u.onerror = end;
    setTimeout(end, 1500 + text.length * 180); // safety: some browsers never fire onend
    synth.speak(u);
  });
}

/** Say English text. slow = for repeating a sentence carefully. */
export function sayEn(text: string, slow = false, voice?: { pitch: number; rate: number }) {
  return speakRaw(text, 'en-US', slow ? 0.55 : voice ? voice.rate * (rate / 0.85) : rate, pickEnglish(), voice?.pitch ?? 1.05);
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
