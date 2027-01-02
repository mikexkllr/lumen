import { useEffect, useRef, useState } from 'react';
import { buildTutorContext, checkProblem, initialState, isAnswered, referenceSolve, type ResolvedProblem, type TutorStatus } from '@lumen/engine';
import { inline, Markdown } from '../lib/markdown.tsx';
import { useApp } from '../lib/store.tsx';
import { prefersReducedMotion } from '../lib/settings.ts';
import { VIEWS, Visual } from '../widgets/index.tsx';
import { LuxButton, LuxChat, useLux } from './LuxChat.tsx';
import { Stage, Footer } from './stage.tsx';

/** A separate scratch exercise. Its inputs, history and hints never touch the lesson's score. */
export function Practice({ problem, note, onBack, onAnother }: {
  problem: ResolvedProblem; note?: string; onBack(): void; onAnother?: () => void;
}) {
  const { t, settings } = useApp();
  const reduce = prefersReducedMotion(settings);
  const [state, setState] = useState(() => initialState(problem));
  const [attempts, setAttempts] = useState(0);
  const [status, setStatus] = useState<Exclude<TutorStatus, 'explain'>>('unanswered');
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const observation = useRef('');
  const View = VIEWS[problem.widget.kind];
  const finished = status === 'correct' || status === 'revealed';
  const canCheck = !finished && isAnswered(problem, state);
  const hint = problem.hints[Math.min(attempts, problem.hints.length - 1)];
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const lux = useLux(() => ({
    ...buildTutorContext(problem, state, { status, attempts, hintsShown: Math.min(attempts + 1, problem.hints.length), lesson: t('player.practice') }),
    lessonNote: note?.slice(0, 550), observation: observation.current || undefined,
  }));
  function check() {
    if (!canCheck) return;
    const result = checkProblem(problem, state);
    setAttempts(attempts + 1);
    setStatus(result.correct ? 'correct' : 'wrong');
    setMessage(result.feedback?.text ?? '');
  }
  function reveal() {
    const solved = referenceSolve(problem);
    if (solved) setState(solved.state);
    setStatus('revealed');
  }
  return <>
    <Stage reduce={reduce}>
      <span className="step-chip">{t('player.practice')}</span>
      {problem.body && <Markdown text={problem.body} className="context" />}
      {problem.visual && <Visual {...problem.visual} locale={problem.locale} onChange={(info) => { observation.current = info.description; }} />}
      <h1 className="prompt" id="practice-prompt">{inline(problem.prompt)}</h1>
      <View params={problem.params} state={state} readOnly={finished} locale={problem.locale} labelledBy="practice-prompt"
        result={status === 'wrong' ? 'bad' : status === 'correct' ? 'ok' : null}
        answer={finished ? problem.answer : undefined}
        dispatch={(action) => {
          if (finished) return;
          setStatus('unanswered');
          setState((prev: unknown) => problem.widget.applyAction(prev, action, problem.params));
        }} onSubmit={check} />
      <div className="practice-note" role="status">
        {finished ? <>
          <strong>{t(status === 'correct' ? 'player.correct' : 'player.solution')}</strong>
          <Markdown text={problem.explanation!} />
        </> : <>
          {status === 'wrong' && <><strong>{t('player.wrong')}</strong>{message && <Markdown text={message} />}</>}
          {hint && (status !== 'wrong' || hint !== message) && <Markdown text={hint} />}
        </>}
      </div>
      <div className="row wrap">
        {!finished && <button className="btn small" onClick={reveal}>{t('player.showSolution')}</button>}
        {onAnother && <button className="btn small" onClick={onAnother}>{t('stage.chip.example')}</button>}
      </div>
    </Stage>
    <Footer state={status === 'correct' ? 'correct' : 'idle'} onEnter={open ? undefined : finished ? onBack : check}>
      <div className="foot-actions">
        <LuxButton label={t('lux.ask')} reduce={reduce} onClick={() => setOpen(true)} />
        <button className={finished ? 'btn primary grow' : 'btn quiet'} onClick={onBack}>{t('lux.back')}</button>
        {!finished && <button className="btn primary grow" onClick={check} disabled={!canCheck}>{t('player.testExample')}</button>}
      </div>
    </Footer>
    <LuxChat open={open} onClose={() => setOpen(false)} lux={lux} reduce={reduce} status={status}
      autoIntent={status === 'wrong' ? 'why-wrong' : finished ? 'why-right' : 'explain-task'} autoKey={status + attempts} />
  </>;
}
