import { useState } from 'react';
import { RANKS, SHOP, ZONES, ITEM } from '../../content';
import { ACHIEVEMENTS, buy, checkAchievements, placeBlock, rankIndex, shopAvailable } from '../../engine/progress';
import { HOUSE_H, HOUSE_W } from '../../engine/model';
import { isKnown, maxBox } from '../../engine/srs';
import { useProfile, useStore } from '../../state/store';
import { sayEn } from '../../services/audio';
import { sfx } from '../../services/sfx';
import { Btn, En, Hero, Icon, Pixi, SpeakBtn } from '../common';
import { Hud } from './World';

/** The child's own house: build with blocks bought in the shop. Every block says its English name. */
export function House() {
  const p = useProfile();
  const { update } = useStore();
  const [tab, setTab] = useState<'build' | 'shop'>('build');
  const [tool, setTool] = useState<string | 'erase' | null>(null);
  const owned = SHOP.filter((s) => (p.owned[s.id] ?? 0) > 0);

  function tapCell(i: number) {
    const cur = p.house[i];
    if (tool === 'erase') {
      if (cur) { sfx.click(); update((pp) => placeBlock(pp, i, null)); }
      return;
    }
    if (tool && (p.owned[tool] ?? 0) > 0) {
      sfx.place();
      const s = SHOP.find((x) => x.id === tool)!;
      sayEn(s.en);
      update((pp) => { placeBlock(pp, i, tool); checkAchievements(pp); });
      return;
    }
    if (cur) sayEn(SHOP.find((x) => x.id === cur)!.en);
  }

  return (
    <div className="screen house-screen">
      <Hud />
      <div className="tabs">
        <button className={tab === 'build' ? 'on' : ''} onClick={() => setTab('build')}>🔨 בנייה</button>
        <button className={tab === 'shop' ? 'on' : ''} onClick={() => setTab('shop')}>🏪 חנות</button>
      </div>
      {tab === 'build' ? (
        <>
          <Pixi he="בחרו קובייה למטה ולחצו על המגרש כדי לבנות. לחיצה על קובייה תגיד את השם שלה באנגלית!" auto={false} />
          <div className="house-grid" style={{ gridTemplateColumns: `repeat(${HOUSE_W}, 1fr)` }}>
            {Array.from({ length: HOUSE_W * HOUSE_H }, (_, i) => {
              const id = p.house[i];
              const s = id ? SHOP.find((x) => x.id === id) : null;
              return (
                <button key={i} className="cell" onClick={() => tapCell(i)}>
                  {s && <Icon icon={s.icon} size={40} />}
                </button>
              );
            })}
          </div>
          <div className="palette">
            <button className={`pal ${tool === 'erase' ? 'on' : ''}`} onClick={() => setTool('erase')}>🧽<small>מחק</small></button>
            {owned.length === 0 && <span className="muted">אין לך קוביות. קנו בחנות!</span>}
            {owned.map((s) => (
              <button key={s.id} className={`pal ${tool === s.id ? 'on' : ''}`} onClick={() => { setTool(s.id); sayEn(s.en); }}>
                <Icon icon={s.icon} size={36} />
                <small dir="ltr">{s.en} ×{p.owned[s.id]}</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <Pixi he="קונים במטבעות וביהלומים שהרווחתם בלמידה. דברים חדשים נפתחים כשפותחים אזורים!" auto={false} />
          <div className="shop">
            {SHOP.map((s) => {
              const avail = shopAvailable(p, s.id);
              const afford = p.wallet.coins >= s.coins && p.wallet.diamonds >= s.diamonds;
              return (
                <div key={s.id} className={`shop-item card ${avail ? '' : 'locked'}`}>
                  <Icon icon={avail ? s.icon : '🔒'} size={56} />
                  <div className="row"><En><b>{s.en}</b></En>{avail && <SpeakBtn text={s.en} />}</div>
                  <small>{s.he}</small>
                  {avail ? (
                    <Btn color="gold" disabled={!afford} onClick={() => { update((pp) => { buy(pp, s.id); }); sfx.coin(); }}>
                      {s.coins ? `🪙 ${s.coins}` : ''} {s.diamonds ? `💎 ${s.diamonds}` : ''}
                    </Btn>
                  ) : (
                    <small className="muted">נפתח ב{ZONES.find((z) => z.id === s.needsZone)?.name}</small>
                  )}
                  {(p.owned[s.id] ?? 0) > 0 && <small>יש לך: {p.owned[s.id]}</small>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** Backpack: gear from finished missions, achievements and the child's word collection. */
export function Backpack() {
  const p = useProfile();
  const { go } = useStore();
  const ri = rankIndex(p.wallet.xp);
  const gear = ZONES.flatMap((z) => z.units).filter((u) => p.gear.includes(u.id));
  const words = Object.keys(p.progress).filter((id) => ITEM[id] && maxBox(p, id) >= 2).map((id) => ITEM[id]);
  return (
    <div className="screen">
      <Hud />
      <div className="card row center">
        <Hero avatar={p.avatar} size={110} />
        <div className="col">
          <h2>{p.name}</h2>
          <div>דרגה: <En><b>{RANKS[ri].en}</b></En> ({RANKS[ri].he}) · {p.wallet.xp} XP</div>
          {RANKS[ri + 1] && <small className="muted">הדרגה הבאה: {RANKS[ri + 1].en} ב-{RANKS[ri + 1].xp} XP</small>}
          <Btn color="purple" onClick={() => go({ name: 'editHero' })}>✏️ עיצוב הגיבור</Btn>
        </div>
      </div>
      <h3>🎒 הציוד שלי</h3>
      <div className="grid-items">
        {gear.length === 0 && <span className="muted">עוד אין ציוד. השלימו משימות כדי לקבל כלים!</span>}
        {gear.map((u) => (
          <button key={u.id} className="card item-card" onClick={() => sayEn(u.reward.en)}>
            <Icon icon={u.reward.icon} size={52} />
            <En><b>{u.reward.en}</b></En>
            <small>{u.reward.he}</small>
          </button>
        ))}
      </div>
      <h3>🏅 הישגים</h3>
      <div className="grid-items">
        {Object.entries(ACHIEVEMENTS).map(([id, a]) => (
          <div key={id} className={`card item-card ${p.achievements.includes(id) ? '' : 'dim'}`}>
            <Icon icon={p.achievements.includes(id) ? a.icon : '🔒'} size={44} />
            <small>{a.he}</small>
          </div>
        ))}
      </div>
      <h3>📖 המילים שלי ({words.length})</h3>
      <div className="grid-items words">
        {words.length === 0 && <span className="muted">כאן יופיעו המילים שתלמדו.</span>}
        {words.map((w) => (
          <button key={w.id} className={`card word-card ${isKnown(p, w.id) ? 'known' : ''}`} onClick={() => sayEn(w.say ?? w.en)}>
            <Icon icon={w.icon} size={36} />
            <En>{w.kind === 'letter' ? w.en.toUpperCase() + w.en : w.en}</En>
            <small>{w.he}</small>
          </button>
        ))}
      </div>
      <Btn onClick={() => go({ name: 'map' })}>⬅ למפה</Btn>
    </div>
  );
}
