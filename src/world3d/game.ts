import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/** A gentle "storybook" colour grade: a bit more colour, soft contrast and a warm vignette. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, 1.16);
      c.rgb = (c.rgb - 0.5) * 1.05 + 0.5;
      c.rgb *= vec3(1.03, 1.0, 0.97);
      float d = distance(vUv, vec2(0.5));
      c.rgb *= mix(1.0, 0.9, smoothstep(0.5, 0.9, d));
      gl_FragColor = c;
    }`,
};
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { WorldDef } from '../content/worlds';
import { buildTerrain, N, WATER, tIdx, type Terrain } from './terrain';
import { Animal, Humanoid, banner, chest, collectible, crystal, crystalCluster, enemyModel, fence, floatingIsland, flowerGeometry, gateModel, grassTuftGeometry, house, iconBlock, marker, portalModel, rockGeometry, torch, treeGeometry, type Look } from './models';
import { Vox, VOX_MAT, textSprite } from './voxel';
import { sfx } from '../services/sfx';

export type EntKind = 'npc' | 'animal' | 'crystal' | 'block' | 'flower' | 'chest' | 'collect' | 'boss' | 'portal' | 'review' | 'gate' | 'enemy';

export interface EnemyDef { id: string; itemId: string; icon: string }

export interface EntInfo { id: string; kind: EntKind; itemId?: string; npcId?: string; tag?: string; model?: string }

export interface Learnable { id: string; kind: 'crystal' | 'block' | 'flower' | 'animal'; itemId: string; icon: string; color?: string }

export interface GameOptions {
  world: WorldDef;
  look: Look;
  equipped: Partial<Record<string, string>>;
  ability: { speed: number; pickup: number; jump: number; block?: number };
  learnables: Learnable[];
  openedChests: string[];
  gateOpen: boolean;
  bossDone: boolean;
  quality: 'high' | 'low';
  enemies: EnemyDef[];
  maxHearts: number;
  powers: { doubleJump: boolean };
  onHearts?: (hearts: number, max: number) => void;
  onFaint?: () => void;
  onNear: (e: EntInfo | null) => void;
  onInteract: (e: EntInfo) => void;
  onQuality?: (q: 'high' | 'low') => void;
}

interface Ent extends EntInfo {
  obj: THREE.Object3D;
  x: number;
  z: number;
  r: number;
  solid: boolean;
  rig?: Humanoid;
  animal?: Animal;
  spin?: THREE.Object3D;
  mark?: THREE.Sprite;
  home?: { x: number; z: number };
  target?: { x: number; z: number } | null;
  wait?: number;
  lid?: THREE.Group;
  opened?: boolean;
  removed?: boolean;
  baseY?: number;
  body?: THREE.Group;
  badge?: THREE.Group;
  stun?: number;
}

type Box = { x0: number; x1: number; z0: number; z1: number };

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  terrain: Terrain;
  player: Humanoid;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  grounded = true;
  facing = 0;
  yaw = 0;
  pitch = 0.45;
  dist = 7;
  ents: Ent[] = [];
  circles: { x: number; z: number; r: number }[] = [];
  boxes: Box[] = [];
  keys = new Set<string>();
  touchMove = { x: 0, y: 0 };
  touchRun = false;
  paused = false;
  near: Ent | null = null;
  time = 0.28; // day time 0..1 (0.25 = morning)
  private sun = new THREE.DirectionalLight('#fff1d0', 2.8);
  private hemi = new THREE.HemisphereLight('#d6ecff', '#5a7a3a', 1.35);
  private stars: THREE.Points;
  private fireflies: THREE.Points;
  private water?: THREE.Mesh;
  private clouds = new THREE.Group();
  private composer?: EffectComposer;
  private skyDome!: THREE.Mesh;
  private sunDisc!: THREE.Sprite;
  private moonDisc!: THREE.Sprite;
  private pollen!: THREE.Points;
  private tufts?: { mesh: THREE.InstancedMesh; pts: [number, number][]; cut: Set<number> };
  private swingCd = 0;
  private particles: THREE.InstancedMesh;
  private parts: { p: THREE.Vector3; v: THREE.Vector3; life: number; c: THREE.Color; s: number }[] = [];
  private raf = 0;
  private last = performance.now();
  private frameTimes: number[] = [];
  private qualityChecked = false;
  private gate?: { bars: THREE.Mesh; open: boolean };
  private boss?: Ent;
  private portal?: { root: THREE.Group; swirl: THREE.Mesh };
  private drag: { x: number; y: number; id: number } | null = null;
  private opts: GameOptions;
  private disposed = false;
  private skyDay: THREE.Color;
  private skyNight: THREE.Color;

  private container: HTMLElement;
  // hero health: friendly, never punishing learning (fainting only sends you home with full hearts)
  hearts = 5;
  private invuln = 0;
  private sinceHit = 99;
  private regen = 0;
  private jumps = 0;
  // trees that may hide the hero from the camera
  private trees: { mesh: THREE.InstancedMesh; i: number; m: THREE.Matrix4; x: number; z: number; hidden: boolean }[] = [];
  private camCheck = 0;
  private floats: { s: THREE.Sprite; t: number; y0: number }[] = [];
  private shake = 0;
  private dustT = 0;
  private enemyCol: string;

  constructor(container: HTMLElement, opts: GameOptions) {
    this.container = container;
    this.opts = opts;
    const w = opts.world;
    this.hearts = opts.maxHearts;
    this.enemyCol = w.enemy.color;
    this.renderer = new THREE.WebGLRenderer({ antialias: opts.quality === 'high', powerPreference: 'high-performance' });
    this.applyQuality(opts.quality);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';
    this.skyDay = new THREE.Color(w.sky.day);
    this.skyNight = new THREE.Color(w.sky.night);
    this.scene.background = this.skyDay.clone();
    this.scene.fog = new THREE.Fog(this.skyDay.clone(), 34, w.sky.fog ? 72 : 100);
    this.buildSky();

    // lights
    this.scene.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -26;
    sc.right = sc.top = 26;
    sc.near = 1;
    sc.far = 120;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);

    // world
    this.terrain = buildTerrain(w, w.stage);
    this.scene.add(this.terrain.group);
    this.buildWater();
    this.decorate();
    this.decorateTheme();
    this.stars = this.makeStars();
    this.fireflies = this.makeFireflies();
    this.particles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 300);
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particles.count = 0;
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);

    // player
    this.player = new Humanoid(opts.look, 1, { cape: new THREE.Color(opts.look.shirt).multiplyScalar(0.55).lerp(new THREE.Color('#8e1b3a'), 0.55).getStyle() });
    this.player.setGear(opts.equipped);
    this.player.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
    this.scene.add(this.player.root);
    const [sx, sz] = w.layout.spawn;
    this.pos.set(sx + 0.5, this.terrain.heightAt(sx, sz), sz + 0.5);
    this.facing = Math.PI;
    this.yaw = 0;

    this.spawnNpcs();
    this.spawnAnimalsAndLearnables(opts.learnables);
    this.spawnChests(opts.openedChests);
    this.buildArena(opts.gateOpen, opts.bossDone);
    for (const e of opts.enemies) this.spawnEnemy(e);

    this.bindInput();
    this.setupComposer();
    this.resize();
    window.addEventListener('resize', this.resize);
    this.loop();
  }

  // ------------------------------------------------------------ sky and post-processing
  private buildSky() {
    // gradient dome: horizon colour below, deeper colour above
    const mat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ float k = smoothstep(-0.05, 0.6, h); gl_FragColor = vec4(mix(bottom, top, k), 1.0); }',
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(160, 24, 12), mat);
    this.skyDome.renderOrder = -1;
    this.scene.add(this.skyDome);
    const disc = (color: string, glow: string) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grd = g.createRadialGradient(64, 64, 10, 64, 64, 64);
      grd.addColorStop(0, color);
      grd.addColorStop(0.35, color);
      grd.addColorStop(0.45, glow);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthWrite: false, transparent: true }));
      s.scale.set(22, 22, 1);
      this.scene.add(s);
      return s;
    };
    this.sunDisc = disc('#fffbe6', 'rgba(255,230,150,0.45)');
    this.moonDisc = disc('#eef3ff', 'rgba(180,200,255,0.3)');
    this.moonDisc.scale.set(14, 14, 1);
    // pollen and leaves floating in the air near the player
    const n = 120;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([Math.random() * 30 - 15, Math.random() * 6, Math.random() * 30 - 15], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const snowy = this.opts.world.theme === 'peaks';
    this.pollen = new THREE.Points(geo, new THREE.PointsMaterial({ color: snowy ? '#ffffff' : this.opts.world.theme === 'mine' ? '#b388ff' : '#fffbe0', size: snowy ? 0.16 : 0.09, transparent: true, opacity: 0.8 }));
    this.scene.add(this.pollen);
  }

  private setupComposer() {
    if (this.opts.quality !== 'high') { this.composer = undefined; return; }
    try {
      const comp = new EffectComposer(this.renderer);
      comp.addPass(new RenderPass(this.scene, this.camera));
      comp.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), 0.32, 0.5, 0.9));
      comp.addPass(new OutputPass());
      comp.addPass(new ShaderPass(GradeShader));
      this.composer = comp;
    } catch {
      this.composer = undefined;
    }
  }

  // ------------------------------------------------------------ setup helpers
  private applyQuality(q: 'high' | 'low') {
    this.renderer.setPixelRatio(q === 'high' ? Math.min(window.devicePixelRatio, 1.75) : 1);
    this.renderer.shadowMap.enabled = q === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.castShadow = q === 'high';
  }

  setQuality(q: 'high' | 'low') {
    this.applyQuality(q);
    this.opts.quality = q;
    this.setupComposer();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
    });
    this.resize();
  }

  private landSpot(rng: () => number, avoid: (x: number, z: number) => boolean = () => false, tries = 60): [number, number] | null {
    for (let k = 0; k < tries; k++) {
      const x = 8 + Math.floor(rng() * (N - 16));
      const z = 8 + Math.floor(rng() * (N - 16));
      if (this.terrain.isWater(x, z) || this.terrain.isWater(x + 1, z) || this.terrain.isWater(x, z + 1)) continue;
      const hgt = this.terrain.heightAt(x, z);
      if (Math.abs(this.terrain.heightAt(x + 1, z) - hgt) > 1 || Math.abs(this.terrain.heightAt(x, z + 1) - hgt) > 1) continue;
      if (avoid(x, z)) continue;
      if (this.circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 1.2)) continue;
      if (this.boxes.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1)) continue;
      if (this.ents.some((e) => Math.hypot(e.x - x, e.z - z) < 2.2)) continue;
      return [x + 0.5, z + 0.5];
    }
    return null;
  }

  private nearPlace(x: number, z: number) {
    const L = this.opts.world.layout;
    const places: [number, number, number][] = [[L.spawn[0], L.spawn[1], 7], [L.arena[0], L.arena[1], 9]];
    if (L.village) places.push([L.village[0], L.village[1], 8]);
    if (L.castle) places.push([L.castle[0], L.castle[1], 11]);
    if (L.farm) places.push([L.farm[0], L.farm[1], 6]);
    if (L.mine) places.push([L.mine[0], L.mine[1], 4]);
    return places.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r);
  }

  private buildWater() {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d')!;
    g.fillStyle = this.opts.world.palette.water;
    g.fillRect(0, 0, 32, 32);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 14; i++) g.fillRect(Math.floor(Math.random() * 28), Math.floor(Math.random() * 30), 4, 1);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(N / 4, N / 4);
    t.magFilter = THREE.NearestFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(N, N, 64, 64), new THREE.MeshPhongMaterial({ map: t, transparent: true, opacity: 0.8, shininess: 90, specular: new THREE.Color('#cfe9ff') }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(N / 2, WATER, N / 2);
    m.receiveShadow = true;
    this.water = m;
    this.scene.add(m);
  }

  private decorate() {
    const w = this.opts.world;
    const L = w.layout;
    let s = w.stage * 999;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const T = this.terrain;
    const free = (x: number, z: number) => {
      const i = tIdx(Math.floor(x), Math.floor(z));
      return !T.isWater(x, z) && !(this.terrain as Terrain & { paths: Set<number> }).paths?.has(i) && !this.nearPlace(x, z);
    };
    // trees
    const kinds: ('oak' | 'pine' | 'birch')[] = L.mountains ? ['pine', 'pine', 'oak'] : ['oak', 'oak', 'birch', 'pine'];
    const treePos: Record<string, [number, number][]> = { oak: [], pine: [], birch: [] };
    const addTree = (x: number, z: number, kind: 'oak' | 'pine' | 'birch') => {
      if (!free(x, z) || this.circles.some((c) => Math.hypot(c.x - x, c.z - z) < 2.4)) return;
      const top = T.heightAt(x, z);
      if (top >= 13 && !L.mountains) return;
      treePos[kind].push([x, z]);
      this.circles.push({ x, z, r: 0.45 });
    };
    if (L.forest) for (let k = 0; k < 160; k++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * L.forest[2];
      addTree(Math.floor(L.forest[0] + Math.cos(a) * d) + 0.5, Math.floor(L.forest[1] + Math.sin(a) * d) + 0.5, kinds[k % kinds.length]);
    }
    for (let k = 0; k < (L.islands ? 40 : 90); k++) {
      const x = 6 + Math.floor(rng() * (N - 12)) + 0.5, z = 6 + Math.floor(rng() * (N - 12)) + 0.5;
      if (T.heightAt(x, z) <= 2 && L.islands) continue;
      addTree(x, z, kinds[Math.floor(rng() * kinds.length)]);
    }
    for (const kind of ['oak', 'pine', 'birch'] as const) {
      const list = treePos[kind];
      if (!list.length) continue;
      const geo = treeGeometry(kind, kind === 'birch' ? '#7cb342' : w.palette.leaves);
      const im = new THREE.InstancedMesh(geo, VOX_MAT, list.length);
      const m4 = new THREE.Matrix4();
      list.forEach(([x, z], i) => {
        const sc = 0.85 + ((x * 7 + z * 13) % 10) / 25;
        m4.compose(new THREE.Vector3(x, T.heightAt(x, z), z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((x + z) % 4) * (Math.PI / 2)), new THREE.Vector3(sc, sc, sc));
        im.setMatrixAt(i, m4);
        this.trees.push({ mesh: im, i, m: m4.clone(), x, z, hidden: false });
        const v = 0.85 + ((x * 13 + z * 7) % 10) / 33;
        im.setColorAt(i, new THREE.Color(v, v * (1 + ((x + z) % 3) * 0.03), v));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      this.scene.add(im);
    }
    // rocks, flowers and grass tufts
    const scatter = (geo: THREE.BufferGeometry, n: number, solid: number, scale = 1) => {
      const pts: [number, number][] = [];
      for (let k = 0; k < n * 3 && pts.length < n; k++) {
        const x = 5 + rng() * (N - 10), z = 5 + rng() * (N - 10);
        if (!free(x, z) || this.circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.6)) continue;
        if (T.heightAt(x, z) <= 2 && L.islands) continue;
        pts.push([x, z]);
        if (solid) this.circles.push({ x, z, r: solid });
      }
      const im = new THREE.InstancedMesh(geo, VOX_MAT, pts.length);
      const m4 = new THREE.Matrix4();
      pts.forEach(([x, z], i) => { m4.compose(new THREE.Vector3(x, T.heightAt(x, z), z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6), new THREE.Vector3(scale, scale, scale)); im.setMatrixAt(i, m4); });
      im.castShadow = true;
      im.receiveShadow = true;
      this.scene.add(im);
      return { mesh: im, pts };
    };
    scatter(rockGeometry(w.palette.rock), L.mountains ? 50 : 25, 0.5);
    w.palette.flowers.forEach((c) => scatter(flowerGeometry(c), 22, 0));
    const tf = scatter(grassTuftGeometry(new THREE.Color(w.palette.grass).multiplyScalar(0.8).getStyle()), 260, 0, 1.4);
    this.tufts = { ...tf, cut: new Set() };

    // drifting clouds (lower and more of them in the sky world)
    const cloudGeo = new Vox().box(0, 0, 0, 6, 1.2, 4, '#ffffff', false).box(1.5, 0.8, 0.5, 3.5, 1, 3, '#ffffff', false).box(-2, 0.4, -0.5, 3, 1, 2.5, '#f4f8ff', false).build();
    const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.92 });
    for (let k = 0; k < (L.islands ? 26 : 14); k++) {
      const c = new THREE.Mesh(cloudGeo, cloudMat);
      c.position.set(rng() * N, (L.islands ? 9 : 24) + rng() * 8, rng() * N);
      c.scale.setScalar(0.8 + rng() * 1.2);
      this.clouds.add(c);
    }
    this.scene.add(this.clouds);

    // village houses
    if (L.village) {
      const [vx, vz] = L.village;
      const HOUSES: Record<string, [string, string][]> = {
        meadow: [['#e8d2a8', '#b03a2e'], ['#d7ccc8', '#5d4037'], ['#fff3e0', '#1565c0'], ['#e8d2a8', '#2e7d32']],
        mine: [['#8d8d99', '#4a3b5c'], ['#9e9aa6', '#37474f'], ['#7e7a88', '#5d4037'], ['#a39fae', '#4a148c']],
        peaks: [['#a1887f', '#fafafa'], ['#8d6e63', '#eceff1'], ['#bcaaa4', '#ffffff'], ['#795548', '#f5f5f5']],
        castle: [['#d6cfc0', '#6a1b9a'], ['#cfc6b4', '#283593'], ['#e0d8c8', '#8e24aa'], ['#d6cfc0', '#b71c1c']],
        sky: [['#ffffff', '#4fc3f7'], ['#fafafa', '#f48fb1'], ['#ffffff', '#81d4fa'], ['#f5f5f5', '#ffd54f']],
      };
      const pal = HOUSES[w.theme] ?? HOUSES.meadow;
      const spots: [number, number, string, string][] = [[-6, -5, ...pal[0]], [5, -6, ...pal[1]], [-6, 5, ...pal[2]], [6, 5, ...pal[3]]];
      for (const [dx, dz, wall, roof] of spots) {
        const h = house(wall, roof);
        h.position.set(vx + dx, T.heightAt(vx + dx, vz + dz), vz + dz);
        h.rotation.y = dz < 0 ? 0 : Math.PI;
        this.scene.add(h);
        this.boxes.push({ x0: vx + dx - 2.1, x1: vx + dx + 2.1, z0: vz + dz - 2.1, z1: vz + dz + 2.1 });
      }
      // a well in the middle
      const well = new Vox().box(0, 0.5, 0, 1.6, 1, 1.6, '#8a8a8a').box(0, 0.98, 0, 1.2, 0.06, 1.2, '#3c78d8').box(-0.7, 1.6, 0, 0.15, 1.2, 0.15, '#6d4c41').box(0.7, 1.6, 0, 0.15, 1.2, 0.15, '#6d4c41').box(0, 2.25, 0, 1.8, 0.2, 1.0, '#b03a2e').mesh();
      well.position.set(vx + 0.5, T.heightAt(vx, vz), vz + 0.5);
      this.scene.add(well);
      this.circles.push({ x: vx + 0.5, z: vz + 0.5, r: 1 });
      // lanterns
      for (const [dx, dz] of [[-3, 0], [3, 0], [0, -3]]) {
        const l = new Vox().box(0, 1, 0, 0.12, 2, 0.12, '#3e2723').box(0, 2.1, 0, 0.35, 0.35, 0.35, '#ffd54f').mesh();
        l.position.set(vx + dx + 0.5, T.heightAt(vx + dx, vz + dz), vz + dz + 0.5);
        this.scene.add(l);
      }
    }
    // farm: fences and crops
    if (L.farm) {
      const [fx, fz] = L.farm;
      for (const [dx, dz, rot] of [[0, -5, 0], [0, 5, 0], [-5, 0, Math.PI / 2], [5, 0, Math.PI / 2]] as const) {
        const f = fence(8);
        f.position.set(fx + dx + 0.5, T.heightAt(fx, fz), fz + dz + 0.5);
        f.rotation.y = rot;
        if (!(dz === 5)) this.scene.add(f); // open side toward the village
        if (dz !== 5) this.boxes.push(rot ? { x0: fx + dx + 0.3, x1: fx + dx + 0.7, z0: fz - 4, z1: fz + 5 } : { x0: fx - 4, x1: fx + 5, z0: fz + dz + 0.3, z1: fz + dz + 0.7 });
      }
      const crops = new Vox();
      for (let i = -3; i <= 3; i += 2) for (let j = -3; j <= 2; j++) crops.box(i, 0.25, j, 0.3, 0.5, 0.3, j % 2 ? '#7cb342' : '#fb8c00');
      const cm = crops.mesh();
      cm.position.set(fx + 0.5 + 9, T.heightAt(fx + 9, fz), fz + 0.5);
      this.scene.add(cm);
      const barn = house('#c62828', '#5d4037', 5, 4);
      barn.position.set(fx + 0.5, T.heightAt(fx, fz - 9), fz - 9);
      this.scene.add(barn);
      this.boxes.push({ x0: fx - 2.1, x1: fx + 3.1, z0: fz - 11.1, z1: fz - 6.9 });
    }
    // mine entrance
    if (L.mine) {
      const [mx, mz] = L.mine;
      const m = new Vox().box(0, 1.6, 0, 4, 3.2, 1, '#5d4037').box(0, 1.3, 0.05, 2.2, 2.6, 1.02, '#111111').box(0, 3.3, 0, 4.4, 0.4, 1.2, '#6d4c41').mesh();
      m.position.set(mx + 4, T.heightAt(mx + 4, mz - 3), mz - 3);
      this.scene.add(m);
      const rails = new Vox();
      for (let k = 0; k < 6; k++) rails.box(0, 0.05, k * 0.8, 1.4, 0.1, 0.15, '#6d4c41');
      rails.box(-0.5, 0.12, 2, 0.08, 0.08, 5, '#9e9e9e').box(0.5, 0.12, 2, 0.08, 0.08, 5, '#9e9e9e');
      const rm = rails.mesh();
      rm.position.set(mx + 4, T.heightAt(mx + 4, mz), mz - 2);
      this.scene.add(rm);
      const cart = new Vox().box(0, 0.5, 0, 1, 0.6, 1.2, '#795548').box(0, 0.85, 0, 0.8, 0.2, 1, '#5fe0d9').mesh();
      cart.position.set(mx + 4, T.heightAt(mx + 4, mz + 1), mz + 1);
      this.scene.add(cart);
      this.circles.push({ x: mx + 4, z: mz + 1, r: 0.8 });
    }
    // castle walls and towers
    if (L.castle) {
      const [cx, cz] = L.castle;
      const base = T.heightAt(cx, cz);
      const wall = new Vox();
      wall.box(0, 2, -7, 18, 4, 1, '#a59fb0').box(-9, 2, 0, 1, 4, 14, '#a59fb0').box(9, 2, 0, 1, 4, 14, '#a59fb0');
      wall.box(-6, 2, 7, 7, 4, 1, '#a59fb0').box(6, 2, 7, 7, 4, 1, '#a59fb0');
      for (let i = -8; i <= 8; i += 2) wall.box(i, 4.3, -7, 0.8, 0.6, 1, '#b8b2c2');
      for (const [tx, tz] of [[-9, -7], [9, -7], [-9, 7], [9, 7]]) wall.box(tx, 3.5, tz, 2.4, 7, 2.4, '#9790a3').box(tx, 7.3, tz, 2.8, 0.6, 2.8, '#7e57c2');
      wall.box(0, 4, -4, 6, 8, 4, '#b8b2c2').box(0, 8.4, -4, 6.6, 0.8, 4.6, '#7e57c2').box(0, 9.5, -4, 0.1, 1.6, 0.1, '#5d4037').box(0.5, 10, -4, 0.9, 0.6, 0.05, '#e53935');
      const wm = wall.mesh();
      wm.position.set(cx + 0.5, base, cz + 0.5);
      this.scene.add(wm);
      this.boxes.push({ x0: cx - 9.5, x1: cx + 10.5, z0: cz - 7.5, z1: cz - 6.5 }, { x0: cx - 9.5, x1: cx - 8.5, z0: cz - 7, z1: cz + 8 }, { x0: cx + 9.5, x1: cx + 10.5, z0: cz - 7, z1: cz + 8 });
      this.boxes.push({ x0: cx - 9.5, x1: cx - 2, z0: cz + 7, z1: cz + 8 }, { x0: cx + 3, x1: cx + 10.5, z0: cz + 7, z1: cz + 8 }, { x0: cx - 2.5, x1: cx + 3.5, z0: cz - 6, z1: cz - 1.5 });
    }
  }

  /** Decorations that make every kingdom look different. */
  private decorateTheme() {
    const w = this.opts.world;
    const T = this.terrain;
    let s = w.stage * 313;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const paths = (T as Terrain & { paths: Set<number> }).paths;
    const spots = (n: number, ok: (x: number, z: number) => boolean) => {
      const out: [number, number][] = [];
      for (let k = 0; k < n * 20 && out.length < n; k++) {
        const x = 4 + Math.floor(rng() * (N - 8)) + 0.5, z = 4 + Math.floor(rng() * (N - 8)) + 0.5;
        if (T.isWater(x, z) || this.nearPlace(x, z) || this.circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.8) || !ok(x, z)) continue;
        out.push([x, z]);
      }
      return out;
    };
    const nearPath = (x: number, z: number) => [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dz]) => paths.has(tIdx(Math.floor(x) + dx, Math.floor(z) + dz))) && !paths.has(tIdx(Math.floor(x), Math.floor(z)));
    const put = (o: THREE.Object3D, x: number, z: number, solid = 0.4) => {
      o.position.set(x, T.heightAt(x, z), z);
      o.rotation.y = Math.floor(rng() * 4) * (Math.PI / 2);
      this.scene.add(o);
      if (solid) this.circles.push({ x, z, r: solid });
    };
    if (w.theme === 'mine') {
      const cols = ['#5fe0d9', '#b388ff', '#f48fb1', '#80d8ff'];
      for (const [x, z] of spots(34, () => true)) { const c = crystalCluster(cols[Math.floor(rng() * cols.length)]); c.scale.setScalar(0.9 + rng() * 0.9); put(c, x, z, 0.4); }
      for (const [x, z] of spots(16, nearPath)) put(torch(), x, z, 0.2);
    }
    if (w.theme === 'castle') {
      const cols = ['#7e57c2', '#c62828', '#1565c0'];
      for (const [x, z] of spots(22, nearPath)) put(k2(banner(cols[Math.floor(rng() * cols.length)])), x, z, 0.2);
      for (const [x, z] of spots(14, nearPath)) put(torch(), x, z, 0.2);
    }
    if (w.theme === 'peaks') {
      for (const [x, z] of spots(18, (x, z) => T.heightAt(x, z) >= 7)) { const c = crystalCluster('#e1f5fe'); c.scale.set(1.4, 0.8 + rng(), 1.4); put(c, x, z, 0.4); }
    }
    if (w.theme === 'sky') {
      for (let k = 0; k < 9; k++) {
        const isl = floatingIsland(w.palette.grass);
        const a = (k / 9) * Math.PI * 2, r = 46 + rng() * 14;
        isl.position.set(N / 2 + Math.cos(a) * r, 14 + rng() * 12, N / 2 + Math.sin(a) * r);
        isl.scale.setScalar(1 + rng() * 1.2);
        this.scene.add(isl);
      }
      // a rainbow over the islands
      const colors = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];
      colors.forEach((c, i) => {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(30 - i * 1.1, 0.55, 6, 48, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, fog: false }));
        arc.position.set(N / 2, 0, -8);
        this.scene.add(arc);
      });
    }
    function k2(o: THREE.Object3D) { return o; }
  }

  private makeStars(): THREE.Points {
    const pos = new Float32Array(400 * 3);
    for (let i = 0; i < 400; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.random() * 0.45 + 0.1;
      pos.set([N / 2 + Math.cos(a) * Math.cos(b) * 90, 60 + Math.sin(b) * 60, N / 2 + Math.sin(a) * Math.cos(b) * 90], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.8, fog: false, transparent: true, opacity: 0 }));
    this.scene.add(p);
    return p;
  }

  private makeFireflies(): THREE.Points {
    const pos = new Float32Array(80 * 3);
    for (let i = 0; i < 80; i++) {
      const x = 8 + Math.random() * (N - 16), z = 8 + Math.random() * (N - 16);
      pos.set([x, this.terrain.heightAt(x, z) + 0.6 + Math.random() * 1.5, z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff59d', size: 0.18, transparent: true, opacity: 0 }));
    this.scene.add(p);
    return p;
  }

  // ------------------------------------------------------------ entities
  private addEnt(e: Ent) {
    this.ents.push(e);
    this.scene.add(e.obj);
    if (e.solid) this.circles.push({ x: e.x, z: e.z, r: e.r });
    return e;
  }

  private spawnNpcs() {
    for (const n of this.opts.world.npcs) {
      if (n.role === 'boss') continue;
      const [x, z] = n.pos;
      const rig = new Humanoid({ skin: n.look.skin, hair: n.look.hair, shirt: n.look.shirt, pants: n.look.pants, hat: n.look.hat }, n.id === 'pixi' ? 0.75 : 1);
      rig.root.position.set(x + 0.5, this.terrain.heightAt(x, z), z + 0.5);
      rig.root.rotation.y = Math.atan2(this.pos.x - x, this.pos.z - z);
      const label = textSprite(n.name);
      label.position.y = n.id === 'pixi' ? 2.9 : 2.45;
      rig.root.add(label);
      const mk = marker('#ffd54f', '!');
      mk.position.y = n.id === 'pixi' ? 3.5 : 3.05;
      mk.visible = false;
      rig.root.add(mk);
      this.addEnt({ id: 'npc_' + n.id, kind: 'npc', npcId: n.id, obj: rig.root, x: x + 0.5, z: z + 0.5, r: 0.5, solid: true, rig, mark: mk });
    }
  }

  setNpcMarker(npcId: string, m: '!' | '?' | '✓' | null) {
    const e = this.ents.find((x) => x.npcId === npcId);
    if (!e?.mark) return;
    if (!m) { e.mark.visible = false; return; }
    const fresh = marker(m === '✓' ? '#81c784' : m === '?' ? '#90caf9' : '#ffd54f', m);
    fresh.position.copy(e.mark.position);
    e.obj.remove(e.mark);
    e.obj.add(fresh);
    e.mark = fresh;
  }

  private rng = (() => { let s = 4242; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

  private spawnAnimalsAndLearnables(list: Learnable[]) {
    for (const l of list) this.spawnLearnable(l);
  }

  spawnLearnable(l: Learnable) {
    const spot = this.landSpot(this.rng, (x, z) => this.nearPlace(x, z) || (this.terrain as Terrain & { paths: Set<number> }).paths.has(tIdx(x, z)));
    if (!spot) return;
    const [x, z] = spot;
    const y = this.terrain.heightAt(x, z);
    if (l.kind === 'animal') {
      const a = new Animal(l.itemId);
      a.root.position.set(x, y, z);
      a.root.rotation.y = this.rng() * 6;
      const mk = marker('#90caf9', '?');
      mk.position.y = 1.9 / a.spec.size;
      a.root.add(mk);
      this.addEnt({ id: l.id, kind: 'animal', itemId: l.itemId, obj: a.root, x, z, r: 0.5, solid: false, animal: a, mark: mk, home: { x, z }, target: null, wait: 1 + this.rng() * 3 });
    } else if (l.kind === 'block') {
      const g = new THREE.Group();
      g.add(iconBlock(l.icon, 1));
      const mk = marker('#90caf9', '?');
      mk.position.y = 1.6;
      g.add(mk);
      g.position.set(x, y, z);
      this.addEnt({ id: l.id, kind: 'block', itemId: l.itemId, obj: g, x, z, r: 0.6, solid: true, mark: mk });
    } else if (l.kind === 'flower') {
      const m = new THREE.Mesh(flowerGeometry(l.color ?? '#e53935'), VOX_MAT);
      m.scale.setScalar(2.2);
      const g = new THREE.Group();
      g.add(m);
      const mk = marker('#90caf9', '?');
      mk.position.y = 1.6;
      g.add(mk);
      g.position.set(x, y, z);
      this.addEnt({ id: l.id, kind: 'flower', itemId: l.itemId, obj: g, x, z, r: 0.4, solid: false, mark: mk });
    } else {
      const c = crystal(l.icon);
      c.root.position.set(x, y, z);
      this.addEnt({ id: l.id, kind: 'crystal', itemId: l.itemId, obj: c.root, x, z, r: 0.5, solid: true, spin: c.spin });
    }
  }

  private spawnChests(opened: string[]) {
    let s = this.opts.world.stage * 77 + 5;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 6; k++) {
      const spot = this.landSpot(rng, (x, z) => this.nearPlace(x, z));
      if (!spot) continue;
      const [x, z] = spot;
      const c = chest();
      c.root.position.set(x, this.terrain.heightAt(x, z), z);
      c.root.rotation.y = rng() * 6;
      const id = `chest_${this.opts.world.id}_${k}`;
      const isOpen = opened.includes(id);
      if (isOpen) c.lid.rotation.x = -1.9;
      this.addEnt({ id, kind: 'chest', obj: c.root, x, z, r: 0.6, solid: true, lid: c.lid, opened: isOpen });
    }
    // the daily review chest next to the spawn point
    const [sx, sz] = this.opts.world.layout.spawn;
    const rc = chest();
    rc.root.position.set(sx - 3.5, this.terrain.heightAt(sx - 4, sz - 2), sz - 1.5);
    const glow = new THREE.PointLight('#ffd54f', 2, 4);
    glow.position.y = 1;
    rc.root.add(glow);
    const mk = marker('#ffd54f', '★');
    mk.position.y = 1.4;
    rc.root.add(mk);
    this.addEnt({ id: 'review_chest', kind: 'review', obj: rc.root, x: sx - 3.5, z: sz - 1.5, r: 0.6, solid: true, lid: rc.lid, mark: mk });
  }

  setReviewChest(available: boolean) {
    const e = this.ents.find((x) => x.id === 'review_chest');
    if (!e) return;
    e.opened = !available;
    if (e.mark) e.mark.visible = available;
    if (e.lid) e.lid.rotation.x = available ? 0 : -1.9;
  }

  private buildArena(gateOpen: boolean, bossDone: boolean) {
    const [ax, az] = this.opts.world.layout.arena;
    const y = this.terrain.heightAt(ax, az);
    // ring of stone pillars with a gap to the south
    const ring = new Vox();
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      if (Math.abs(ang - Math.PI / 2) < 0.4) continue;
      const px = Math.cos(ang) * 6.5, pz = Math.sin(ang) * 6.5;
      ring.box(px, 1, pz, 1, 2, 1, '#7d7d7d');
      this.circles.push({ x: ax + 0.5 + px, z: az + 0.5 + pz, r: 0.7 });
    }
    const rm = ring.mesh();
    rm.position.set(ax + 0.5, y, az + 0.5);
    this.scene.add(rm);
    const g = gateModel();
    g.root.position.set(ax + 0.5, y, az + 0.5 + 6.5);
    this.scene.add(g.root);
    this.gate = { bars: g.bars, open: false };
    this.ents.push({ id: 'gate', kind: 'gate', obj: g.root, x: ax + 0.5, z: az + 7, r: 1.5, solid: false });
    this.boxes.push({ x0: ax - 2.5, x1: ax + 3.5, z0: az + 6.6, z1: az + 7.4 });
    if (gateOpen) this.openGate(true);
    // the boss
    const w = this.opts.world;
    const rig = new Humanoid({ skin: w.boss.color, hair: new THREE.Color(w.boss.color).multiplyScalar(0.6).getStyle(), shirt: w.boss.color, pants: new THREE.Color(w.boss.color).multiplyScalar(0.7).getStyle(), hat: w.id === 'w5' ? 'crown' : w.id === 'w4' ? 'wizard' : undefined }, 2.4);
    rig.root.position.set(ax + 0.5, y, az + 0.5 - 1);
    const label = textSprite(w.boss.name, { bg: 'rgba(74,20,140,0.75)' });
    label.position.y = 2.9;
    rig.root.add(label);
    this.boss = this.addEnt({ id: 'boss', kind: 'boss', obj: rig.root, x: ax + 0.5, z: az - 0.5, r: 1.2, solid: true, rig });
    if (bossDone) this.defeatBoss(true);
  }

  openGate(instant = false) {
    if (!this.gate || this.gate.open) return;
    this.gate.open = true;
    const b = this.boxes.findIndex((x) => x.z0 > this.opts.world.layout.arena[1] + 6);
    if (b >= 0) this.boxes.splice(b, 1);
    if (instant) this.gate.bars.position.y = -4;
  }

  defeatBoss(instant = false) {
    if (!this.boss) return;
    const b = this.boss;
    if (!instant) this.burst(b.x, this.terrain.heightAt(b.x, b.z) + 2, b.z, '#ffd54f', 80);
    b.removed = true;
    this.scene.remove(b.obj);
    this.circles = this.circles.filter((c) => !(c.x === b.x && c.z === b.z));
    const [ax, az] = this.opts.world.layout.arena;
    const p = portalModel();
    p.root.position.set(ax + 0.5, this.terrain.heightAt(ax, az), az - 2);
    this.scene.add(p.root);
    this.portal = p;
    this.ents.push({ id: 'portal', kind: 'portal', obj: p.root, x: ax + 0.5, z: az - 2, r: 1.5, solid: false });
    this.openGate(instant);
  }

  bossHit() {
    if (!this.boss?.rig) return;
    this.player.play('slash', 0.4);
    this.boss.rig.play('sad', 0.6);
    this.burst(this.boss.x, this.terrain.heightAt(this.boss.x, this.boss.z) + 3, this.boss.z, '#ffffff', 25);
  }

  /** Collectibles for a quest step (apples, flowers, letters...). Decoys teach by contrast. */
  spawnCollectibles(tag: string, model: string, n: number, decoys: string[] = []) {
    this.removeCollectibles(tag);
    const models = model.startsWith('letters:') ? model.slice(8).split('').map((ch) => 'letter:' + ch) : Array(n).fill(model);
    const all = [...models.map((m) => ({ m, tag })), ...decoys.map((m) => ({ m, tag: 'decoy:' + tag }))];
    for (const { m, tag: tg } of all) {
      const spot = this.landSpot(this.rng, (x, z) => Math.hypot(x - this.pos.x, z - this.pos.z) > 30);
      if (!spot) continue;
      const [x, z] = spot;
      const g = new THREE.Group();
      g.add(collectible(m));
      const glow = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 16), new THREE.MeshBasicMaterial({ color: '#fff59d', side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.05;
      g.add(glow);
      g.position.set(x, this.terrain.heightAt(x, z), z);
      this.addEnt({ id: `col_${tg}_${Math.random().toString(36).slice(2, 7)}`, kind: 'collect', tag: tg, model: m, obj: g, x, z, r: 0.4, solid: false, baseY: g.position.y });
    }
  }

  removeCollectibles(tag: string) {
    for (const e of this.ents) if (e.kind === 'collect' && (e.tag === tag || e.tag === 'decoy:' + tag)) this.removeEnt(e.id, false);
  }

  countCollectibles(tag: string) {
    return this.ents.filter((e) => e.kind === 'collect' && e.tag === tag && !e.removed).length;
  }

  removeEnt(id: string, burst = true) {
    const e = this.ents.find((x) => x.id === id);
    if (!e || e.removed) return;
    e.removed = true;
    if (burst) this.burst(e.x, this.terrain.heightAt(e.x, e.z) + 1, e.z, '#7fd8ff', 30);
    this.scene.remove(e.obj);
    if (e.solid) this.circles = this.circles.filter((c) => !(c.x === e.x && c.z === e.z));
    this.ents = this.ents.filter((x) => x !== e);
    if (this.near === e) { this.near = null; this.opts.onNear(null); }
  }

  openChest(id: string) {
    const e = this.ents.find((x) => x.id === id);
    if (!e?.lid) return;
    e.opened = true;
    if (e.mark) e.mark.visible = false;
    const lid = e.lid;
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 500);
      lid.rotation.x = -1.9 * k;
      if (k < 1) requestAnimationFrame(step);
    };
    step();
    this.burst(e.x, this.terrain.heightAt(e.x, e.z) + 1, e.z, '#ffd54f', 50);
  }

  /** An animal or object reacts to an answer. */
  react(id: string, good: boolean) {
    const e = this.ents.find((x) => x.id === id);
    if (!e) return;
    const y = this.terrain.heightAt(e.x, e.z);
    if (good) {
      this.burst(e.x, y + 1.2, e.z, '#ff8fb1', 18);
      if (e.animal) e.animal.hop = 0.6;
      if (e.mark) e.mark.visible = false;
    } else {
      this.burst(e.x, y + 1.2, e.z, '#9e9e9e', 8);
    }
  }

  setMarkerVisible(id: string, v: boolean) {
    const e = this.ents.find((x) => x.id === id);
    if (e?.mark) e.mark.visible = v;
  }

  playerAnim(a: 'happy' | 'sad' | 'pickup' | 'tool' | 'reward') {
    this.player.play(a, a === 'happy' ? 1.1 : a === 'reward' ? 1.4 : a === 'sad' ? 0.9 : 0.6);
    if (a === 'happy' || a === 'reward') this.burst(this.pos.x, this.pos.y + 2.2, this.pos.z, '#ffd54f', 24);
  }

  setEquipment(eq: Partial<Record<string, string>>, ability: GameOptions['ability']) {
    this.player.setGear(eq);
    this.opts.ability = ability;
  }

  /** Floating text over the world (+6 🪙, -1 ❤): rises and fades. */
  floatText(text: string, color: string, x: number, y: number, z: number) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const g = c.getContext('2d')!;
    g.font = '900 54px Rubik, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(20,10,40,0.9)';
    g.strokeText(text, 128, 50);
    g.fillStyle = color; g.fillText(text, 128, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.scale.set(2.2, 0.82, 1);
    s.position.set(x, y, z);
    s.renderOrder = 10;
    this.scene.add(s);
    this.floats.push({ s, t: 0, y0: y });
  }

  private updateFloats(dt: number) {
    for (const f of this.floats) {
      f.t += dt;
      f.s.position.y = f.y0 + f.t * 1.3;
      (f.s.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - Math.max(0, f.t - 0.6) / 0.7);
      if (f.t > 1.3) { this.scene.remove(f.s); (f.s.material as THREE.SpriteMaterial).map?.dispose(); f.s.material.dispose(); }
    }
    this.floats = this.floats.filter((f) => f.t <= 1.3);
  }

  burst(x: number, y: number, z: number, color: string, n = 20) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n && this.parts.length < 300; i++)
      this.parts.push({ p: new THREE.Vector3(x, y, z), v: new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 5 + 1, (Math.random() - 0.5) * 5), life: 0.9 + Math.random() * 0.5, c, s: 0.6 + Math.random() * 0.8 });
  }

  // ------------------------------------------------------------ input
  // Physical keys (e.code), so the controls work with a Hebrew keyboard layout too.
  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const c = e.code;
    if (e.type === 'keydown') {
      if (this.paused) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault();
      if (e.repeat && (c === 'Space' || c === 'KeyF' || c === 'KeyE')) return;
      this.keys.add(c);
      if (c === 'Space') this.jump();
      if (c === 'KeyE' || c === 'Enter' || c === 'NumpadEnter') this.interact();
      if (c === 'KeyF' || c === 'KeyQ') this.swing();
    } else this.keys.delete(c);
  };

  private bindInput() {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    const el = this.renderer.domElement;
    let down = { x: 0, y: 0, t: 0, moved: 0 };
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button === 2) { this.swing(); return; }
      if (this.drag) return;
      down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      this.yaw -= (e.clientX - this.drag.x) * 0.006;
      this.pitch = Math.max(0.1, Math.min(1.2, this.pitch + (e.clientY - this.drag.y) * 0.004));
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    });
    const up = (e: PointerEvent) => {
      if (this.drag?.id !== e.pointerId) return;
      this.drag = null;
      // a short click without dragging swings the sword (mouse only; touch has its own button)
      if (e.pointerType === 'mouse' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 350) this.swing();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.dist = Math.max(3.5, Math.min(14, this.dist + e.deltaY * 0.01)); }, { passive: false });
  }

  setTouchMove(x: number, y: number) { this.touchMove = { x, y }; }
  setTouchRun(v: boolean) { this.touchRun = v; }
  rotateCamera(dx: number, dy: number) {
    this.yaw -= dx * 0.008;
    this.pitch = Math.max(0.1, Math.min(1.2, this.pitch + dy * 0.005));
  }

  /** Swing the sword: cuts grass, hits the boss for fun, and starts a challenge with a nearby object. */
  swing() {
    if (this.paused || this.swingCd > 0) return;
    this.swingCd = 0.45;
    // turn toward a nearby object first, so a child does not have to aim
    let target = this.near && ['crystal', 'block', 'chest', 'boss', 'animal', 'flower', 'enemy'].includes(this.near.kind) ? this.near : null;
    // enemies are hit from a bit further away, so a child does not have to aim
    const foe = this.ents.filter((e) => e.kind === 'enemy' && !e.removed && Math.hypot(e.x - this.pos.x, e.z - this.pos.z) < 2.6).sort((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) - Math.hypot(b.x - this.pos.x, b.z - this.pos.z))[0];
    if (foe) target = foe;
    if (target) this.facing = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
    this.player.root.rotation.y = this.facing;
    this.player.play('slash', 0.4);
    sfx.swing();
    const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
    const hx = this.pos.x + fx * 1.1, hz = this.pos.z + fz * 1.1;
    // arc of sparkles in front of the hero
    for (let i = -3; i <= 3; i++) {
      const a = this.facing + i * 0.25;
      for (const r of [0.9, 1.3]) this.parts.push({ p: new THREE.Vector3(this.pos.x + Math.sin(a) * r, this.pos.y + 1.0 + (i + 3) * 0.05, this.pos.z + Math.cos(a) * r), v: new THREE.Vector3(Math.sin(a) * 2, 0.6, Math.cos(a) * 2), life: 0.3, c: new THREE.Color(i % 2 ? '#ffffff' : '#90caf9'), s: 1.2 });
    }
    // cut grass
    if (this.tufts) {
      const m4 = new THREE.Matrix4().makeScale(0, 0, 0);
      this.tufts.pts.forEach(([x, z], i) => {
        if (this.tufts!.cut.has(i) || Math.hypot(x - hx, z - hz) > 1.2) return;
        this.tufts!.cut.add(i);
        this.tufts!.mesh.setMatrixAt(i, m4);
        this.burst(x, this.terrain.heightAt(x, z) + 0.3, z, '#7cb342', 8);
      });
      this.tufts.mesh.instanceMatrix.needsUpdate = true;
    }
    // a nearby object in front: treat the hit as "interact"
    if (target?.kind === 'enemy') {
      const t = target;
      setTimeout(() => {
        if (this.paused || t.removed) return;
        t.stun = 99; // frozen while the duel window is open
        this.burst(t.x, this.terrain.heightAt(t.x, t.z) + 1, t.z, '#ffffff', 16);
        this.opts.onInteract({ id: t.id, kind: 'enemy', itemId: t.itemId });
      }, 220);
    } else if (target) setTimeout(() => { if (this.near === target) this.interact(); }, 260);
  }

  jump() {
    if (this.paused) return;
    if (this.grounded) this.jumps = 0;
    else if (!(this.opts.powers.doubleJump && this.jumps < 2)) return;
    this.vel.y = 8.3 * this.opts.ability.jump * (this.jumps === 1 ? 0.85 : 1);
    if (this.jumps === 1) this.burst(this.pos.x, this.pos.y + 0.2, this.pos.z, '#e1f5fe', 14);
    this.jumps++;
    this.grounded = false;
  }

  setPowers(powers: GameOptions['powers'], maxHearts: number) {
    this.opts.powers = powers;
    if (maxHearts !== this.opts.maxHearts) { this.opts.maxHearts = maxHearts; this.hearts = Math.min(maxHearts, this.hearts + 1); this.opts.onHearts?.(this.hearts, maxHearts); }
  }

  // ------------------------------------------------------------ enemies (word duels)
  spawnEnemy(def: EnemyDef) {
    const [sx, sz] = this.opts.world.layout.spawn;
    const spot = this.landSpot(this.rng, (x, z) => this.nearPlace(x, z) || Math.hypot(x - sx, z - sz) < 16 || Math.hypot(x - this.pos.x, z - this.pos.z) < 14);
    if (!spot) return;
    const [x, z] = spot;
    const m = enemyModel(this.enemyCol);
    m.root.position.set(x, this.terrain.heightAt(x, z), z);
    this.addEnt({ id: def.id, kind: 'enemy', itemId: def.itemId, obj: m.root, x, z, r: 0.5, solid: false, body: m.body, badge: m.badge, home: { x, z }, target: null, wait: 1, stun: 0 });
  }

  /** The word duel was won: the Muddle pops into sparkles and coins. */
  defeatEnemy(id: string, label?: string) {
    const e = this.ents.find((x) => x.id === id);
    if (!e) return;
    const y = this.terrain.heightAt(e.x, e.z);
    if (label) this.floatText(label, '#ffd34d', e.x, y + 1.8, e.z);
    this.shake = 0.18;
    this.burst(e.x, y + 0.8, e.z, this.enemyCol, 40);
    this.burst(e.x, y + 1.2, e.z, '#ffd54f', 30);
    this.player.play('slash', 0.4);
    this.removeEnt(id, false);
  }

  /** The duel window was closed or lost: the Muddle hops back and calms down for a while. */
  enemyRetreat(id: string) {
    const e = this.ents.find((x) => x.id === id);
    if (!e) return;
    e.stun = 4;
    const a = Math.atan2(e.x - this.pos.x, e.z - this.pos.z);
    e.target = { x: e.x + Math.sin(a) * 5, z: e.z + Math.cos(a) * 5 };
  }

  private hurt(from: Ent) {
    if (this.invuln > 0 || this.paused) return;
    // a shield can block the hit
    const a = Math.atan2(this.pos.x - from.x, this.pos.z - from.z);
    this.vel.x = Math.sin(a) * 9;
    this.vel.z = Math.cos(a) * 9;
    this.vel.y = 4;
    this.grounded = false;
    this.invuln = 1.6;
    this.sinceHit = 0;
    from.stun = 1.5;
    if (Math.random() < (this.opts.ability.block ?? 0)) { this.burst(this.pos.x, this.pos.y + 1.2, this.pos.z, '#90caf9', 16); sfx.click(); return; }
    this.hearts = Math.max(0, this.hearts - 1);
    this.floatText('-1 ❤', '#ff5a6e', this.pos.x, this.pos.y + 2.1, this.pos.z);
    this.shake = 0.35;
    sfx.wrong();
    this.player.play('sad', 0.5);
    this.burst(this.pos.x, this.pos.y + 1.2, this.pos.z, '#ff5252', 14);
    this.opts.onHearts?.(this.hearts, this.opts.maxHearts);
    if (this.hearts <= 0) {
      const [sx, sz] = this.opts.world.layout.spawn;
      this.pos.set(sx + 0.5, this.terrain.heightAt(sx, sz), sz + 0.5);
      this.vel.set(0, 0, 0);
      this.hearts = this.opts.maxHearts;
      this.invuln = 3;
      this.opts.onHearts?.(this.hearts, this.opts.maxHearts);
      this.opts.onFaint?.();
    }
  }

  private updateEnemy(e: Ent, dt: number, d: number, t: number) {
    const H = this.terrain;
    e.stun = Math.max(0, (e.stun ?? 0) - dt);
    let moving = false;
    if (!this.paused && e.stun === 0) {
      let tx: number | null = null, tz = 0, sp = 1.4;
      if (d < 8 && d > 0.85 && Math.hypot(e.x - e.home!.x, e.z - e.home!.z) < 16) { tx = this.pos.x; tz = this.pos.z; sp = 2.3; }
      else if (e.target) { tx = e.target.x; tz = e.target.z; }
      else if ((e.wait! -= dt) <= 0) { const a = Math.random() * 6.28, r = Math.random() * 5; e.target = { x: e.home!.x + Math.cos(a) * r, z: e.home!.z + Math.sin(a) * r }; e.wait = 2 + Math.random() * 3; }
      if (tx !== null) {
        const dx = tx - e.x, dz = tz - e.z, dd = Math.hypot(dx, dz);
        if (dd < 0.3) e.target = null;
        else {
          const nx = e.x + (dx / dd) * sp * dt, nz = e.z + (dz / dd) * sp * dt;
          if (Math.abs(H.heightAt(nx, nz) - H.heightAt(e.x, e.z)) <= 1 && !H.isWater(nx, nz)) { e.x = nx; e.z = nz; moving = true; }
          else e.target = null;
          e.obj.rotation.y = Math.atan2(dx, dz);
        }
      }
      if (d < 0.95) this.hurt(e);
    }
    const hop = moving ? Math.abs(Math.sin(t * 9 + e.x)) * 0.35 : Math.abs(Math.sin(t * 2.5 + e.x)) * 0.08;
    e.obj.position.set(e.x, H.heightAt(e.x, e.z) + hop, e.z);
    if (e.body) e.body.scale.set(1 + (0.35 - hop) * 0.25, 1 - (0.35 - hop) * 0.25 + 0.06, 1 + (0.35 - hop) * 0.25);
    if (e.badge) { e.badge.lookAt(this.camera.position); e.badge.position.y = 1.65 + Math.sin(t * 3 + e.z) * 0.06; }
  }

  interact() {
    if (this.paused || !this.near) return;
    const e = this.near;
    // face it
    this.facing = Math.atan2(e.x - this.pos.x, e.z - this.pos.z);
    if (e.rig) e.rig.root.rotation.y = Math.atan2(this.pos.x - e.x, this.pos.z - e.z);
    if (e.animal) e.obj.rotation.y = Math.atan2(this.pos.x - e.x, this.pos.z - e.z);
    if (e.kind === 'crystal' || e.kind === 'block') this.player.play('tool', 0.5);
    if (e.kind === 'collect') this.player.play('pickup', 0.6);
    this.opts.onInteract({ id: e.id, kind: e.kind, itemId: e.itemId, npcId: e.npcId, tag: e.tag, model: e.model });
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) { this.keys.clear(); this.touchMove = { x: 0, y: 0 }; }
  }

  // ------------------------------------------------------------ physics
  private blocked(x: number, z: number, y: number, step: number): boolean {
    const r = 0.3;
    for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
      if (this.terrain.heightAt(x + dx, z + dz) > y + step) return true;
    }
    for (const c of this.circles) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true;
    for (const b of this.boxes) if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return true;
    return false;
  }

  private groundUnder(x: number, z: number) {
    const r = 0.28;
    let g = 0;
    for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r], [0, 0]]) g = Math.max(g, this.terrain.heightAt(x + dx, z + dz));
    return g;
  }

  private step(dt: number) {
    this.swingCd = Math.max(0, this.swingCd - dt);
    let ix = 0, iz = 0;
    if (!this.paused) {
      const K = (...codes: string[]) => codes.some((c) => this.keys.has(c));
      if (K('KeyW', 'ArrowUp')) iz += 1;
      if (K('KeyS', 'ArrowDown')) iz -= 1;
      if (K('KeyA', 'ArrowLeft')) ix -= 1;
      if (K('KeyD', 'ArrowRight')) ix += 1;
      ix += this.touchMove.x;
      iz += this.touchMove.y;
    }
    const mag = Math.min(1, Math.hypot(ix, iz));
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchRun;
    const inWater = this.terrain.isWater(this.pos.x, this.pos.z) && this.pos.y < WATER;
    const speed = (run ? 6.8 : 4.2) * this.opts.ability.speed * (inWater ? 0.6 : 1);
    let mx = 0, mz = 0;
    if (mag > 0.05) {
      const a = Math.atan2(ix, iz);
      const ang = this.yaw + Math.PI - a;
      mx = Math.sin(ang) * speed * mag;
      mz = Math.cos(ang) * speed * mag;
      const target = Math.atan2(mx, mz);
      let d = target - this.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * 12);
    }
    this.vel.x += (mx - this.vel.x) * Math.min(1, dt * 12);
    this.vel.z += (mz - this.vel.z) * Math.min(1, dt * 12);
    const stepUp = this.grounded ? 1.05 : 0.15;
    const nx = this.pos.x + this.vel.x * dt;
    if (!this.blocked(nx, this.pos.z, this.pos.y, stepUp)) this.pos.x = nx;
    else this.vel.x = 0;
    const nz = this.pos.z + this.vel.z * dt;
    if (!this.blocked(this.pos.x, nz, this.pos.y, stepUp)) this.pos.z = nz;
    else this.vel.z = 0;
    this.pos.x = Math.max(1.5, Math.min(N - 1.5, this.pos.x));
    this.pos.z = Math.max(1.5, Math.min(N - 1.5, this.pos.z));
    // vertical
    const ground = this.groundUnder(this.pos.x, this.pos.z);
    if (this.grounded && ground > this.pos.y && ground - this.pos.y <= 1.05) this.pos.y = ground; // auto step up
    this.vel.y -= 25 * dt;
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= ground) {
      this.pos.y = ground;
      this.vel.y = 0;
      this.grounded = true;
    } else if (this.pos.y > ground + 0.05) this.grounded = false;
    if (inWater && mag > 0.1 && Math.random() < 0.15) this.burst(this.pos.x, WATER, this.pos.z, '#bbdefb', 2);

    this.player.root.position.copy(this.pos);
    this.player.root.rotation.y = this.player.anim === 'happy' ? this.player.root.rotation.y : this.facing;
    this.player.update(dt, mag * (run ? 1 : 0.5), this.grounded);
    // little dust puffs at the feet when running
    if (run && mag > 0.5 && this.grounded) {
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.09;
        const c = new THREE.Color(this.terrain.isWater(this.pos.x, this.pos.z) ? '#cfe8ff' : '#d8c4a0');
        this.parts.push({ p: new THREE.Vector3(this.pos.x + (Math.random() - 0.5) * 0.3, this.pos.y + 0.08, this.pos.z + (Math.random() - 0.5) * 0.3), v: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.9 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2), life: 0.45, c, s: 0.9 });
      }
    }
  }

  /**
   * Smart camera: it never goes inside a hill (it moves closer instead), it hides trees that stand
   * between the camera and the hero, and it looks a little higher when something is near, so the
   * hero does not cover what the child is talking to.
   */
  private updateCamera(dt: number) {
    const target = new THREE.Vector3(this.pos.x, this.pos.y + 1.6, this.pos.z);
    const pitch = Math.min(1.2, this.pitch + (this.near ? (this.near.kind === 'enemy' ? 0.32 : ['animal', 'npc', 'flower', 'crystal', 'block'].includes(this.near.kind) ? 0.18 : 0) : 0));
    const cp = Math.cos(pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(pitch), Math.cos(this.yaw) * cp);
    let dist = this.dist;
    for (let k = 1; k <= 14; k++) {
      const f = (k / 14) * this.dist;
      const px = target.x + dir.x * f, py = target.y + dir.y * f, pz = target.z + dir.z * f;
      if (this.terrain.heightAt(px, pz) + 0.35 > py) { dist = Math.max(2.2, f - 0.6); break; }
    }
    const want = target.clone().addScaledVector(dir, dist);
    const gh = this.terrain.heightAt(want.x, want.z) + 0.8;
    if (want.y < gh) want.y = gh;
    this.camera.position.lerp(want, Math.min(1, dt * 8));
    this.camera.lookAt(target);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const k = this.shake * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * k;
      this.camera.position.y += (Math.random() - 0.5) * k;
    }
    // trees between the camera and the hero become invisible for a moment
    this.camCheck -= dt;
    if (this.camCheck <= 0 && this.trees.length) {
      this.camCheck = 0.12;
      const cx = this.camera.position.x, cz = this.camera.position.z;
      const sx = this.pos.x - cx, sz = this.pos.z - cz, len2 = sx * sx + sz * sz || 1;
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const dirty = new Set<THREE.InstancedMesh>();
      for (const tr of this.trees) {
        const u = ((tr.x - cx) * sx + (tr.z - cz) * sz) / len2;
        const near = u > -0.15 && u < 1.05 && Math.hypot(cx + sx * Math.max(0, Math.min(1, u)) - tr.x, cz + sz * Math.max(0, Math.min(1, u)) - tr.z) < 2.3;
        const close = Math.hypot(tr.x - cx, tr.z - cz) < 2.6;
        const hide = near || close;
        if (hide !== tr.hidden) { tr.hidden = hide; tr.mesh.setMatrixAt(tr.i, hide ? zero : tr.m); dirty.add(tr.mesh); }
      }
      for (const m of dirty) m.instanceMatrix.needsUpdate = true;
    }
  }

  private updateEnts(dt: number, t: number) {
    let best: Ent | null = null;
    let bestD = 99;
    for (const e of this.ents) {
      if (e.removed) continue;
      const d = Math.hypot(e.x - this.pos.x, e.z - this.pos.z);
      const reach = e.kind === 'collect' ? this.opts.ability.pickup + 0.6 : e.kind === 'gate' || e.kind === 'portal' || e.kind === 'boss' ? 3 : e.r + 1.6;
      const usable = !(e.kind === 'chest' && e.opened) && !(e.kind === 'review' && e.opened) && !(e.kind === 'gate' && this.gate?.open);
      if (usable && d < reach && d < bestD) { best = e; bestD = d; }
      if (e.spin) e.spin.rotation.y += dt * 1.2, (e.spin.position.y = 1.55 + Math.sin(t * 2 + e.x) * 0.08);
      if (e.mark) e.mark.position.y += Math.sin(t * 3 + e.z) * 0.002;
      if (e.kind === 'collect') {
        e.obj.rotation.y += dt * 1.5;
        e.obj.position.y = (e.baseY ?? 0) + 0.15 + Math.sin(t * 3 + e.x) * 0.1;
        // auto pickup with a good backpack, otherwise press E
        if (d < this.opts.ability.pickup && this.opts.ability.pickup > 1.5 && !this.paused) { this.near = e; this.interact(); }
      }
      if (e.rig && e.kind === 'npc') {
        if (d < 5 && e.rig.anim !== 'talk') {
          const want = Math.atan2(this.pos.x - e.x, this.pos.z - e.z);
          e.rig.root.rotation.y += (want - e.rig.root.rotation.y) * Math.min(1, dt * 4);
          if (d < 4 && Math.random() < 0.004) e.rig.play('wave', 1.2);
        }
        e.rig.update(dt, 0, true);
        if (e.npcId === 'pixi') e.obj.position.y = this.terrain.heightAt(e.x, e.z) + 0.3 + Math.sin(t * 2) * 0.15;
      }
      if (e.kind === 'boss' && e.rig) { e.rig.update(dt, 0, true); e.obj.position.y = this.terrain.heightAt(e.x, e.z) + Math.sin(t * 1.5) * 0.1; }
      if (e.animal) this.wander(e, dt, d);
      if (e.kind === 'enemy') this.updateEnemy(e, dt, d, t);
    }
    // hearts come back slowly when nothing hits you
    this.invuln = Math.max(0, this.invuln - dt);
    this.sinceHit += dt;
    if (this.hearts < this.opts.maxHearts && this.sinceHit > 6) {
      this.regen += dt;
      if (this.regen > 5) { this.regen = 0; this.hearts++; this.opts.onHearts?.(this.hearts, this.opts.maxHearts); }
    }
    // blink while protected after a hit
    this.player.root.visible = this.invuln <= 0 || Math.floor(this.invuln * 10) % 2 === 0;
    if (best !== this.near) {
      this.near = best;
      this.opts.onNear(best ? { id: best.id, kind: best.kind, itemId: best.itemId, npcId: best.npcId, tag: best.tag, model: best.model } : null);
    }
    if (this.gate?.open && this.gate.bars.position.y > -4) this.gate.bars.position.y -= dt * 3;
    if (this.portal) { this.portal.swirl.rotation.z += dt; (this.portal.swirl.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 3) * 0.15; }
  }

  private wander(e: Ent, dt: number, dPlayer: number) {
    const a = e.animal!;
    let moving = false;
    if (dPlayer < 2.6 || this.paused) {
      e.target = null;
    } else if (e.wait! > 0) {
      e.wait! -= dt;
    } else if (!e.target) {
      const ang = Math.random() * Math.PI * 2, r = Math.random() * 5;
      e.target = { x: e.home!.x + Math.cos(ang) * r, z: e.home!.z + Math.sin(ang) * r };
    } else {
      const dx = e.target.x - e.x, dz = e.target.z - e.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) { e.target = null; e.wait = 1.5 + Math.random() * 4; }
      else {
        const sp = (a.spec.type === 'flyer' ? 1.4 : 1) * dt;
        const nx = e.x + (dx / d) * sp, nz = e.z + (dz / d) * sp;
        const hNow = this.terrain.heightAt(e.x, e.z), hNew = this.terrain.heightAt(nx, nz);
        if (Math.abs(hNew - hNow) > 1 || this.terrain.isWater(nx, nz) || Math.hypot(nx - this.pos.x, nz - this.pos.z) < 1) { e.target = null; e.wait = 1; }
        else {
          e.x = nx; e.z = nz;
          e.obj.rotation.y = Math.atan2(dx, dz);
          moving = true;
        }
      }
    }
    const fly = a.spec.type === 'flyer' ? 1.2 : 0;
    const hop = a.hop > 0 ? Math.sin((0.6 - a.hop) / 0.6 * Math.PI) * 0.6 : 0;
    e.obj.position.set(e.x, this.terrain.heightAt(e.x, e.z) + fly + hop, e.z);
    a.update(dt, moving);
  }

  private updateParticles(dt: number) {
    const m4 = new THREE.Matrix4();
    let n = 0;
    this.parts = this.parts.filter((p) => (p.life -= dt) > 0);
    for (const p of this.parts) {
      p.v.y -= 9 * dt;
      p.p.addScaledVector(p.v, dt);
      const s = p.s * Math.min(1, p.life * 2);
      m4.compose(p.p, new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      this.particles.setMatrixAt(n, m4);
      this.particles.setColorAt(n, p.c);
      n++;
    }
    this.particles.count = n;
    this.particles.instanceMatrix.needsUpdate = true;
    if (this.particles.instanceColor) this.particles.instanceColor.needsUpdate = true;
  }

  private updateSky(dt: number, t: number) {
    this.time = (this.time + dt / 420) % 1; // a full day every 7 minutes
    const sunAng = (this.time - 0.25) * Math.PI * 2; // 0.25 = sunrise, 0.5 = noon
    // daylight 0..1 from the sun's height; never fully dark, for children
    const k = Math.max(0.34, Math.min(1, Math.sin(sunAng) * 1.6 + 0.4));
    const sky = this.skyNight.clone().lerp(this.skyDay, k);
    const horizon = sky.clone().lerp(new THREE.Color(k < 0.6 ? '#ffb27a' : '#eaf6ff'), k < 0.6 ? 0.35 * (1 - Math.abs(k - 0.4) * 2) + 0.15 : 0.45);
    (this.scene.background as THREE.Color).copy(sky);
    (this.scene.fog as THREE.Fog).color.copy(horizon);
    const um = (this.skyDome.material as THREE.ShaderMaterial).uniforms;
    (um.top.value as THREE.Color).copy(sky).multiplyScalar(0.85);
    (um.bottom.value as THREE.Color).copy(horizon);
    this.skyDome.position.copy(this.camera.position);
    const dir = new THREE.Vector3(Math.cos(sunAng), Math.sin(sunAng), 0.35).normalize();
    this.sunDisc.position.copy(this.camera.position).addScaledVector(dir, 140);
    this.moonDisc.position.copy(this.camera.position).addScaledVector(dir, -140);
    this.sunDisc.visible = dir.y > -0.1;
    this.moonDisc.visible = dir.y < 0.1;
    this.pollen.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.pollen.rotation.y += dt * 0.05;
    if (this.opts.world.theme === 'peaks') {
      // gentle snowfall
      const pa = this.pollen.geometry.getAttribute('position');
      for (let i = 0; i < pa.count; i++) { let y = pa.getY(i) - dt * 1.2; if (y < -1) y = 7; pa.setY(i, y); }
      pa.needsUpdate = true;
    }
    (this.pollen.material as THREE.PointsMaterial).opacity = 0.3 + 0.5 * k;
    this.sun.intensity = 0.4 + 1.9 * k;
    this.sun.color.set(k < 0.5 ? '#9fb4ff' : '#fff4d6');
    this.hemi.intensity = 0.55 + 0.6 * k;
    const sx = Math.cos(sunAng) * 40, sy = 25 + Math.abs(Math.sin(sunAng)) * 30;
    this.sun.position.set(this.pos.x + sx, this.pos.y + sy, this.pos.z + 18);
    this.sun.target.position.copy(this.pos);
    (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, 0.9 - k * 1.6);
    (this.fireflies.material as THREE.PointsMaterial).opacity = Math.max(0, 0.9 - k * 1.5) * (0.6 + Math.sin(t * 4) * 0.4);
    if (this.water) {
      ((this.water.material as THREE.MeshPhongMaterial).map as THREE.Texture).offset.set(t * 0.02, t * 0.013);
      if (((t * 20) | 0) % 2 === 0) {
        const pa = this.water.geometry.getAttribute('position');
        for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 0.7 + t * 1.6) * 0.05 + Math.cos(pa.getY(i) * 0.6 + t * 1.2) * 0.05);
        pa.needsUpdate = true;
        this.water.geometry.computeVertexNormals();
      }
    }
    for (const c of this.clouds.children) { c.position.x += dt * 0.6; if (c.position.x > N + 10) c.position.x = -10; }
  }

  isNight() {
    return (this.scene.background as THREE.Color).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3;
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const t = now / 1000;
    this.step(dt);
    this.updateEnts(dt, t);
    this.updateParticles(dt);
    this.updateFloats(dt);
    this.updateSky(dt, t);
    this.updateCamera(dt);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    // automatic low-graphics mode for slow computers
    if (!this.qualityChecked) {
      this.frameTimes.push(dt);
      if (this.frameTimes.length > 150) {
        this.qualityChecked = true;
        const avg = this.frameTimes.slice(30).reduce((a, b) => a + b, 0) / (this.frameTimes.length - 30);
        if (avg > 0.034 && this.opts.quality === 'high') {
          this.opts.quality = 'low';
          this.setQuality('low');
          this.opts.onQuality?.('low');
        }
      }
    }
  };

  resize = () => {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  };

  /** Where an entity is on the screen (for the floating arrow to the quest target). */
  screenDir(x: number, z: number) {
    const v = new THREE.Vector3(x, this.terrain.heightAt(x, z) + 1, z).project(this.camera);
    return { x: v.x, y: v.y, behind: v.z > 1, dist: Math.hypot(x - this.pos.x, z - this.pos.z) };
  }

  findEnt(pred: (e: EntInfo) => boolean): { x: number; z: number } | null {
    let best: Ent | null = null;
    let bd = 1e9;
    for (const e of this.ents) {
      if (e.removed || !pred(e)) continue;
      const d = Math.hypot(e.x - this.pos.x, e.z - this.pos.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best ? { x: best.x, z: best.z } : null;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
    });
  }
}
