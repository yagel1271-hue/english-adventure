import { useEffect, useMemo, useState } from 'react';
import { tokenize } from '../../content';
import { checkSpeech } from '../../engine/checker';
import { SKILL_OF, shuffle } from '../../engine/generator';
import { listenOnce, recognitionSupported, sayEn } from '../../services/audio';
import { sfx } from '../../services/sfx';
import { Btn, En, Icon, Pixi, SpeakBtn } from '../common';
import { sayOf, type GameProps } from './choice';

/** Fill in the missing letters of a word. */
export function Missing({ task, onDone }: GameProps<'missing'>) {
  const word = task.item.en;
  const [filled, setFilled] = useState<number>(0); // how many blanks are filled
  const [used, setUsed] = useState<number[]>([]); // indexes of used tiles
  const [mistakes, setMistakes] = useState(0);
  const [shake, setShake] = useState<number | null>(null);
  const done = filled === task.blanks.length;

  function tap(i: number) {
    if (done || used.includes(i)) return;
    const need = word[task.blanks[filled]].toLowerCase();
    if (task.letters[i] === need) {
      sfx.click();
      setUsed((u) => [...u, i]);
      const f = filled + 1;
      setFilled(f);
      if (f === task.blanks.length) {
        sfx.correct();
        sayEn(word);
        setTimeout(() => onDone([{ id: task.item.id, skill: 'write', correct: mistakes === 0 }]), 1000);
      }
    } else {
      sfx.wrong();
      setMistakes((m) => m + 1);
      setShake(i);
      setTimeout(() => setShake(null), 400);
    }
  }
  return (
    <div className="game">
      <Pixi he="איזו אות חסרה? לחצו על האותיות לפי הסדר" />
      <div className="row center">
        <Icon icon={task.item.icon} size={130} />
        <SpeakBtn text={sayOf(task.item)} autoPlay />
      </div>
      <div className="slots" dir="ltr">
        {[...word].map((ch, i) => {
          const bi = task.blanks.indexOf(i);
          if (ch === ' ') return <span key={i} className="slot space" />;
          if (bi === -1) return <span key={i} className="slot fixed">{ch}</span>;
          const isFilled = bi < filled;
          return <span key={i} className={`slot blank ${isFilled ? 'ok' : ''} ${bi === filled && !done ? 'next' : ''}`}>{isFilled ? ch : ''}</span>;
        })}
      </div>
      {mistakes >= 2 && !done && <div className="he-meaning small">רמז: האות הבאה היא <En><b>{word[task.blanks[filled]]}</b></En></div>}
      <div className="tiles" dir="ltr">
        {task.letters.map((l, i) => (
          <button key={i} data-letter={l} className={`tile ${used.includes(i) ? 'used' : ''} ${shake === i ? 'shake' : ''}`} onClick={() => tap(i)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

/** Put the words of a sentence in the right order. */
export function Build({ task, onDone }: GameProps<'build'>) {
  const { tokens: target, end } = useMemo(() => tokenize(task.item.en), [task.item.en]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [shake, setShake] = useState<number | null>(null);
  const done = placed.length === target.length;

  function tap(i: number) {
    if (done || placed.includes(i)) return;
    const want = target[placed.length];
    if (task.tokens[i].toLowerCase() === want.toLowerCase()) {
      sfx.click();
      const p = [...placed, i];
      setPlaced(p);
      if (p.length === target.length) {
        sfx.correct();
        sayEn(task.item.en);
        setTimeout(() => onDone([{ id: task.item.id, skill: SKILL_OF.build, correct: mistakes === 0 }]), 1300);
      }
    } else {
      sfx.wrong();
      setMistakes((m) => m + 1);
      setShake(i);
      setTimeout(() => setShake(null), 400);
    }
  }
  return (
    <div className="game">
      <Pixi he="בנו את המשפט: לחצו על המילים לפי הסדר" />
      <div className="row center">
        <Icon icon={task.item.icon} size={100} />
        <div className="col">
          <SpeakBtn text={task.item.en} autoPlay />
          <div className="he-meaning small">{task.item.he}</div>
        </div>
      </div>
      <div className="sentence-line" dir="ltr">
        {target.map((_, k) => (
          <span key={k} className={`word-slot ${k < placed.length ? 'ok' : ''}`}>{k < placed.length ? task.tokens[placed[k]] : ''}</span>
        ))}
        <span className="end-punct">{end}</span>
      </div>
      {mistakes >= 2 && !done && <div className="he-meaning small">רמז: המילה הבאה היא <En><b>{target[placed.length]}</b></En></div>}
      <div className="tiles words" dir="ltr">
        {task.tokens.map((t, i) => (
          <button key={i} data-token={t} className={`tile word ${placed.includes(i) ? 'used' : ''} ${shake === i ? 'shake' : ''}`} onClick={() => tap(i)}>{t}</button>
        ))}
      </div>
    </div>
  );
}

/** Say it out loud. With speech recognition (if the parent turned it on) or "listen and repeat". */
export function Speak({ task, onDone, speechOn }: GameProps<'speak'>) {
  const it = task.item;
  const text = sayOf(it);
  const useMic = !!speechOn && recognitionSupported();
  const [state, setState] = useState<'idle' | 'listening' | 'match' | 'close' | 'miss'>('idle');
  const [tries, setTries] = useState(0);
  const [heardText, setHeardText] = useState('');
  const MAX = 3;

  async function mic() {
    setState('listening');
    const heard = await listenOnce();
    setHeardText(heard[0] ?? '');
    const targets = [text, it.en];
    const order = { match: 2, close: 1, miss: 0 } as const;
    const v = heard.length ? targets.map((t) => checkSpeech(heard, t)).sort((x, y) => order[y] - order[x])[0] : 'miss';
    const t = tries + 1;
    setTries(t);
    setState(v);
    if (v === 'match') {
      sfx.win();
      setTimeout(() => onDone([{ id: it.id, skill: 'speak', correct: true }], { attempt: true, spoke: true }), 1300);
    } else {
      sayEn(text, true); // model again, slowly
      if (t >= MAX) setTimeout(() => onDone([{ id: it.id, skill: 'speak', correct: false }], { attempt: true }), 2600);
    }
  }
  return (
    <div className="game">
      <Pixi he={useMic ? 'עכשיו תורכם! לחצו על המיקרופון ואמרו בקול' : 'הקשיבו, אמרו בקול, ואז לחצו "אמרתי!"'} />
      <div className="card intro-card">
        <Icon icon={it.icon} size={120} />
        <En className={it.kind === 'sentence' ? 'sentence-big' : 'word-big'}>{it.kind === 'letter' ? it.en.toUpperCase() : it.en}</En>
        <SpeakBtn text={text} big autoPlay />
      </div>
      {useMic ? (
        <div className="col center">
          <button className={`mic ${state === 'listening' ? 'on' : ''}`} onClick={mic} disabled={state === 'listening' || state === 'match' || tries >= MAX}>🎤</button>
          <div className="speak-feedback">
            {state === 'listening' && 'אני מקשיב...'}
            {state === 'match' && '🎉 שמעתי את המילה! כל הכבוד!'}
            {(state === 'close' || state === 'miss') && (tries >= MAX ? '👏 כל הכבוד על הניסיון! ננסה את המילה הזאת שוב בפעם אחרת' : state === 'close' ? 'כמעט! הקשיבו שוב לדוגמה ונסו עוד פעם' : 'לא שמעתי את המילה. הקשיבו לדוגמה ונסו שוב')}
          </div>
          {heardText && state !== 'listening' && state !== 'match' && <small className="muted" dir="ltr">שמעתי: "{heardText}"</small>}
          <small className="muted">המשחק בודק שהמילה זוהתה. הוא לא נותן ציון על ההגייה.</small>
          {state !== 'match' && tries < MAX && <button className="link-btn" onClick={() => onDone([], { attempt: true })}>דלג</button>}
        </div>
      ) : (
        <div className="col center">
          <Btn big color="gold" onClick={() => { sfx.correct(); onDone([], { attempt: true }); }}>🗣️ אמרתי!</Btn>
          <small className="muted">תרגול בלי מיקרופון: אף אחד לא בודק, פשוט אומרים בקול 😊</small>
        </div>
      )}
    </div>
  );
}

/** Follow an instruction in English by tapping things on the screen. */
export function Instruction({ task, onDone }: GameProps<'instruction'>) {
  const [taps, setTaps] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [shake, setShake] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const done = taps.length === task.steps.length;
  function tap(id: string) {
    if (done) return;
    if (id === task.steps[taps.length]) {
      const t = [...taps, id];
      setTaps(t);
      if (t.length === task.steps.length) {
        sfx.correct();
        setTimeout(() => onDone([{ id: task.steps[0], skill: SKILL_OF.instruction, correct: mistakes === 0 }]), 900);
      } else sfx.click();
    } else {
      sfx.wrong();
      setMistakes((m) => m + 1);
      setShake(id);
      setTimeout(() => setShake(null), 400);
      if (mistakes >= 1) setHint(true);
    }
  }
  return (
    <div className="game">
      <Pixi he="קראו או הקשיבו להוראה, ועשו מה שכתוב" />
      <div className="card riddle">
        <En className="sentence-big">{task.text}</En>
        <div className="row center">
          <SpeakBtn text={task.text} autoPlay />
          <button className="mini-btn" onClick={() => setHint((h) => !h)}>💡 רמז בעברית</button>
        </div>
        {hint && <div className="he-meaning small">{task.he}</div>}
      </div>
      <div className="scene">
        {task.scene.map((o) => (
          <button key={o.id} data-id={o.id} className={`option ${taps.includes(o.id) ? (o.id === task.steps[task.steps.length - 1] && done ? 'right' : 'selected') : ''} ${shake === o.id ? 'shake' : ''}`} onClick={() => tap(o.id)}>
            <Icon icon={o.icon} size={88} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Read a short story and answer questions. */
export function StoryGame({ task, onDone }: GameProps<'story'>) {
  const s = task.story;
  const [q, setQ] = useState(-1); // -1 = reading
  const [results, setResults] = useState<boolean[]>([]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [ok, setOk] = useState<number | null>(null);
  const [tr, setTr] = useState(false);
  const [qtr, setQtr] = useState(false);
  const question = s.questions[q];
  const order = useMemo(() => (question ? shuffle(question.options.map((_, i) => i)) : []), [question]);

  function answer(i: number) {
    if (ok !== null || wrong.includes(i)) return;
    if (i === question.answer) {
      sfx.correct();
      setOk(i);
      const r = [...results, wrong.length === 0];
      setTimeout(() => {
        setResults(r);
        setWrong([]);
        setOk(null);
        setQtr(false);
        if (q + 1 < s.questions.length) setQ(q + 1);
        else onDone(r.map((c) => ({ id: s.id, skill: SKILL_OF.story, correct: c })));
      }, 900);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, i]);
    }
  }
  return (
    <div className="game">
      <Pixi he={q < 0 ? 'קראו את הסיפור. אפשר להקשיב לכל שורה' : 'עכשיו ענו על השאלה'} />
      <div className="card story">
        <div className="story-title"><Icon icon={s.icon} size={48} /><En className="word-big">{s.title}</En></div>
        {s.lines.map((l, i) => (
          <div key={i} className="story-line"><En>{l}</En><SpeakBtn text={l} /></div>
        ))}
        <div className="row center">
          <button className="mini-btn" onClick={() => sayEn(s.lines.join(' '))}>🔊 הקראת כל הסיפור</button>
          <button className="mini-btn" onClick={() => setTr((t) => !t)}>🇮🇱 תרגום</button>
        </div>
        {tr && <div className="he-meaning small">{s.he}</div>}
      </div>
      {q < 0 ? (
        <Btn big onClick={() => setQ(0)}>קראתי! לשאלות ⬅</Btn>
      ) : (
        <div className="card">
          <div className="row center"><En className="sentence-big">{question.q}</En><SpeakBtn text={question.q} /></div>
          <button className="mini-btn" onClick={() => setQtr((t) => !t)}>💡 מה שואלים?</button>
          {qtr && <div className="he-meaning small">{question.he}</div>}
          <div className="options texts">
            {order.map((i) => (
              <button key={i} data-i={i} className={`option ${ok === i ? 'right' : wrong.includes(i) ? 'wrong' : ''}`} onClick={() => answer(i)}>
                <En className="opt-sentence">{question.options[i]}</En>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** A short conversation: choose the right reply. */
export function DialogueGame({ task, onDone, heroName = '' }: GameProps<'dialogue'>) {
  const d = task.dialogue;
  const [turn, setTurn] = useState(0);
  const [log, setLog] = useState<{ who: 'npc' | 'me'; text: string }[]>([{ who: 'npc', text: d.turns[0].npc }]);
  const [wrong, setWrong] = useState<string[]>([]);
  const [results, setResults] = useState<boolean[]>([]);
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = d.turns[turn];
  const latinName = /^[a-z\s'-]+$/i.test(heroName) ? heroName : 'Alex';
  const fill = (s: string) => s.replace('{name}', latinName);
  const opts = useMemo(() => shuffle(t.options.map((o, i) => ({ text: fill(o), ok: i === 0 }))), [turn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const id = setTimeout(() => sayEn(t.npc), 300); return () => clearTimeout(id); }, [turn]); // eslint-disable-line react-hooks/exhaustive-deps

  async function choose(o: { text: string; ok: boolean }) {
    if (busy || wrong.includes(o.text)) return;
    if (!o.ok) {
      sfx.wrong();
      setWrong((w) => [...w, o.text]);
      return;
    }
    sfx.correct();
    setBusy(true);
    const r = [...results, wrong.length === 0];
    setResults(r);
    setLog((l) => [...l, { who: 'me', text: o.text }]);
    await sayEn(o.text);
    setWrong([]);
    setHint(false);
    if (turn + 1 < d.turns.length) {
      setLog((l) => [...l, { who: 'npc', text: d.turns[turn + 1].npc }]);
      setTurn(turn + 1);
      setBusy(false);
    } else {
      setTimeout(() => onDone(r.map((c) => ({ id: d.id, skill: SKILL_OF.dialogue, correct: c }))), 600);
    }
  }
  return (
    <div className="game">
      <Pixi he="שיחה באנגלית! בחרו את התשובה המתאימה" />
      <div className="card chat">
        <div className="chat-title"><En className="word-big">{d.title}</En></div>
        {log.map((m, i) => (
          <div key={i} className={`msg ${m.who}`}>
            <span className="who">{m.who === 'npc' ? d.npcIcon : '🙂'}</span>
            <En>{m.text}</En>
            <SpeakBtn text={m.text} />
          </div>
        ))}
        <button className="mini-btn" onClick={() => setHint((h) => !h)}>💡 מה אומרים לי?</button>
        {hint && <div className="he-meaning small">{t.npcHe}<br />תשובה טובה: {t.he.replace('{name}', heroName)}</div>}
      </div>
      <div className="options texts">
        {opts.map((o) => (
          <button key={o.text} data-ok={o.ok ? '1' : '0'} className={`option ${wrong.includes(o.text) ? 'wrong' : ''}`} onClick={() => choose(o)}>
            <En className="opt-sentence">{o.text}</En>
          </button>
        ))}
      </div>
    </div>
  );
}
