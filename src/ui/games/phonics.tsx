import { useEffect, useMemo, useRef, useState } from 'react';
import { LETTER_KEYWORD, LETTER_SOUND } from '../../content/words';
import type { Item } from '../../content';
import { SKILL_OF } from '../../engine/generator';
import { sayEn } from '../../services/audio';
import { sfx } from '../../services/sfx';
import { Btn, En, Icon, Pixi, SpeakBtn } from '../common';
import { sayOf, type GameProps } from './choice';

/** What the speech engine says for a letter's SOUND (not its name). */
export const soundOf = (letter: string) => LETTER_SOUND[letter.toLowerCase()]?.say ?? letter;
const showOf = (letter: string) => LETTER_SOUND[letter.toLowerCase()]?.show ?? letter;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sayLetterSound(l: string, withWord = false) {
  await sayEn(soundOf(l), true);
  if (withWord) { await wait(250); await sayEn(LETTER_KEYWORD(l.toLowerCase())); }
}

/** A new letter SOUND: the letter, its sound, and a key word that starts with it. */
export function SoundIntro({ task, onDone }: GameProps<'soundIntro'>) {
  const it = task.item;
  const key = it.example;
  useEffect(() => {
    const t = setTimeout(() => { void sayLetterSound(it.en, true); }, 300);
    return () => clearTimeout(t);
  }, [it]);
  return (
    <div className="game intro">
      <Pixi he={`לכל אות יש צליל. האות ${it.en.toUpperCase()} עושה את הצליל ${showOf(it.en)}, כמו בהתחלה של המילה ${key?.en ?? ''}. הקשיבו ונסו להגיד גם!`} />
      <div className="card intro-card pop">
        <Icon icon={it.icon} size={130} />
        <div className="intro-text">
          <En className="word-big">{showOf(it.en)}</En>
          <button className="speak-btn big" onClick={() => sayLetterSound(it.en)}>🔊</button>
        </div>
        {key && (
          <div className="example">
            <Icon icon={key.icon} size={64} />
            <En><b className="hl">{key.en[0]}</b>{key.en.slice(1)}</En>
            <SpeakBtn text={key.en} />
          </div>
        )}
        <small className="muted">שם האות: {it.en.toUpperCase()} · הצליל שלה: {showOf(it.en)}</small>
      </div>
      <Btn big onClick={() => onDone([])}>הבנתי! ⬅</Btn>
    </div>
  );
}

/** Hear a sound, pick the letter that makes it. */
export function SoundPick({ task, onDone }: GameProps<'sound'>) {
  const item = task.item;
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  useEffect(() => { const t = setTimeout(() => { void sayLetterSound(item.en); }, 350); return () => clearTimeout(t); }, [item]);
  function choose(o: Item) {
    if (solved || wrong.includes(o.id)) return;
    if (o.id === item.id) {
      sfx.correct();
      setSolved(true);
      void sayLetterSound(item.en, true);
      setTimeout(() => onDone([{ id: item.id, skill: SKILL_OF.sound, correct: wrong.length === 0 }]), 1500);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, o.id]);
      setTimeout(() => { void sayLetterSound(o.en); }, 300);
    }
  }
  const help = wrong.length >= 2;
  return (
    <div className="game">
      <Pixi he="איזו אות עושה את הצליל הזה? הקשיבו ובחרו" />
      <div className="prompt row center">
        <button className="speak-btn big" onClick={() => sayLetterSound(item.en)}>🔊</button>
        <button className="mini-btn" onClick={() => sayLetterSound(item.en, true)}>💡 רמז: מילה עם הצליל</button>
      </div>
      <div className="options icons">
        {task.options.map((o) => (
          <button key={o.id} data-id={o.id} className={`option ${(solved || help) && o.id === item.id ? 'right' : wrong.includes(o.id) ? 'wrong' : ''} ${help && !solved && o.id === item.id ? 'glow' : ''}`} onClick={() => choose(o)}>
            <Icon icon={o.icon} size={84} />
          </button>
        ))}
      </div>
      {wrong.length > 0 && !solved && <div className="he-meaning small">בחרתם באות שעושה צליל אחר. הקשיבו שוב 👂</div>}
    </div>
  );
}

/** Blend: tap each letter to hear its sound, blend them, and find the picture (c-a-t -> cat). */
export function Blend({ task, onDone }: GameProps<'blend'>) {
  const item = task.item;
  const letters = useMemo(() => item.en.split(''), [item]);
  const [lit, setLit] = useState<number>(-1);
  const [blended, setBlended] = useState(false);
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const busy = useRef(false);

  async function sayLetter(i: number) {
    setLit(i);
    await sayEn(soundOf(letters[i]), true);
    setLit(-1);
  }
  async function blend() {
    if (busy.current) return;
    busy.current = true;
    for (let i = 0; i < letters.length; i++) { await sayLetter(i); await wait(120); }
    setLit(99);
    await sayEn(item.en, true);
    await wait(200);
    await sayEn(item.en);
    setLit(-1);
    setBlended(true);
    busy.current = false;
  }
  useEffect(() => { const t = setTimeout(() => { void blend(); }, 400); return () => clearTimeout(t); }, [item]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(o: Item) {
    if (solved || wrong.includes(o.id)) return;
    if (o.id === item.id) {
      sfx.correct();
      setSolved(true);
      sayEn(item.en);
      setTimeout(() => onDone([{ id: item.id, skill: SKILL_OF.blend, correct: wrong.length === 0 }]), 1100);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, o.id]);
    }
  }
  const help = wrong.length >= 2;
  return (
    <div className="game">
      <Pixi he="לחצו על כל אות כדי לשמוע את הצליל שלה. אחר כך חברו את הצלילים: איזו מילה יצאה?" />
      <div className="blend-row" dir="ltr">
        {letters.map((l, i) => (
          <button key={i} className={`blend-tile ${lit === i || lit === 99 ? 'lit' : ''}`} onClick={() => sayLetter(i)}>
            <span>{l}</span>
            <small>{showOf(l)}</small>
          </button>
        ))}
        <button className="blend-go" onClick={blend}>🔗 לחבר</button>
      </div>
      {blended && (
        <div className="options icons">
          {task.options.map((o) => (
            <button key={o.id} data-id={o.id} className={`option ${(solved || help) && o.id === item.id ? 'right' : wrong.includes(o.id) ? 'wrong' : ''} ${help && !solved && o.id === item.id ? 'glow' : ''}`} onClick={() => choose(o)}>
              <Icon icon={o.icon} size={88} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Decode: read the word with no picture and no sound, then pick the picture. */
export function Decode({ task, onDone }: GameProps<'decode'>) {
  const item = task.item;
  const [wrong, setWrong] = useState<string[]>([]);
  const [solved, setSolved] = useState(false);
  const isSentence = item.kind === 'sentence';
  function choose(o: Item) {
    if (solved || wrong.includes(o.id)) return;
    if (o.id === item.id) {
      sfx.correct();
      setSolved(true);
      sayEn(sayOf(item));
      setTimeout(() => onDone([{ id: item.id, skill: SKILL_OF.decode, correct: wrong.length === 0 }]), 1200);
    } else {
      sfx.wrong();
      setWrong((w) => [...w, o.id]);
    }
  }
  const help = wrong.length >= 2;
  return (
    <div className="game">
      <Pixi he={isSentence ? 'קראו את המשפט בעצמכם ובחרו את התמונה המתאימה' : 'קראו את המילה בעצמכם (בלי לשמוע!) ובחרו את התמונה'} />
      <div className="prompt">
        <div className="card read-card"><En className={isSentence ? 'sentence-big' : 'word-big'}>{item.en}</En></div>
        {help && !solved && <div className="row center"><SpeakBtn text={sayOf(item)} /><small className="muted">עזרה: אפשר לשמוע</small></div>}
      </div>
      <div className="options icons">
        {task.options.map((o) => (
          <button key={o.id} data-id={o.id} className={`option ${(solved || help) && o.id === item.id ? 'right' : wrong.includes(o.id) ? 'wrong' : ''} ${help && !solved && o.id === item.id ? 'glow' : ''}`} onClick={() => choose(o)}>
            <Icon icon={o.icon} size={88} />
          </button>
        ))}
      </div>
    </div>
  );
}

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

/** Spell: type the whole word from memory, on a big on-screen keyboard or a real keyboard. */
export function Spell({ task, onDone }: GameProps<'spell'>) {
  const word = task.item.en.toLowerCase();
  const [typed, setTyped] = useState('');
  const [mistakes, setMistakes] = useState(0);
  const [shake, setShake] = useState(false);
  const [done, setDone] = useState(false);
  const typedRef = useRef('');
  typedRef.current = typed;

  function press(ch: string) {
    if (done) return;
    const cur = typedRef.current;
    const need = word[cur.length];
    if (ch === need) {
      sfx.click();
      const t = cur + ch;
      setTyped(t);
      typedRef.current = t;
      if (t === word) {
        setDone(true);
        sfx.correct();
        sayEn(word);
        setTimeout(() => onDone([{ id: task.item.id, skill: SKILL_OF.spell, correct: mistakes <= 1 }]), 1200);
      }
    } else {
      sfx.wrong();
      setMistakes((m) => m + 1);
      setShake(true);
      setTimeout(() => setShake(false), 350);
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = /^Key([A-Z])$/.exec(e.code);
      if (m) { e.preventDefault(); press(m[1].toLowerCase()); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // re-bind every render so the handler sees fresh state
  const hint = mistakes >= 2 && !done ? word[typed.length] : null;
  return (
    <div className="game">
      <Pixi he="כתבו את המילה באנגלית! אפשר ללחוץ על האותיות או להקליד במקלדת" />
      <div className="row center">
        <Icon icon={task.item.icon} size={120} />
        <SpeakBtn text={sayOf(task.item)} autoPlay />
      </div>
      <div className={`slots ${shake ? 'shake' : ''}`} dir="ltr">
        {[...word].map((ch, i) => <span key={i} className={`slot blank ${i < typed.length ? 'ok' : ''} ${i === typed.length && !done ? 'next' : ''}`}>{i < typed.length ? ch : ''}</span>)}
      </div>
      {hint && <div className="he-meaning small">רמז: האות הבאה היא <En><b>{hint}</b></En> (הצליל {showOf(hint)})</div>}
      <div className="kbd" dir="ltr">
        {KEYS.map((row) => (
          <div key={row} className="kbd-row">
            {row.split('').map((k) => <button key={k} data-key={k} className={`kbd-key ${hint === k ? 'glow' : ''}`} onClick={() => press(k)}>{k}</button>)}
          </div>
        ))}
      </div>
    </div>
  );
}
