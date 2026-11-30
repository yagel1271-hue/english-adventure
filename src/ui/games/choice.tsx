import { useEffect, useMemo, useState } from 'react';
import type { Item } from '../../content';
import type { Result, Task } from '../../engine/generator';
import { SKILL_OF, shuffle } from '../../engine/generator';
import { sayEn } from '../../services/audio';
import { sfx } from '../../services/sfx';
import { Btn, En, Icon, Pixi, SpeakBtn } from '../common';

export interface GameProps<K extends Task['kind']> {
  task: Extract<Task, { kind: K }>;
  onDone: (results: Result[], extra?: { attempt?: boolean; spoke?: boolean }) => void;
  speechOn?: boolean;
  heroName?: string;
}

export const sayOf = (it: Item) => it.say ?? it.en;

/** Intro card: see, hear and understand a new item. */
export function Intro({ task, onDone }: GameProps<'intro'>) {
  const it = task.item;
  useEffect(() => {
    const t = setTimeout(async () => {
      await sayEn(sayOf(it));
      if (it.example) { await new Promise((r) => setTimeout(r, 250)); await sayEn(`${sayOf(it)}, ${it.example.en}`); }
    }, 300);
    return () => clearTimeout(t);
  }, [it]);
  return (
    <div className="game intro">
      <Pixi he={it.kind === 'sentence' ? 'משפט חדש! הקשיבו וחזרו אחריי' : it.kind === 'letter' ? 'אות חדשה! הקשיבו לשם שלה' : 'מילה חדשה! הקשיבו וחזרו אחריי'} />
      <div className="card intro-card pop">
        <Icon icon={it.icon} size={it.kind === 'sentence' ? 120 : 150} />
        <div className="intro-text">
          <En className={it.kind === 'sentence' ? 'sentence-big' : 'word-big'}>{it.kind === 'letter' ? `${it.en.toUpperCase()} ${it.en}` : it.en}</En>
          <SpeakBtn text={sayOf(it)} big />
        </div>
        <div className="he-meaning">{it.he}</div>
        {it.example && (
          <div className="example">
            <Icon icon={it.example.icon} size={56} />
            <En><b>{it.example.en[0]}</b>{it.example.en.slice(1)}</En>
            <SpeakBtn text={it.example.en} />
          </div>
        )}
      </div>
      <Btn big onClick={() => onDone([])}>הבנתי! ⬅</Btn>
    </div>
  );
}

type ChoiceKind = 'listen' | 'picture' | 'firstLetter' | 'sentenceChoice' | 'riddle';

/** All "pick the right answer" games share this component. */
export function Choice({ task, onDone }: GameProps<ChoiceKind>) {
  const item = task.item;
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const options = task.options;
  const kind = task.kind;

  const audioText = kind === 'firstLetter' ? item.example!.en : kind === 'riddle' ? task.riddle.en : sayOf(item);
  const pixi: Record<ChoiceKind, string> = {
    listen: 'הקשיבו ובחרו את התמונה הנכונה',
    picture: 'מה זה באנגלית? בחרו את המילה',
    firstLetter: 'באיזו אות מתחילה המילה?',
    sentenceChoice: 'הקשיבו ובחרו את המשפט הנכון',
    riddle: 'קראו את החידה. מי אני?',
  };
  const iconAnswers = kind === 'listen' || kind === 'riddle' || kind === 'firstLetter';

  function choose(o: Item) {
    if (solved || wrong.includes(o.id)) return;
    if (o.id === item.id) {
      sfx.correct();
      setSolved(o.id);
      if (kind !== 'listen') sayEn(sayOf(item));
      setTimeout(() => onDone([{ id: item.id, skill: SKILL_OF[kind], correct: wrong.length === 0 }]), 900);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, o.id]);
      if (kind === 'listen' || kind === 'sentenceChoice') setTimeout(() => sayEn(audioText), 400);
    }
  }
  const showAnswer = wrong.length >= 2;

  return (
    <div className="game">
      <Pixi he={kind === 'listen' && item.kind === 'letter' ? 'הקשיבו ובחרו את האות הנכונה' : pixi[kind]} />
      <div className="prompt">
        {kind === 'listen' && <SpeakBtn text={audioText} big autoPlay />}
        {kind === 'picture' && <Icon icon={item.icon} size={150} />}
        {kind === 'firstLetter' && (
          <div className="row center">
            <Icon icon={item.example!.icon} size={130} />
            <div className="col">
              <En className="word-big">_{item.example!.en.slice(1)}</En>
              <SpeakBtn text={audioText} autoPlay />
            </div>
          </div>
        )}
        {kind === 'sentenceChoice' && (
          <div className="row center">
            <Icon icon={item.icon} size={110} />
            <SpeakBtn text={audioText} big autoPlay />
          </div>
        )}
        {kind === 'riddle' && (
          <div className="riddle card">
            <En className="sentence-big">{task.riddle.en}</En>
            <div className="row center">
              <SpeakBtn text={audioText} autoPlay />
              <button className="mini-btn" onClick={() => setHint((h) => !h)}>💡 רמז בעברית</button>
            </div>
            {hint && <div className="he-meaning small">{task.riddle.he}</div>}
          </div>
        )}
      </div>
      <div className={'options ' + (iconAnswers ? 'icons' : 'texts')}>
        {options.map((o) => {
          const state = solved === o.id || (showAnswer && o.id === item.id && !solved) ? 'right' : wrong.includes(o.id) ? 'wrong' : '';
          return (
            <button key={o.id} data-id={o.id} className={`option ${state} ${showAnswer && o.id === item.id && !solved ? 'glow' : ''}`} onClick={() => choose(o)}>
              {kind === 'listen' || kind === 'riddle' ? <Icon icon={o.icon} size={92} /> : kind === 'firstLetter' ? <Icon icon={o.icon} size={84} /> : <En className={kind === 'sentenceChoice' ? 'opt-sentence' : 'opt-word'}>{o.en}</En>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Rhymes: hear a word and find the word that sounds the same at the end. */
export function Rhyme({ task, onDone }: GameProps<'rhyme'>) {
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  function choose(o: Item) {
    if (solved || wrong.includes(o.id)) return;
    sayEn(sayOf(o));
    if (o.id === task.partner.id) {
      sfx.correct();
      setSolved(true);
      setTimeout(() => sayEn(`${sayOf(task.item)}, ${sayOf(task.partner)}`), 600);
      setTimeout(() => onDone([{ id: task.item.id, skill: SKILL_OF.rhyme, correct: wrong.length === 0 }]), 2200);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, o.id]);
    }
  }
  return (
    <div className="game">
      <Pixi he="איזו מילה מתחרזת? (נשמעת אותו דבר בסוף)" />
      <div className="prompt">
        <Icon icon={task.item.icon} size={110} />
        <div className="col center">
          <En className="word-big">{task.item.en}</En>
          <SpeakBtn text={sayOf(task.item)} autoPlay />
        </div>
      </div>
      <div className="options icons">
        {task.options.map((o) => (
          <button key={o.id} data-id={o.id} className={`option ${solved && o.id === task.partner.id ? 'right' : wrong.includes(o.id) ? 'wrong' : ''}`} onClick={() => choose(o)}>
            <span className="rhyme-opt"><Icon icon={o.icon} size={80} /><En className="opt-word">{o.en}</En></span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Match words to pictures (or capital to small letters). Tap one on each side. */
export function Match({ task, onDone }: GameProps<'match' | 'caseMatch'>) {
  const items = task.items;
  const isCase = task.kind === 'caseMatch';
  const left = useMemo(() => shuffle(items), [items]);
  const right = useMemo(() => shuffle(items), [items]);
  const [sel, setSel] = useState<string | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const [shake, setShake] = useState<string | null>(null);

  function tapRight(id: string) {
    if (!sel || done.includes(id)) return;
    if (id === sel) {
      sfx.correct();
      sayEn(sayOf(items.find((i) => i.id === id)!));
      const nd = [...done, id];
      setDone(nd);
      setSel(null);
      if (nd.length === items.length) setTimeout(() => onDone(items.map((i) => ({ id: i.id, skill: SKILL_OF[task.kind], correct: !bad.includes(i.id) }))), 800);
    } else {
      sfx.wrong();
      setBad((b) => (b.includes(sel) ? b : [...b, sel]));
      setShake(id);
      setTimeout(() => setShake(null), 400);
    }
  }
  return (
    <div className="game">
      <Pixi he={isCase ? 'חברו כל אות גדולה לאות הקטנה שלה' : 'חברו כל מילה לתמונה שלה: לחצו על מילה ואז על התמונה'} />
      <div className="match">
        <div className="col">
          {left.map((i) => (
            <button key={i.id} data-left={i.id} className={`option ${done.includes(i.id) ? 'right' : ''} ${sel === i.id ? 'selected' : ''}`} onClick={() => { if (!done.includes(i.id)) { sfx.click(); setSel(i.id); if (!isCase) sayEn(sayOf(i)); } }}>
              {isCase ? <Icon icon={i.icon} size={70} variant="upper" /> : <En className="opt-word">{i.en}</En>}
            </button>
          ))}
        </div>
        <div className="col">
          {right.map((i) => (
            <button key={i.id} data-right={i.id} className={`option ${done.includes(i.id) ? 'right' : ''} ${shake === i.id ? 'shake' : ''}`} onClick={() => tapRight(i.id)}>
              <Icon icon={i.icon} size={70} variant={isCase ? 'lower' : 'both'} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Memory: find pairs of word + picture. */
export function Memory({ task, onDone }: GameProps<'memory'>) {
  const items = task.items;
  const isLetters = items[0]?.kind === 'letter';
  const cards = useMemo(() => shuffle(items.flatMap((i) => [{ key: i.id + ':a', id: i.id, face: 'word' as const }, { key: i.id + ':b', id: i.id, face: 'pic' as const }])), [items]);
  const [open, setOpen] = useState<string[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [lock, setLock] = useState(false);

  function flip(key: string, id: string) {
    if (lock || open.includes(key) || found.includes(id)) return;
    sfx.flip();
    const o = [...open, key];
    setOpen(o);
    const item = items.find((i) => i.id === id)!;
    sayEn(sayOf(item));
    if (o.length === 2) {
      const [a, b] = o.map((k) => cards.find((c) => c.key === k)!);
      setLock(true);
      if (a.id === b.id) {
        setTimeout(() => {
          sfx.correct();
          const f = [...found, a.id];
          setFound(f);
          setOpen([]);
          setLock(false);
          if (f.length === items.length) setTimeout(() => onDone(items.map((i) => ({ id: i.id, skill: SKILL_OF.memory, correct: true }))), 700);
        }, 500);
      } else {
        setTimeout(() => { setOpen([]); setLock(false); }, 1100);
      }
    }
  }
  return (
    <div className="game">
      <Pixi he="משחק זיכרון: מצאו זוגות של מילה ותמונה" />
      <div className="memory">
        {cards.map((c) => {
          const item = items.find((i) => i.id === c.id)!;
          const shown = open.includes(c.key) || found.includes(c.id);
          return (
            <button key={c.key} data-id={c.id} className={`mem-card ${shown ? 'shown' : ''} ${found.includes(c.id) ? 'right' : ''}`} onClick={() => flip(c.key, c.id)}>
              {shown ? (
                c.face === 'pic' ? <Icon icon={item.icon} size={64} variant={isLetters ? 'lower' : 'both'} /> : isLetters ? <Icon icon={item.icon} size={64} variant="upper" /> : <En className="opt-word">{item.en}</En>
              ) : (
                <span className="mem-back">?</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
