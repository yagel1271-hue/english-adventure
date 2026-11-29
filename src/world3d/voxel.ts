import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Builds one merged, vertex-coloured geometry from many boxes (one draw call per model). */
export class Vox {
  private parts: THREE.BufferGeometry[] = [];
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, shade = true) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      // simple baked shading: tops lighter, sides darker, for a crisp voxel look
      const ny = nrm.getY(i), nx = Math.abs(nrm.getX(i));
      const f = !shade ? 1 : ny > 0.5 ? 1.08 : ny < -0.5 ? 0.7 : nx > 0.5 ? 0.88 : 0.95;
      cols[i * 3] = Math.min(1, c.r * f);
      cols[i * 3 + 1] = Math.min(1, c.g * f);
      cols[i * 3 + 2] = Math.min(1, c.b * f);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.parts.push(g);
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
  mesh(mat: THREE.Material = VOX_MAT): THREE.Mesh {
    const m = new THREE.Mesh(this.build(), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

export const VOX_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });

/** 16x16 noisy pixel texture in a given colour, optional pattern. */
export function noiseTexture(base: string, opts: { variance?: number; pattern?: 'grassSide' | 'planks' | 'bricks' | 'stone' | 'none'; top?: string; seed?: number } = {}): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d')!;
  let s = opts.seed ?? 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const col = new THREE.Color(base);
  const v = opts.variance ?? 0.12;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const f = 1 - v + r() * v * 2;
      g.fillStyle = `rgb(${Math.min(255, col.r * 255 * f)},${Math.min(255, col.g * 255 * f)},${Math.min(255, col.b * 255 * f)})`;
      g.fillRect(x, y, 1, 1);
    }
  if (opts.pattern === 'grassSide' && opts.top) {
    const t = new THREE.Color(opts.top);
    for (let x = 0; x < 16; x++) {
      const h = 3 + Math.floor(r() * 3);
      for (let y = 0; y < h; y++) {
        const f = 0.9 + r() * 0.2;
        g.fillStyle = `rgb(${t.r * 255 * f},${t.g * 255 * f},${t.b * 255 * f})`;
        g.fillRect(x, y, 1, 1);
      }
    }
  } else if (opts.pattern === 'planks') {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (const y of [3, 7, 11, 15]) g.fillRect(0, y, 16, 1);
  } else if (opts.pattern === 'bricks') {
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (const y of [0, 4, 8, 12]) g.fillRect(0, y, 16, 1);
    for (let row = 0; row < 4; row++) for (const x of row % 2 ? [3, 11] : [7, 15]) g.fillRect(x, row * 4, 1, 4);
  } else if (opts.pattern === 'stone') {
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let k = 0; k < 6; k++) g.fillRect(Math.floor(r() * 14), Math.floor(r() * 14), 2, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Texture from a data URL (pixel sprites from services/pixel). */
export function urlTexture(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Text drawn on a canvas, as a sprite (names over characters). */
export function textSprite(text: string, opts: { color?: string; bg?: string; size?: number } = {}): THREE.Sprite {
  const size = opts.size ?? 34;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  g.font = `bold ${size}px Arial, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 24;
  c.width = w;
  c.height = size + 18;
  g.font = `bold ${size}px Arial, sans-serif`;
  g.fillStyle = opts.bg ?? 'rgba(20,20,40,0.65)';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = opts.color ?? '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = /[֐-׿]/.test(text) ? 'rtl' : 'ltr';
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set((c.width / c.height) * 0.42, 0.42, 1);
  s.renderOrder = 10;
  return s;
}

export function letterTexture(text: string, bg = '#f3e0b5', fg = '#3a2a1a'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#8c5f30';
  g.lineWidth = 6;
  g.strokeRect(3, 3, 58, 58);
  g.fillStyle = fg;
  g.font = `bold ${text.length > 2 ? 26 : text.length > 1 ? 34 : 44}px Verdana, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 35);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
