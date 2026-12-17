/**
 * One beat of a lesson led by Lux: he speaks, something stands on the board, and the learner
 * does one thing – works on the board, taps an answer, or says it in their own words. Lux
 * reacts to all of it: remarks while the learner plays (`watch`), a reply to every answer,
 * nudges when they are stuck. With a language model he also answers anything they write and
 * draws a picture when that helps; without one the authored beat carries the lesson alone.
 *
 * The same stage plays lessons from the courses and the ones Lux makes up in the studio.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { askMissing, askUnderstood, checkProblem, getWidget, guideBeat, hashString, initialState, isAnswered, mulberry32, optionIds, referenceSolve, resolveProblem, shuffle, talkBubbles, talkProblem, talkTurn, watchIndex, type ChatMessage, type GuideDrawing, type ResolvedProblem, type TalkStep } from '@lumen/engine';
import { Burst } from '../components/celebrate.tsx';
import { Lux, type LuxMood } from '../components/Lux.tsx';
import { LuxConsent, ReportForm } from '../components/LuxChat.tsx';
import { EASE, Footer, Stage, useGuide } from '../components/stage.tsx';
import { Icon } from '../components/ui.tsx';
import { askGuide, useGuideMode } from '../lib/guide.ts';
import { inline, Markdown } from '../lib/markdown.tsx';
import { prefersReducedMotion } from '../lib/settings.ts';
import { play, vibrate } from '../lib/sound.ts';
import { useApp } from '../lib/store.tsx';
import { reportLux } from '../lib/tutor.ts';
import { speak, stopSpeaking, useSpeaking } from '../lib/voice.ts';
import { VIEWS, Visual } from '../widgets/index.tsx';

export interface BeatAttempt {
  problem: boolean;
  correct: boolean;
  final: boolean;
  attemptNo: number;
  hintsUsed: number;
  revealed?: boolean;
  durationMs: number;
  difficulty: number;
  state?: unknown;
}

export interface BeatOutcome {
  /** There was something to get right. */
  problem: boolean;
  correct: boolean;
  firstTry: boolean;
  /** right at once · with help · Lux had to show it */
  result: 'right' | 'helped' | 'stuck';
  /** First wrong answer, as the state of the beat's task (for the review of mistakes). */
  wrong?: unknown;
  /** What the learner said or asked, for the lesson Lux makes up as they go. */
  note?: string;
}

interface Line {
  id: number;
  who: 'lux' | 'me';
  text: string;
  draw?: GuideDrawing;
  /** Written by the model (can be reported). */
  llm?: { model?: string; question?: string };
  /** The last bubble of a reply carries the flag to report it. */
  last?: boolean;
  reported?: boolean;
}

/** An open question gets this many tries before Lux says how he would put it. */
const ASK_TRIES = 3;

export function LuxStage({ step, titles, color, onAttempt, onConcluded, onDone }: { step: TalkStep; titles: { course?: string; lesson?: string }; color?: string; onAttempt(a: BeatAttempt): void; onConcluded(): void; onDone(o: BeatOutcome): void }) {
  const app = useApp();
  const { t, settings } = app;
  const locale = settings.locale;
  const reduce = prefersReducedMotion(settings);
  const speaking = useSpeaking();
  const { mode, info } = useGuideMode();
  const turn = talkTurn(step);
  const script = useMemo(() => talkBubbles(step.say), [step]);
  const guide = useGuide(script, { locale, voice: settings.voice, reduce });
  /** Lux has got to his question: the learner may answer. */
  const ready = guide.done || guide.at >= script.length - 1;

  const problem = useMemo(() => talkProblem(step), [step]);
  const rp: ResolvedProblem | null = useMemo(() => {
    try {
      return problem ? resolveProblem(problem, 0, locale) : null;
    } catch {
      return null;
    }
  }, [problem, locale]);
  const opinion = turn === 'choices' && !problem;
  const [task, setTask] = useState<unknown>(() => (rp && turn === 'task' ? initialState(rp) : null));
  const board = useRef<unknown>(undefined);
  const [boardAt, setBoardAt] = useState(0);

  const [lines, setLines] = useState<Line[]>([]);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const nextId = useRef(1);
  const [chips, setChips] = useState<string[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [tries, setTries] = useState(0);
  const [hints, setHints] = useState(0);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);
  const [mood, setMood] = useState<LuxMood | null>(null);
  const [shake, setShake] = useState(false);
  const [late, setLate] = useState(false);
  const said = useRef(new Set<number>());
  const firstWrong = useRef<unknown>(undefined);
  const note = useRef<string | undefined>(undefined);
  const result = useRef<BeatOutcome['result']>('right');
  const startedAt = useRef(Date.now());
  const lastAt = useRef(Date.now());
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const choices = useMemo(() => (step.choices ? (opinion ? step.choices.map((_c, i) => i) : shuffle(step.choices.map((_c, i) => i), mulberry32(hashString(step.id)))) : []), [step, opinion]);

  useEffect(() => () => stopSpeaking(), []);
  // after a while the way out is on offer, for games that cannot be lost
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 50_000);
    return () => clearTimeout(id);
  }, []);

  // what was said last stays in view above the bar
  useEffect(() => {
    if (!lines.length && !solved && !busy && pending === null) return;
    const id = setTimeout(() => end.current?.scrollIntoView({ block: 'end', behavior: reduce ? 'auto' : 'smooth' }), 60);
    return () => clearTimeout(id);
  }, [lines.length, busy, solved, pending, reduce]);

  const push = (...add: Omit<Line, 'id'>[]) => setLines((l) => [...l, ...add.map((x) => ({ ...x, id: nextId.current++ }))]);
  const luxSays = (texts: (string | undefined | null)[], extra: Partial<Line> = {}, sound = true) => {
    const list = texts.filter((x): x is string => !!x);
    if (!list.length) return;
    guide.finish();
    push(...list.map((text, i) => ({ who: 'lux' as const, text, ...extra, draw: i === list.length - 1 ? extra.draw : undefined, last: i === list.length - 1 })));
    if (sound) play(settings.sound, 'message');
    if (settings.voice) speak(list.join(' '), { locale, auto: true });
  };
  const feel = (m: LuxMood, ms = 2200) => {
    setMood(m);
    setTimeout(() => setMood((now) => (now === m ? null : now)), ms);
  };

  const log = (a: { correct: boolean; final: boolean; revealed?: boolean; state?: unknown }) => {
    const now = Date.now();
    onAttempt({ problem: !!problem, attemptNo: tries + 1, hintsUsed: hints, durationMs: now - lastAt.current, difficulty: step.task?.difficulty ?? 1, ...a });
    lastAt.current = now;
  };

  const conclude = (ok: boolean, texts: (string | undefined | null)[]) => {
    setSolved(true);
    setCorrect(ok);
    setAsking(false);
    if (ok) {
      play(settings.sound, 'correct');
      vibrate(settings.haptics, 15);
      feel(tries === 0 && hints === 0 ? 'cheer' : 'happy', 3200);
    }
    luxSays([...texts, step.done], {}, !ok);
    onConcluded();
  };
  const missed = (state: unknown) => {
    if (firstWrong.current === undefined) firstWrong.current = state;
    result.current = 'helped';
    setTries((n) => n + 1);
    play(settings.sound, 'wrong');
    vibrate(settings.haptics, [30, 40, 30]);
    feel('oops');
  };

  // ------------------------------------------------------------- the learner's turn

  const choose = (i: number) => {
    if (solved || picked.includes(i)) return;
    const c = step.choices![i];
    setPicked((p) => [...p, i]);
    push({ who: 'me', text: c.label });
    const ids = rp ? optionIds(rp.params) : [];
    const state = rp ? { ...(initialState(rp) as object), selected: [ids[i]] } : undefined;
    if (opinion || c.correct) {
      if (!opinion) log({ correct: true, final: true, state });
      note.current = c.label;
      conclude(true, [c.reply]);
      return;
    }
    log({ correct: false, final: false, state });
    missed(state);
    luxSays([c.reply], {}, false);
  };

  const checkTask = (state: unknown) => {
    if (!rp || solved) return;
    const res = checkProblem(rp, state);
    if (res.correct) {
      log({ correct: true, final: true, state });
      conclude(true, [step.done ? null : rp.explanation]);
      return;
    }
    log({ correct: false, final: false, state });
    setShake(true);
    setTimeout(() => setShake(false), 600);
    missed(state);
    // the game's own verdict, else the next hint that has not been given yet
    const help = res.feedback?.text ?? step.nudges[hints] ?? null;
    if (!res.feedback?.text && step.nudges[hints]) setHints((h) => h + 1);
    luxSays([help ?? t('stage.almost')], {}, false);
    if (rp.widget.outcome) setTask(initialState(rp));
  };

  // games end by themselves
  const over = !!rp && turn === 'task' && !step.task?.check && !!rp.widget.outcome && !solved ? rp.widget.outcome(task, rp.params) : null;
  useEffect(() => {
    if (!over) return;
    const id = setTimeout(() => checkTask(task), 650);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, task]);

  // remarks while the learner plays
  useEffect(() => {
    if (solved || !step.watch.length) return;
    const onBoard = turn !== 'task' || !rp;
    if (onBoard && !boardAt) return;
    const id = setTimeout(() => {
      try {
        const w = onBoard ? getWidget(step.board!.widget)! : rp!.widget;
        const params = onBoard ? w.params.parse(step.board!.params) : rp!.params;
        const state = onBoard ? board.current : task;
        const i = watchIndex(step, { ...(w.scope?.(state, params) ?? {}), params, state }, said.current);
        if (i < 0) return;
        said.current.add(i);
        feel('wow', 1600);
        luxSays([step.watch[i].say]);
      } catch {
        // a board that cannot be read has no remarks
      }
    }, 450);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task, boardAt, solved]);

  const hint = () => {
    play(settings.sound, 'hint');
    result.current = 'helped';
    luxSays([step.nudges[hints]], {}, false);
    setHints((h) => h + 1);
    feel('think', 1600);
  };

  const reveal = () => {
    log({ correct: false, final: true, revealed: true, state: turn === 'task' ? task : undefined });
    result.current = 'stuck';
    if (turn === 'task' && rp) {
      const sol = referenceSolve(rp);
      if (sol) setTask(sol.state);
      conclude(false, [t('stage.shown'), rp.explanation]);
    } else if (turn === 'choices') {
      const right = step.choices!.findIndex((c) => c.correct);
      setPicked((p) => [...p, right]);
      conclude(false, [`${t('stage.itIs')} **${step.choices![right].label}**. ${step.choices![right].reply}`]);
    } else if (turn === 'ask') conclude(false, [`${t('stage.iWouldSay')} ${step.ask!.sample}`]);
  };

  // ------------------------------------------------------------- talking with Lux

  const answerAsk = (text: string, understood: boolean, reply?: { say: string[]; draw?: GuideDrawing; model?: string }) => {
    const state = { input: text };
    const extra: Partial<Line> = reply ? { draw: reply.draw, llm: { model: reply.model, question: text } } : {};
    if (understood) {
      log({ correct: true, final: true, state });
      note.current = text;
      if (reply) luxSays(reply.say, extra);
      conclude(true, reply ? [] : [t('stage.exactly')]);
      return;
    }
    log({ correct: false, final: false, state });
    missed(state);
    if (tries + 1 >= ASK_TRIES) {
      if (reply) luxSays(reply.say, extra);
      reveal();
      return;
    }
    if (reply) {
      luxSays(reply.say, extra, false);
      return;
    }
    const missing = askMissing(step, text);
    luxSays([step.nudges[tries] ?? t('stage.missing', { what: missing.slice(0, 2).join(', ') })], {}, false);
    setHints((h) => Math.max(h, tries + 1));
  };

  const send = async (text: string, decided?: boolean) => {
    const open = turn === 'ask' && !solved;
    const may = decided ?? mode === 'on';
    if (mode === 'ask' && decided === undefined) {
      // before anything leaves the device: ask (see LuxConsent)
      setPending(text);
      return;
    }
    push({ who: 'me', text });
    setDraft('');
    if (!may) {
      if (open) answerAsk(text, askUnderstood(step, text));
      else if (hints < step.nudges.length && !solved) hint();
      return;
    }
    setChips([]);
    setBusy(true);
    if (!open) note.current = text;
    const spec = step.board;
    const history: ChatMessage[] = linesRef.current.slice(-8).map((l) => ({ role: l.who === 'me' ? 'user' : 'assistant', content: l.text.slice(0, 1100) }));
    const ans = await askGuide(
      {
        v: 1,
        job: 'reply',
        locale,
        course: titles.course?.slice(0, 120),
        lesson: titles.lesson?.slice(0, 120),
        beat: guideBeat(step, { locale, solved, state: turn === 'task' ? task : undefined, board: spec ? { widget: spec.widget, params: spec.params, state: board.current } : undefined }),
        message: text.slice(0, 600),
        history,
      },
      { allowed: true, byok: settings.tutorByok },
    );
    setBusy(false);
    const reply = 'reply' in ans ? ans.reply : undefined;
    if (ans.source === 'llm' && reply) {
      if (open) {
        // the model judges the wording; the key ideas count as well, so a strict model cannot hold anyone up
        answerAsk(text, reply.understood === true || (reply.understood === undefined && askUnderstood(step, text)), { ...reply, model: ans.model });
      } else {
        luxSays(reply.say, { draw: reply.draw, llm: { model: ans.model, question: text } });
      }
      setChips(reply.chips);
      return;
    }
    if (open) answerAsk(text, askUnderstood(step, text));
    else luxSays(reply?.say ?? [t('stage.offline')]);
  };

  const decide = (allow: boolean) => {
    const text = pending!;
    setPending(null);
    app.updateSettings(allow ? { tutorConsent: true } : { tutor: false, tutorConsent: false });
    void send(text, allow);
  };

  const submit = () => {
    const text = draft.trim();
    if (text && !busy && pending === null) void send(text.slice(0, 600));
  };

  const done = () => {
    stopSpeaking();
    if (!problem) onAttempt({ problem: false, correct: true, final: true, attemptNo: 1, hintsUsed: 0, durationMs: Date.now() - startedAt.current, difficulty: 1 });
    onDone({ problem: !!problem, correct: !problem || correct, firstTry: !problem || (correct && tries === 0 && hints === 0), result: result.current, wrong: firstWrong.current, note: note.current });
  };

  // End-to-end test builds only (VITE_LUMEN_E2E=1, stripped elsewhere): answer the beat correctly.
  useEffect(() => {
    if (import.meta.env.VITE_LUMEN_E2E !== '1') return;
    const w = window as { __lumenSolve?: () => boolean };
    w.__lumenSolve = () => {
      if (solved || turn === 'none') return true;
      guide.finish();
      if (turn === 'choices') choose(Math.max(0, step.choices!.findIndex((c) => c.correct)));
      else if (turn === 'ask') answerAsk(step.ask!.sample, true);
      else {
        const sol = referenceSolve(rp!);
        if (!sol) return false;
        setTask(sol.state);
        checkTask(sol.state);
      }
      return true;
    };
    return () => { delete w.__lumenSolve; };
  });

  // ------------------------------------------------------------- view

  const finished = solved || turn === 'none';
  const answered = !!rp && turn === 'task' && isAnswered(rp, task);
  const auto = !!rp?.widget.outcome && !step.task?.check;
  const TaskView = rp && turn === 'task' ? VIEWS[rp.widget.kind] : null;
  const canTalk = mode === 'on' || mode === 'ask';
  const writing = (turn === 'ask' && !solved) || asking;
  const hintLeft = !finished && hints < step.nudges.length;
  const giveUp = !finished && !opinion && (turn === 'ask' ? tries > 0 && !hintLeft : !hintLeft && (tries > 0 || hints > 0 || late));
  const quick = chips.length ? chips : finished ? [t('stage.chip.example'), t('stage.chip.deeper')] : [t('stage.chip.simpler'), t('stage.chip.picture')];
  const face: LuxMood = busy ? 'think' : speaking ? 'talk' : (mood ?? (solved ? 'happy' : 'idle'));
  const pop = (delay = 0) => (reduce ? { initial: false as const } : { initial: { opacity: 0, y: 12, scale: 0.97 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { duration: 0.3, delay, ease: EASE } });

  return (
    <>
      <Stage reduce={reduce}>
        <section className="ls-say" aria-label={t('lux.role')} onClick={() => { if (!guide.done) { stopSpeaking(); guide.finish(); } }}>
          <span className="ls-face"><Lux mood={face} size={64} still={reduce} /></span>
          <div className="ls-bubbles">
            {script.map((text, i) => (i <= guide.at || guide.done ? <motion.div key={i} className="ls-bubble" {...pop()}><Markdown text={text} /></motion.div> : null))}
          </div>
        </section>
        {step.board && (
          <motion.div className="ls-board" {...pop(0.12)}>
            <Visual widget={step.board.widget} params={step.board.params} locale={locale} alt={step.board.alt} interactive={step.board.interactive} onChange={(i) => { board.current = i.state; setBoardAt(i.moves); }} />
          </motion.div>
        )}
        {TaskView && rp && (
          <motion.div className={`ls-task widget-area ${shake && !reduce ? 'shake' : ''}`} {...pop(0.2)}>
            <h1 className="prompt" id="beat-prompt">{inline(rp.prompt, 'p')}</h1>
            {rp.body && <Markdown text={rp.body} className="context" />}
            <TaskView
              params={rp.params}
              state={task}
              dispatch={(a: unknown) => {
                if (solved || over) return;
                play(settings.sound, 'tap');
                setAsking(false);
                setTask((s: unknown) => rp.widget.applyAction(s, a, rp.params));
              }}
              readOnly={solved}
              locale={locale}
              result={solved ? 'ok' : null}
              answer={solved ? rp.answer : undefined}
              labelledBy="beat-prompt"
              onSubmit={() => answered && checkTask(task)}
            />
          </motion.div>
        )}
        <div className="ls-thread" aria-live="polite">
          {lines.map((l) => (
            <motion.div key={l.id} className={`ls-line ${l.who}`} {...pop()}>
              <div className="ls-msg"><Markdown text={l.text} /></div>
              {l.draw && <div className="ls-draw"><Visual widget={l.draw.widget} params={l.draw.params} locale={locale} interactive={l.draw.widget !== 'figure'} /></div>}
              {l.llm && l.last && info?.reports && (l.reported ? <span className="lux-reported">{t('lux.report.thanks')}</span> : reporting === l.id ? (
                <ReportForm onCancel={() => setReporting(null)} onSend={async (reason) => { await reportLux({ reason, reply: l.text, question: l.llm!.question, task: step.goal, kind: 'talk', locale, model: l.llm!.model }); setReporting(null); setLines((list) => list.map((x) => (x.id === l.id ? { ...x, reported: true } : x))); }} />
              ) : <button type="button" className="lux-flag" onClick={() => setReporting(l.id)} aria-label={t('lux.report')} title={t('lux.report')}><Icon name="flag" size={12} /></button>)}
            </motion.div>
          ))}
          {pending !== null && info && <div className="ls-line lux"><LuxConsent info={info} onDecide={decide} /></div>}
          {busy && <div className="ls-line lux"><div className="ls-msg lux-typing" aria-label={t('lux.thinking')}><span /><span /><span /></div></div>}
        </div>
        <AnimatePresence>
          {step.choices && ready && !solved && (
            <motion.div key="choices" className="ls-choices" role="group" aria-label={t('stage.yourAnswer')} {...pop(0.1)} exit={{ opacity: 0 }}>
              {choices.map((i) => (
                <button key={i} type="button" className="ls-choice" disabled={picked.includes(i) || busy} data-tried={picked.includes(i)} onClick={() => choose(i)}>{inline(step.choices![i].label, 'c')}</button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={end} className="ls-end" />
      </Stage>
      {solved && correct && !reduce && <div className="party" aria-hidden="true"><Burst color={color} power={tries === 0 && hints === 0 ? 2 : 1} x="50%" y="100%" seed={tries} /></div>}
      <Footer state="idle" onEnter={finished && !writing ? done : undefined}>
        {writing && canTalk && !(turn === 'ask' && !solved && !lines.length) && (
          <div className="lux-chips ls-chips" role="group" aria-label={t('lux.quick')}>
            {quick.map((c) => <button key={c} type="button" className="lux-chip" disabled={busy || pending !== null} onClick={() => void send(c)}>{c}</button>)}
          </div>
        )}
        {writing && (
          <form className="ls-input" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {asking && !finished && turn !== 'ask' && <button type="button" className="icon-btn" onClick={() => setAsking(false)} aria-label={t('lux.close')}><Icon name="close" size={20} /></button>}
            <textarea
              ref={input}
              rows={1}
              value={draft}
              maxLength={600}
              placeholder={turn === 'ask' && !solved ? (step.ask!.placeholder ?? t('stage.ownWords')) : t('lux.placeholder')}
              aria-label={turn === 'ask' && !solved ? t('stage.ownWords') : t('lux.placeholder')}
              enterKeyHint="send"
              onChange={(e) => { setDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`; }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
            />
            <button type="submit" className="lux-send" disabled={!draft.trim() || busy || pending !== null} aria-label={t('lux.send')}><Icon name="send" size={18} /></button>
          </form>
        )}
        {(finished || (turn === 'ask' ? hintLeft || giveUp : !asking)) && (
          <div className="foot-actions ls-actions">
            {canTalk && !writing && (
              <button type="button" className={`tool-btn ls-talk ${turn === 'choices' && !solved ? 'wide' : ''}`} onClick={() => { setAsking(true); setTimeout(() => input.current?.focus({ preventScroll: true }), 60); }}>
                <Icon name="chat" size={18} /> <span>{t('lux.ask')}</span>
              </button>
            )}
            {hintLeft && (
              <button type="button" className={`tool-btn ls-hint ${!canTalk && turn !== 'task' ? 'wide' : ''}`} onClick={hint} disabled={busy}><Icon name="bulb" size={18} /> <span className={canTalk && turn === 'task' ? 'tb-label' : ''}>{t('stage.hint')}</span></button>
            )}
            {giveUp && <button type="button" className="btn quiet" onClick={reveal}>{t('player.showSolution')}</button>}
            {finished ? (
              <button type="button" className="btn grow primary" onClick={done}>{t('player.continue')}</button>
            ) : turn === 'task' && !auto ? (
              <button type="button" className="btn grow primary" disabled={!answered} onClick={() => checkTask(task)}>{t('player.check')}</button>
            ) : null}
          </div>
        )}
      </Footer>
    </>
  );
}
