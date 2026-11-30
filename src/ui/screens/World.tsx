import { useEffect, useRef, useState } from 'react';
import { RANKS, ZONES, ZONE_BY_ID, ITEM } from '../../content';
import { bossUnlocked, rankIndex, unitUnlocked } from '../../engine/progress';
import { reviewCount } from '../../engine/generator';
import { unitProgress } from '../../engine/srs';
import { today, type Profile } from '../../engine/model';
import { drawWorld } from '../../services/pixel';
import { useProfile, useStore } from '../../state/store';
import { sfx } from '../../services/sfx';
import { Bar, Btn, En, Hero, Icon, LongPress, Pixi, SpeakBtn, Stars } from '../common';

export function timeUp(p: Profile) {
  const sec = p.daily[today()]?.sec ?? 0;
  return p.settings.dailyMin > 0 && sec >= p.settings.dailyMin * 60;
}

export function Hud() {
  const p = useProfile();
  const { go, data, setDevice } = useStore();
  const ri = rankIndex(p.wallet.xp);
  const next = RANKS[ri + 1];
  const cur = RANKS[ri];
  return (
    <div className="hud">
      <button className="hud-hero" onClick={() => go({ name: 'backpack' })}>
        <Hero avatar={p.avatar} size={44} />
        <div className="col">
          <b>{p.name}</b>
          <small><En>{cur.en}</En></small>
          <Bar value={next ? (p.wallet.xp - cur.xp) / (next.xp - cur.xp) : 1} color="#f2c94c" />
        </div>
      </button>
      <div className="hud-wallet">
        <span>🪙 {p.wallet.coins}</span>
        <span>💎 {p.wallet.diamonds}</span>
      </div>
      <div className="hud-btns">
        <button className="hud-btn" onClick={() => go({ name: 'world3d' })} title="עולם ההרפתקאות">🌍</button>
        <button className="hud-btn" onClick={() => go({ name: 'map' })} title="מפה">🗺️</button>
        <button className="hud-btn" onClick={() => go({ name: 'house' })} title="הבית שלי">🏠</button>
        <button className="hud-btn" onClick={() => go({ name: 'backpack' })} title="התרמיל שלי">🎒</button>
        <button className="hud-btn" onClick={() => setDevice({ sfx: !data.device.sfx })} title="צלילים">{data.device.sfx ? '🔔' : '🔕'}</button>
        <button className="hud-btn" onClick={() => go({ name: 'profiles' })} title="החלפת שחקן">👥</button>
      </div>
    </div>
  );
}

/** What should the child do next? Used for Pixi's suggestion. */
function nextStep(p: Profile) {
  for (const z of ZONES) {
    if (!p.zones[z.id]?.unlocked) continue;
    if (p.zones[z.id].bossDone) continue;
    const idx = z.units.findIndex((u) => !p.units[u.id]?.done);
    if (idx >= 0) return { zone: z, text: `המשימה הבאה: ${z.name} - ${z.units[idx].title}` };
    return { zone: z, text: `הגיע הזמן לאתגר הבוס ב${z.name}: ${z.boss.name}!` };
  }
  return null;
}

export function MapScreen() {
  const p = useProfile();
  const { go } = useStore();
  const ref = useRef<HTMLCanvasElement>(null);
  const reviews = reviewCount(p);
  const ns = nextStep(p);
  const done = timeUp(p);
  const locked = done && p.settings.lockAtLimit;

  useEffect(() => {
    if (ref.current) drawWorld(ref.current, ZONES.map((z) => ({ id: z.id, x: z.pos.x, y: z.pos.y, biome: z.biome, unlocked: !!p.zones[z.id]?.unlocked })));
  }, [p.zones]);

  return (
    <div className="screen map-screen">
      <Hud />
      {done ? (
        <Pixi he={locked ? 'כל הכבוד! סיימת את זמן הלמידה של היום. נתראה מחר! בינתיים אפשר לבנות בבית 🏠' : 'כל הכבוד! הגעת ליעד הלמידה של היום 🎉 מגיע לך לנוח. אפשר להמשיך עוד קצת אם רוצים.'} />
      ) : ns ? (
        <Pixi he={ns.text} auto={false}><Btn onClick={() => go({ name: 'zone', zoneId: ns.zone.id })}>יאללה! ⬅</Btn></Pixi>
      ) : (
        <Pixi he="סיימת את כל העולם! אתה גיבור אמיתי! 🏆" />
      )}
      <div className="map-wrap">
        <div className="map">
          <canvas ref={ref} className="pix map-canvas" />
          {ZONES.map((z) => {
            const st = p.zones[z.id];
            const open = !!st?.unlocked;
            return (
              <button
                key={z.id}
                className={`zone-pin ${open ? 'open' : 'locked'} ${st?.bossDone ? 'cleared' : ''} ${ns?.zone.id === z.id ? 'next' : ''}`}
                style={{ left: `${z.pos.x}%`, top: `${z.pos.y}%` }}
                disabled={!open || locked}
                onClick={() => { sfx.click(); go({ name: 'zone', zoneId: z.id }); }}
              >
                <Icon icon={open ? z.icon : '🔒'} size={44} />
                <span className="pin-label">{open ? z.name : '???'}</span>
                {st?.bossDone && <span className="pin-flag">🚩</span>}
              </button>
            );
          })}
        </div>
      </div>
      {reviews > 0 && !locked && (
        <button className="chest" onClick={() => go({ name: 'run', mode: 'review', nonce: Date.now() })}>
          <Icon icon="🧰" size={56} />
          <span>תיבת האוצר: {reviews} מילים לחזרה. פתחו וקבלו מטבעות!</span>
        </button>
      )}
      <LongPress onDone={() => go({ name: 'parent' })}>🔒</LongPress>
    </div>
  );
}

export function ZoneScreen({ zoneId }: { zoneId: string }) {
  const p = useProfile();
  const { go } = useStore();
  const z = ZONE_BY_ID[zoneId];
  const st = p.zones[z.id];
  const bossOpen = bossUnlocked(p, z);
  const locked = timeUp(p) && p.settings.lockAtLimit;
  const [hello, setHello] = useState(true);

  return (
    <div className={`screen zone-screen biome-${z.biome}`}>
      <Hud />
      <div className="zone-head">
        <Btn color="stone" onClick={() => go({ name: 'map' })}>⬅ למפה</Btn>
        <h1><Icon icon={z.icon} size={44} /> {z.name} <En className="muted">{z.nameEn}</En></h1>
        <span className="stage-tag">שלב {z.stage}: {z.stageName}</span>
      </div>
      {hello && (
        <div className="npc card">
          <Icon icon={z.npc.icon} size={72} />
          <div className="col">
            <b>{z.npc.name}</b>
            <div className="row"><En className="sentence-big">{z.npc.hello}</En><SpeakBtn text={z.npc.hello} autoPlay /></div>
            <div className="he-meaning small">{z.npc.helloHe}</div>
          </div>
          <button className="mini-btn" onClick={() => setHello(false)}>✕</button>
        </div>
      )}
      {locked && <div className="card warn">זמן הלמידה של היום נגמר. נתראה מחר! 🌙</div>}
      <div className="units">
        {z.units.map((u, idx) => {
          const open = unitUnlocked(p, z, idx);
          const us = p.units[u.id];
          const prog = unitProgress(p, u);
          return (
            <button key={u.id} className={`unit-card ${open ? '' : 'locked'} ${us?.done ? 'done' : ''}`} disabled={!open || locked} onClick={() => go({ name: 'run', mode: 'unit', zoneId: z.id, unitId: u.id, nonce: Date.now() })}>
              <Icon icon={open ? u.icon : '🔒'} size={60} />
              <div className="col grow">
                <b className="unit-title">{u.title}</b>
                <small>🎯 {u.goal}</small>
                <Bar value={prog} />
                <div className="row small-row">
                  {us?.mastered ? <span className="crown" title="שליטה מוכחת: זכרתם בימים שונים, בשני כישורים">👑 שליטה</span> : us?.done ? <span title="כדי לקבל כתר: חוזרים על המילים ביום אחר">✅ נלמד</span> : <span>{Math.round(prog * 100)}%</span>}
                  {us && <Stars n={us.stars} />}
                  {us?.done && <span>🎁 <Icon icon={u.reward.icon} size={22} /></span>}
                </div>
              </div>
            </button>
          );
        })}
        <button className={`unit-card boss-card ${bossOpen ? '' : 'locked'} ${st?.bossDone ? 'done' : ''}`} disabled={!bossOpen || locked} onClick={() => go({ name: 'run', mode: 'boss', zoneId: z.id, nonce: Date.now() })}>
          <Icon icon={bossOpen ? '⚔️' : '🌫️'} size={60} />
          <div className="col grow">
            <b className="unit-title">אתגר הבוס: {z.boss.name}</b>
            <small>{bossOpen ? z.boss.he : 'השלימו את כל המשימות באזור כדי לפתוח את האתגר'}</small>
            {st?.bossDone && <span>🏆 ניצחת! (שיא: {st.bossBest}%)</span>}
          </div>
        </button>
      </div>
      <div className="word-strip">
        {z.units.flatMap((u) => u.items).filter((id) => p.progress[id]).slice(0, 40).map((id) => (
          <span key={id} className="chip" title={ITEM[id].he}><Icon icon={ITEM[id].icon} size={22} variant="upper" /></span>
        ))}
      </div>
    </div>
  );
}
