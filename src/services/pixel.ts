// Original pixel-art graphics drawn in code: blocks, colour blocks, emoji turned into pixel sprites,
// the hero, Pixi the helper, and the world map. No external images.
import type { Avatar } from '../engine/model';

const cache = new Map<string, string>();

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function rnd(seed: number) {
  let s = seed % 2147483647 || 7;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
function hashStr(s: string) {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `rgb(${r},${g},${b})`;
}

/** An emoji drawn small and shown big, so it looks like pixel art. */
export function emojiSprite(emoji: string, px = 24): string {
  const key = 'e' + emoji + px;
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(px, px);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${px - 3}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.fillText(emoji, px / 2, px / 2 + 1);
  // harden edges: remove half-transparent pixels for a crisp pixel look
  const d = g.getImageData(0, 0, px, px);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 90 ? 255 : 0;
  g.putImageData(d, 0, 0);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

const MATERIALS: Record<string, { base: string; alt: string; pattern?: string }> = {
  stone: { base: '#8a8a8a', alt: '#6f6f6f' },
  dirt: { base: '#8b5a2b', alt: '#6e4421' },
  grass: { base: '#8b5a2b', alt: '#6e4421', pattern: 'grass' },
  wood: { base: '#b07d45', alt: '#8c5f30', pattern: 'planks' },
  sand: { base: '#e6d28c', alt: '#d4bd70' },
  coal: { base: '#7d7d7d', alt: '#656565', pattern: 'ore:#1b1b1b' },
  iron: { base: '#8a8a8a', alt: '#6f6f6f', pattern: 'ore:#d8af93' },
  gold: { base: '#f2c94c', alt: '#d9a520', pattern: 'shine' },
  diamond: { base: '#5fe0d9', alt: '#2fb8b0', pattern: 'shine' },
  brick: { base: '#a5452f', alt: '#8a3422', pattern: 'brick' },
  glass: { base: '#cfeefa', alt: '#b5e2f5', pattern: 'glass' },
  wool: { base: '#f2f2f2', alt: '#dcdcdc' },
  ice: { base: '#9cc9ff', alt: '#7fb4f5', pattern: 'shine' },
  water: { base: '#3c78d8', alt: '#2f62b8', pattern: 'wave' },
  leaves: { base: '#3f8f2f', alt: '#2f6f22' },
  snow: { base: '#f4f8ff', alt: '#dfe7f5' },
  cave: { base: '#4a4a52', alt: '#3a3a40' },
};

export function blockSprite(kind: string): string {
  const key = 'b' + kind;
  if (cache.has(key)) return cache.get(key)!;
  const m = MATERIALS[kind] ?? MATERIALS.stone;
  const [c, g] = canvas(16, 16);
  const r = rnd(hashStr(kind));
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      g.fillStyle = r() < 0.35 ? m.alt : m.base;
      g.fillRect(x, y, 1, 1);
    }
  const p = m.pattern ?? '';
  if (p === 'grass') {
    for (let x = 0; x < 16; x++) {
      const h = 3 + Math.floor(r() * 3);
      for (let y = 0; y < h; y++) { g.fillStyle = r() < 0.3 ? '#4f9a35' : '#5fb43f'; g.fillRect(x, y, 1, 1); }
    }
  } else if (p === 'planks') {
    g.fillStyle = '#7a5228';
    for (const y of [3, 7, 11, 15]) g.fillRect(0, y, 16, 1);
    for (const [x, y] of [[5, 0], [12, 4], [3, 8], [10, 12]]) g.fillRect(x, y, 1, 3);
  } else if (p.startsWith('ore:')) {
    g.fillStyle = p.slice(4);
    for (let k = 0; k < 6; k++) { const x = Math.floor(r() * 13), y = Math.floor(r() * 13); g.fillRect(x, y, 2, 2); g.fillRect(x + 1, y + 1, 2, 1); }
  } else if (p === 'brick') {
    g.fillStyle = '#d8cfc4';
    for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    for (let row = 0; row < 4; row++) for (const x of row % 2 ? [3, 11] : [7, 15]) g.fillRect(x, row * 4, 1, 4);
  } else if (p === 'glass') {
    g.fillStyle = '#ffffff';
    g.fillRect(3, 3, 1, 3); g.fillRect(4, 3, 2, 1); g.fillRect(10, 10, 3, 1);
    g.strokeStyle = '#8ccbe6'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, 15, 15);
  } else if (p === 'shine') {
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillRect(2, 2, 4, 1); g.fillRect(2, 3, 1, 3); g.fillRect(11, 11, 2, 2);
  } else if (p === 'wave') {
    g.fillStyle = '#7fb0ff';
    for (const y of [3, 9]) for (let x = 0; x < 16; x += 4) g.fillRect(x + (y === 9 ? 2 : 0), y, 2, 1);
  }
  // bevel
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export function colorSprite(hex: string): string {
  const key = 'c' + hex;
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(16, 16);
  const r = rnd(hashStr(hex));
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      g.fillStyle = shade(hex, r() < 0.3 ? 0.9 : 1);
      g.fillRect(x, y, 1, 1);
    }
  g.fillStyle = shade(hex, 1.25); g.fillRect(0, 0, 16, 2); g.fillRect(0, 0, 2, 16);
  g.fillStyle = shade(hex, 0.7); g.fillRect(0, 14, 16, 2); g.fillRect(14, 0, 2, 16);
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.strokeRect(0.5, 0.5, 15, 15);
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** size:big / size:small and prep:in/on/under/next - small drawn scenes. */
export function sceneSprite(kind: string): string {
  const key = 's' + kind;
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(20, 20);
  const box = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = '#b07d45'; g.fillRect(x, y, w, h);
    g.fillStyle = '#7a5228'; g.fillRect(x, y, w, 1); g.fillRect(x, y + h - 1, w, 1); g.fillRect(x, y, 1, h); g.fillRect(x + w - 1, y, 1, h);
  };
  const ball = (x: number, y: number) => {
    g.fillStyle = '#e53935'; g.fillRect(x + 1, y, 2, 4); g.fillRect(x, y + 1, 4, 2);
    g.fillStyle = '#ff8a80'; g.fillRect(x + 1, y + 1, 1, 1);
  };
  switch (kind) {
    case 'size:big': { stoneBox(g, 1, 1, 18); break; }
    case 'size:small': { stoneBox(g, 8, 13, 5); g.fillStyle = '#9a9a9a'; g.fillRect(1, 18, 18, 1); break; }
    case 'prep:in': box(3, 8, 14, 10); g.fillStyle = '#5a3a1a'; g.fillRect(4, 9, 12, 3); ball(8, 10); break;
    case 'prep:on': box(3, 10, 14, 9); ball(8, 5); break;
    case 'prep:under': g.fillStyle = '#7a5228'; g.fillRect(2, 6, 16, 2); g.fillRect(3, 8, 2, 10); g.fillRect(15, 8, 2, 10); ball(8, 14); break;
    case 'prep:next': box(2, 8, 10, 10); ball(14, 14); break;
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

function stoneBox(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const r = rnd(s * 99);
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { g.fillStyle = r() < 0.35 ? '#6f6f6f' : '#8a8a8a'; g.fillRect(x + dx, y + dy, 1, 1); }
  g.fillStyle = '#b5b5b5'; g.fillRect(x, y, s, 1); g.fillRect(x, y, 1, s);
  g.fillStyle = '#4a4a4a'; g.fillRect(x, y + s - 1, s, 1); g.fillRect(x + s - 1, y, 1, s);
}

/** Shapes (circle, square...) and analog clocks, drawn as pixel art. */
export function shapeSprite(kind: string): string {
  const key = 'sh' + kind;
  if (cache.has(key)) return cache.get(key)!;
  const N = 24;
  const [c, g] = canvas(N, N);
  if (kind.startsWith('clock:')) {
    const [h, m] = kind.slice(6).split(':').map(Number);
    const cx = 11.5, cy = 11.5;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= 11.5) { g.fillStyle = d > 10 ? '#5a3a1a' : '#fff8e1'; g.fillRect(x, y, 1, 1); }
    }
    g.fillStyle = '#5a3a1a';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.fillRect(Math.round(cx + Math.sin(a) * 8.5), Math.round(cy - Math.cos(a) * 8.5), 1, 1);
    }
    const hand = (ang: number, len: number, col: string, w: number) => {
      g.fillStyle = col;
      for (let t = 0; t <= len; t += 0.5) g.fillRect(Math.round(cx + Math.sin(ang) * t - w / 2), Math.round(cy - Math.cos(ang) * t - w / 2), w, w);
    };
    hand(((h % 12) + m / 60) / 12 * Math.PI * 2, 5.5, '#1d1d3b', 2);
    hand((m / 60) * Math.PI * 2, 8.5, '#e53935', 1);
    g.fillStyle = '#1d1d3b'; g.fillRect(11, 11, 2, 2);
  } else {
    const col = { circle: '#e53935', square: '#1e6fd9', triangle: '#3fa83f', rectangle: '#fb8c00', heart: '#e91e63' }[kind.slice(6)] ?? '#888';
    g.fillStyle = col;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = x + 0.5, Y = y + 0.5;
      let inside = false;
      switch (kind.slice(6)) {
        case 'circle': inside = Math.hypot(X - 12, Y - 12) <= 10; break;
        case 'square': inside = X >= 3 && X <= 21 && Y >= 3 && Y <= 21; break;
        case 'rectangle': inside = X >= 1 && X <= 23 && Y >= 7 && Y <= 17; break;
        case 'triangle': inside = Y >= 3 && Y <= 21 && Math.abs(X - 12) <= (Y - 3) * 0.55; break;
        case 'heart': { const nx = (X - 12) / 10, ny = (12 - Y) / 10 + 0.15; inside = (nx * nx + ny * ny - 0.35) ** 3 - nx * nx * ny ** 3 <= 0; break; }
      }
      if (inside) g.fillRect(x, y, 1, 1);
    }
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

// ---------- characters ----------
const HERO = [
  '..HHHH..',
  '.HHHHHH.',
  '.HSSSSH.',
  '.SESSES.',
  '.SSSSSS.',
  '..SMMS..',
  '..TTTT..',
  '.TTTTTT.',
  'STTTTTTS',
  'STTTTTTS',
  'S.TTTT.S',
  '..PPPP..',
  '..PP.PP.',
  '..PP.PP.',
  '..BB.BB.',
  '..BB.BB.',
];

export function heroSprite(a: Avatar): string {
  const key = 'h' + JSON.stringify(a);
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(8, 16);
  const colors: Record<string, string> = { H: a.hair, S: a.skin, E: '#1d1d3b', M: '#b04a4a', T: a.shirt, P: a.pants, B: '#3b2a1a' };
  HERO.forEach((row, y) => [...row].forEach((ch, x) => { if (colors[ch]) { g.fillStyle = colors[ch]; g.fillRect(x, y, 1, 1); } }));
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

const PIXI = [
  'W........W',
  'WW......WW',
  'WWW.PP.WWW',
  '.WWPPPPWW.',
  '..PPPPPP..',
  '.PPLPPLPP.',
  '.PPKPPKPP.',
  '.PPPPPPPP.',
  '.PPPMMPPP.',
  '..PPPPPP..',
  '...D..D...',
];
export function pixiSprite(): string {
  const key = 'pixi';
  if (cache.has(key)) return cache.get(key)!;
  const [c, g] = canvas(10, 11);
  const colors: Record<string, string> = { W: '#bfe9ff', P: '#9b59d0', L: '#ffffff', K: '#1d1d3b', M: '#ff8fb1', D: '#6b3fa0' };
  PIXI.forEach((row, y) => [...row].forEach((ch, x) => { if (colors[ch]) { g.fillStyle = colors[ch]; g.fillRect(x, y, 1, 1); } }));
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

// ---------- world map ----------
export interface MapZone { id: string; x: number; y: number; biome: string; unlocked: boolean }

const BIOME_TILES: Record<string, string[]> = {
  forest: ['#2f7d32', '#276b2a', '#3b8f3e'],
  village: ['#8fbf5a', '#9ccb66', '#c9a46b'],
  farm: ['#d9c057', '#c9ad45', '#8fbf5a'],
  mine: ['#8a8a8a', '#777777', '#9a9a9a'],
  lake: ['#3c78d8', '#3369c4', '#4a88e8'],
  cave: ['#55555e', '#47474f', '#626270'],
  mountains: ['#9e9e9e', '#bdbdbd', '#f4f8ff'],
  castle: ['#7d6e8a', '#8c7c99', '#6c5e78'],
  sky: ['#bfe3ff', '#d6eeff', '#ffffff'],
};

export function drawWorld(cnv: HTMLCanvasElement, zones: MapZone[]) {
  const W = 160, H = 100;
  cnv.width = W;
  cnv.height = H;
  const g = cnv.getContext('2d')!;
  const r = rnd(12345);
  // grass base
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = r();
    g.fillStyle = v < 0.15 ? '#5aa53c' : v < 0.3 ? '#4f9a35' : '#62b043';
    g.fillRect(x, y, 1, 1);
  }
  // paths between zones in order
  g.fillStyle = '#c8a46a';
  for (let i = 0; i < zones.length - 1; i++) {
    const a = zones[i], b = zones[i + 1];
    const ax = (a.x / 100) * W, ay = (a.y / 100) * H, bx = (b.x / 100) * W, by = (b.y / 100) * H;
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      g.fillRect(Math.round(ax + (bx - ax) * t) - 1, Math.round(ay + (by - ay) * t) - 1, 2, 2);
    }
  }
  // biomes
  for (const z of zones) {
    const cx = (z.x / 100) * W, cy = (z.y / 100) * H;
    const tiles = BIOME_TILES[z.biome];
    const rad = 13;
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      const d = Math.hypot(x, y * 1.2);
      if (d > rad - r() * 4) continue;
      g.fillStyle = tiles[Math.floor(r() * tiles.length)];
      g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
    }
    decorate(g, z.biome, cx, cy, r);
  }
  // fog over locked zones
  for (const z of zones) {
    if (z.unlocked) continue;
    const cx = (z.x / 100) * W, cy = (z.y / 100) * H;
    for (let y = -15; y <= 15; y++) for (let x = -17; x <= 17; x++) {
      const d = Math.hypot(x, y * 1.15);
      if (d > 15 - r() * 3) continue;
      g.fillStyle = r() < 0.5 ? 'rgba(235,235,245,0.82)' : 'rgba(210,210,225,0.85)';
      g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
    }
  }
}

function decorate(g: CanvasRenderingContext2D, biome: string, cx: number, cy: number, r: () => number) {
  const px = (x: number, y: number, c: string) => { g.fillStyle = c; g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1); };
  const tree = (x: number, y: number) => { for (const [dx, dy] of [[0, -3], [-1, -2], [0, -2], [1, -2], [-1, -1], [0, -1], [1, -1]]) px(x + dx, y + dy, '#1f5a22'); px(x, y, '#6b4423'); };
  const house = (x: number, y: number) => { for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 4; dx++) px(x + dx, y + dy, '#e8d2a8'); for (let dx = -1; dx < 5; dx++) px(x + dx, y - 1, '#b03a2e'); px(x + 1, y + 2, '#6b4423'); };
  switch (biome) {
    case 'forest': for (let i = 0; i < 14; i++) tree(Math.floor(r() * 20 - 10), Math.floor(r() * 18 - 7)); break;
    case 'village': for (const [x, y] of [[-8, -6], [3, -7], [-5, 3], [5, 2]]) house(x, y); break;
    case 'farm': for (let y = -8; y < 8; y += 3) for (let x = -10; x < 10; x++) px(x, y, '#a8862f'); break;
    case 'mine': for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) px(x, y, '#222'); for (let i = 0; i < 10; i++) px(r() * 20 - 10, r() * 16 - 8, r() < 0.5 ? '#5fe0d9' : '#f2c94c'); break;
    case 'lake': for (let i = 0; i < 12; i++) px(r() * 18 - 9, r() * 14 - 7, '#9cc4ff'); break;
    case 'cave': for (let y = -3; y < 3; y++) for (let x = -4; x < 4; x++) if (Math.abs(x) + Math.abs(y) < 5) px(x, y, '#111'); break;
    case 'mountains': for (const [bx, by] of [[-6, 4], [4, 6], [0, 0]]) for (let h = 0; h < 8; h++) for (let x = -h; x <= h; x++) px(bx + x, by - 8 + h, h < 3 ? '#ffffff' : '#7d7d7d'); break;
    case 'castle': for (let y = -6; y < 4; y++) for (let x = -6; x < 6; x++) px(x, y, '#b0a4bd'); for (const x of [-6, -2, 2, 5]) px(x, -7, '#b0a4bd'); for (let y = 0; y < 4; y++) for (let x = -1; x < 1; x++) px(x, y, '#3a2a1a'); for (const x of [-7, 6]) for (let y = -10; y < 4; y++) px(x, y, '#8c7c99'); break;
    case 'sky': for (let i = 0; i < 3; i++) { const bx = r() * 14 - 7, by = r() * 10 - 5; for (let x = -3; x < 3; x++) { px(bx + x, by, '#ffffff'); px(bx + x, by + 1, '#7a5a3a'); } } break;
  }
}
