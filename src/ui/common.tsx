import { useEffect, useRef, useState, type ReactNode } from 'react';
import { blockSprite, colorSprite, emojiSprite, heroSprite, pixiSprite, sceneSprite, shapeSprite } from '../services/pixel';
import { sayEn, sayHe, sayHeNow } from '../services/audio';
import { sfx } from '../services/sfx';
import type { Avatar } from '../engine/model';

export function Icon({ icon, size = 96, variant = 'both' }: { icon: string; size?: number; variant?: 'both' | 'upper' | 'lower' }) {
  if (icon.startsWith('letter:')) {
    const L = icon.slice(7);
    const text = variant === 'upper' ? L : variant === 'lower' ? L.toLowerCase() : `${L}${L.toLowerCase()}`;
    return (
      <div className="letter-tile" style={{ width: size, height: size, fontSize: size * (variant === 'both' ? 0.42 : 0.62) }} dir="ltr">
        {text}
      </div>
    );
  }
  if (icon.startsWith('num:')) {
    const n = Number(icon.slice(4));
    return (
      <div className="num-tile" style={{ width: size, height: size }} dir="ltr">
        <span style={{ fontSize: size * (n >= 10 ? 0.34 : 0.44) }}>{n}</span>
        {n <= 10 && (
          <div className="dots">
            {Array.from({ length: n }, (_, i) => <i key={i} style={{ width: size / 14, height: size / 14 }} />)}
          </div>
        )}
      </div>
    );
  }
  if (icon.startsWith('he:')) {
    const t = icon.slice(3);
    return (
      <div className="he-tile" style={{ width: size, height: size, fontSize: Math.min(size * 0.3, (size * 1.5) / Math.max(3, t.length)) }}>
        {t}
      </div>
    );
  }
  let src: string;
  if (icon.startsWith('shape:') || icon.startsWith('clock:')) src = shapeSprite(icon);
  else if (icon.startsWith('color:')) src = colorSprite(icon.slice(6));
  else if (icon.startsWith('block:')) src = blockSprite(icon.slice(6));
  else if (icon.startsWith('size:') || icon.startsWith('prep:')) src = sceneSprite(icon);
  else src = emojiSprite(icon);
  return <img className="pix" src={src} width={size} height={size} alt="" draggable={false} />;
}

export function Hero({ avatar, size = 64 }: { avatar: Avatar; size?: number }) {
  return <img className="pix" src={heroSprite(avatar)} width={size / 2} height={size} alt="" draggable={false} />;
}

export function PixiFace({ size = 56, bounce = false }: { size?: number; bounce?: boolean }) {
  return <img className={'pix' + (bounce ? ' bob' : '')} src={pixiSprite()} width={size} height={size * 1.1} alt="פיקסי" draggable={false} />;
}

/** Pixi the helper says something in Hebrew. Optional automatic Hebrew reading (device setting). */
export function Pixi({ children, he, auto = true }: { children?: ReactNode; he: string; auto?: boolean }) {
  useEffect(() => {
    if (auto) sayHe(he);
  }, [he, auto]);
  return (
    <div className="pixi-row">
      <PixiFace bounce />
      <div className="bubble">
        <span>{he}</span>
        <button className="mini-btn" onClick={() => sayHeNow(he)} aria-label="הקראה">🔈</button>
        {children}
      </div>
    </div>
  );
}

export function SpeakBtn({ text, slow = false, big = false, autoPlay = false }: { text: string; slow?: boolean; big?: boolean; autoPlay?: boolean }) {
  const [on, setOn] = useState(false);
  const played = useRef(false);
  const play = async (s = slow) => {
    setOn(true);
    await sayEn(text, s);
    setOn(false);
  };
  useEffect(() => {
    if (autoPlay && !played.current) {
      played.current = true;
      const t = setTimeout(() => play(), 250);
      return () => clearTimeout(t);
    }
  }, [autoPlay]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="speak-group">
      <button className={'speak-btn' + (big ? ' big' : '') + (on ? ' on' : '')} onClick={() => play(false)} aria-label="השמע">🔊</button>
      <button className="speak-btn slow" onClick={() => play(true)} aria-label="השמע לאט">🐢</button>
    </span>
  );
}

export function Btn({ children, onClick, color = 'green', disabled, big, className = '' }: { children: ReactNode; onClick?: () => void; color?: 'green' | 'stone' | 'gold' | 'blue' | 'red' | 'purple'; disabled?: boolean; big?: boolean; className?: string }) {
  return (
    <button
      className={`btn btn-${color}${big ? ' big' : ''} ${className}`}
      disabled={disabled}
      onClick={() => {
        sfx.click();
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

export function En({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span dir="ltr" className={'en ' + className}>{children}</span>;
}

/** Long press (2 s) to open - used for the parents' lock so a child does not open it by accident. */
export function LongPress({ onDone, children, ms = 2000 }: { onDone: () => void; children: ReactNode; ms?: number }) {
  const t = useRef<number | undefined>(undefined);
  const [p, setP] = useState(false);
  const start = () => { setP(true); t.current = window.setTimeout(() => { setP(false); onDone(); }, ms); };
  const stop = () => { setP(false); clearTimeout(t.current); };
  return (
    <button className={'parent-lock' + (p ? ' pressing' : '')} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onContextMenu={(e) => e.preventDefault()} aria-label="אזור הורים (לחיצה ארוכה)">
      {children}
    </button>
  );
}

export function Stars({ n }: { n: number }) {
  return <span className="stars">{[1, 2, 3].map((i) => <span key={i} className={i <= n ? 'on' : ''}>★</span>)}</span>;
}

export function Bar({ value, color = '#5fb43f' }: { value: number; color?: string }) {
  return <div className="bar"><div style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, background: color }} /></div>;
}
