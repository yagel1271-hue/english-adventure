import { exposeForTests } from '../../services/testhooks';
import { Blend, Decode, SoundIntro, SoundPick, Spell } from '../games/phonics';
import { useRef, useState } from 'react';
import { ACHIEVEMENTS, applyResult, awardSpeaker, finishRun, type Gain, type RunOutcome, zeroGain } from '../../engine/progress';
import { gameFor, planBoss, planReview, planUnitRun, type Result, type Task } from '../../engine/generator';
import { ITEM, RANKS, ZONE_BY_ID, findUnit } from '../../content';
import { maxBox } from '../../engine/srs';
import { today } from '../../engine/model';
import { useProfile, useStore, type Screen } from '../../state/store';
import { sfx } from '../../services/sfx';
import { stopSpeech } from '../../services/audio';
import { Bar, Btn, En, Icon, PixiFace, SpeakBtn, Stars } from '../common';
import { Choice, Intro, Match, Memory, Rhyme } from '../games/choice';
import { Build, DialogueGame, Instruction, Missing, Speak, StoryGame } from '../games/more';

type RunScreen = Extract<Screen, { name: 'run' }>;

export function Run({ screen }: { screen: RunScreen }) {
  const profile = useProfile();
  const { update, go } = useStore();
  const [tasks, setTasks] = useState<Task[]>(() => {
    if (screen.mode === 'boss') return planBoss(profile, ZONE_BY_ID[screen.zoneId!]).tasks;
    if (screen.mode === 'review') return planReview(profile).tasks;
    return planUnitRun(profile, findUnit(screen.unitId!).unit).tasks;
  });
  const [i, setI] = useState(0);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [gain, setGain] = useState<Gain>(zeroGain());
  const [pop, setPop] = useState<{ k: number; text: string } | null>(null);
  const [outcome, setOutcome] = useState<RunOutcome | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const requeued = useRef(new Set<string>());
  const start = useRef(Date.now());
  const stepStart = useRef(Date.now());
  const xpBefore = useRef(profile.wallet.xp);

  const back: Screen = screen.mode === 'review' ? { name: 'map' } : { name: 'zone', zoneId: screen.zoneId! };
  const isBoss = screen.mode === 'boss';
  const zone = screen.zoneId ? ZONE_BY_ID[screen.zoneId] : undefined;
  const unit = screen.unitId ? findUnit(screen.unitId).unit : undefined;

  function onDone(results: Result[], extra?: { attempt?: boolean; spoke?: boolean }) {
    const now = Date.now();
    const secs = Math.min(90, (now - stepStart.current) / 1000);
    stepStart.current = now;
    let g = zeroGain();
    const extraTasks: Task[] = [];
    update((p) => {
      for (const r of results) {
        const gg = applyResult(p, r, now);
        g = { coins: g.coins + gg.coins, diamonds: g.diamonds + gg.diamonds, xp: g.xp + gg.xp };
        // a mistake: practise this item once more at the end of the run (easier game)
        if (!r.correct && !isBoss && ITEM[r.id] && !requeued.current.has(r.id)) {
          requeued.current.add(r.id);
          const allowed = unit?.games ?? ['listen', 'picture', 'firstLetter', 'sentenceChoice'];
          const t = gameFor(ITEM[r.id], 0, allowed, Math.random);
          if (t) extraTasks.push(t);
        }
      }
      if (extra?.attempt) { p.wallet.coins += 3; g.coins += 3; }
      if (extra?.spoke) awardSpeaker(p);
      const d = (p.daily[today(now)] ??= { sec: 0, correct: 0, total: 0 });
      d.sec += secs;
    });
    const c = results.filter((r) => r.correct).length;
    const sc = { correct: score.correct + c, total: score.total + results.length };
    setScore(sc);
    const total = { coins: gain.coins + g.coins, diamonds: gain.diamonds + g.diamonds, xp: gain.xp + g.xp };
    setGain(total);
    if (g.coins) {
      sfx.coin();
      setPop({ k: now, text: `+${g.coins} 🪙${g.diamonds ? `  +${g.diamonds} 💎` : ''}` });
    }
    const all = [...tasks, ...extraTasks];
    if (extraTasks.length) setTasks(all);
    if (i + 1 < all.length) setI(i + 1);
    else finish(sc);
  }

  function finish(sc: { correct: number; total: number }) {
    stopSpeech();
    let out: RunOutcome | null = null;
    update((p) => {
      out = finishRun(p, { start: start.current, kind: screen.mode, zone: screen.zoneId, unit: screen.unitId, correct: sc.correct, total: sc.total }, xpBefore.current);
    });
    const o = out as unknown as RunOutcome;
    if (o.bossPassed || o.unitJustDone) sfx.win();
    else sfx.unlock();
    setOutcome(o);
  }

  if (!tasks.length) {
    return (
      <div className="screen center-screen">
        <PixiFace size={80} bounce />
        <h2>אין כרגע מילים לחזרה. כל הכבוד!</h2>
        <Btn onClick={() => go(back)}>חזרה</Btn>
      </div>
    );
  }

  if (outcome) return <Summary outcome={outcome} gain={gain} score={score} isBoss={isBoss} unitDoneTitle={unit?.goal} onBack={() => go(back)} onAgain={unit && !profile.units[unit.id]?.done ? () => go({ ...screen, nonce: Date.now() }) : undefined} />;

  const task = tasks[i];
  const props = { onDone, speechOn: profile.settings.speech, heroName: profile.name };
  const bossNeed = isBoss ? Math.ceil(tasks.length * 0.7) : 0;

  return (
    <div className={`screen run ${isBoss ? 'boss' : ''}`}>
      <div className="run-top">
        <button className="x-btn" onClick={() => setConfirmExit(true)} aria-label="יציאה">✕</button>
        <div className="segments">
          {tasks.map((_, k) => <span key={k} className={k < i ? 'done' : k === i ? 'now' : ''} />)}
        </div>
        <span className="run-coins">🪙 {profile.wallet.coins}</span>
      </div>
      {isBoss && zone && (
        <div className="boss-bar">
          <span>🌫️ {zone.boss.name}</span>
          <Bar value={score.correct / bossNeed} color="#9b59d0" />
          <span>{score.correct}/{bossNeed}</span>
        </div>
      )}
      {pop && <div key={pop.k} className="coin-pop">{pop.text}</div>}
      <div className="run-body" key={i}>
        <TaskView task={task} {...props} />
      </div>
      {confirmExit && (
        <div className="overlay">
          <div className="card modal">
            <h3>לצאת מהמשימה?</h3>
            <p>מה שלמדת עד עכשיו כבר נשמר.</p>
            <div className="row center">
              <Btn color="stone" onClick={() => { stopSpeech(); go(back); }}>כן, לצאת</Btn>
              <Btn onClick={() => setConfirmExit(false)}>להמשיך לשחק</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TaskView({ task, ...p }: { task: Task; onDone: (r: Result[], e?: { attempt?: boolean; spoke?: boolean }) => void; speechOn: boolean; heroName: string }) {
  exposeForTests({ __beaTask: task });
  switch (task.kind) {
    case 'intro': return <Intro task={task} {...p} />;
    case 'listen': case 'picture': case 'firstLetter': case 'sentenceChoice': case 'riddle': return <Choice task={task} {...p} />;
    case 'match': case 'caseMatch': return <Match task={task} {...p} />;
    case 'memory': return <Memory task={task} {...p} />;
    case 'missing': return <Missing task={task} {...p} />;
    case 'build': return <Build task={task} {...p} />;
    case 'speak': return <Speak task={task} {...p} />;
    case 'instruction': return <Instruction task={task} {...p} />;
    case 'story': return <StoryGame task={task} {...p} />;
    case 'dialogue': return <DialogueGame task={task} {...p} />;
    case 'rhyme': return <Rhyme task={task} {...p} />;
    case 'soundIntro': return <SoundIntro task={task} {...p} />;
    case 'sound': return <SoundPick task={task} {...p} />;
    case 'blend': return <Blend task={task} {...p} />;
    case 'decode': return <Decode task={task} {...p} />;
    case 'spell': return <Spell task={task} {...p} />;
  }
}

function Summary({ outcome, gain, score, isBoss, unitDoneTitle, onBack, onAgain }: { outcome: RunOutcome; gain: Gain; score: { correct: number; total: number }; isBoss: boolean; unitDoneTitle?: string; onBack: () => void; onAgain?: () => void }) {
  const profile = useProfile();
  const total = { coins: gain.coins + outcome.gain.coins, diamonds: gain.diamonds + outcome.gain.diamonds, xp: gain.xp };
  const u = outcome.unitJustDone;
  return (
    <div className="screen summary">
      <div className="card summary-card pop">
        {isBoss ? (
          outcome.bossPassed ? (
            <>
              <h1>🏆 ניצחת!</h1>
              <p className="big-line">הערפל התפזר!</p>
              {outcome.zoneUnlocked && <p className="big-line">אזור חדש נפתח: {outcome.zoneUnlocked.icon} {outcome.zoneUnlocked.name}</p>}
            </>
          ) : (
            <>
              <h1>💪 כמעט!</h1>
              <p className="big-line">ענית נכון על {score.correct} מתוך {score.total}. כדי לנצח צריך {Math.ceil(score.total * 0.7)} תשובות נכונות.</p>
              <p>אפשר לחזור על המשימות באזור ולנסות שוב. אתה בדרך הנכונה!</p>
            </>
          )
        ) : (
          <>
            <h1>כל הכבוד! 🎉</h1>
            <Stars n={outcome.stars} />
          </>
        )}
        <div className="gains">
          <span>🪙 +{total.coins}</span>
          {total.diamonds > 0 && <span>💎 +{total.diamonds}</span>}
          <span>⭐ +{total.xp} XP</span>
        </div>
        {u && (
          <div className="reward-box">
            <div>✨ {unitDoneTitle} ✨</div>
            <div className="row center">
              <Icon icon={u.reward.icon} size={72} />
              <div className="col">
                <div>קיבלת: <En><b>{u.reward.en}</b></En> ({u.reward.he})</div>
                <SpeakBtn text={u.reward.en} />
              </div>
            </div>
          </div>
        )}
        {outcome.unitJustMastered && (
          <div className="reward-box">👑 שליטה מוכחת ב"{outcome.unitJustMastered.title}"! זכרתם את המילים גם ביום אחר. +3 💎</div>
        )}
        {!u && !isBoss && onAgain && <p>עוד כמה סיבובים והמשימה תושלם! 💪</p>}
        {outcome.rankUp !== undefined && (
          <div className="reward-box">⬆️ דרגה חדשה: <En><b>{RANKS[outcome.rankUp].en}</b></En> ({RANKS[outcome.rankUp].he})</div>
        )}
        {outcome.newAchievements.map((a) => (
          <div key={a} className="reward-box">{ACHIEVEMENTS[a].icon} הישג חדש: {ACHIEVEMENTS[a].he}</div>
        ))}
        <div className="row center">
          {onAgain && <Btn big color="gold" onClick={onAgain}>עוד סיבוב ⟳</Btn>}
          <Btn big onClick={onBack}>המשך ⬅</Btn>
        </div>
        <small className="muted">מילים שלמדת: {Object.keys(profile.progress).filter((id) => ITEM[id] && maxBox(profile, id) >= 2).length}</small>
      </div>
    </div>
  );
}
