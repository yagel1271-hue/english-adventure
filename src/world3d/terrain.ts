import * as THREE from 'three';
import type { WorldDef } from '../content/worlds';
import { noiseTexture } from './voxel';

export const N = 80; // world size in blocks
export const WATER = 2.6; // water surface height

export type Top = 'grass' | 'sand' | 'path' | 'stone' | 'snow' | 'cloud' | 'plank' | 'brick';

export interface Terrain {
  h: Int16Array; // column height (top surface y)
  top: Top[];
  water: Uint8Array; // 1 = water on this column
  heightAt(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
  group: THREE.Group;
}

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function valueNoise(seed: number, scale: number) {
  const r = rng(seed);
  const G = Math.ceil(N / scale) + 2;
  const grid = Array.from({ length: G * G }, () => r());
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, z: number) => {
    const gx = x / scale, gz = z / scale;
    const x0 = Math.floor(gx), z0 = Math.floor(gz);
    const fx = sm(gx - x0), fz = sm(gz - z0);
    const v = (i: number, j: number) => grid[(j % G) * G + (i % G)];
    const a = v(x0, z0) * (1 - fx) + v(x0 + 1, z0) * fx;
    const b = v(x0, z0 + 1) * (1 - fx) + v(x0 + 1, z0 + 1) * fx;
    return a * (1 - fz) + b * fz;
  };
}

const idx = (x: number, z: number) => z * N + x;

/** Generate the height map and surface of a world from its layout. */
export function generate(w: WorldDef, seed = 1): Pick<Terrain, 'h' | 'top' | 'water'> & { paths: Set<number> } {
  const L = w.layout;
  const n1 = valueNoise(seed * 31 + 7, 14), n2 = valueNoise(seed * 17 + 3, 6);
  const h = new Int16Array(N * N);
  const top: Top[] = Array(N * N).fill('grass');
  const water = new Uint8Array(N * N);
  const paths = new Set<number>();
  const flats: [number, number, number, number][] = []; // x, z, radius, height
  const base = 4;
  if (L.village) flats.push([L.village[0], L.village[1], 9, base]);
  if (L.farm) flats.push([L.farm[0], L.farm[1], 9, base]);
  if (L.castle) flats.push([L.castle[0], L.castle[1], 12, base + 1]);
  if (L.mine) flats.push([L.mine[0], L.mine[1], 6, base]);
  flats.push([L.arena[0], L.arena[1], 7, base]);
  flats.push([L.spawn[0], L.spawn[1], 6, base]);

  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      let y = base + (n1(x, z) - 0.5) * 7 * L.hills + (n2(x, z) - 0.5) * 2.5 * L.hills;
      // rim of mountains keeps the player inside
      const edge = Math.min(x, z, N - 1 - x, N - 1 - z);
      if (edge < 7) y += (7 - edge) * (L.mountains ? 1.6 : 1.1);
      if (L.mountains && x > 50 && z < 40) y += 4 + n2(x, z) * 5; // a big peak area
      if (L.mine) {
        const d = Math.hypot(x - L.mine[0] - 6, z - L.mine[1] + 5);
        if (d < 8) y += (8 - d) * 0.9; // a hill behind the mine
      }
      for (const [fx, fz, r, fh] of flats) {
        const d = Math.hypot(x - fx, z - fz);
        if (d < r) y = fh;
        else if (d < r + 5) {
          const k = (d - r) / 5;
          y = fh * (1 - k) + y * k;
        }
      }
      if (L.lake) {
        const d = Math.hypot(x - L.lake[0], z - L.lake[1]);
        if (d < L.lake[2]) { y = 2; water[idx(x, z)] = 1; }
        else if (d < L.lake[2] + 3) { y = Math.min(y, 3); top[idx(x, z)] = 'sand'; }
      }
      h[idx(x, z)] = Math.max(1, Math.round(y));
    }

  // islands world: low ground becomes a walkable cloud sea
  if (L.islands) {
    const n3 = valueNoise(seed * 7 + 1, 9);
    for (let z = 0; z < N; z++)
      for (let x = 0; x < N; x++) {
        const i = idx(x, z);
        const near = flats.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r + 2);
        if (!near && n3(x, z) < 0.45) { h[i] = 2; top[i] = 'cloud'; }
      }
  }

  // paths from spawn to every place
  const targets: [number, number][] = [L.arena, ...(L.village ? [L.village] : []), ...(L.farm ? [L.farm] : []), ...(L.castle ? [L.castle] : []), ...(L.mine ? [L.mine] : []), ...(L.forest ? [[L.forest[0], L.forest[1]] as [number, number]] : []), ...(L.lake ? [[L.lake[0], L.lake[1] + L.lake[2] + 2] as [number, number]] : [])];
  for (const [tx, tz] of targets) {
    let x = L.spawn[0], z = L.spawn[1];
    let guard = 0;
    while ((Math.abs(x - tx) > 0 || Math.abs(z - tz) > 0) && guard++ < 400) {
      if (Math.abs(x - tx) > Math.abs(z - tz)) x += Math.sign(tx - x);
      else z += Math.sign(tz - z);
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1]]) {
        const i = idx(x + dx, z + dz);
        if (water[i]) continue;
        paths.add(i);
        if (top[i] === 'grass' || top[i] === 'cloud') top[i] = top[i] === 'cloud' ? 'plank' : 'path';
        if (top[i] === 'plank') h[i] = h[idx(L.spawn[0], L.spawn[1])];
      }
    }
  }
  // smooth path steps so they are walkable (at most 1 block per step)
  for (let pass = 0; pass < 3; pass++)
    for (const i of paths) {
      const x = i % N, z = Math.floor(i / N);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = idx(x + dx, z + dz);
        if (paths.has(j) && h[j] - h[i] > 1) h[j] = h[i] + 1;
      }
    }

  // surfaces by height, and by the kingdom's theme
  const n4 = valueNoise(seed * 13 + 5, 5);
  for (let i = 0; i < N * N; i++) {
    if (water[i] || top[i] === 'cloud' || top[i] === 'sand') continue;
    const x = i % N, z = Math.floor(i / N);
    if (paths.has(i)) {
      if (w.theme === 'castle' || w.theme === 'mine') top[i] = w.theme === 'castle' ? 'brick' : 'stone';
      continue;
    }
    if (w.theme === 'peaks' && h[i] >= 8) top[i] = 'snow';
    else if (h[i] >= 13) top[i] = L.mountains ? 'snow' : 'stone';
    else if (h[i] >= 10) top[i] = 'stone';
    else if (w.theme === 'mine' && n4(x, z) > 0.58) top[i] = 'stone';
    else if (w.theme === 'peaks' && n4(x, z) > 0.42) top[i] = 'snow';
  }
  if (L.castle) {
    const [cx, cz] = L.castle;
    for (let z = cz - 7; z <= cz + 7; z++) for (let x = cx - 9; x <= cx + 9; x++) top[idx(x, z)] = 'brick';
  }
  return { h, top, water, paths };
}

/** Build the 3D blocks with instancing (few draw calls). */
export function buildTerrain(w: WorldDef, seed = 1): Terrain & { paths: Set<number> } {
  const gen = generate(w, seed);
  const { h, top, water } = gen;
  const P = w.palette;
  const tex = {
    grassTop: noiseTexture(P.grass, { variance: 0.1, seed: 3 }),
    grassSide: noiseTexture(P.ground, { pattern: 'grassSide', top: P.grass, seed: 4 }),
    dirt: noiseTexture(P.ground, { seed: 5 }),
    stone: noiseTexture(P.rock, { pattern: 'stone', seed: 6 }),
    sand: noiseTexture('#e6d28c', { seed: 7 }),
    path: noiseTexture('#b99a6b', { variance: 0.15, seed: 8 }),
    snow: noiseTexture('#f4f8ff', { variance: 0.04, seed: 9 }),
    cloud: noiseTexture('#ffffff', { variance: 0.05, seed: 10 }),
    plank: noiseTexture('#b07d45', { pattern: 'planks', seed: 11 }),
    brick: noiseTexture('#9e9aa6', { pattern: 'bricks', seed: 12 }),
  };
  const M = (t: THREE.Texture) => new THREE.MeshLambertMaterial({ map: t });
  const mats: Record<string, THREE.Material | THREE.Material[]> = {
    grass: [M(tex.grassSide), M(tex.grassSide), M(tex.grassTop), M(tex.dirt), M(tex.grassSide), M(tex.grassSide)],
    dirt: M(tex.dirt), stone: M(tex.stone), sand: M(tex.sand), path: M(tex.path), snow: M(tex.snow),
    cloud: M(tex.cloud), plank: M(tex.plank), brick: M(tex.brick),
  };
  // count exposed cubes per type
  const cubes: Record<string, number[]> = {};
  const push = (type: string, x: number, y: number, z: number) => (cubes[type] ??= []).push(x, y, z);
  for (let z = 0; z < N; z++)
    for (let x = 0; x < N; x++) {
      const i = idx(x, z);
      const H = h[i];
      let minN = H;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, zz = z + dz;
        minN = Math.min(minN, xx < 0 || zz < 0 || xx >= N || zz >= N ? 0 : h[idx(xx, zz)]);
      }
      for (let y = Math.max(0, Math.min(minN, H - 1)); y < H; y++) {
        const depth = H - 1 - y;
        let type: string = top[i];
        if (depth > 0) type = top[i] === 'cloud' ? 'cloud' : top[i] === 'brick' ? 'stone' : depth < 3 && top[i] !== 'stone' && top[i] !== 'snow' ? 'dirt' : 'stone';
        if (water[i]) type = 'sand';
        push(type, x, y, z);
      }
    }
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const m4 = new THREE.Matrix4();
  for (const [type, arr] of Object.entries(cubes)) {
    const n = arr.length / 3;
    const mesh = new THREE.InstancedMesh(geo, mats[type], n);
    const col = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const x = arr[k * 3], y = arr[k * 3 + 1], z = arr[k * 3 + 2];
      m4.makeTranslation(x + 0.5, y + 0.5, z + 0.5);
      mesh.setMatrixAt(k, m4);
      // soft ambient occlusion: darker next to higher ground and deeper down
      let occ = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const xx = x + dx, zz = z + dz;
        if (xx >= 0 && zz >= 0 && xx < N && zz < N && h[idx(xx, zz)] > y + 1) occ++;
      }
      const depth = h[idx(x, z)] - 1 - y;
      const jitter = 0.96 + (((x * 73856093) ^ (z * 19349663) ^ (y * 83492791)) & 15) / 200;
      const f = Math.max(0.6, (1 - occ * 0.055 - Math.min(depth, 4) * 0.05) * jitter);
      mesh.setColorAt(k, col.setRGB(f, f, f));
    }
    mesh.receiveShadow = true;
    mesh.castShadow = type !== 'cloud';
    group.add(mesh);
  }
  const heightAt = (x: number, z: number) => {
    const xi = Math.floor(x), zi = Math.floor(z);
    if (xi < 0 || zi < 0 || xi >= N || zi >= N) return 30;
    return h[idx(xi, zi)];
  };
  const isWater = (x: number, z: number) => {
    const xi = Math.floor(x), zi = Math.floor(z);
    return xi >= 0 && zi >= 0 && xi < N && zi < N && water[idx(xi, zi)] === 1;
  };
  return { ...gen, heightAt, isWater, group };
}

export const tIdx = idx;
