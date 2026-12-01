import { Hotbar, Minimap } from './WorldHud';
import { exposeForTests } from '../../services/testhooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ITEM, RANKS } from '../../content';
import { GEAR, GEAR_BY_ID, SLOT_HE, WORLDS, WORLD_BY_ID, type NpcDef, type QuestDef, type Slot, type WorldDef } from '../../content/worlds';
import type { Result, Task } from '../../engine/generator';
import { planReview } from '../../engine/generator';
import { today, type Profile } from '../../engine/model';
import { ACHIEVEMENTS, applyResult, awardSpeaker, checkAchievements, rankIndex } from '../../engine/progress';
import { dueReviewItems, maxBox } from '../../engine/srs';
import {
  abilities, activeQuests, bossOpen, bossTasks, buyGear, chestTasks, completeQuest, currentStep, encounterTask, enemyWords, ensureWorld, equip,
  maxHeartsOf, pickItems, POWERS, powersOf, questAvailable, questEvent, questGameTask, questReady, skillLearned, speakNeeded, startQuest, winBoss, worldPool,
  type PowerId, type WorldEvent,
} from '../../engine/world';
import { Game, type EntInfo, type Learnable } from '../../world3d/game';
import { ANIMAL_IDS, ANIMAL_SOUND } from '../../world3d/models';
import { startMusic, stopMusic } from '../../world3d/music';
import { rankedEnglishVoices, sayEn, stopSpeech } from '../../services/audio';
import { sfx } from '../../services/sfx';
import { useProfile, useStore } from '../../state/store';
import { Bar, Btn, En, Hero, Icon, PixiFace, SpeakBtn } from '../common';
import { TaskView } from './Run';
import { sayOf } from '../games/choice';
import { timeUp } from './World';

type Modal =
  | { type: 'encounter'; ent: EntInfo; task: Task }
  | { type: 'duel'; ent: EntInfo; task: Task }
  | { type: 'story'; then?: 'pixi' }
  | { type: 'powers' }
  | { type: 'challenge'; title: string; tasks: Task[]; kind: 'chest' | 'review' | 'boss' | 'quest'; entId?: string; questId?: string; game?: string }
  | { type: 'npc'; npc: NpcDef }
  | { type: 'shop' }
  | { type: 'gear' }
  | { type: 'quests' }
  | { type: 'menu' }
  | { type: 'msg'; title: string; he: string; en?: string; icon?: string }
  | { type: 'timeup' }
  | { type: 'keys' };

const FLOWER_COLORS: Record<string, string> = { c_red: '#e53935', c_blue: '#1e6fd9', c_yellow: '#fdd835', c_pink: '#f48fb1', c_purple: '#8e24aa', c_white: '#fafafa', c_orange: '#fb8c00' };
const COUNT_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

function expectedResults(t: Task) {
  return t.kind === 'story' ? t.story.questions.length : t.kind === 'dialogue' ? t.dialogue.turns.length : t.kind === 'match' || t.kind === 'memory' || t.kind === 'caseMatch' ? t.items.length : 1;
}

/** Decide which learning objects to place in the world. */
function buildLearnables(p: Profile, w: WorldDef): Learnable[] {
  const pool = new Set(worldPool(w));
  const out: Learnable[] = [];
  let k = 0;
  // animals that have a 3D model
  for (const a of w.animals) if (ITEM[a] && ANIMAL_IDS.includes(a)) for (let i = 0; i < 2; i++) out.push({ id: `an_${a}_${i}`, kind: 'animal', itemId: a, icon: ITEM[a].icon });
  const used = new Set<string>(w.animals);
  // flowers for colours
  const colors = [...pool].filter((id) => FLOWER_COLORS[id]);
  for (const c of colors.slice(0, 5)) { out.push({ id: `fl_${c}`, kind: 'flower', itemId: c, icon: ITEM[c].icon, color: FLOWER_COLORS[c] }); used.add(c); }
  // letter and number blocks
  const blocks = pickItems(p, w, 6, used).filter((id) => ITEM[id].kind === 'letter' || ITEM[id].icon.startsWith('num:'));
  for (const id of blocks) { out.push({ id: `bl_${id}`, kind: 'block', itemId: id, icon: ITEM[id].icon }); used.add(id); }
  // crystals
  for (const id of pickItems(p, w, 14, used)) out.push({ id: `cr_${id}_${k++}`, kind: 'crystal', itemId: id, icon: ITEM[id].icon });
  return out;
}

export function World3D() {
  const p = useProfile();
  const { update, go, data, setDevice } = useStore();
  const ws = ensureWorld(p);
  const world = WORLD_BY_ID[ws.current] ?? WORLDS[0];
  const hostRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const pRef = useRef(p);
  pRef.current = p;
  const [near, setNear] = useState<EntInfo | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [toast, setToast] = useState<{ k: number; text: string } | null>(null);
  const [arrow, setArrow] = useState<{ deg: number; dist: number; label: string } | null>(null);
  const targetRef = useRef<{ x: number; z: number } | null>(null);
  const [hurtFx, setHurtFx] = useState(false);
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window);
  const [tracked, setTracked] = useState<string | null>(null);
  const [hearts, setHearts] = useState({ h: maxHeartsOf(p), max: maxHeartsOf(p) });
  const powersRef = useRef<Record<PowerId, boolean>>(powersOf(p));
  const modalRef = useRef<Modal | null>(null);
  modalRef.current = modal;

  // first visit: make sure world state exists in storage
  useEffect(() => { update((x) => { const s = ensureWorld(x); s.visits++; }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // create the 3D game
  useEffect(() => {
    const host = hostRef.current!;
    const prof = pRef.current;
    const s = ensureWorld(prof);
    const g = new Game(host, {
      world,
      look: { ...prof.avatar },
      equipped: s.equipped,
      ability: abilities(prof),
      learnables: buildLearnables(prof, world),
      openedChests: s.chests,
      gateOpen: bossOpen(prof, world).open || s.bossDone.includes(world.id),
      bossDone: s.bossDone.includes(world.id),
      quality: data.device.quality ?? 'high',
      enemies: enemyWords(prof, world, world.enemy.count, new Set()).map((id, i) => ({ id: `en_${id}_${i}`, itemId: id, icon: ITEM[id].icon })),
      maxHearts: maxHeartsOf(prof),
      powers: { doubleJump: powersOf(prof).wings },
      onHearts: (h, max) => setHearts((old) => {
        if (h < old.h) { setHurtFx(true); setTimeout(() => setHurtFx(false), 500); }
        return { h, max };
      }),
      onFaint: () => setModal({ type: 'msg', title: 'אופס! התעלפתם 💫', he: 'הבלבולים הצליחו לבלבל אתכם. חזרתם לנקודת ההתחלה עם כל הלבבות. לא איבדתם כלום!\nטיפ: הניפו חרב על בלבול (F או ⚔️) ונצחו אותו בקרב מילים.', icon: '💫' }),
      onNear: setNear,
      onInteract: (e) => handleInteract(e),
      onQuality: (q) => setDevice({ quality: q }),
    });
    gameRef.current = g;
    exposeForTests({ __game: g, __pool: worldPool(world) });
    refreshMarkers(g);
    g.setReviewChest(dueReviewItems(prof).length > 0);
    // respawn collectibles for active collect steps
    for (const q of activeQuests(prof, world)) {
      const cur = currentStep(prof, q);
      if (cur?.step.type === 'collect') g.spawnCollectibles(cur.step.tag, cur.step.spawn.model, cur.step.spawn.n, cur.step.spawn.decoys);
    }
    const onFirst = () => { if (data.device.music !== false) startMusic(() => g.isNight()); window.removeEventListener('pointerdown', onFirst); window.removeEventListener('keydown', onFirst); window.removeEventListener('keydown', onHot); };
    window.addEventListener('pointerdown', onFirst);
    window.addEventListener('keydown', onFirst);
    const onHot = (e: KeyboardEvent) => {
      if (modalRef.current) return;
      if (e.code === 'KeyJ') setModal({ type: 'quests' });
      else if (e.code === 'KeyP') setModal({ type: 'powers' });
      else if (e.code === 'KeyI') setModal({ type: 'gear' });
    };
    window.addEventListener('keydown', onHot);
    const seen = (s as { storySeen?: string[] }).storySeen ?? [];
    if (!seen.includes(world.id)) setTimeout(() => setModal({ type: 'story', then: s.visits <= 1 ? 'pixi' : undefined }), 500);
    else if (s.visits <= 1) setTimeout(() => openNpc(world.npcs.find((n) => n.id === 'pixi')!), 600);
    return () => { g.dispose(); gameRef.current = null; stopMusic(); stopSpeech(); window.removeEventListener('pointerdown', onFirst); window.removeEventListener('keydown', onFirst); };
  }, [world.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // pause the world while a window is open
  useEffect(() => { gameRef.current?.setPaused(!!modal); }, [modal]);

  // learning time, in steps of 15 seconds while the page is visible
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      update((x) => { const d = (x.daily[today()] ??= { sec: 0, correct: 0, total: 0 }); d.sec += 15; });
      if (timeUp(pRef.current) && !modalRef.current) setModal({ type: 'timeup' });
    }, 15000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // arrow toward the tracked quest's target
  useEffect(() => {
    const id = window.setInterval(() => {
      const g = gameRef.current;
      if (!g) return;
      const prof = pRef.current;
      const qs = activeQuests(prof, world);
      const q = qs.find((x) => x.id === tracked) ?? qs[0];
      let target: { x: number; z: number } | null = null;
      let label = '';
      if (q) {
        const cur = currentStep(prof, q);
        const giver = () => g.findEnt((e) => e.npcId === q.giver);
        if (!cur || cur.step.type === 'game') { target = giver(); label = world.npcs.find((n) => n.id === q.giver)?.name ?? ''; }
        else if (cur.step.type === 'collect') { const tag = cur.step.tag; target = g.findEnt((e) => e.kind === 'collect' && e.tag === tag); label = cur.step.he; }
        else if (cur.step.type === 'chest') { target = g.findEnt((e) => e.kind === 'chest'); label = 'תיבת אוצר'; }
        else if (cur.step.type === 'learn') {
          const st = cur.step;
          target = g.findEnt((e) => !!e.itemId && (!st.items || st.items.includes(e.itemId)) && (!st.kinds || st.kinds.includes(e.kind)) && (!st.cats || st.cats.includes(ITEM[e.itemId]?.cat)));
          label = st.he;
        } else { target = g.findEnt((e) => !!e.itemId); label = cur.step.he; }
      } else {
        const b = bossOpen(prof, world);
        if (b.open && !ensureWorld(prof).bossDone.includes(world.id)) { target = g.findEnt((e) => e.kind === 'boss'); label = world.boss.name; }
      }
      if (!target && powersRef.current.echo) {
        const opened = ensureWorld(prof).chests;
        target = g.findEnt((e) => e.kind === 'chest' && !opened.includes(e.id));
        label = '👂 תיבת אוצר';
      }
      targetRef.current = target ? { x: target.x, z: target.z } : null;
      if (!target) { setArrow(null); return; }
      const ang = Math.atan2(target.x - g.pos.x, target.z - g.pos.z) - (g.yaw + Math.PI);
      setArrow({ deg: (-ang * 180) / Math.PI, dist: Math.round(Math.hypot(target.x - g.pos.x, target.z - g.pos.z)), label });
    }, 250);
    return () => clearInterval(id);
  }, [world.id, tracked]); // eslint-disable-line react-hooks/exhaustive-deps

  function say(text: string, npc?: NpcDef) { return sayEn(text, false, npc?.voice); }
  function flash(text: string) { setToast({ k: Date.now(), text }); }

  function refreshMarkers(g = gameRef.current) {
    if (!g) return;
    const prof = pRef.current;
    for (const n of world.npcs) {
      const qs = world.quests.filter((q) => q.giver === n.id);
      const ready = qs.some((q) => questReady(prof, q));
      const offer = qs.some((q) => questAvailable(prof, q));
      const gameStep = qs.some((q) => currentStep(prof, q)?.step.type === 'game');
      g.setNpcMarker(n.id, ready ? '✓' : offer ? '!' : gameStep ? '?' : n.role === 'shop' ? '?' : null);
    }
  }

  function questEvents(ev: WorldEvent) {
    let finishedStep = false;
    update((x) => {
      const before = activeQuests(x, world).map((q) => currentStep(x, q)?.index);
      const touched = questEvent(x, world, ev);
      if (touched.length) {
        const after = activeQuests(x, world).map((q) => currentStep(x, q)?.index);
        finishedStep = after.some((a, i) => a !== before[i]);
      }
    });
    setTimeout(() => {
      const prof = pRef.current;
      const g = gameRef.current;
      refreshMarkers();
      if (finishedStep && g) {
        sfx.unlock();
        flash('✅ שלב במשימה הושלם!');
        for (const q of activeQuests(prof, world)) {
          const cur = currentStep(prof, q);
          if (cur?.step.type === 'collect' && g.countCollectibles(cur.step.tag) === 0) g.spawnCollectibles(cur.step.tag, cur.step.spawn.model, cur.step.spawn.n, cur.step.spawn.decoys);
          if (!cur) flash(`📜 המשימה "${q.title}" מוכנה! חזרו אל ${world.npcs.find((n) => n.id === q.giver)?.name}`);
        }
      }
    }, 50);
  }

  function applyAll(results: Result[], extra?: { attempt?: boolean; spoke?: boolean }) {
    let gained = 0;
    update((x) => {
      for (const r of results) gained += applyResult(x, r).coins;
      if (extra?.attempt) { x.wallet.coins += 3; gained += 3; }
      if (extra?.spoke) awardSpeaker(x);
      checkAchievements(x);
    });
    if (gained) { sfx.coin(); flash(`+${gained} 🪙`); }
    setTimeout(checkPowers, 60);
  }

  /** New powers grow out of learning: celebrate them and give them to the hero right away. */
  function checkPowers() {
    const prof = pRef.current;
    const now = powersOf(prof);
    const fresh = POWERS.filter((pw) => now[pw.id] && !powersRef.current[pw.id]);
    powersRef.current = now;
    if (!fresh.length) return;
    const g = gameRef.current;
    g?.setPowers({ doubleJump: now.wings }, maxHeartsOf(prof));
    g?.setEquipment(ensureWorld(prof).equipped, abilities(prof));
    g?.playerAnim('reward');
    sfx.win();
    const pw = fresh[0];
    setTimeout(() => setModal({ type: 'msg', title: `✨ כוח חדש: ${pw.he}!`, he: `למדתם מספיק מילים כדי לפתוח כוח חדש.\n${pw.icon} ${pw.what}`, en: pw.en, icon: pw.icon }), 700);
  }

  // ------------------------------------------------------------ interactions
  function handleInteract(e: EntInfo) {
    if (modalRef.current) return;
    const prof = pRef.current;
    const g = gameRef.current!;
    if (timeUp(prof) && prof.settings.lockAtLimit) { setModal({ type: 'timeup' }); return; }
    switch (e.kind) {
      case 'animal':
      case 'crystal':
      case 'block':
      case 'flower': {
        const task = encounterTask(prof, e.itemId!, Math.random, { speak: speakNeeded(prof, world) });
        if (e.kind === 'animal') { say(ANIMAL_SOUND[e.itemId!] ?? '', { voice: { pitch: 0.6, rate: 0.9 } } as NpcDef); }
        setModal({ type: 'encounter', ent: e, task });
        break;
      }
      case 'enemy': {
        const task = encounterTask(prof, e.itemId!, Math.random, { speak: speakNeeded(prof, world) });
        sayEn(sayOf(ITEM[e.itemId!]));
        setModal({ type: 'duel', ent: e, task });
        break;
      }
      case 'collect': {
        if (e.tag!.startsWith('decoy:')) {
          const what = e.model!.startsWith('flower_') ? `This is a ${e.model!.slice(7)} flower.` : e.model!.startsWith('gem_') ? `This is a ${e.model!.slice(4)} gem.` : e.model!.startsWith('letter:') ? `This is the letter ${e.model!.slice(7)}.` : 'Not this one!';
          sayEn(what);
          g.playerAnim('sad');
          flash(`🤔 ${what}`);
          return;
        }
        g.removeEnt(e.id);
        g.playerAnim('pickup');
        sfx.coin();
        questEvents({ type: 'collect', tag: e.tag! });
        setTimeout(() => {
          const q = activeQuests(pRef.current, world).find((x) => x.steps.some((s) => s.type === 'collect' && s.tag === e.tag));
          const idx = q?.steps.findIndex((s) => s.type === 'collect' && s.tag === e.tag) ?? -1;
          const count = q ? ensureWorld(pRef.current).quests[q.id].progress[idx] : 0;
          const word = e.model!.startsWith('letter:') ? `The letter ${e.model!.slice(7)}!` : `${COUNT_EN[count] ?? count}!`;
          sayEn(word);
        }, 80);
        break;
      }
      case 'npc': {
        const npc = world.npcs.find((n) => n.id === e.npcId)!;
        openNpc(npc);
        break;
      }
      case 'chest': {
        setModal({ type: 'challenge', title: 'תיבת אוצר נעולה! ענו על 3 שאלות כדי לפתוח', tasks: chestTasks(prof, world), kind: 'chest', entId: e.id });
        break;
      }
      case 'review': {
        const tasks = planReview(prof).tasks.slice(0, 6);
        if (!tasks.length) { setModal({ type: 'msg', title: 'תיבת החזרה', he: 'אין כרגע מילים לחזרה. תחזרו מחר!', icon: '🧰' }); return; }
        setModal({ type: 'challenge', title: 'תיבת החזרה היומית: חוזרים על מילים שלמדתם', tasks, kind: 'review', entId: e.id });
        break;
      }
      case 'gate': {
        const b = bossOpen(prof, world);
        const main = world.quests.find((q) => q.kind === 'main');
        setModal({
          type: 'msg', title: `השער של ${world.boss.name}`, icon: '🚪',
          he: `${world.boss.he}\n\nכדי לפתוח את השער צריך:\n${b.mainDone ? '✅' : '⬜'} לסיים את המשימה הראשית "${main?.title}"\n${b.mastery >= b.need ? '✅' : '⬜'} ללמוד לפחות ${Math.round(b.need * 100)}% ממילות העולם (עכשיו: ${Math.round(b.mastery * 100)}%)`,
        });
        break;
      }
      case 'boss': {
        const tasks = bossTasks(prof, world);
        say(`I am the ${world.boss.nameEn}. Answer my questions!`, { voice: { pitch: 0.5, rate: 0.8 } } as NpcDef);
        setModal({ type: 'challenge', title: `אתגר הבוס: ${world.boss.name}`, tasks, kind: 'boss' });
        break;
      }
      case 'portal': {
        const idx = WORLDS.findIndex((w) => w.id === world.id);
        const next = WORLDS[idx + 1];
        if (next && ensureWorld(prof).unlocked.includes(next.id)) travel(next.id);
        else setModal({ type: 'msg', title: 'סיימתם את כל העולמות!', he: 'אתם גיבורים אמיתיים! אפשר לחזור לכל עולם ולהמשיך ללמוד ולאסוף.', icon: '🏆' });
        break;
      }
    }
  }

  function openNpc(npc: NpcDef) {
    say(npc.hello.en, npc);
    setModal({ type: 'npc', npc });
  }

  function travel(id: string) {
    update((x) => { ensureWorld(x).current = id; });
    setModal(null);
  }

  // encounter finished
  function onEncounterDone(m: Extract<Modal, { type: 'encounter' }>, results: Result[], extra?: { attempt?: boolean; spoke?: boolean }) {
    const g = gameRef.current!;
    const good = results.length > 0 && results.every((r) => r.correct);
    applyAll(results, extra);
    const isSpeak = m.task.kind === 'speak';
    if (isSpeak) questEvents({ type: 'speak' });
    // the quest moves on whenever the task was completed, also after a mistake: the child
    // still found the answer. The mistake is kept for spaced review (the word comes back sooner).
    if (results.length || isSpeak) questEvents({ type: 'learn', itemId: m.ent.itemId!, kind: m.ent.kind, correct: true });
    g.react(m.ent.id, good || isSpeak);
    g.playerAnim(good || isSpeak ? 'happy' : 'sad');
    setModal(null);
    // crystals that were answered correctly make room for a new word
    if ((good || isSpeak) && m.ent.kind === 'crystal') {
      setTimeout(() => {
        g.removeEnt(m.ent.id);
        const exclude = new Set<string>(g.ents.map((x) => x.itemId).filter(Boolean) as string[]);
        const [next] = pickItems(pRef.current, world, 1, exclude);
        if (next) g.spawnLearnable({ id: `cr_${next}_${Date.now()}`, kind: 'crystal', itemId: next, icon: ITEM[next].icon });
      }, 700);
    } else if (!good && !isSpeak) {
      g.setMarkerVisible(m.ent.id, true);
    }
  }

  /** A word duel with a Muddle is over. */
  function onDuelDone(m: Extract<Modal, { type: 'duel' }>, results: Result[], extra?: { attempt?: boolean; spoke?: boolean }) {
    const g = gameRef.current!;
    const isSpeak = m.task.kind === 'speak';
    const first = results.length > 0 && results.every((r) => r.correct);
    applyAll(results, extra);
    if (isSpeak) questEvents({ type: 'speak' });
    if (results.length || isSpeak) questEvents({ type: 'learn', itemId: m.ent.itemId!, kind: 'enemy', correct: true });
    setModal(null);
    if (!results.length && !isSpeak) { g.enemyRetreat(m.ent.id); return; }
    const coins = (first ? 6 : 3) * (powersRef.current.spark ? 2 : 1);
    g.defeatEnemy(m.ent.id, `+${coins} 🪙`);
    sfx.win();
    update((x) => { x.wallet.coins += coins; x.wallet.xp += first ? 8 : 4; });
    flash(`⚔️ ניצחתם את ה${world.enemy.name}! +${coins} 🪙`);
    // a new Muddle appears somewhere else after a while
    setTimeout(() => {
      const gg = gameRef.current;
      if (!gg) return;
      const used = new Set<string>(gg.ents.map((x) => x.itemId).filter(Boolean) as string[]);
      const [id] = enemyWords(pRef.current, world, 1, used);
      if (id) gg.spawnEnemy({ id: `en_${id}_${Date.now()}`, itemId: id, icon: ITEM[id].icon });
    }, 40000);
  }

  function onChallengeDone(m: Extract<Modal, { type: 'challenge' }>, correct: number, total: number) {
    const g = gameRef.current!;
    const pass = total > 0 && correct / total >= (m.kind === 'boss' ? 0.7 : 0.6);
    if (m.kind === 'chest') {
      if (pass) {
        g.openChest(m.entId!);
        g.playerAnim('reward');
        const coins = 15 + Math.floor(Math.random() * 20);
        let gearWon: string | null = null;
        update((x) => {
          const s = ensureWorld(x);
          s.chests.push(m.entId!);
          x.wallet.coins += coins;
          x.wallet.diamonds += 1;
          if (Math.random() < 0.35) {
            const cheap = GEAR.filter((gg) => !gg.special && gg.tier <= world.stage + 1 && !s.gearOwned.includes(gg.id));
            if (cheap.length) { gearWon = cheap[Math.floor(Math.random() * cheap.length)].id; s.gearOwned.push(gearWon); }
          }
        });
        questEvents({ type: 'chest' });
        sfx.win();
        setTimeout(() => {
          const gw = gearWon ? GEAR_BY_ID[gearWon] : null;
          setModal({ type: 'msg', title: 'התיבה נפתחה! 🎉', he: `מצאתם ${coins} מטבעות ויהלום אחד!${gw ? `\nובנוסף: ${gw.he}! אפשר ללבוש אותו בתרמיל 🎒` : ''}`, en: gw ? `You found a ${gw.en}!` : 'Treasure!', icon: '💰' });
        }, 400);
        return;
      }
      setModal({ type: 'msg', title: 'כמעט!', he: `ענית נכון על ${correct} מתוך ${total}. התיבה נשארה סגורה, אבל אפשר לנסות שוב מתי שרוצים! 💪`, icon: '🔒' });
      return;
    }
    if (m.kind === 'review') {
      update((x) => { x.wallet.coins += 10; x.wallet.diamonds += 1; ensureWorld(x).dailyDone = today(); });
      g.setReviewChest(dueReviewItems(pRef.current).length > 0);
      g.playerAnim('reward');
      setModal({ type: 'msg', title: 'כל הכבוד על החזרה! 🧠', he: 'קיבלתם 10 מטבעות ויהלום. מילים שחוזרים עליהן נזכרות לתמיד!', icon: '💎' });
      return;
    }
    if (m.kind === 'boss') {
      if (pass) {
        let next: WorldDef | undefined;
        update((x) => { next = winBoss(x, world); checkAchievements(x); });
        g.defeatBoss();
        g.playerAnim('reward');
        sfx.win();
        const stones = ensureWorld(pRef.current).bossDone.length;
        setModal({ type: 'msg', title: `🏆 ניצחתם את ${world.boss.name}!`, he: `🔮 אבן הידע של ${world.name} חזרה! (${stones} מתוך ${WORLDS.length} אבנים)\nהשער נפתח ופורטל קסום הופיע!${next ? `\nהממלכה הבאה נפתחה: ${next.name}. היכנסו לפורטל!` : '\nהחזרתם את כל אבני הידע! הממלכות זורחות שוב!'}\nקיבלתם 100 מטבעות ו-8 יהלומים.`, en: 'You brought back a Stone of Knowledge!', icon: '🔮' });
      } else {
        setModal({ type: 'msg', title: 'כמעט!', he: `ענית נכון על ${correct} מתוך ${total}. כדי לנצח צריך ${Math.ceil(total * 0.7)}. תרגלו עוד קצת בעולם ונסו שוב!`, icon: '💪' });
      }
      return;
    }
    if (m.kind === 'quest') {
      if (pass) questEvents({ type: 'game', game: m.game!, questId: m.questId! });
      setModal({ type: 'msg', title: pass ? 'מצוין! 🎉' : 'כמעט!', he: pass ? 'התקדמתם במשימה!' : 'ננסה שוב? אפשר לדבר שוב עם הדמות.', icon: pass ? '⭐' : '💪' });
    }
  }

  const rank = RANKS[rankIndex(p.wallet.xp)];
  const nextRank = RANKS[rankIndex(p.wallet.xp) + 1];
  const quests = activeQuests(p, world);
  const nearLabel = near ? labelFor(near, world) : '';

  return (
    <div className="w3d">
      <div ref={hostRef} className="w3d-canvas" />
      {/* HUD */}
      <div className="w3d-hud">
        <button className={`pcard ${hurtFx ? 'hurt' : ''}`} onClick={() => setModal({ type: 'gear' })} title="הגיבור והציוד">
          <div className="pcard-face"><Hero avatar={p.avatar} size={54} /><span className="pcard-lvl">{rankIndex(p.wallet.xp) + 1}</span></div>
          <div className="pcard-name">{p.name}<small><En>{rank.en}</En></small></div>
          <div className="pcard-hearts" title="לבבות: נגיעה של בלבול מורידה לב, והם חוזרים לבד">
            {Array.from({ length: hearts.max }, (_, i) => <span key={i} className={i < hearts.h ? 'on' : 'off'}>❤️</span>)}
          </div>
          <div className="pcard-xp" title="ניסיון (XP) לדרגה הבאה"><div style={{ width: `${Math.round((nextRank ? (p.wallet.xp - rank.xp) / (nextRank.xp - rank.xp) : 1) * 100)}%` }} /></div>
        </button>
        <div className="chips">
          <span className="chip place">🗺️ {world.name}</span>
          <span className="chip" title="מטבעות">🪙 {p.wallet.coins}</span>
          <span className="chip" title="יהלומים">💎 {p.wallet.diamonds}</span>
          <span className="chip" title="אבני הידע שהחזרתם">🔮 {ensureWorld(p).bossDone.length}/{WORLDS.length}</span>
        </div>
        <div className="w3d-btns">
          <button className="hud-btn" title="משימות" onClick={() => setModal({ type: 'quests' })}>📜</button>
          <button className="hud-btn" title="כוחות" onClick={() => setModal({ type: 'powers' })}>✨</button>
          <button className="hud-btn" title="ציוד" onClick={() => setModal({ type: 'gear' })}>🎒</button>
          <button className="hud-btn" title="מקשים" onClick={() => setModal({ type: 'keys' })}>⌨️</button>
          <button className="hud-btn" title="תפריט" onClick={() => setModal({ type: 'menu' })}>☰</button>
        </div>
      </div>
      <div className="mm-wrap"><Minimap game={gameRef} target={targetRef} /></div>
      {!touch && !modal && (
        <Hotbar
          near={!!near}
          onSword={() => gameRef.current?.swing()}
          onAct={() => gameRef.current?.interact()}
          onJump={() => gameRef.current?.jump()}
          onQuests={() => setModal({ type: 'quests' })}
          onPowers={() => setModal({ type: 'powers' })}
          onBag={() => setModal({ type: 'gear' })}
        />
      )}
      {/* quest tracker */}
      {quests.length > 0 && (
        <div className="w3d-tracker">
          {quests.slice(0, 3).map((q) => {
            const cur = currentStep(p, q);
            const st = ensureWorld(p).quests[q.id];
            return (
              <button key={q.id} className={`trk ${tracked === q.id || (!tracked && q === quests[0]) ? 'on' : ''}`} onClick={() => setTracked(q.id)}>
                <b>{q.kind === 'main' ? '⭐ ' : ''}{q.title}</b>
                <small>{cur ? `${cur.step.he} (${st.progress[cur.index]}/${cur.step.count})` : `✅ חזרו אל ${world.npcs.find((n) => n.id === q.giver)?.name}`}</small>
              </button>
            );
          })}
        </div>
      )}
      {arrow && !modal && (
        <div className="w3d-arrow">
          <span style={{ transform: `rotate(${arrow.deg}deg)` }}>⬆</span>
          <small>{arrow.label} · {arrow.dist} מ׳</small>
        </div>
      )}
      {toast && <div key={toast.k} className="w3d-toast">{toast.text}</div>}
      {/* interaction prompt */}
      {near && !modal && (
        <div className="w3d-prompt">
          <span>{nearLabel}</span>
          {near.kind === 'enemy' ? (
            <button className="act" onClick={() => gameRef.current?.swing()}>{touch ? '⚔️' : <>⚔️ <kbd>F</kbd></>}</button>
          ) : (
            <button className="act" onClick={() => gameRef.current?.interact()}>{touch ? '✋' : <>לחצו <kbd>E</kbd></>}</button>
          )}
        </div>
      )}
      {touch && !modal && <TouchControls game={gameRef} />}
      {!touch && !modal && <button className="w3d-help" onClick={() => setModal({ type: 'keys' })}>⌨️ W A S D / חיצים: הליכה · Shift: ריצה · רווח: קפיצה · E: פעולה · F או קליק: חרב ⚔️ · גרירה: מצלמה · כל המקשים</button>}
      {modal && renderModal()}
    </div>
  );

  function renderModal() {
    const m = modal!;
    const close = () => setModal(null);
    switch (m.type) {
      case 'encounter': {
        const q = questionFor(m.ent, m.task);
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet">
              <div className="enc-head">
                <b className="enc-title">{q.he}</b>
                <En className="muted">{q.en}</En>
                {m.ent.kind === 'animal' && <button className="mini-btn" onClick={() => sayEn(ANIMAL_SOUND[m.ent.itemId!] ?? '', false, { pitch: 0.6, rate: 0.9 })}>🔊 הקול של החיה</button>}
                <button className="x-btn small" onClick={close}>✕</button>
              </div>
              <TaskView task={m.task} onDone={(r, extra) => onEncounterDone(m, r, extra)} speechOn={p.settings.speech} heroName={p.name} />
            </div>
          </div>
        );
      }
      case 'duel':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet duel">
              <div className="enc-head">
                <b className="enc-title">⚔️ קרב מילים! ה{world.enemy.name} מגן על המילה שלו</b>
                <small className="muted">ענו נכון כדי לשבור את המגן ולנצח</small>
                <button className="x-btn small" onClick={() => { gameRef.current?.enemyRetreat(m.ent.id); close(); }}>✕</button>
              </div>
              <TaskView task={m.task} onDone={(r, extra) => onDuelDone(m, r, extra)} speechOn={p.settings.speech} heroName={p.name} />
            </div>
          </div>
        );
      case 'story':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet narrow center-text pop story-sheet">
              <div className="stones">{WORLDS.map((w, i) => <span key={w.id} className={ensureWorld(p).bossDone.includes(w.id) ? 'got' : ''} title={w.name}>{['🟢', '🔵', '⚪', '🟣', '🟡'][i]}</span>)}</div>
              <h2>{world.name}</h2>
              <p className="story-text">{world.story.he}</p>
              <div className="row center"><En className="muted">{world.story.en}</En><SpeakBtn text={world.story.en} /></div>
              <Btn big color="gold" onClick={() => {
                update((x) => { const s = ensureWorld(x) as ReturnType<typeof ensureWorld> & { storySeen?: string[] }; s.storySeen = [...(s.storySeen ?? []), world.id]; });
                if (m.then === 'pixi') openNpc(world.npcs.find((n) => n.id === 'pixi')!);
                else close();
              }}>יוצאים להרפתקה! ⚔️</Btn>
            </div>
          </div>
        );
      case 'powers':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet narrow">
              <div className="enc-head"><b>✨ הכוחות שלי</b><button className="x-btn small" onClick={close}>✕</button></div>
              <p className="muted">כוחות נפתחים מלמידה: כל מילה שלומדים בכישור מסוים מקרבת כוח חדש.</p>
              {POWERS.map((pw) => {
                const have = skillLearned(p, pw.skill);
                const on = have >= pw.need;
                return (
                  <div key={pw.id} className={`card power ${on ? 'on' : ''}`}>
                    <span className="power-icon">{on ? pw.icon : '🔒'}</span>
                    <div className="col grow">
                      <b>{pw.he} <En className="muted">{pw.en}</En></b>
                      <small>{pw.what}</small>
                      <Bar value={have / pw.need} color={on ? '#5fb43f' : '#7e57c2'} />
                      <small className="muted">{on ? '✅ פעיל!' : `${have}/${pw.need} מילים ב${POWER_SKILL_HE[pw.skill]}`}</small>
                    </div>
                  </div>
                );
              })}
              <Btn big onClick={close}>חזרה למשחק</Btn>
            </div>
          </div>
        );
      case 'challenge':
        return <Challenge m={m} onClose={close} onDone={(c, t) => onChallengeDone(m, c, t)} onResult={(good) => { if (m.kind === 'boss' && good) gameRef.current?.bossHit(); }} apply={applyAll} />;
      case 'npc':
        return <NpcPanel npc={m.npc} world={world} onClose={close} say={say} onShop={() => setModal({ type: 'shop' })} onStartGame={(q, game) => {
          const tasks = [questGameTask(pRef.current, world, game)];
          setModal({ type: 'challenge', title: q.title, tasks, kind: 'quest', questId: q.id, game });
        }} onAccept={(q) => {
          update((x) => startQuest(x, q));
          sfx.unlock();
          const st = q.steps[0];
          if (st.type === 'collect') { gameRef.current?.spawnCollectibles(st.tag, st.spawn.model, st.spawn.n, st.spawn.decoys); sayEn(st.en); }
          setTracked(q.id);
          setTimeout(() => refreshMarkers(), 50);
          close();
          flash(`📜 משימה חדשה: ${q.title}`);
        }} onComplete={(q) => {
          update((x) => { completeQuest(x, q); checkAchievements(x); });
          say(q.done.en, m.npc);
          gameRef.current?.playerAnim('reward');
          sfx.win();
          setTimeout(() => {
            const prof = pRef.current;
            gameRef.current?.setEquipment(ensureWorld(prof).equipped, abilities(prof));
            if (bossOpen(prof, world).open) gameRef.current?.openGate();
            refreshMarkers();
          }, 50);
          const gear = q.reward.gear ? GEAR_BY_ID[q.reward.gear] : null;
          setModal({ type: 'msg', title: `המשימה "${q.title}" הושלמה! 🎉`, he: `${q.done.he}\n\nקיבלתם: ${q.reward.coins} 🪙 ו-${q.reward.diamonds} 💎${gear ? `\nופרס מיוחד: ${gear.he}!` : ''}`, en: q.done.en, icon: '🏆' });
        }} />;
      case 'shop':
      case 'gear':
        return <GearPanel shop={m.type === 'shop'} onClose={close} onChange={() => setTimeout(() => { const prof = pRef.current; gameRef.current?.setEquipment(ensureWorld(prof).equipped, abilities(prof)); }, 30)} />;
      case 'quests':
        return <QuestLog world={world} onClose={close} onTrack={(id) => { setTracked(id); close(); }} />;
      case 'menu':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet narrow">
              <h2>תפריט</h2>
              <h3>🌍 העולמות</h3>
              <div className="worlds">
                {WORLDS.map((w) => {
                  const open = ensureWorld(p).unlocked.includes(w.id);
                  return (
                    <button key={w.id} className={`world-card ${w.id === world.id ? 'on' : ''}`} disabled={!open} onClick={() => travel(w.id)}>
                      <b>{open ? w.name : '🔒 ' + w.name}</b>
                      <small>שלב {w.stage}{ensureWorld(p).bossDone.includes(w.id) ? ' · 🏆' : ''}</small>
                    </button>
                  );
                })}
              </div>
              <div className="row center">
                <Btn color="blue" onClick={() => go({ name: 'map' })}>🗺️ משימות קלאסיות</Btn>
                <Btn color="gold" onClick={() => go({ name: 'house' })}>🏠 הבית שלי</Btn>
                <Btn color="purple" onClick={() => go({ name: 'backpack' })}>📖 המילים וההישגים</Btn>
              </div>
              <div className="row center">
                <Btn color="stone" onClick={() => setDevice({ sfx: !data.device.sfx })}>{data.device.sfx ? '🔔 צלילים: פועל' : '🔕 צלילים: כבוי'}</Btn>
                <Btn color="stone" onClick={() => { const v = data.device.music === false; setDevice({ music: v }); v ? startMusic(() => !!gameRef.current?.isNight()) : stopMusic(); }}>{data.device.music === false ? '🎵 מוזיקה: כבויה' : '🎵 מוזיקה: פועלת'}</Btn>
                <Btn color="stone" onClick={() => { const q = (data.device.quality ?? 'high') === 'high' ? 'low' : 'high'; setDevice({ quality: q }); gameRef.current?.setQuality(q); }}>{(data.device.quality ?? 'high') === 'high' ? '✨ גרפיקה: גבוהה' : '⚡ גרפיקה: מהירה'}</Btn>
              </div>
              <div className="row center">
                <Btn color="blue" onClick={() => {
                  const vs = rankedEnglishVoices().slice(0, 6);
                  if (!vs.length) return;
                  const cur = vs.findIndex((v) => v.voiceURI === data.device.voiceURI);
                  const next = vs[(cur + 1) % vs.length];
                  setDevice({ voiceURI: next.voiceURI });
                  setTimeout(() => sayEn('Hello! A, B, C. What animal am I?'), 50);
                }}>🔊 החלפת קול באנגלית ({(rankedEnglishVoices().find((v) => v.voiceURI === data.device.voiceURI) ?? rankedEnglishVoices()[0])?.name.replace(/Microsoft |Google /, '').slice(0, 22) ?? 'אין'})</Btn>
              </div>
              <div className="row center">
                <Btn color="red" onClick={() => go({ name: 'profiles' })}>👥 החלפת שחקן</Btn>
                <Btn onClick={close}>חזרה למשחק</Btn>
              </div>
              <small className="muted">ההתקדמות נשמרת אוטומטית.</small>
            </div>
          </div>
        );
      case 'msg':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet narrow center-text pop">
              {m.icon && <Icon icon={m.icon} size={72} />}
              <h2>{m.title}</h2>
              <p className="pre">{m.he}</p>
              {m.en && <div className="row center"><En className="sentence-big">{m.en}</En><SpeakBtn text={m.en} /></div>}
              <Btn big onClick={close}>המשך ⬅</Btn>
            </div>
          </div>
        );
      case 'keys':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet narrow">
              <div className="enc-head"><b>⌨️ איך משחקים</b><button className="x-btn small" onClick={close}>✕</button></div>
              <table className="keys">
                <tbody>
                  <tr><td><kbd>W</kbd> <kbd>↑</kbd></td><td>הליכה קדימה</td><td>🕹️ ג'ויסטיק</td></tr>
                  <tr><td><kbd>S</kbd> <kbd>↓</kbd></td><td>הליכה אחורה</td><td>🕹️ ג'ויסטיק</td></tr>
                  <tr><td><kbd>A</kbd> <kbd>←</kbd></td><td>הליכה שמאלה</td><td>🕹️ ג'ויסטיק</td></tr>
                  <tr><td><kbd>D</kbd> <kbd>→</kbd></td><td>הליכה ימינה</td><td>🕹️ ג'ויסטיק</td></tr>
                  <tr><td><kbd>Shift</kbd> (להחזיק)</td><td>ריצה</td><td>🏃</td></tr>
                  <tr><td><kbd>רווח</kbd></td><td>קפיצה</td><td>⤒</td></tr>
                  <tr><td><kbd>E</kbd> או <kbd>Enter</kbd></td><td>לדבר עם דמות, לגעת בחיה או בקריסטל, לאסוף, לפתוח תיבה</td><td>✋</td></tr>
                  <tr><td><kbd>F</kbd> / <kbd>Q</kbd> או קליק בעכבר</td><td>הנפת חרב: פוגעת בבלבולים (קרב מילים), חותכת דשא, ונגיעה בקריסטל או בתיבה פותחת שאלה</td><td>⚔️</td></tr>
                  <tr><td>❤️</td><td>לבבות: נגיעה של בלבול מורידה לב. הלבבות חוזרים לבד. מגן יכול לחסום מכה</td><td>❤️</td></tr>
                  <tr><td>✨</td><td>כוחות שנפתחים מלמידה</td><td>✨</td></tr>
                  <tr><td>גרירת עכבר</td><td>סיבוב המצלמה</td><td>גרירת אצבע בצד ימין</td></tr>
                  <tr><td>גלגלת העכבר</td><td>התקרבות והתרחקות</td><td></td></tr>
                  <tr><td>📜</td><td>רשימת המשימות</td><td>📜</td></tr>
                  <tr><td>🎒</td><td>ציוד: ללבוש חרב, מגן, קסדה</td><td>🎒</td></tr>
                  <tr><td>☰</td><td>תפריט: עולמות, משימות קלאסיות, בית, צלילים, גרפיקה</td><td>☰</td></tr>
                </tbody>
              </table>
              <small className="muted">העמודה הימנית: מחשב. העמודה השמאלית: טאבלט.</small>
              <Btn big onClick={close}>הבנתי! ⬅</Btn>
            </div>
          </div>
        );
      case 'timeup':
        return (
          <div className="w3d-modal">
            <div className="w3d-sheet narrow center-text pop">
              <PixiFace size={90} bounce />
              <h2>כל הכבוד! 🌙</h2>
              <p>הגעתם לזמן הלמידה של היום. ההתקדמות נשמרה, ומחר נמשיך בהרפתקה!</p>
              <div className="row center">
                <Btn color="gold" big onClick={() => go({ name: 'profiles' })}>שמירה ויציאה</Btn>
                {!p.settings.lockAtLimit && <Btn color="stone" onClick={close}>עוד קצת</Btn>}
              </div>
            </div>
          </div>
        );
    }
  }
}

const POWER_SKILL_HE: Record<string, string> = { listen: 'האזנה', meaning: 'הבנה', phonics: 'צלילים', read: 'קריאה', speak: 'דיבור', write: 'כתיבה', use: 'שימוש בהקשר' };

/** The title of an encounter window matches the task the child really gets (not always "what animal am I"). */
function questionFor(e: EntInfo, task: Task): { en: string; he: string } {
  const who = e.kind === 'animal' ? '🐾 ' : e.kind === 'flower' ? '🌸 ' : e.kind === 'block' ? '🧱 ' : '💠 ';
  switch (task.kind) {
    case 'speak': return { he: who + 'אמרו את המילה בקול!', en: 'Say it!' };
    case 'listen': return { he: who + (e.kind === 'animal' ? 'מי אני? הקשיבו ובחרו' : 'הקשיבו ובחרו את התמונה'), en: 'Listen and choose' };
    case 'picture': return { he: who + (e.kind === 'animal' ? 'איזו חיה אני? בחרו את המילה' : 'מה זה באנגלית?'), en: 'What is this?' };
    case 'decode': return { he: who + 'קראו את המילה ובחרו תמונה', en: 'Read and choose' };
    case 'blend': return { he: who + 'חברו את הצלילים', en: 'Blend the sounds' };
    case 'sound': return { he: who + 'איזו אות עושה את הצליל?', en: 'Which letter makes this sound?' };
    case 'firstLetter': return { he: who + 'באיזו אות מתחילה המילה?', en: 'What is the first letter?' };
    case 'missing': case 'spell': return { he: who + 'כתבו את המילה', en: 'Spell the word' };
    case 'riddle': return { he: who + 'חידה! מי אני?', en: 'A riddle!' };
    case 'rhyme': return { he: who + 'מה מתחרז?', en: 'What rhymes?' };
    case 'sentenceChoice': case 'build': return { he: who + 'משפט באנגלית', en: 'A sentence' };
    default: return { he: who + 'אתגר!', en: 'Challenge!' };
  }
}

function labelFor(e: EntInfo, w: WorldDef): string {
  switch (e.kind) {
    case 'npc': return w.npcs.find((n) => n.id === e.npcId)?.name ?? '';
    case 'animal': return '🐾 חיה – מי אני?';
    case 'crystal': return '💠 קריסטל מילים';
    case 'block': return '🧱 קוביית סימן';
    case 'flower': return '🌸 פרח – איזה צבע?';
    case 'chest': return '🧰 תיבת אוצר';
    case 'review': return '⭐ תיבת החזרה היומית';
    case 'collect': return '✨ לאסוף';
    case 'gate': return '🚪 שער הבוס';
    case 'boss': return '⚔️ ' + w.boss.name;
    case 'portal': return '🌀 פורטל לעולם הבא';
    case 'enemy': return `⚔️ ${w.enemy.name}! הניפו חרב`;
  }
  return '';
}

/** Several tasks in a row (chests, reviews, bosses, quest games). */
function Challenge({ m, onClose, onDone, onResult, apply }: { m: Extract<Modal, { type: 'challenge' }>; onClose: () => void; onDone: (correct: number, total: number) => void; onResult: (good: boolean) => void; apply: (r: Result[], e?: { attempt?: boolean; spoke?: boolean }) => void }) {
  const p = useProfile();
  const [i, setI] = useState(0);
  const [score, setScore] = useState({ c: 0, t: 0 });
  const expected = useMemo(() => m.tasks.reduce((s, t) => s + expectedResults(t), 0), [m.tasks]);
  const need = Math.ceil(expected * (m.kind === 'boss' ? 0.7 : 0.6));
  const task = m.tasks[i];
  return (
    <div className="w3d-modal">
      <div className={`w3d-sheet ${m.kind === 'boss' ? 'boss' : ''}`}>
        <div className="enc-head">
          <b>{m.title}</b>
          <span className="muted">{i + 1}/{m.tasks.length}</span>
          <button className="x-btn small" onClick={onClose}>✕</button>
        </div>
        {m.kind === 'boss' && (
          <div className="boss-bar"><span>❤️ כוח הבוס</span><Bar value={1 - score.c / need} color="#e53935" /><span>{Math.max(0, need - score.c)}</span></div>
        )}
        <div key={i}>
          <TaskView task={task} speechOn={p.settings.speech} heroName={p.name} onDone={(results, extra) => {
            apply(results, extra);
            const c = results.filter((r) => r.correct).length;
            results.forEach((r) => onResult(r.correct));
            const ns = { c: score.c + c + (results.length === 0 && extra?.attempt ? 1 : 0), t: score.t + Math.max(1, results.length) };
            setScore(ns);
            if (i + 1 < m.tasks.length) setI(i + 1);
            else onDone(ns.c, ns.t);
          }} />
        </div>
      </div>
    </div>
  );
}

function NpcPanel({ npc, world, onClose, say, onAccept, onComplete, onStartGame, onShop }: { npc: NpcDef; world: WorldDef; onClose: () => void; say: (t: string, n?: NpcDef) => void; onAccept: (q: QuestDef) => void; onComplete: (q: QuestDef) => void; onStartGame: (q: QuestDef, game: string) => void; onShop: () => void }) {
  const p = useProfile();
  const qs = world.quests.filter((q) => q.giver === npc.id);
  const ws = ensureWorld(p);
  const offer = qs.find((q) => questAvailable(p, q));
  const ready = qs.find((q) => questReady(p, q));
  const active = qs.filter((q) => ws.quests[q.id]?.status === 'active' && !questReady(p, q));
  let line = npc.hello;
  if (ready) line = { en: 'You did it! Thank you so much!', he: 'הצלחתם! תודה רבה!' };
  else if (offer) line = offer.offer;
  else if (active.length) line = { en: 'How is it going? I believe in you!', he: 'איך הולך? אני מאמין בך!' };
  if (npc.id === 'pixi') line = pixiTip(p, world);
  useEffect(() => { if (line.en !== npc.hello.en) setTimeout(() => say(line.en, npc), 900); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="w3d-modal">
      <div className="w3d-sheet narrow npc-sheet">
        <div className="enc-head"><b>{npc.name}</b><En className="muted">{npc.nameEn}</En><button className="x-btn small" onClick={onClose}>✕</button></div>
        <div className="npc-he">{line.he}</div>
        <div className="npc-line">
          <En className="sentence-big">{line.en}</En>
          <button className="speak-btn" onClick={() => say(line.en, npc)}>🔊</button>
        </div>
        {ready && <Btn big color="gold" onClick={() => onComplete(ready)}>🎁 לקבל את הפרס</Btn>}
        {!ready && offer && (
          <div className="card quest-offer">
            <b>{offer.kind === 'main' ? '⭐ משימה ראשית: ' : 'משימה: '}{offer.title}</b>
            <ul>{offer.steps.map((s, i) => <li key={i}>{s.he}</li>)}</ul>
            <small>פרס: {offer.reward.coins} 🪙 · {offer.reward.diamonds} 💎{offer.reward.gear ? ` · ${GEAR_BY_ID[offer.reward.gear].he}` : ''}</small>
            <div className="row center"><Btn big onClick={() => onAccept(offer)}>✔ אני אעזור!</Btn><Btn color="stone" onClick={onClose}>אולי אחר כך</Btn></div>
          </div>
        )}
        {active.map((q) => {
          const cur = currentStep(p, q);
          return (
            <div key={q.id} className="card quest-offer">
              <b>{q.title}</b>
              <small>{cur ? `${cur.step.he} (${ws.quests[q.id].progress[cur.index]}/${cur.step.count})` : ''}</small>
              {cur?.step.type === 'game' && <Btn big color="purple" onClick={() => onStartGame(q, (cur.step as { game: string }).game)}>▶ בואו נתחיל</Btn>}
            </div>
          );
        })}
        {npc.role === 'shop' && <Btn big color="gold" onClick={onShop}>🛒 לחנות הציוד</Btn>}
        {!ready && !offer && !active.length && npc.role !== 'shop' && npc.id !== 'pixi' && <p className="muted">אין לי עוד משימות כרגע. תודה על העזרה! 💛</p>}
        <Btn color="stone" onClick={() => { say('Goodbye!', npc); onClose(); }}>👋 להתראות <En>(Goodbye)</En></Btn>
      </div>
    </div>
  );
}

function pixiTip(p: Profile, w: WorldDef): { en: string; he: string } {
  const ws = ensureWorld(p);
  const main = w.quests.find((q) => q.kind === 'main');
  if (main && !ws.quests[main.id]) return { en: `Go and talk to ${w.npcs.find((n) => n.id === main.giver)?.nameEn}! Look for the yellow "!" sign.`, he: `לכו לדבר עם ${w.npcs.find((n) => n.id === main.giver)?.name}! חפשו את הסימן הצהוב "!". אפשר גם ללכת לחיות ולקריסטלים ולענות על שאלות.` };
  const b = bossOpen(p, w);
  if (ws.bossDone.includes(w.id)) return { en: 'The portal is open! Walk into it to go to the next world.', he: 'הפורטל פתוח! היכנסו אליו כדי לעבור לעולם הבא.' };
  if (b.open) return { en: `The gate is open! Go and meet the ${w.boss.nameEn}!`, he: `השער פתוח! לכו לפגוש את ${w.boss.name}!` };
  if (b.mainDone) return { en: 'Learn more words! Talk to animals and touch the crystals.', he: `צריך ללמוד עוד מילים כדי לפתוח את השער (${Math.round(b.mastery * 100)}% מתוך ${Math.round(b.need * 100)}%). דברו עם החיות וגעו בקריסטלים!` };
  return { en: 'Follow the arrow at the top of the screen. It shows you where to go!', he: 'עקבו אחרי החץ בראש המסך. הוא מראה לאן ללכת! לחצו על 📜 כדי לראות את המשימות.' };
}

function GearPanel({ shop, onClose, onChange }: { shop: boolean; onClose: () => void; onChange: () => void }) {
  const p = useProfile();
  const { update } = useStore();
  const ws = ensureWorld(p);
  const slots: Slot[] = ['sword', 'shield', 'helmet', 'armor', 'boots', 'backpack'];
  const [slot, setSlot] = useState<Slot>('sword');
  const items = GEAR.filter((g) => g.slot === slot && (shop ? !g.special || ws.gearOwned.includes(g.id) : ws.gearOwned.includes(g.id)));
  return (
    <div className="w3d-modal side">
      <div className="w3d-sheet gear-sheet">
        <div className="enc-head"><b>{shop ? '🛒 חנות הציוד של מרק' : '🎒 הציוד שלי'}</b><span>🪙 {p.wallet.coins} · 💎 {p.wallet.diamonds}</span><button className="x-btn small" onClick={onClose}>✕</button></div>
        <div className="tabs">{slots.map((s) => <button key={s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)}>{SLOT_HE[s]}</button>)}</div>
        <div className="gear-list">
          {items.length === 0 && <p className="muted">{shop ? 'אין פריטים' : 'עוד אין לכם פריטים מהסוג הזה. אפשר לקנות אצל הסוחר או לזכות במשימות ובתיבות!'}</p>}
          {items.map((g) => {
            const owned = ws.gearOwned.includes(g.id);
            const on = ws.equipped[g.slot] === g.id;
            return (
              <div key={g.id} className={`gear-item card ${on ? 'on' : ''}`}>
                <span className="swatch-big" style={{ background: g.color }} />
                <div className="col grow">
                  <b>{g.he} {g.special ? '⭐' : ''}</b>
                  <div className="row"><En>{g.en}</En><SpeakBtn text={g.en} /></div>
                  {g.ability && <small>✨ {g.ability}</small>}
                </div>
                {owned ? (
                  <Btn color={on ? 'stone' : 'blue'} onClick={() => { update((x) => equip(x, on ? null : g.id, g.slot)); onChange(); }}>{on ? 'להוריד' : 'ללבוש'}</Btn>
                ) : (
                  <Btn color="gold" disabled={p.wallet.coins < g.coins || p.wallet.diamonds < g.diamonds} onClick={() => { update((x) => { buyGear(x, g.id); checkAchievements(x); }); sfx.coin(); sayEn(`A ${g.en}!`); onChange(); }}>
                    {g.coins ? `🪙 ${g.coins}` : ''} {g.diamonds ? `💎 ${g.diamonds}` : ''}
                  </Btn>
                )}
              </div>
            );
          })}
        </div>
        <small className="muted">הציוד מופיע על הדמות שלכם בעולם. מטבעות ויהלומים מרוויחים רק מלמידה.</small>
      </div>
    </div>
  );
}

function QuestLog({ world, onClose, onTrack }: { world: WorldDef; onClose: () => void; onTrack: (id: string) => void }) {
  const p = useProfile();
  const ws = ensureWorld(p);
  const b = bossOpen(p, world);
  return (
    <div className="w3d-modal">
      <div className="w3d-sheet narrow">
        <div className="enc-head"><b>📜 המשימות ב{world.name}</b><button className="x-btn small" onClick={onClose}>✕</button></div>
        {world.quests.map((q) => {
          const s = ws.quests[q.id];
          const status = s?.status === 'done' ? '✅ הושלמה' : s ? (questReady(p, q) ? '🎁 מוכנה, חזרו לדמות' : '▶ פעילה') : questAvailable(p, q) ? `❕ זמינה אצל ${world.npcs.find((n) => n.id === q.giver)?.name}` : '🔒 נפתחת בהמשך';
          return (
            <div key={q.id} className="card quest-offer">
              <b>{q.kind === 'main' ? '⭐ ' : ''}{q.title} <En className="muted">{q.titleEn}</En></b>
              <small>{status}</small>
              {s && s.status === 'active' && <ul>{q.steps.map((st, i) => <li key={i}>{s.progress[i] >= st.count ? '✅' : '⬜'} {st.he} ({s.progress[i]}/{st.count})</li>)}</ul>}
              {s?.status === 'active' && <Btn color="blue" onClick={() => onTrack(q.id)}>🧭 הראו לי את הדרך</Btn>}
            </div>
          );
        })}
        <div className="card quest-offer">
          <b>⚔️ {world.boss.name}</b>
          <small>{ws.bossDone.includes(world.id) ? '🏆 ניצחתם!' : b.open ? 'השער פתוח!' : `צריך: משימה ראשית ${b.mainDone ? '✅' : '⬜'} · מילים שנלמדו ${Math.round(b.mastery * 100)}% מתוך ${Math.round(b.need * 100)}%`}</small>
          <Bar value={b.mastery / b.need} />
        </div>
        <small className="muted">מילים שנלמדו בעולם הזה: {worldPool(world).filter((id) => maxBox(p, id) >= 2).length} מתוך {worldPool(world).length} · הישגים: {p.achievements.length}/{Object.keys(ACHIEVEMENTS).length}</small>
      </div>
    </div>
  );
}

function TouchControls({ game }: { game: React.MutableRefObject<Game | null> }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [run, setRun] = useState(false);
  const cam = useRef<{ x: number; y: number; id: number } | null>(null);
  function move(e: React.PointerEvent) {
    const r = base.current!.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    setKnob({ x, y });
    game.current?.setTouchMove(x, -y);
  }
  function end() { setKnob({ x: 0, y: 0 }); game.current?.setTouchMove(0, 0); }
  return (
    <>
      <div ref={base} className="joy" onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e); }} onPointerMove={(e) => e.buttons && move(e)} onPointerUp={end} onPointerCancel={end}>
        <div className="knob" style={{ transform: `translate(${knob.x * 40}px, ${knob.y * 40}px)` }} />
      </div>
      <div className="cam-pad" onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); cam.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; }} onPointerMove={(e) => { if (!cam.current) return; game.current?.rotateCamera(e.clientX - cam.current.x, e.clientY - cam.current.y); cam.current.x = e.clientX; cam.current.y = e.clientY; }} onPointerUp={() => (cam.current = null)} />
      <div className="touch-btns">
        <button className="tb sword" onClick={() => game.current?.swing()}>⚔️</button>
        <button className={`tb ${run ? 'on' : ''}`} onClick={() => { const v = !run; setRun(v); game.current?.setTouchRun(v); }}>🏃</button>
        <button className="tb" onClick={() => game.current?.jump()}>⤒</button>
      </div>
    </>
  );
}

