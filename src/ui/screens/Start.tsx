import { useMemo, useState } from 'react';
import type { Avatar } from '../../engine/model';
import { placementQuestions, applyPlacement } from '../../engine/placement';
import { useProfile, useStore } from '../../state/store';
import { sfx } from '../../services/sfx';
import { sayEn } from '../../services/audio';
import { Btn, En, Hero, Icon, LongPress, Pixi, PixiFace, SpeakBtn } from '../common';
import { sayOf } from '../games/choice';

export function Profiles() {
  const { data, selectProfile, go } = useStore();
  return (
    <div className="screen start-screen">
      <div className="start-land" aria-hidden="true">
        <div className="far" /><div className="near" />
        <span className="castle">🏰</span><span className="tree1">🌳</span><span className="tree2">🌲</span>
        <span className="isle">🏝️</span><span className="isle2">☁️</span>
      </div>
      <div className="logo">
        <div className="logo-en" dir="ltr">BLOCK ENGLISH<br />ADVENTURE</div>
        <div className="logo-he">הרפתקת הקוביות</div>
      </div>
      <h2>מי משחק?</h2>
      <div className="profiles">
        {data.profiles.map((p) => (
          <div key={p.id} className="profile-wrap">
            <button className="profile-card" onClick={() => {
              sfx.click();
              selectProfile(p.id);
              go(p.placementDone ? { name: 'world3d' } : { name: 'placement' });
            }}>
              <Hero avatar={p.avatar} size={88} />
              <b>{p.name}</b>
              <small>🪙 {p.wallet.coins} 💎 {p.wallet.diamonds}</small>
            </button>
            <button className="edit-hero" aria-label="עיצוב הגיבור" title="עיצוב הגיבור" onClick={() => { sfx.click(); selectProfile(p.id); go({ name: 'editHero' }); }}>✏️</button>
          </div>
        ))}
        <button className="profile-card new" onClick={() => go({ name: 'newProfile' })}>
          <span className="plus">＋</span>
          <b>שחקן חדש</b>
        </button>
      </div>
      <LongPress onDone={() => go({ name: 'parent' })}>🔒</LongPress>
    </div>
  );
}

const SKINS = ['#f7d7b5', '#f1c27d', '#d9a066', '#a86b3c', '#6b4423'];
const HAIRS = ['#2b1a0e', '#6b3b1f', '#d9a441', '#c0392b', '#111111', '#e8e8e8'];
const SHIRTS = ['#2e86de', '#27ae60', '#e74c3c', '#9b59d0', '#f39c12', '#16a085', '#ff7eb6'];
const PANTS = ['#34495e', '#2c3e50', '#795548', '#1e3a8a', '#555555'];

/** Hero designer: colours for skin, hair, shirt and pants, with a live preview. */
export function AvatarMaker({ a, setA }: { a: Avatar; setA: (a: Avatar) => void }) {
  const row = (label: string, list: string[], key: keyof Avatar) => (
    <div className="swatch-row">
      <span>{label}</span>
      {list.map((c) => (
        <button key={c} className={`swatch ${a[key] === c ? 'on' : ''}`} style={{ background: c }} onClick={() => { sfx.click(); setA({ ...a, [key]: c }); }} aria-label={label} />
      ))}
    </div>
  );
  return (
    <div className="avatar-maker card">
      <div className="avatar-preview"><Hero avatar={a} size={180} /></div>
      <div className="col">
        {row('עור', SKINS, 'skin')}
        {row('שיער', HAIRS, 'hair')}
        {row('חולצה', SHIRTS, 'shirt')}
        {row('מכנסיים', PANTS, 'pants')}
      </div>
    </div>
  );
}

/** Edit an existing hero: name and look. Progress is not touched. */
export function EditHero() {
  const p = useProfile();
  const { update, go } = useStore();
  const [name, setName] = useState(p.name);
  const [a, setA] = useState<Avatar>(p.avatar);
  return (
    <div className="screen start-screen">
      <Pixi he="כאן אפשר לשנות את השם ואת המראה של הגיבור. ההתקדמות נשארת כמו שהיא!" />
      <input className="name-input" value={name} maxLength={14} onChange={(e) => setName(e.target.value)} placeholder="שם הגיבור" />
      <AvatarMaker a={a} setA={setA} />
      <div className="row center">
        <Btn color="stone" onClick={() => go({ name: 'backpack' })}>ביטול</Btn>
        <Btn big color="gold" disabled={!name.trim()} onClick={() => { update((x) => { x.name = name.trim(); x.avatar = a; }); sfx.unlock(); go({ name: 'backpack' }); }}>שמירה ✓</Btn>
      </div>
    </div>
  );
}

export function NewProfile() {
  const { createProfile, go } = useStore();
  const [name, setName] = useState('');
  const [step, setStep] = useState(0);
  const [a, setA] = useState<Avatar>({ skin: SKINS[1], hair: HAIRS[0], shirt: SHIRTS[0], pants: PANTS[0] });
  return (
    <div className="screen start-screen">
      {step === 0 ? (
        <>
          <Pixi he="שלום! אני פיקסי 🧚 איך יקראו לגיבור שלך? (אפשר בעברית או באנגלית)" />
          <input className="name-input" value={name} maxLength={14} onChange={(e) => setName(e.target.value)} placeholder="שם הגיבור" autoFocus />
          <div className="row center">
            <Btn color="stone" onClick={() => go({ name: 'profiles' })}>חזרה</Btn>
            <Btn big disabled={!name.trim()} onClick={() => setStep(1)}>הבא ⬅</Btn>
          </div>
        </>
      ) : (
        <>
          <Pixi he={`יופי, ${name}! עכשיו בחרו איך הגיבור נראה`} />
          <AvatarMaker a={a} setA={setA} />
          <div className="row center">
            <Btn color="stone" onClick={() => setStep(0)}>חזרה</Btn>
            <Btn big color="gold" onClick={() => { createProfile(name.trim(), a); sfx.unlock(); go({ name: 'placement' }); }}>יוצאים להרפתקה! 🚀</Btn>
          </div>
        </>
      )}
    </div>
  );
}

/** Friendly placement check: climbs levels while the child succeeds, stops after 2 mistakes in a level. */
export function Placement() {
  const p = useProfile();
  const { update, go } = useStore();
  const levels = useMemo(() => placementQuestions(), []);
  const [phase, setPhase] = useState<'intro' | 'q' | 'end'>('intro');
  const [lv, setLv] = useState(0);
  const [qi, setQi] = useState(0);
  const [right, setRight] = useState(0);
  const [wrongs, setWrongs] = useState(0);
  const [reached, setReached] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  function finish(level: number) {
    setReached(level);
    update((pp) => applyPlacement(pp, level));
    sfx.win();
    setPhase('end');
  }
  function answer(id: string) {
    if (picked) return;
    const q = levels[lv][qi];
    const ok = id === q.item.id;
    setPicked(id);
    ok ? sfx.correct() : sfx.click();
    setTimeout(() => {
      setPicked(null);
      const r = right + (ok ? 1 : 0), w = wrongs + (ok ? 0 : 1);
      if (w >= 2) return finish(lv); // this level is too hard: start here
      if (r >= 3) {
        if (lv + 1 >= levels.length) return finish(lv + 1);
        setLv(lv + 1); setQi(0); setRight(0); setWrongs(0);
        return;
      }
      setRight(r); setWrongs(w); setQi(qi + 1);
    }, 700);
  }

  if (phase === 'intro')
    return (
      <div className="screen start-screen">
        <Hero avatar={p.avatar} size={120} />
        <Pixi he={`${p.name}, לפני שיוצאים לדרך, בוא נראה מה אתה כבר יודע באנגלית. זה לא מבחן ואין פה טעויות! אם לא יודעים, פשוט בוחרים משהו.`} />
        <div className="row center">
          <Btn big onClick={() => setPhase('q')}>בוא נתחיל! ⬅</Btn>
          <Btn color="stone" onClick={() => finish(0)}>אני לא יודע אנגלית עדיין, להתחיל מההתחלה</Btn>
        </div>
      </div>
    );

  if (phase === 'end')
    return (
      <div className="screen start-screen">
        <PixiFace size={100} bounce />
        <h2>מעולה! 🎉</h2>
        <p className="big-line">
          {reached === 0 ? 'מתחילים מההתחלה: האותיות ביער!' : `מצאתי בשבילך את נקודת ההתחלה המושלמת. אזורים שכבר אתה מכיר פתוחים במפה.`}
        </p>
        <div className="row center">
          <Btn big color="gold" onClick={() => go({ name: 'world3d' })}>🌍 יוצאים לעולם ההרפתקאות!</Btn>
          <Btn color="stone" onClick={() => go({ name: 'map' })}>משימות קלאסיות</Btn>
        </div>
      </div>
    );

  const q = levels[lv][qi];
  return (
    <div className="screen">
      <div className="placement-steps">{levels.map((_, k) => <span key={k} className={k < lv ? 'done' : k === lv ? 'now' : ''}>⭐</span>)}</div>
      <div className="game" key={`${lv}-${qi}`}>
        {q.mode === 'listen' ? (
          <>
            <Pixi he="הקשיבו ובחרו את התמונה" auto={false} />
            <div className="prompt"><SpeakBtn text={sayOf(q.item)} big autoPlay /></div>
            <div className="options icons">
              {q.options.map((o) => (
                <button key={o.id} className={`option ${picked === o.id ? 'selected' : ''}`} onClick={() => answer(o.id)}><Icon icon={o.icon} size={92} /></button>
              ))}
            </div>
          </>
        ) : (
          <>
            <Pixi he="קראו ובחרו את התמונה המתאימה" auto={false} />
            <div className="prompt"><En className={q.item.kind === 'sentence' ? 'sentence-big' : 'word-big'}>{q.item.en}</En></div>
            <div className="options icons">
              {q.options.map((o) => (
                <button key={o.id} className={`option ${picked === o.id ? 'selected' : ''}`} onClick={() => { answer(o.id); }}><Icon icon={o.icon} size={92} /></button>
              ))}
            </div>
          </>
        )}
        <button className="link-btn" onClick={() => { sayEn(''); answer('__skip'); }}>לא יודע 🤷</button>
      </div>
    </div>
  );
}
