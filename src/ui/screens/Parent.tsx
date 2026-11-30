import { useEffect, useMemo, useState } from 'react';
import { ITEM, ZONES, findUnit } from '../../content';
import type { Profile } from '../../engine/model';
import { newProfile, today } from '../../engine/model';
import { isHard, isKnown, learnedCount, masteredCount, maxBox, totals, unitProgress } from '../../engine/srs';
import { useStore } from '../../state/store';
import { exportBackup, hashPin, newSalt, parseBackup } from '../../services/storage';
import { hebrewVoiceAvailable, rankedEnglishVoices, recognitionSupported, sayEn } from '../../services/audio';
import { Bar, Btn, En, Hero, Icon } from '../common';
import { SKILLS, type Skill } from '../../content';
import { WORLDS } from '../../content/worlds';
import { ensureWorld, mastery } from '../../engine/world';

export function Parent() {
  const { data, setParent, go } = useStore();
  const [ok, setOk] = useState(false);
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState('');
  const hasPin = !!data.parent.pinHash;

  async function submit() {
    setErr('');
    if (!/^\d{4}$/.test(pin)) return setErr('הקוד צריך להיות 4 ספרות');
    if (!hasPin) {
      if (pin !== pin2) return setErr('הקודים לא זהים');
      const salt = newSalt();
      setParent({ salt, pinHash: await hashPin(pin, salt) });
      setOk(true);
    } else {
      const h = await hashPin(pin, data.parent.salt!);
      if (h === data.parent.pinHash) setOk(true);
      else setErr('קוד שגוי');
    }
  }

  if (!ok)
    return (
      <div className="screen parent-screen center-screen">
        <div className="card modal">
          <h2>🔒 אזור הורים</h2>
          <p>{hasPin ? 'הקלידו את קוד ההורים' : 'ברוכים הבאים! בחרו קוד הורים בן 4 ספרות. הקוד שומר שהילדים לא ישנו הגדרות בטעות.'}</p>
          <input className="pin" type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" autoFocus />
          {!hasPin && <input className="pin" type="password" inputMode="numeric" maxLength={4} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} placeholder="שוב" />}
          {err && <div className="err">{err}</div>}
          <div className="row center">
            <Btn color="stone" onClick={() => go({ name: 'profiles' })}>חזרה</Btn>
            <Btn onClick={submit}>כניסה</Btn>
          </div>
          {hasPin && <small className="muted">שכחתם את הקוד? אפשר לאפס אותו רק על ידי מחיקת נתוני האתר בדפדפן (זה מוחק גם את ההתקדמות, לכן מומלץ לשמור גיבוי).</small>}
        </div>
      </div>
    );
  return <ParentArea />;
}

function ParentArea() {
  const { data, go } = useStore();
  const [tab, setTab] = useState<'report' | 'settings' | 'manage'>('report');
  const [sel, setSel] = useState<string | null>(data.profiles[0]?.id ?? null);
  const p = data.profiles.find((x) => x.id === sel) ?? null;
  return (
    <div className="screen parent-screen">
      <div className="parent-head">
        <h1>אזור הורים</h1>
        <Btn color="stone" onClick={() => go({ name: 'profiles' })}>יציאה ⬅</Btn>
      </div>
      <div className="kids">
        {data.profiles.map((k) => (
          <button key={k.id} className={`kid ${k.id === sel ? 'on' : ''}`} onClick={() => setSel(k.id)}>
            <Hero avatar={k.avatar} size={40} /> {k.name}
          </button>
        ))}
        {data.profiles.length === 0 && <span className="muted">עדיין אין שחקנים.</span>}
      </div>
      <div className="tabs">
        <button className={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>📊 דוח התקדמות</button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>⚙️ הגדרות</button>
        <button className={tab === 'manage' ? 'on' : ''} onClick={() => setTab('manage')}>🗂️ ניהול וגיבוי</button>
      </div>
      {tab === 'report' && (p ? <Report p={p} /> : <p>בחרו ילד.</p>)}
      {tab === 'settings' && <SettingsTab p={p} />}
      {tab === 'manage' && <Manage p={p} />}
    </div>
  );
}

const SKILL_HE: Record<Skill, string> = { listen: 'האזנה', meaning: 'הבנת משמעות', phonics: 'פונטיקה (צלילים)', read: 'קריאה בלי תמונה', speak: 'דיבור', write: 'כתיבה', use: 'שימוש בהקשר' };
const SKILL_INFO: Record<Skill, string> = {
  listen: 'מזהה מילה מתוך שמע', meaning: 'מתאים מילה למשמעות (עם תמונה)', phonics: 'מזהה צלילי אותיות ומחבר אותם',
  read: 'מזהה מילה כתובה בלי תמונה ובלי קול', speak: 'אמר את המילה וזיהוי הדיבור זיהה אותה', write: 'כותב או משלים את האיות', use: 'מבין הוראות, משפטים, סיפורים ושיחות',
};
const KIND_HE = { unit: 'משימה', boss: 'אתגר בוס', review: 'חזרה', placement: 'בדיקת רמה' };
const CAT_HE: Record<string, string> = {
  letters: 'אותיות', nature: 'טבע', numbers: 'מספרים', colors: 'צבעים', objects: 'חפצים', farm: 'חיות חווה', fruit: 'פירות', food: 'אוכל',
  tools: 'כלי עבודה', materials: 'חומרים', verbs: 'פעלים', places: 'מקומות', wild: 'חיות בר', family: 'משפחה', adjectives: 'תארים',
  body: 'גוף', preps: 'מילות יחס', castle: 'טירה', talk: 'שיחה', s_have: 'משפטי I have', s_want: 'משפטי I want', s_is: 'משפטי תיאור',
  s_this: 'משפטי This is / I like', s_can: 'משפטי I can', s_where: 'שאלות Where is', s_prep: 'משפטי מיקום', s_give: 'משפטי בקשה',
  shapes: 'צורות', days: 'ימי השבוע', months: 'חודשים', seasons: 'עונות', time: 'זמנים', clock: 'השעון', weather: 'מזג אוויר', tens: 'מספרים עד 100',
  sea: 'חיות ים', birds: 'ציפורים', insects: 'חרקים', vegetables: 'ירקות', meals: 'ארוחות ומשקאות', kitchen: 'כלי מטבח', clothes: 'בגדים',
  toys: 'צעצועים', school: 'בית ספר', body2: 'גוף', emotions: 'רגשות', jobs: 'מקצועות', rooms: 'חדרים', verbs2: 'פעלים',
  s_am: 'am / is / are', s_neg: 'שלילה', s_has: 'has / likes', s_an: 'a / an ורבים', s_present: 'הווה פשוט', s_questions: 'שאלות',
};

function Report({ p }: { p: Profile }) {
  const ids = Object.keys(p.progress).filter((id) => ITEM[id]);
  const learned = learnedCount(p);
  const known = ids.filter((id) => isKnown(p, id)).length;
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 864e5);
    const key = today(d.getTime());
    return { key, label: `${d.getDate()}/${d.getMonth() + 1}`, min: Math.round((p.daily[key]?.sec ?? 0) / 60) };
  });
  const week = days.slice(7).reduce((s, d) => s + d.min, 0);
  const maxMin = Math.max(10, ...days.map((d) => d.min));
  const current = ZONES.filter((z) => p.zones[z.id]?.unlocked).pop();

  const skills = SKILLS.map((s) => {
    let c = 0, w = 0, boxes = 0, n = 0;
    for (const id of ids) {
      const st = p.progress[id][s];
      if (!st) continue;
      c += st.c; w += st.w; boxes += st.box; n++;
    }
    return { s, n, acc: c + w ? c / (c + w) : 0, level: n ? boxes / (n * 5) : 0, answers: c + w };
  });

  const hard = ids.filter((id) => isHard(p, id)).slice(0, 12);
  const cats = useMemo(() => {
    const m: Record<string, { c: number; w: number }> = {};
    for (const id of ids) { const t = totals(p, id); const k = ITEM[id].cat; m[k] ??= { c: 0, w: 0 }; m[k].c += t.c; m[k].w += t.w; }
    return Object.entries(m).filter(([, v]) => v.c + v.w >= 6 && v.w / (v.c + v.w) > 0.3).map(([k, v]) => ({ k, rate: v.w / (v.c + v.w) }));
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps

  // estimated level, strengths and weaknesses
  const ws = ensureWorld(p);
  const topWorld = WORLDS.filter((w) => ws.unlocked.includes(w.id)).pop();
  const level = learned < 40 ? 'מתחיל: מכיר אותיות ומילים ראשונות' : learned < 150 ? 'Pre-A1: אוצר מילים בסיסי' : learned < 300 ? 'A1 התחלתי: מילים ומשפטים פשוטים' : 'A1: מבין משפטים, קורא סיפורים קצרים';
  const catStats = (() => {
    const m: Record<string, { c: number; w: number }> = {};
    for (const id of ids) { const t = totals(p, id); const k = ITEM[id].cat; m[k] ??= { c: 0, w: 0 }; m[k].c += t.c; m[k].w += t.w; }
    return Object.entries(m).filter(([, v]) => v.c + v.w >= 8).map(([k, v]) => ({ k, acc: v.c / (v.c + v.w) })).sort((a, b) => b.acc - a.acc);
  })();
  const strong = catStats.slice(0, 3).filter((c) => c.acc >= 0.8);
  const weakCats = catStats.slice(-3).filter((c) => c.acc < 0.75).reverse();
  const recs: string[] = [];
  const sk = Object.fromEntries(skills.map((s) => [s.s, s]));
  if (weakCats.length) recs.push(`לתרגל יחד: ${weakCats.map((c) => CAT_HE[c.k] ?? c.k).join(', ')}. אפשר לחפש את המילים בבית ולשאול "What is this?".`);
  if (sk.speak.answers < 5) recs.push(p.settings.speech ? 'לעודד את הילד לדבר בקול במשימות הדיבור.' : 'כדאי לעודד את הילד לומר את המילים בקול. אפשר להפעיל זיהוי דיבור בהגדרות.');
  if (sk.phonics.answers >= 5 && sk.phonics.acc < 0.7) recs.push('הצלילים עוד מאתגרים: כדאי להגיד יחד צלילים (sss, mmm) ולחבר אותם למילים קצרות כמו s-u-n.');
  if (sk.read.answers >= 5 && sk.read.acc < 0.7) recs.push('הקריאה בלי תמונה עוד מאתגרת: כדאי לכתוב מילים קצרות על פתקים ולשחק "מה כתוב כאן?".');
  if (sk.write.answers >= 5 && sk.write.acc < 0.7) recs.push('האיות עוד מאתגר: כדאי לכתוב יחד מילים קצרות (cat, dog, sun).');
  if (sk.listen.answers >= 5 && sk.listen.acc < 0.7) recs.push('ההקשבה מאתגרת: כדאי להשמיע מילים ושירים קצרים באנגלית.');
  if (week < 30) recs.push('15 דקות ביום, רוב ימי השבוע, עדיפות על פני מפגש ארוך אחד.');
  if (!recs.length) recs.push('הילד מתקדם יפה! כדאי לשאול אותו מה למד היום ולבקש שילמד אתכם מילה.');

  return (
    <div className="report">
      <div className="card">
        <h3>🎯 רמה משוערת</h3>
        <p className="big-line">{level}</p>
        <small className="muted">ההערכה מבוססת על מספר המילים שנלמדו ועל ההצלחה בשאלות. היא נותנת כיוון, ואינה מבחן רשמי.</small>
        {strong.length > 0 && <p>💪 תחומים חזקים: {strong.map((c) => `${CAT_HE[c.k] ?? c.k} (${Math.round(c.acc * 100)}%)`).join(', ')}</p>}
        {weakCats.length > 0 && <p>🌱 תחומים לחיזוק: {weakCats.map((c) => `${CAT_HE[c.k] ?? c.k} (${Math.round(c.acc * 100)}%)`).join(', ')}</p>}
        <h3>💡 המלצות</h3>
        <ul>{recs.map((r, i) => <li key={i}>{r}</li>)}</ul>
      </div>
      <div className="card">
        <h3>🌍 התקדמות בעולם ההרפתקאות</h3>
        <p>עולם נוכחי: {topWorld?.name ?? '-'} · בוסים שנוצחו: {ws.bossDone.length}/{WORLDS.length} · משימות שהושלמו: {Object.values(ws.quests).filter((q) => q.status === 'done').length} · תיבות שנפתחו: {ws.chests.length}</p>
        {WORLDS.map((w) => (
          <div key={w.id} className="skill-row">
            <span className="skill-name">{w.name}</span>
            <Bar value={mastery(p, w)} color="#7e57c2" />
            <small>{!ws.unlocked.includes(w.id) ? 'נעול' : `${Math.round(mastery(p, w) * 100)}% מהמילים נלמדו${ws.bossDone.includes(w.id) ? ' · בוס ✓' : ''}`}</small>
          </div>
        ))}
      </div>
      <div className="tiles4">
        <div className="card stat"><b>{learned}</b><span>מילים ומשפטים שנלמדו</span></div>
        <div className="card stat"><b>{known}</b><span>מוכרים היטב (חזרו נכון כמה ימים)</span></div>
        <div className="card stat"><b>{masteredCount(p)}</b><span>שליטה מוכחת (2 כישורים, בימים שונים)</span></div>
        <div className="card stat"><b>{week}</b><span>דקות למידה ב-7 הימים האחרונים</span></div>
        <div className="card stat"><b>{current ? current.icon + ' ' + current.name : '-'}</b><span>האזור הנוכחי</span></div>
      </div>

      <div className="card">
        <h3>זמן למידה ב-14 הימים האחרונים (דקות)</h3>
        <div className="chart">
          {days.map((d) => (
            <div key={d.key} className="chart-col" title={`${d.min} דקות`}>
              <span className="chart-val">{d.min || ''}</span>
              <div className="chart-bar" style={{ height: `${(d.min / maxMin) * 100}%` }} />
              <small>{d.label}</small>
            </div>
          ))}
        </div>
        <small className="muted">יעד יומי: {p.settings.dailyMin ? `${p.settings.dailyMin} דקות` : 'ללא הגבלה'}</small>
      </div>

      <div className="card">
        <h3>רמה לפי כישור</h3>
        {skills.map((s) => (
          <div key={s.s} className="skill-row">
            <span className="skill-name" title={SKILL_INFO[s.s]}>{SKILL_HE[s.s]}</span>
            <Bar value={s.level} color="#2e86de" />
            <small>{s.answers ? `${Math.round(s.acc * 100)}% הצלחה ב-${s.answers} תשובות` : 'עדיין אין נתונים'}</small>
          </div>
        ))}
        <small className="muted">כל כישור נמדד בנפרד לכל מילה. דיבור נמדד רק כשזיהוי הדיבור מופעל, ונבדק רק שהמילה זוהתה, לא איכות ההגייה. בלי זיהוי, הילד מתרגל "הקשב וחזור" והניסיון לא נמדד.</small>
      </div>

      <div className="card">
        <h3>כדאי לתרגל יחד</h3>
        {hard.length === 0 && cats.length === 0 && <p>אין כרגע מילים או נושאים שבהם יש קושי מיוחד. 👍</p>}
        {cats.length > 0 && <p>נושאים עם יותר טעויות: {cats.map((c) => `${CAT_HE[c.k] ?? c.k} (${Math.round(c.rate * 100)}% טעויות)`).join(', ')}</p>}
        <div className="grid-items words">
          {hard.map((id) => (
            <button key={id} className="card word-card" onClick={() => sayEn(ITEM[id].say ?? ITEM[id].en)}>
              <Icon icon={ITEM[id].icon} size={32} />
              <En>{ITEM[id].en}</En>
              <small>{ITEM[id].he}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>התקדמות באזורים</h3>
        {ZONES.map((z) => {
          const st = p.zones[z.id];
          const done = z.units.filter((u) => p.units[u.id]?.done).length;
          return (
            <div key={z.id} className="skill-row">
              <span className="skill-name">{z.icon} {z.name}</span>
              <Bar value={z.units.reduce((s, u) => s + unitProgress(p, u), 0) / z.units.length} />
              <small>{!st?.unlocked ? 'נעול' : `${done}/${z.units.length} משימות${st.bossDone ? ' · בוס ✓' : ''}`}</small>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>היסטוריית משימות</h3>
        <table className="history">
          <thead><tr><th>תאריך</th><th>סוג</th><th>מה</th><th>משך</th><th>תשובות נכונות</th></tr></thead>
          <tbody>
            {p.sessions.slice(0, 40).map((s, i) => (
              <tr key={i}>
                <td>{new Date(s.end).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                <td>{KIND_HE[s.kind]}{s.kind === 'boss' ? (s.passed ? ' ✓' : ' ✗') : ''}</td>
                <td>{s.unit ? findUnit(s.unit).unit.title : s.zone ? ZONES.find((z) => z.id === s.zone)?.name : '-'}</td>
                <td>{Math.max(1, Math.round((s.end - s.start) / 60000))} ד׳</td>
                <td>{s.correct}/{s.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {p.sessions.length === 0 && <p className="muted">עדיין אין משימות.</p>}
      </div>
    </div>
  );
}

function SettingsTab({ p }: { p: Profile | null }) {
  const { updateProfileById, data, setDevice } = useStore();
  const voices = rankedEnglishVoices();
  const set = (fn: (x: Profile) => void) => p && updateProfileById(p.id, fn);

  return (
    <div className="settings">
      {p && (
        <div className="card">
          <h3>הגדרות עבור {p.name}</h3>
          <label className="set-row">זמן לימוד יומי
            <select value={p.settings.dailyMin} onChange={(e) => set((x) => { x.settings.dailyMin = Number(e.target.value); })}>
              {[10, 15, 20, 30, 45].map((m) => <option key={m} value={m}>{m} דקות</option>)}
              <option value={0}>ללא הגבלה</option>
            </select>
          </label>
          <label className="set-row">כשהזמן נגמר
            <select value={p.settings.lockAtLimit ? '1' : '0'} onChange={(e) => set((x) => { x.settings.lockAtLimit = e.target.value === '1'; })}>
              <option value="0">רק תזכורת עדינה</option>
              <option value="1">המשימות ננעלות עד מחר (הבית נשאר פתוח)</option>
            </select>
          </label>
          <label className="set-row">קצב (רמת קושי)
            <select value={p.settings.pace} onChange={(e) => set((x) => { x.settings.pace = Number(e.target.value); })}>
              <option value={4}>רגוע: 4 מילים חדשות בכל סיבוב</option>
              <option value={6}>רגיל: 6 מילים חדשות</option>
              <option value={8}>מהיר: 8 מילים חדשות</option>
            </select>
          </label>
          <div className="set-row">
            <span>זיהוי דיבור (המיקרופון בודק את ההגייה)</span>
            <select value={p.settings.speech ? '1' : '0'} disabled={!recognitionSupported()} onChange={(e) => set((x) => { x.settings.speech = e.target.value === '1'; })}>
              <option value="0">כבוי: הקשב וחזור, בלי מיקרופון</option>
              <option value="1">פעיל</option>
            </select>
          </div>
          <small className="muted">
            {!recognitionSupported()
              ? 'הדפדפן הזה לא תומך בזיהוי דיבור. מומלץ Chrome או Edge.'
              : 'שימו לב: בדפדפן הזה הקול של הילד נשלח לשרתי יצרן הדפדפן (Google ב-Chrome, Microsoft ב-Edge, Apple ב-Safari) לצורך זיהוי בלבד. לא נשמרות הקלטות במשחק.'}
          </small>
        </div>
      )}
      <div className="card">
        <h3>הגדרות המכשיר (לכל השחקנים)</h3>
        <label className="set-row">קול באנגלית
          <select value={data.device.voiceURI ?? ''} onChange={(e) => setDevice({ voiceURI: e.target.value || undefined })}>
            <option value="">אוטומטי (הקול הטוב ביותר במכשיר{voices[0] ? `: ${voices[0].name}` : ''})</option>
            {voices.map((v, i) => <option key={v.voiceURI} value={v.voiceURI}>{i < 3 ? '⭐ ' : ''}{v.name} ({v.lang})</option>)}
          </select>
          <Btn color="blue" onClick={() => sayEn('Hello! A, B, C. The cow is brown.')}>🔊 בדיקה</Btn>
        </label>
        <label className="set-row">מהירות דיבור
          <input type="range" min={0.6} max={1.1} step={0.05} value={data.device.rate} onChange={(e) => setDevice({ rate: Number(e.target.value) })} />
          <span>{data.device.rate.toFixed(2)}</span>
        </label>
        <label className="set-row">הקראה אוטומטית של ההוראות בעברית
          <select value={data.device.heVoice ? '1' : '0'} onChange={(e) => setDevice({ heVoice: e.target.value === '1' })}>
            <option value="0">כבוי (ההוראות כתובות, ויש כפתור הקראה)</option>
            <option value="1">פעיל</option>
          </select>
        </label>
        <small className="muted">טיפ: הקולות הטבעיים ביותר נמצאים בדפדפן Edge, בקולות שבשמם מופיע "Natural". ב-Chrome מומלץ הקול "Google US English".</small>
        {!hebrewVoiceAvailable() && <small className="muted">לא נמצא קול עברי במכשיר הזה, ולכן הקראה בעברית לא תישמע.</small>}
        <label className="set-row">צלילי משחק
          <select value={data.device.sfx ? '1' : '0'} onChange={(e) => setDevice({ sfx: e.target.value === '1' })}>
            <option value="1">פעיל</option>
            <option value="0">כבוי</option>
          </select>
        </label>
      </div>
    </div>
  );
}

function Confirm({ text, onYes, onNo }: { text: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="overlay">
      <div className="card modal">
        <p className="big-line">{text}</p>
        <div className="row center">
          <Btn color="red" onClick={onYes}>כן</Btn>
          <Btn color="stone" onClick={onNo}>ביטול</Btn>
        </div>
      </div>
    </div>
  );
}

function Manage({ p }: { p: Profile | null }) {
  const { data, updateProfileById, deleteProfile, replaceAll, setParent } = useStore();
  const [ask, setAsk] = useState<{ text: string; fn: () => void } | null>(null);
  const [name, setName] = useState(p?.name ?? '');
  const [zone, setZone] = useState(ZONES[0].id);
  const [msg, setMsg] = useState('');
  const [newPin, setNewPin] = useState('');
  useEffect(() => setName(p?.name ?? ''), [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function download() {
    const blob = new Blob([exportBackup(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `english-adventure-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  function upload(f: File) {
    f.text().then((t) => {
      try {
        const d = parseBackup(t);
        setAsk({ text: `לשחזר את הגיבוי? הנתונים הנוכחיים במכשיר יוחלפו (${d.profiles.length} שחקנים בגיבוי).`, fn: () => replaceAll({ ...d, parent: data.parent }) });
      } catch {
        setMsg('הקובץ לא נראה כמו גיבוי של המשחק.');
      }
    });
  }

  return (
    <div className="settings">
      {ask && <Confirm text={ask.text} onYes={() => { ask.fn(); setAsk(null); setMsg('בוצע ✓'); }} onNo={() => setAsk(null)} />}
      {msg && <div className="card ok-msg">{msg}</div>}
      {p && (
        <div className="card">
          <h3>ניהול השחקן {p.name}</h3>
          <label className="set-row">שם
            <input value={name} maxLength={14} onChange={(e) => setName(e.target.value)} />
            <Btn onClick={() => { updateProfileById(p.id, (x) => { x.name = name.trim() || x.name; }); setMsg('השם עודכן ✓'); }}>שמירה</Btn>
          </label>
          <label className="set-row">אזור
            <select value={zone} onChange={(e) => setZone(e.target.value)}>
              {ZONES.map((z) => <option key={z.id} value={z.id}>{z.icon} {z.name}</option>)}
            </select>
            <Btn color="blue" onClick={() => setAsk({ text: `לפתוח את ${ZONES.find((z) => z.id === zone)!.name} עבור ${p.name}?`, fn: () => updateProfileById(p.id, (x) => { x.zones[zone] = { ...(x.zones[zone] ?? { bossDone: false, bossBest: 0 }), unlocked: true }; }) })}>פתיחה ידנית</Btn>
            <Btn color="red" onClick={() => setAsk({ text: `לאפס את ההתקדמות ב${ZONES.find((z) => z.id === zone)!.name}? המילים של האזור יתחילו מחדש.`, fn: () => updateProfileById(p.id, (x) => {
              const z = ZONES.find((zz) => zz.id === zone)!;
              for (const u of z.units) { delete x.units[u.id]; for (const id of [...u.items, ...(u.stories ?? []), ...(u.dialogues ?? [])]) delete x.progress[id]; }
              if (x.zones[zone]) x.zones[zone] = { unlocked: x.zones[zone].unlocked, bossDone: false, bossBest: 0 };
            }) })}>איפוס אזור</Btn>
          </label>
          <div className="row">
            <Btn color="purple" onClick={() => setAsk({ text: `להריץ שוב את בדיקת הרמה עבור ${p.name}? ההתקדמות הקיימת נשמרת.`, fn: () => updateProfileById(p.id, (x) => { x.placementDone = false; }) })}>בדיקת רמה מחדש</Btn>
            <Btn color="red" onClick={() => setAsk({ text: `לאפס את כל ההתקדמות של ${p.name}? זה לא הפיך (אפשר לשמור גיבוי קודם).`, fn: () => updateProfileById(p.id, (x) => { const fresh = newProfile(x.name, x.avatar, x.id); Object.assign(x, fresh, { settings: x.settings }); }) })}>איפוס מלא</Btn>
            <Btn color="red" onClick={() => setAsk({ text: `למחוק את השחקן ${p.name} לגמרי?`, fn: () => deleteProfile(p.id) })}>מחיקת שחקן</Btn>
          </div>
          <small className="muted">מילים שנלמדו: {learnedCount(p)} · פריטים שנראו: {Object.keys(p.progress).filter((id) => ITEM[id] && maxBox(p, id) >= 0).length}</small>
        </div>
      )}
      <div className="card">
        <h3>גיבוי והעברה למכשיר אחר</h3>
        <p>ההתקדמות נשמרת רק במכשיר הזה. כדי להעביר למכשיר אחר: מורידים קובץ גיבוי כאן, ופותחים אותו באזור ההורים במכשיר השני.</p>
        <div className="row">
          <Btn color="blue" onClick={download}>⬇️ הורדת גיבוי</Btn>
          <label className="btn btn-stone file-btn">⬆️ שחזור מגיבוי<input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
        </div>
      </div>
      <div className="card">
        <h3>שינוי קוד הורים</h3>
        <div className="set-row">
          <input className="pin" type="password" inputMode="numeric" maxLength={4} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} placeholder="קוד חדש" />
          <Btn disabled={newPin.length !== 4} onClick={async () => { const salt = newSalt(); setParent({ salt, pinHash: await hashPin(newPin, salt) }); setNewPin(''); setMsg('הקוד עודכן ✓'); }}>עדכון</Btn>
        </div>
      </div>
    </div>
  );
}
