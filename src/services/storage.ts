import type { Profile } from '../engine/model';

// All data stays on this device (localStorage). Nothing is sent anywhere.
const KEY = 'block-english-adventure:v1';

export interface DeviceSettings {
  sfx: boolean;
  voiceURI?: string;
  heVoice: boolean; // read Hebrew instructions aloud
  rate: number; // speech rate for English
  music?: boolean;
  quality?: 'high' | 'low';
}

export interface AppData {
  version: 1;
  profiles: Profile[];
  parent: { pinHash?: string; salt?: string };
  device: DeviceSettings;
}

export function emptyData(): AppData {
  return { version: 1, profiles: [], parent: {}, device: { sfx: true, heVoice: false, rate: 0.85 } };
}

export function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyData();
    return migrate(JSON.parse(raw));
  } catch {
    return emptyData();
  }
}

function migrate(d: Partial<AppData>): AppData {
  const base = emptyData();
  return {
    version: 1,
    profiles: Array.isArray(d.profiles) ? d.profiles.map(migrateProfile) : [],
    parent: d.parent ?? {},
    device: { ...base.device, ...(d.device ?? {}) },
  };
}

/** Keep old profiles working with new content: the Sound Cave sits between the forest and the village. */
function migrateProfile(p: Profile): Profile {
  if (p.zones?.forest?.bossDone && !p.zones.sounds) p.zones.sounds = { unlocked: true, bossDone: false, bossBest: 0 };
  return p;
}

let timer: number | undefined;
let pending: AppData | null = null;
export function save(data: AppData) {
  pending = data;
  clearTimeout(timer);
  timer = window.setTimeout(flush, 150);
}
export function flush() {
  if (!pending) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(pending));
  } catch (e) {
    console.error('save failed', e);
  }
  pending = null;
}
window.addEventListener('pagehide', flush);
window.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

export function exportBackup(data: AppData): string {
  return JSON.stringify({ app: 'block-english-adventure', exported: new Date().toISOString(), data }, null, 1);
}

export function parseBackup(text: string): AppData {
  const j = JSON.parse(text);
  if (j?.app !== 'block-english-adventure' || !j.data) throw new Error('not a backup file');
  return migrate(j.data);
}

// ---- parent PIN (stored hashed, PBKDF2) ----
function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function hashPin(pin: string, salt: string): Promise<string> {
  if (!crypto.subtle) return 'plain:' + salt + pin; // non-secure context fallback (file://)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256);
  return hex(bits);
}
export function newSalt() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return hex(a.buffer);
}
export function uid() {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}
