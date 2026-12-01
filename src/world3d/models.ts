import * as THREE from 'three';
import { Vox, VOX_MAT, letterTexture, urlTexture } from './voxel';
import { blockSprite, colorSprite, emojiSprite, sceneSprite, shapeSprite } from '../services/pixel';
import { GEAR_BY_ID } from '../content/worlds';

// ---------------------------------------------------------------- humanoid
export interface Look { skin: string; hair: string; shirt: string; pants: string; hat?: string }
export type Anim = 'idle' | 'walk' | 'run' | 'jump' | 'happy' | 'sad' | 'pickup' | 'tool' | 'reward' | 'talk' | 'wave' | 'slash';

export class Humanoid {
  root = new THREE.Group();
  body = new THREE.Group();
  head = new THREE.Group();
  armL = new THREE.Group();
  armR = new THREE.Group();
  legL = new THREE.Group();
  legR = new THREE.Group();
  hand = new THREE.Group(); // right hand attach point
  offhand = new THREE.Group();
  gear = new THREE.Group();
  anim: Anim = 'idle';
  animT = 0;
  oneShot: { anim: Anim; t: number; dur: number } | null = null;
  private gearMeshes: THREE.Object3D[] = [];

  cape: THREE.Group | null = null;

  constructor(look: Look, scale = 1, opts: { cape?: string } = {}) {
    const S = (n: number) => n;
    const shade = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k).getStyle();
    const light = (c: string) => new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.35).getStyle();
    // legs (pivot at hip): trousers, a knee patch and real shoes with soles
    for (const [leg, x] of [[this.legL, -0.13], [this.legR, 0.13]] as const) {
      leg.position.set(x, 0.75, 0);
      leg.add(new Vox()
        .box(0, -0.33, 0, 0.24, 0.66, 0.26, look.pants)
        .box(0, -0.36, 0.131, 0.18, 0.1, 0.01, shade(look.pants, 0.85), false)
        .box(0, -0.66, 0.03, 0.26, 0.14, 0.32, '#4e342e')
        .box(0, -0.735, 0.03, 0.27, 0.03, 0.33, '#2b1d16')
        .box(0, -0.62, 0.19, 0.2, 0.04, 0.01, '#6d4c41', false)
        .mesh());
      this.root.add(leg);
    }
    // body: shirt with collar, buttons and a belt with a golden buckle
    this.body.position.set(0, 0.75, 0);
    this.body.add(new Vox()
      .box(0, 0.38, 0, 0.5, 0.7, 0.28, look.shirt)
      .box(0, 0.7, 0.02, 0.36, 0.08, 0.3, light(look.shirt))
      .box(0, 0.5, 0.141, 0.05, 0.05, 0.01, light(look.shirt), false)
      .box(0, 0.36, 0.141, 0.05, 0.05, 0.01, light(look.shirt), false)
      .box(0, 0.06, 0, 0.52, 0.1, 0.3, '#5d4037')
      .box(0, 0.06, 0.152, 0.11, 0.08, 0.01, '#f4c542', false)
      .mesh());
    this.root.add(this.body);
    // arms: sleeve, cuff and hand
    for (const [arm, x] of [[this.armL, -0.36], [this.armR, 0.36]] as const) {
      arm.position.set(x, 1.4, 0);
      arm.add(new Vox()
        .box(0, -0.18, 0, 0.2, 0.38, 0.22, look.shirt)
        .box(0, -0.38, 0, 0.21, 0.05, 0.23, light(look.shirt))
        .box(0, -0.5, 0, 0.18, 0.2, 0.19, look.skin)
        .mesh());
      this.root.add(arm);
    }
    // a hero's cape that flutters when running
    if (opts.cape) {
      this.cape = new THREE.Group();
      this.cape.position.set(0, 1.44, -0.16);
      const c = new Vox().box(0, -0.42, -0.02, 0.56, 0.84, 0.04, opts.cape).box(0, -0.86, -0.02, 0.56, 0.06, 0.04, '#f4c542').box(0, 0.02, 0.02, 0.6, 0.08, 0.08, shade(opts.cape, 0.7)).mesh();
      this.cape.add(c);
      this.root.add(this.cape);
    }
    this.hand.position.set(0, -0.62, 0.05);
    this.armR.add(this.hand);
    this.offhand.position.set(-0.12, -0.45, 0.05);
    this.armL.add(this.offhand);
    // head
    this.head.position.set(0, 1.48, 0);
    // a friendly face: eyes with whites, irises and a sparkle, eyebrows, nose, rosy cheeks and a smile
    const h = new Vox()
      .box(0, 0.25, 0, 0.5, 0.5, 0.5, look.skin)
      .box(0, 0.49, -0.01, 0.54, 0.1, 0.54, look.hair)
      .box(0, 0.3, -0.24, 0.54, 0.42, 0.08, look.hair)
      .box(-0.255, 0.33, -0.04, 0.05, 0.28, 0.44, look.hair)
      .box(0.255, 0.33, -0.04, 0.05, 0.28, 0.44, look.hair)
      .box(-0.1, 0.43, 0.245, 0.3, 0.08, 0.04, look.hair)
      .box(0.16, 0.41, 0.245, 0.16, 0.06, 0.04, look.hair)
      .box(-0.11, 0.25, 0.252, 0.13, 0.12, 0.01, '#ffffff', false)
      .box(0.11, 0.25, 0.252, 0.13, 0.12, 0.01, '#ffffff', false)
      .box(-0.1, 0.24, 0.259, 0.07, 0.1, 0.01, '#3b4a8a', false)
      .box(0.1, 0.24, 0.259, 0.07, 0.1, 0.01, '#3b4a8a', false)
      .box(-0.1, 0.235, 0.262, 0.035, 0.05, 0.01, '#141428', false)
      .box(0.1, 0.235, 0.262, 0.035, 0.05, 0.01, '#141428', false)
      .box(-0.125, 0.275, 0.266, 0.025, 0.025, 0.01, '#ffffff', false)
      .box(0.075, 0.275, 0.266, 0.025, 0.025, 0.01, '#ffffff', false)
      .box(-0.11, 0.345, 0.252, 0.12, 0.025, 0.01, shade(look.hair, 0.8), false)
      .box(0.11, 0.345, 0.252, 0.12, 0.025, 0.01, shade(look.hair, 0.8), false)
      .box(0, 0.18, 0.262, 0.05, 0.05, 0.03, shade(look.skin, 0.9))
      .box(-0.17, 0.15, 0.252, 0.07, 0.04, 0.01, '#f28b82', false)
      .box(0.17, 0.15, 0.252, 0.07, 0.04, 0.01, '#f28b82', false)
      .box(0, 0.09, 0.252, 0.11, 0.03, 0.01, '#8a2f3a', false)
      .box(-0.065, 0.105, 0.252, 0.03, 0.03, 0.01, '#8a2f3a', false)
      .box(0.065, 0.105, 0.252, 0.03, 0.03, 0.01, '#8a2f3a', false);
    addHat(h, look.hat);
    this.head.add(h.mesh());
    this.root.add(this.head);
    this.root.add(this.gear);
    this.root.scale.setScalar(scale * S(1));
  }

  setGear(equipped: Partial<Record<string, string>>) {
    for (const m of this.gearMeshes) m.parent?.remove(m);
    this.gearMeshes = [];
    const add = (parent: THREE.Object3D, obj: THREE.Object3D) => { parent.add(obj); this.gearMeshes.push(obj); };
    for (const [slot, id] of Object.entries(equipped)) {
      if (!id) continue;
      const g = GEAR_BY_ID[id];
      if (!g) continue;
      const c = g.color;
      const dark = new THREE.Color(c).multiplyScalar(0.6).getStyle();
      if (slot === 'sword') {
        const s = new Vox().box(0, 0, 0, 0.06, 0.18, 0.06, '#5d4037').box(0, 0.1, 0, 0.26, 0.05, 0.08, dark).box(0, 0.48, 0, 0.09, 0.7, 0.05, c).box(0, 0.86, 0, 0.05, 0.07, 0.05, c).mesh();
        s.rotation.x = Math.PI / 2;
        add(this.hand, s);
      } else if (slot === 'shield') {
        const s = new Vox().box(0, 0, 0, 0.08, 0.5, 0.42, c).box(-0.05, 0, 0, 0.04, 0.16, 0.16, dark).mesh();
        s.position.set(-0.08, 0, 0);
        add(this.offhand, s);
      } else if (slot === 'helmet') {
        const crown = id === 'helmet_crown';
        const v = crown
          ? new Vox().box(0, 0.55, 0, 0.56, 0.1, 0.56, c).box(-0.2, 0.65, 0, 0.08, 0.12, 0.08, c).box(0.2, 0.65, 0, 0.08, 0.12, 0.08, c).box(0, 0.67, 0.2, 0.08, 0.14, 0.08, '#e53935')
          : new Vox().box(0, 0.5, 0, 0.58, 0.14, 0.58, c).box(0, 0.33, -0.26, 0.58, 0.3, 0.08, c).box(-0.27, 0.33, 0, 0.06, 0.3, 0.58, c).box(0.27, 0.33, 0, 0.06, 0.3, 0.58, c);
        add(this.head, v.mesh());
      } else if (slot === 'armor') {
        add(this.body, new Vox().box(0, 0.42, 0, 0.56, 0.56, 0.34, c).box(-0.33, 0.62, 0, 0.16, 0.14, 0.32, dark).box(0.33, 0.62, 0, 0.16, 0.14, 0.32, dark).mesh());
      } else if (slot === 'boots') {
        add(this.legL, new Vox().box(0, -0.62, 0.02, 0.28, 0.26, 0.32, c).mesh());
        add(this.legR, new Vox().box(0, -0.62, 0.02, 0.28, 0.26, 0.32, c).mesh());
      } else if (slot === 'backpack') {
        if (id === 'backpack_wings') {
          const w = new THREE.Group();
          const mat = new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.85 });
          for (const sgn of [-1, 1]) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.03), mat);
            m.position.set(sgn * 0.4, 0.5, -0.22);
            m.rotation.y = sgn * 0.5;
            w.add(m);
          }
          add(this.body, w);
        } else add(this.body, new Vox().box(0, 0.4, -0.24, 0.42, 0.5, 0.2, c).box(0, 0.3, -0.35, 0.3, 0.18, 0.05, new THREE.Color(c).multiplyScalar(0.7).getStyle()).mesh());
      }
    }
  }

  play(anim: Anim, dur = 1) {
    this.oneShot = { anim, t: 0, dur };
  }

  update(dt: number, moving: number, grounded: boolean) {
    this.animT += dt;
    const t = this.animT;
    let a: Anim = moving > 0.1 ? (moving > 0.7 ? 'run' : 'walk') : 'idle';
    if (!grounded) a = 'jump';
    if (this.oneShot) {
      this.oneShot.t += dt;
      if (this.oneShot.t > this.oneShot.dur) this.oneShot = null;
      else a = this.oneShot.anim;
    }
    if (this.anim !== a) this.anim = a;
    const ot = this.oneShot?.t ?? 0;
    if (this.cape) {
      const want = 0.12 + (moving > 0.1 ? 0.35 + moving * 0.45 : 0) + (grounded ? 0 : 0.5) + Math.sin(t * (moving > 0.1 ? 14 : 2)) * (moving > 0.1 ? 0.12 : 0.04);
      this.cape.rotation.x += (want - this.cape.rotation.x) * Math.min(1, dt * 8);
    }
    // reset
    this.armL.rotation.set(0, 0, 0); this.armR.rotation.set(0, 0, 0);
    this.legL.rotation.set(0, 0, 0); this.legR.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0); this.body.rotation.set(0, 0, 0);
    this.body.position.y = 0.75; this.root.children.forEach(() => 0);
    let bounce = 0;
    switch (a) {
      case 'idle': this.body.position.y = 0.75 + Math.sin(t * 2) * 0.01; this.armL.rotation.z = 0.05; this.armR.rotation.z = -0.05; break;
      case 'walk':
      case 'run': {
        const sp = a === 'run' ? 13 : 8, amp = a === 'run' ? 0.9 : 0.6;
        const s = Math.sin(t * sp) * amp;
        this.legL.rotation.x = s; this.legR.rotation.x = -s; this.armL.rotation.x = -s; this.armR.rotation.x = s;
        bounce = Math.abs(Math.sin(t * sp)) * (a === 'run' ? 0.08 : 0.04);
        break;
      }
      case 'jump': this.armL.rotation.z = 0.6; this.armR.rotation.z = -0.6; this.legL.rotation.x = 0.4; this.legR.rotation.x = -0.2; break;
      case 'happy': bounce = Math.abs(Math.sin(ot * 9)) * 0.35; this.armL.rotation.z = 2.6; this.armR.rotation.z = -2.6; this.root.rotation.y += dt * 9; break;
      case 'reward': this.armL.rotation.z = 2.8; this.armR.rotation.z = -2.8; bounce = Math.sin(Math.min(1, ot) * Math.PI) * 0.25; break;
      case 'sad': this.head.rotation.x = 0.5; this.armL.rotation.z = 0.1; this.armR.rotation.z = -0.1; this.body.rotation.x = 0.15; break;
      case 'pickup': { const k = Math.sin(Math.min(1, ot / 0.6) * Math.PI); this.body.rotation.x = k * 0.7; this.armR.rotation.x = -k * 1.4; this.armL.rotation.x = -k * 1.4; this.head.rotation.x = k * 0.3; break; }
      case 'tool': { const k = Math.sin(Math.min(1, ot / 0.5) * Math.PI); this.armR.rotation.x = -2.6 + k * 2.4; break; }
      case 'slash': { const k = Math.min(1, ot / 0.32); this.armR.rotation.x = -1.5; this.armR.rotation.z = 1.3 - k * 2.6; this.body.rotation.y = 0.5 - k * 1.0; this.armL.rotation.x = -0.4; break; }
      case 'talk': this.head.rotation.x = Math.sin(t * 8) * 0.08; this.armR.rotation.x = -0.4 + Math.sin(t * 4) * 0.2; break;
      case 'wave': this.armR.rotation.z = -2.6 + Math.sin(t * 10) * 0.3; break;
    }
    this.body.position.y += bounce;
    this.head.position.y = 1.48 + bounce;
    this.armL.position.y = this.armR.position.y = 1.4 + bounce;
  }
}

function addHat(v: Vox, hat?: string) {
  switch (hat) {
    case 'straw': v.box(0, 0.55, 0, 0.8, 0.06, 0.8, '#e6c35c').box(0, 0.64, 0, 0.5, 0.16, 0.5, '#e6c35c').box(0, 0.6, 0, 0.52, 0.04, 0.52, '#b03a2e'); break;
    case 'helmet': v.box(0, 0.55, 0, 0.58, 0.14, 0.58, '#90a4ae').box(0, 0.4, -0.26, 0.58, 0.3, 0.08, '#90a4ae').box(0, 0.66, 0, 0.08, 0.14, 0.4, '#e53935'); break;
    case 'wizard': v.box(0, 0.54, 0, 0.7, 0.06, 0.7, '#3949ab').box(0, 0.66, 0, 0.44, 0.2, 0.44, '#3949ab').box(0, 0.84, 0, 0.3, 0.18, 0.3, '#3949ab').box(0, 0.98, 0, 0.16, 0.14, 0.16, '#3949ab').box(0, 1.08, 0, 0.08, 0.08, 0.08, '#ffd54f'); break;
    case 'crown': v.box(0, 0.56, 0, 0.52, 0.08, 0.52, '#ffd54f').box(-0.2, 0.65, 0, 0.08, 0.12, 0.08, '#ffd54f').box(0.2, 0.65, 0, 0.08, 0.12, 0.08, '#ffd54f').box(0, 0.65, 0.2, 0.08, 0.12, 0.08, '#e53935'); break;
    case 'cap': v.box(0, 0.54, 0, 0.56, 0.1, 0.56, '#e53935').box(0, 0.51, 0.34, 0.5, 0.04, 0.22, '#e53935'); break;
    case 'hood': v.box(0, 0.52, -0.02, 0.6, 0.14, 0.6, '#5e4a8a').box(0, 0.25, -0.3, 0.6, 0.5, 0.1, '#5e4a8a').box(-0.3, 0.25, 0, 0.06, 0.5, 0.6, '#5e4a8a').box(0.3, 0.25, 0, 0.06, 0.5, 0.6, '#5e4a8a'); break;
    case 'goggles': v.box(0, 0.33, 0.27, 0.48, 0.1, 0.04, '#5d4037').box(-0.11, 0.33, 0.29, 0.14, 0.12, 0.03, '#81d4fa').box(0.11, 0.33, 0.29, 0.14, 0.12, 0.03, '#81d4fa'); break;
    case 'apron': v.box(0, 0.52, 0, 0.56, 0.08, 0.56, '#3e2723'); break;
  }
}

// ---------------------------------------------------------------- animals
interface AnimalSpec { type: 'quad' | 'bird' | 'flat' | 'flyer'; body: string; head?: string; legs?: string; size: number; extra?: (v: Vox) => void; len?: number; tall?: number }
const A: Record<string, AnimalSpec> = {
  cow: { type: 'quad', body: '#f5f5f5', head: '#f5f5f5', legs: '#f5f5f5', size: 1.1, extra: (v) => v.box(0.15, 0.82, 0.1, 0.3, 0.25, 0.4, '#3b2a1a').box(-0.2, 0.75, -0.3, 0.25, 0.2, 0.3, '#3b2a1a').box(0, 0.62, 0.78, 0.3, 0.14, 0.12, '#f48fb1').box(-0.18, 1.02, 0.6, 0.06, 0.12, 0.06, '#eeeeee').box(0.18, 1.02, 0.6, 0.06, 0.12, 0.06, '#eeeeee') },
  pig: { type: 'quad', body: '#f8a5c2', head: '#f8a5c2', legs: '#f48fb1', size: 0.8, extra: (v) => v.box(0, 0.6, 0.72, 0.22, 0.16, 0.08, '#f06292') },
  sheep: { type: 'quad', body: '#fafafa', head: '#4e4e4e', legs: '#4e4e4e', size: 0.85, extra: (v) => v.box(0, 0.75, 0, 0.75, 0.55, 1.0, '#fafafa') },
  horse: { type: 'quad', body: '#8d5524', head: '#8d5524', legs: '#6b3f19', size: 1.2, tall: 1.3, len: 1.3, extra: (v) => v.box(0, 1.15, 0.35, 0.1, 0.3, 0.5, '#3b2a1a') },
  goat: { type: 'quad', body: '#e0d6c8', head: '#e0d6c8', legs: '#bfb3a3', size: 0.75, extra: (v) => v.box(-0.1, 1.05, 0.5, 0.06, 0.18, 0.06, '#795548').box(0.1, 1.05, 0.5, 0.06, 0.18, 0.06, '#795548') },
  dog: { type: 'quad', body: '#b07d45', head: '#b07d45', legs: '#8c5f30', size: 0.6, extra: (v) => v.box(-0.15, 0.95, 0.5, 0.08, 0.16, 0.08, '#5d4037').box(0.15, 0.95, 0.5, 0.08, 0.16, 0.08, '#5d4037').box(0, 0.7, -0.6, 0.08, 0.08, 0.3, '#b07d45') },
  cat: { type: 'quad', body: '#9e9e9e', head: '#9e9e9e', legs: '#757575', size: 0.45, extra: (v) => v.box(-0.12, 1.0, 0.5, 0.08, 0.14, 0.08, '#757575').box(0.12, 1.0, 0.5, 0.08, 0.14, 0.08, '#757575').box(0, 0.9, -0.6, 0.08, 0.4, 0.08, '#9e9e9e') },
  rabbit: { type: 'quad', body: '#f5f5f5', head: '#f5f5f5', legs: '#e0e0e0', size: 0.4, extra: (v) => v.box(-0.1, 1.2, 0.45, 0.08, 0.4, 0.06, '#f5f5f5').box(0.1, 1.2, 0.45, 0.08, 0.4, 0.06, '#f5f5f5') },
  fox: { type: 'quad', body: '#ef6c00', head: '#ef6c00', legs: '#3e2723', size: 0.6, extra: (v) => v.box(0, 0.7, -0.75, 0.22, 0.22, 0.5, '#ef6c00').box(0, 0.7, -1.02, 0.2, 0.2, 0.08, '#fafafa').box(-0.13, 1.0, 0.5, 0.08, 0.14, 0.06, '#ef6c00').box(0.13, 1.0, 0.5, 0.08, 0.14, 0.06, '#ef6c00') },
  bear: { type: 'quad', body: '#6d4c41', head: '#6d4c41', legs: '#4e342e', size: 1.15, extra: (v) => v.box(-0.2, 1.02, 0.55, 0.12, 0.12, 0.08, '#4e342e').box(0.2, 1.02, 0.55, 0.12, 0.12, 0.08, '#4e342e') },
  wolf: { type: 'quad', body: '#9e9e9e', head: '#bdbdbd', legs: '#757575', size: 0.8, extra: (v) => v.box(-0.13, 1.0, 0.5, 0.08, 0.16, 0.06, '#757575').box(0.13, 1.0, 0.5, 0.08, 0.16, 0.06, '#757575').box(0, 0.75, -0.65, 0.14, 0.14, 0.4, '#9e9e9e') },
  mouse: { type: 'quad', body: '#bdbdbd', head: '#bdbdbd', legs: '#9e9e9e', size: 0.3, extra: (v) => v.box(-0.15, 1.0, 0.45, 0.16, 0.16, 0.04, '#f8bbd0').box(0.15, 1.0, 0.45, 0.16, 0.16, 0.04, '#f8bbd0') },
  dragon: { type: 'quad', body: '#43a047', head: '#66bb6a', legs: '#2e7d32', size: 1.3, extra: (v) => v.box(-0.6, 1.1, 0, 0.7, 0.06, 0.6, '#a5d6a7').box(0.6, 1.1, 0, 0.7, 0.06, 0.6, '#a5d6a7').box(0, 0.7, -0.85, 0.18, 0.18, 0.6, '#43a047').box(0, 1.05, 0, 0.1, 0.12, 0.8, '#ffeb3b') },
  chicken: { type: 'bird', body: '#fafafa', head: '#fafafa', legs: '#fbc02d', size: 0.45, extra: (v) => v.box(0, 1.22, 0.1, 0.1, 0.12, 0.2, '#e53935').box(0, 1.0, 0.32, 0.1, 0.08, 0.12, '#fbc02d') },
  duck: { type: 'bird', body: '#fafafa', head: '#2e7d32', legs: '#fb8c00', size: 0.45, extra: (v) => v.box(0, 1.0, 0.34, 0.16, 0.06, 0.18, '#fb8c00') },
  penguin: { type: 'bird', body: '#212121', head: '#212121', legs: '#fb8c00', size: 0.6, extra: (v) => v.box(0, 0.6, 0.18, 0.3, 0.5, 0.06, '#fafafa').box(0, 1.0, 0.32, 0.1, 0.06, 0.14, '#fb8c00') },
  owl: { type: 'bird', body: '#8d6e63', head: '#8d6e63', legs: '#fbc02d', size: 0.5, extra: (v) => v.box(-0.1, 1.05, 0.26, 0.12, 0.12, 0.04, '#fff176').box(0.1, 1.05, 0.26, 0.12, 0.12, 0.04, '#fff176') },
  bird: { type: 'bird', body: '#42a5f5', head: '#42a5f5', legs: '#fbc02d', size: 0.35, extra: (v) => v.box(0, 1.0, 0.32, 0.08, 0.06, 0.12, '#fbc02d') },
  parrot: { type: 'bird', body: '#43a047', head: '#e53935', legs: '#757575', size: 0.45, extra: (v) => v.box(0, 0.6, -0.3, 0.14, 0.3, 0.14, '#1e88e5').box(0, 1.0, 0.32, 0.1, 0.12, 0.12, '#fdd835') },
  flamingo: { type: 'bird', body: '#f48fb1', head: '#f48fb1', legs: '#f06292', size: 0.7, tall: 1.6, extra: (v) => v.box(0, 1.0, 0.32, 0.1, 0.08, 0.16, '#212121') },
  eagle: { type: 'bird', body: '#5d4037', head: '#fafafa', legs: '#fbc02d', size: 0.65, extra: (v) => v.box(0, 1.0, 0.32, 0.1, 0.1, 0.14, '#fbc02d').box(-0.35, 0.75, 0, 0.3, 0.06, 0.4, '#5d4037').box(0.35, 0.75, 0, 0.3, 0.06, 0.4, '#5d4037') },
  frog: { type: 'flat', body: '#43a047', head: '#43a047', legs: '#2e7d32', size: 0.4, extra: (v) => v.box(-0.12, 0.62, 0.25, 0.12, 0.12, 0.12, '#fafafa').box(0.12, 0.62, 0.25, 0.12, 0.12, 0.12, '#fafafa') },
  turtle: { type: 'flat', body: '#558b2f', head: '#9ccc65', legs: '#9ccc65', size: 0.5, extra: (v) => v.box(0, 0.55, 0, 0.75, 0.3, 0.8, '#33691e') },
  crab: { type: 'flat', body: '#e53935', head: '#e53935', legs: '#c62828', size: 0.4, extra: (v) => v.box(-0.5, 0.45, 0.3, 0.2, 0.15, 0.2, '#e53935').box(0.5, 0.45, 0.3, 0.2, 0.15, 0.2, '#e53935') },
  bat: { type: 'flyer', body: '#424242', head: '#424242', size: 0.35, extra: (v) => v.box(-0.4, 0.5, 0, 0.5, 0.05, 0.3, '#212121').box(0.4, 0.5, 0, 0.5, 0.05, 0.3, '#212121') },
  butterfly: { type: 'flyer', body: '#212121', head: '#212121', size: 0.35, extra: (v) => v.box(-0.3, 0.5, 0, 0.45, 0.04, 0.5, '#ab47bc').box(0.3, 0.5, 0, 0.45, 0.04, 0.5, '#ffca28') },
};
export const ANIMAL_IDS = Object.keys(A);
export const ANIMAL_SOUND: Record<string, string> = {
  cow: 'Moo!', pig: 'Oink oink!', sheep: 'Baa!', horse: 'Neigh!', goat: 'Meh!', dog: 'Woof woof!', cat: 'Meow!', rabbit: 'Sniff sniff!',
  fox: 'Yip yip!', bear: 'Grrr!', wolf: 'Awoooo!', mouse: 'Squeak!', dragon: 'Roar!', chicken: 'Cluck cluck!', duck: 'Quack quack!',
  penguin: 'Honk!', owl: 'Hoo hoo!', bird: 'Tweet tweet!', parrot: 'Hello! Hello!', flamingo: 'Honk honk!', eagle: 'Screech!',
  frog: 'Ribbit!', turtle: '...', crab: 'Click click!', bat: 'Squeak squeak!', butterfly: '...',
};

export class Animal {
  root = new THREE.Group();
  legs: THREE.Object3D[] = [];
  wings: THREE.Object3D[] = [];
  spec: AnimalSpec;
  t = Math.random() * 10;
  hop = 0;
  species: string;
  constructor(species: string) {
    this.species = species;
    const s = (this.spec = A[species] ?? A.dog);
    const v = new Vox();
    const L = s.len ?? 1, T = s.tall ?? 1;
    if (s.type === 'quad') {
      v.box(0, 0.75 * T, 0, 0.7, 0.55, 1.0 * L, s.body);
      v.box(0, 0.95 * T, 0.6 * L, 0.5, 0.45, 0.45, s.head ?? s.body);
      v.box(-0.11, 1.0 * T, 0.83 * L, 0.08, 0.08, 0.02, '#1d1d3b', false).box(0.11, 1.0 * T, 0.83 * L, 0.08, 0.08, 0.02, '#1d1d3b', false);
      for (const [x, z] of [[-0.22, 0.35], [0.22, 0.35], [-0.22, -0.35], [0.22, -0.35]]) {
        const g = new THREE.Group();
        g.position.set(x, 0.5 * T, z * L);
        g.add(new Vox().box(0, -0.25 * T, 0, 0.18, 0.5 * T, 0.18, s.legs ?? s.body).mesh());
        this.legs.push(g);
        this.root.add(g);
      }
    } else if (s.type === 'bird') {
      v.box(0, 0.6 * T, 0, 0.45, 0.45, 0.55, s.body).box(0, 0.98 * T, 0.12, 0.34, 0.32, 0.34, s.head ?? s.body);
      v.box(-0.09, 1.0 * T, 0.3, 0.06, 0.06, 0.02, '#1d1d3b', false).box(0.09, 1.0 * T, 0.3, 0.06, 0.06, 0.02, '#1d1d3b', false);
      for (const x of [-0.1, 0.1]) {
        const g = new THREE.Group();
        g.position.set(x, 0.38 * T, 0);
        g.add(new Vox().box(0, -0.19 * T, 0, 0.06, 0.38 * T, 0.06, s.legs ?? '#fbc02d').mesh());
        this.legs.push(g);
        this.root.add(g);
      }
    } else if (s.type === 'flat') {
      v.box(0, 0.35, 0, 0.6, 0.3, 0.6, s.body).box(0, 0.42, 0.38, 0.38, 0.26, 0.26, s.head ?? s.body);
      v.box(-0.1, 0.48, 0.52, 0.06, 0.06, 0.02, '#1d1d3b', false).box(0.1, 0.48, 0.52, 0.06, 0.06, 0.02, '#1d1d3b', false);
      for (const [x, z] of [[-0.3, 0.2], [0.3, 0.2], [-0.3, -0.2], [0.3, -0.2]]) {
        const g = new THREE.Group();
        g.position.set(x, 0.25, z);
        g.add(new Vox().box(0, -0.1, 0, 0.14, 0.2, 0.14, s.legs ?? s.body).mesh());
        this.legs.push(g);
        this.root.add(g);
      }
    } else {
      v.box(0, 0.5, 0, 0.2, 0.2, 0.4, s.body).box(0, 0.55, 0.25, 0.18, 0.18, 0.18, s.head ?? s.body);
    }
    s.extra?.(v);
    const m = v.mesh();
    if (s.type === 'flyer') this.wings.push(m);
    this.root.add(m);
    this.root.scale.setScalar(s.size);
  }
  update(dt: number, moving: boolean) {
    this.t += dt;
    const sw = moving ? Math.sin(this.t * 10) * 0.6 : 0;
    this.legs.forEach((l, i) => (l.rotation.x = i % 2 ? sw : -sw));
    if (this.spec.type === 'flyer') {
      this.root.children[0].scale.x = 0.6 + Math.abs(Math.sin(this.t * 14)) * 0.5;
      this.root.position.y += Math.sin(this.t * 3) * 0.004;
    }
    if (this.hop > 0) {
      this.hop -= dt;
      this.root.children.forEach(() => 0);
    }
  }
}

// ---------------------------------------------------------------- props
export function treeGeometry(kind: 'oak' | 'pine' | 'birch', leaves: string): THREE.BufferGeometry {
  const v = new Vox();
  if (kind === 'pine') {
    v.box(0, 1, 0, 0.4, 2, 0.4, '#5d4037');
    for (let i = 0; i < 4; i++) v.box(0, 1.6 + i * 0.7, 0, 2.2 - i * 0.5, 0.7, 2.2 - i * 0.5, i % 2 ? '#2e5e2a' : '#285a26');
  } else {
    const trunk = kind === 'birch' ? '#eeeeee' : '#6d4c41';
    v.box(0, 1.2, 0, 0.45, 2.4, 0.45, trunk);
    if (kind === 'birch') for (const y of [0.5, 1.2, 1.9]) v.box(0, y, 0, 0.47, 0.08, 0.47, '#333');
    v.box(0, 2.8, 0, 2.2, 1.4, 2.2, leaves).box(0, 3.6, 0, 1.4, 0.6, 1.4, leaves).box(0.7, 2.6, 0.7, 0.8, 0.8, 0.8, new THREE.Color(leaves).multiplyScalar(0.85).getStyle());
  }
  return v.build();
}

export function rockGeometry(c: string) {
  return new Vox().box(0, 0.3, 0, 0.9, 0.6, 0.8, c).box(0.2, 0.6, 0.1, 0.5, 0.35, 0.5, c).build();
}

export function flowerGeometry(c: string) {
  return new Vox().box(0, 0.2, 0, 0.06, 0.4, 0.06, '#2e7d32').box(0, 0.45, 0, 0.22, 0.14, 0.22, c).box(0, 0.47, 0, 0.08, 0.16, 0.08, '#fdd835').build();
}

export function grassTuftGeometry(c: string) {
  return new Vox().box(-0.1, 0.12, 0, 0.05, 0.24, 0.05, c).box(0.06, 0.15, 0.05, 0.05, 0.3, 0.05, c).box(0.02, 0.1, -0.08, 0.05, 0.2, 0.05, c).build();
}

export function house(wall: string, roof: string, w = 4, d = 4): THREE.Mesh {
  const v = new Vox();
  v.box(0, 1.4, 0, w, 2.8, d, wall);
  for (let i = 0; i < 4; i++) v.box(0, 3 + i * 0.4, 0, w + 0.4 - i * (w / 4), 0.4, d + 0.4, roof);
  v.box(0, 0.9, d / 2 + 0.01, 0.9, 1.8, 0.05, '#5d4037', false).box(0.25, 0.9, d / 2 + 0.05, 0.1, 0.1, 0.05, '#ffd54f', false);
  v.box(-w / 2 + 0.8, 1.8, d / 2 + 0.01, 0.8, 0.7, 0.05, '#bbdefb', false).box(w / 2 - 0.8, 1.8, d / 2 + 0.01, 0.8, 0.7, 0.05, '#bbdefb', false);
  v.box(w / 2 - 0.7, 4.4, 0, 0.5, 1, 0.5, '#8a8a8a');
  return v.mesh();
}

export function fence(len: number, c = '#8d6e63'): THREE.Mesh {
  const v = new Vox();
  for (let i = 0; i <= len; i++) v.box(i - len / 2, 0.5, 0, 0.14, 1, 0.14, c);
  v.box(0, 0.75, 0, len, 0.1, 0.08, c).box(0, 0.4, 0, len, 0.1, 0.08, c);
  return v.mesh();
}

export function chest(): { root: THREE.Group; lid: THREE.Group } {
  const root = new THREE.Group();
  root.add(new Vox().box(0, 0.3, 0, 0.9, 0.6, 0.6, '#8d5524').box(0, 0.3, 0.31, 0.92, 0.08, 0.02, '#ffd54f').box(0, 0.35, 0.32, 0.14, 0.18, 0.04, '#ffd54f').mesh());
  const lid = new THREE.Group();
  lid.position.set(0, 0.6, -0.3);
  lid.add(new Vox().box(0, 0.12, 0.3, 0.92, 0.24, 0.62, '#a0652d').box(0, 0.12, 0.61, 0.94, 0.06, 0.02, '#ffd54f').mesh());
  root.add(lid);
  return { root, lid };
}

const iconTexCache = new Map<string, THREE.Texture>();
export function iconTexture(icon: string): THREE.Texture {
  if (iconTexCache.has(icon)) return iconTexCache.get(icon)!;
  let t: THREE.Texture;
  if (icon.startsWith('letter:')) t = letterTexture(icon.slice(7) + icon.slice(7).toLowerCase());
  else if (icon.startsWith('num:')) t = letterTexture(icon.slice(4), '#fff8e1', '#c62828');
  else if (icon.startsWith('he:')) t = letterTexture('?', '#fff3c4', '#4a2a0a');
  else if (icon.startsWith('color:')) t = urlTexture(colorSprite(icon.slice(6)));
  else if (icon.startsWith('block:')) t = urlTexture(blockSprite(icon.slice(6)));
  else if (icon.startsWith('size:') || icon.startsWith('prep:')) t = urlTexture(sceneSprite(icon));
  else if (icon.startsWith('shape:') || icon.startsWith('clock:')) t = urlTexture(shapeSprite(icon));
  else t = urlTexture(emojiSprite(icon, 32));
  iconTexCache.set(icon, t);
  return t;
}

/** A glowing pedestal with a floating picture of a word: the main "learning object" in the world. */
export function crystal(icon: string, glow = '#7fd8ff'): { root: THREE.Group; spin: THREE.Object3D } {
  const root = new THREE.Group();
  root.add(new Vox().box(0, 0.3, 0, 0.8, 0.6, 0.8, '#9e9e9e').box(0, 0.65, 0, 0.6, 0.1, 0.6, '#bdbdbd').mesh());
  const spin = new THREE.Group();
  spin.position.y = 1.55;
  const mat = new THREE.MeshBasicMaterial({ map: iconTexture(icon), transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), mat);
  spin.add(pic);
  const frame = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: glow }));
  frame.position.y = 0.72;
  spin.add(frame);
  root.add(spin);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 16), new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.7 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.72;
  root.add(ring);
  return { root, spin };
}

/** Cube with a picture on every side (letters, numbers). */
export function iconBlock(icon: string, size = 0.9): THREE.Mesh {
  const mat = new THREE.MeshLambertMaterial({ map: iconTexture(icon) });
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), mat);
  m.position.y = size / 2;
  m.castShadow = true;
  return m;
}

export function collectible(model: string): THREE.Object3D {
  if (model === 'apple') return new Vox().box(0, 0.25, 0, 0.4, 0.4, 0.4, '#e53935').box(0, 0.5, 0, 0.06, 0.14, 0.06, '#5d4037').box(0.08, 0.52, 0, 0.14, 0.06, 0.1, '#43a047').mesh();
  if (model === 'fish') return new Vox().box(0, 0.25, 0, 0.18, 0.28, 0.5, '#4fc3f7').box(0, 0.25, -0.32, 0.06, 0.24, 0.16, '#0288d1').mesh();
  if (model.startsWith('flower_')) {
    const c = { red: '#e53935', blue: '#1e6fd9', yellow: '#fdd835', pink: '#f48fb1' }[model.slice(7)] ?? '#e53935';
    const m = new THREE.Mesh(flowerGeometry(c), VOX_MAT);
    m.scale.setScalar(1.6);
    return m;
  }
  if (model.startsWith('gem_')) {
    const c = { blue: '#2979ff', red: '#e53935', green: '#43a047' }[model.slice(4)] ?? '#2979ff';
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.35 }));
    m.position.y = 0.4;
    return m;
  }
  if (model.startsWith('letter:')) return iconBlock(model, 0.7);
  return new Vox().box(0, 0.25, 0, 0.4, 0.4, 0.4, '#ffd54f').mesh();
}

export function gateModel(): { root: THREE.Group; bars: THREE.Mesh } {
  const root = new THREE.Group();
  root.add(new Vox().box(-2.2, 2, 0, 1, 4, 1, '#7d7d7d').box(2.2, 2, 0, 1, 4, 1, '#7d7d7d').box(0, 4.3, 0, 5.4, 0.8, 1, '#8a8a8a').box(0, 4.9, 0, 1.2, 0.5, 1.1, '#ffd54f').mesh());
  const bars = new Vox();
  for (let i = -3; i <= 3; i++) bars.box(i * 0.5, 2, 0, 0.12, 3.9, 0.12, '#424242');
  bars.box(0, 3.2, 0, 3.6, 0.12, 0.12, '#424242').box(0, 1.2, 0, 3.6, 0.12, 0.12, '#424242');
  const b = bars.mesh();
  root.add(b);
  return { root, bars: b };
}

export function portalModel(): { root: THREE.Group; swirl: THREE.Mesh } {
  const root = new THREE.Group();
  const v = new Vox();
  for (let i = 0; i < 5; i++) { v.box(-1.5, 0.5 + i, 0, 1, 1, 0.8, '#4a148c'); v.box(1.5, 0.5 + i, 0, 1, 1, 0.8, '#4a148c'); }
  v.box(0, 5, 0, 4, 1, 0.8, '#4a148c');
  root.add(v.mesh());
  const swirl = new THREE.Mesh(new THREE.PlaneGeometry(2, 4.5), new THREE.MeshBasicMaterial({ color: '#b388ff', transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  swirl.position.y = 2.25;
  root.add(swirl);
  return { root, swirl };
}

export function marker(color = '#ffd54f', text = '!'): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.strokeStyle = '#3a2a1a';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = '#3a2a1a';
  g.font = 'bold 40px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  const t = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(0.55, 0.55, 1);
  s.renderOrder = 11;
  return s;
}

/**
 * A "Muddle": a friendly-looking voxel slime that carries a word on its shield.
 * Hitting it with the sword starts a word duel; knowing the word breaks the shield.
 */
export function enemyModel(color: string): { root: THREE.Group; body: THREE.Group; badge: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const dark = new THREE.Color(color).multiplyScalar(0.7).getStyle();
  const v = new Vox()
    .box(0, 0.42, 0, 1.0, 0.8, 1.0, color)
    .box(0, 0.86, 0, 0.8, 0.12, 0.8, dark)
    .box(-0.22, 0.55, 0.51, 0.2, 0.22, 0.04, '#ffffff')
    .box(0.22, 0.55, 0.51, 0.2, 0.22, 0.04, '#ffffff')
    .box(-0.2, 0.52, 0.535, 0.09, 0.12, 0.03, '#1d1d1d')
    .box(0.2, 0.52, 0.535, 0.09, 0.12, 0.03, '#1d1d1d')
    .box(-0.22, 0.72, 0.52, 0.24, 0.05, 0.03, '#1d1d1d')
    .box(0.22, 0.72, 0.52, 0.24, 0.05, 0.03, '#1d1d1d')
    .box(0, 0.3, 0.515, 0.3, 0.06, 0.03, '#3a1a1a');
  const m = v.mesh();
  m.castShadow = true;
  body.add(m);
  root.add(body);
  // the word shield floats above the head
  const badge = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: '#ffd54f', side: THREE.DoubleSide }));
  // the shield hides its word: a question mark, never the picture (that would give the answer away)
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), new THREE.MeshBasicMaterial({ map: letterTexture('?', '#fffbe6', '#6a1b9a'), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
  pic.position.z = 0.01;
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.44, 20), new THREE.MeshBasicMaterial({ color: '#fffbe6', side: THREE.DoubleSide }));
  inner.position.z = 0.005;
  badge.add(ring, inner, pic);
  badge.position.y = 1.65;
  root.add(badge);
  return { root, body, badge };
}

/** Decorations that give every kingdom its own look. */
export function crystalCluster(c: string): THREE.Mesh {
  const g = new Vox()
    .box(0, 0.5, 0, 0.3, 1.0, 0.3, c)
    .box(0.28, 0.3, 0.1, 0.22, 0.6, 0.22, c)
    .box(-0.25, 0.35, -0.12, 0.2, 0.7, 0.2, c)
    .box(0.05, 0.2, -0.3, 0.18, 0.4, 0.18, c)
    .build();
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: c, emissiveIntensity: 0.55 }));
}

export function banner(color: string): THREE.Mesh {
  return new Vox()
    .box(0, 1.6, 0, 0.12, 3.2, 0.12, '#5d4037')
    .box(0.35, 2.7, 0, 0.6, 0.9, 0.06, color)
    .box(0.35, 2.15, 0, 0.6, 0.2, 0.06, '#ffd54f')
    .box(0, 3.25, 0, 0.2, 0.2, 0.2, '#ffd54f')
    .mesh();
}

export function torch(): THREE.Mesh {
  return new Vox().box(0, 0.8, 0, 0.14, 1.6, 0.14, '#5d4037').box(0, 1.7, 0, 0.26, 0.26, 0.26, '#ff9800').box(0, 1.9, 0, 0.16, 0.18, 0.16, '#ffeb3b').mesh();
}

export function floatingIsland(grass: string): THREE.Mesh {
  const v = new Vox();
  v.box(0, 0, 0, 6, 1, 6, grass).box(0, -1, 0, 5, 1, 5, '#8d6e63').box(0, -2, 0, 3.5, 1, 3.5, '#795548').box(0, -3, 0, 2, 1, 2, '#6d4c41').box(0, -4, 0, 0.8, 1, 0.8, '#5d4037');
  v.box(1.2, 1.2, 0.8, 0.4, 1.4, 0.4, '#6d4c41').box(1.2, 2.4, 0.8, 1.8, 1.4, 1.8, '#43a047');
  return v.mesh();
}
