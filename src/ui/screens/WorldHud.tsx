import { useEffect, useRef } from 'react';
import type { Game } from '../../world3d/game';
import { N, type Top } from '../../world3d/terrain';

const TOP_COLOR: Record<Top, [number, number, number]> = {
  grass: [96, 170, 70], sand: [230, 210, 150], path: [176, 132, 84], stone: [140, 140, 150],
  snow: [240, 246, 252], cloud: [236, 240, 248], plank: [170, 120, 70], brick: [180, 160, 140],
};

/** Round minimap (north up): terrain, the hero's arrow, friends, Muddles, chests and the quest target. */
export function Minimap({ game, target }: { game: React.RefObject<Game | null>; target: React.RefObject<{ x: number; z: number } | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let base: HTMLCanvasElement | null = null;
    const build = (g: Game) => {
      const c = document.createElement('canvas');
      c.width = N; c.height = N;
      const ctx = c.getContext('2d')!;
      const img = ctx.createImageData(N, N);
      const T = g.terrain;
      for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
        const i = z * N + x;
        let col: [number, number, number];
        if (T.water[i]) col = [58, 130, 220];
        else {
          col = TOP_COLOR[T.top[i]] ?? TOP_COLOR.grass;
          const shade = 0.75 + Math.min(12, T.h[i]) * 0.025; // higher = lighter
          col = [col[0] * shade, col[1] * shade, col[2] * shade] as [number, number, number];
        }
        img.data.set([col[0], col[1], col[2], 255], i * 4);
      }
      ctx.putImageData(img, 0, 0);
      return c;
    };
    const draw = () => {
      const g = game.current;
      const cv = ref.current;
      if (!g || !cv) return;
      if (!base) base = build(g);
      const ctx = cv.getContext('2d')!;
      const S = cv.width;
      const view = 44; // blocks across
      const k = S / view;
      ctx.save();
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = '#16301a';
      ctx.fillRect(0, 0, S, S);
      ctx.imageSmoothingEnabled = false;
      const ox = g.pos.x - view / 2, oz = g.pos.z - view / 2;
      ctx.drawImage(base, -ox * k, -oz * k, N * k, N * k);
      const P = (x: number, z: number) => [(x - ox) * k, (z - oz) * k] as const;
      for (const e of g.ents) {
        if (e.removed) continue;
        const [px, py] = P(e.x, e.z);
        if (px < -6 || py < -6 || px > S + 6 || py > S + 6) continue;
        let color = '', r = 0;
        if (e.kind === 'enemy') { color = '#ff4d6d'; r = 3.2; }
        else if (e.kind === 'npc') { color = '#ffd34d'; r = 3.6; }
        else if (e.kind === 'chest') { color = '#ff9f1a'; r = 3; }
        else if (e.kind === 'boss') { color = '#b388ff'; r = 5; }
        else if (e.kind === 'portal') { color = '#4dd0ff'; r = 5; }
        else continue;
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
        ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.stroke();
      }
      const t = target.current;
      if (t) {
        let [tx, ty] = P(t.x, t.z);
        const cx = S / 2, cy = S / 2, dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy), R = S / 2 - 9;
        if (d > R) { tx = cx + (dx / d) * R; ty = cy + (dy / d) * R; }
        ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⭐', tx, ty);
      }
      // hero arrow: points where the camera looks
      const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw);
      ctx.translate(S / 2, S / 2);
      ctx.rotate(Math.atan2(fx, -fz));
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#1b1b3a'; ctx.stroke();
      ctx.restore();
    };
    const id = window.setInterval(draw, 120);
    return () => clearInterval(id);
  }, [game, target]);
  return (
    <div className="minimap">
      <canvas ref={ref} width={300} height={300} />
      <span className="mm-n">N</span>
    </div>
  );
}

/** The action bar (computer): every action with its key, like an RPG hotbar. */
export function Hotbar({ near, onSword, onAct, onJump, onPowers, onBag, onQuests }: {
  near: boolean; onSword: () => void; onAct: () => void; onJump: () => void; onPowers: () => void; onBag: () => void; onQuests: () => void;
}) {
  return (
    <div className="hotbar" dir="ltr">
      <button className="hot" onClick={onSword} title="חרב"><kbd>F</kbd>⚔️<small>חרב</small></button>
      <button className={`hot ${near ? 'ready' : ''}`} onClick={onAct} title="פעולה"><kbd>E</kbd>✋<small>פעולה</small></button>
      <button className="hot" onClick={onJump} title="קפיצה"><kbd>␣</kbd>⤒<small>קפיצה</small></button>
      <button className="hot" onClick={onQuests} title="משימות"><kbd>J</kbd>📜<small>משימות</small></button>
      <button className="hot" onClick={onPowers} title="כוחות"><kbd>P</kbd>✨<small>כוחות</small></button>
      <button className="hot" onClick={onBag} title="ציוד"><kbd>I</kbd>🎒<small>ציוד</small></button>
    </div>
  );
}
