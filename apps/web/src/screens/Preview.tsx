/**
 * Authoring preview: every step of a concept rendered live, with the same
 * evals that run in CI. Under `lumen dev`, saving a YAML file reloads the page.
 */
import { useMemo, useState } from 'react';
import { evalConcept, FIGURE_SAMPLES, GAME_SAMPLES, getWidget, initialState, randomSeed, referenceSolve, resolveProblem, talkProblem, type Concept, type ExplainStep, type Issue, type ProblemStep, type TalkStep } from '@lumen/engine';
import { Icon, PageHeader } from '../components/ui.tsx';
import { inline, Markdown } from '../lib/markdown.tsx';
import { href } from '../lib/router.ts';
import { useApp } from '../lib/store.tsx';
import { VIEWS, Visual } from '../widgets/index.tsx';
import { useEffect } from 'react';
import { play, type SoundName } from '../lib/sound.ts';

export function PreviewIndex() {
  const { t, lib } = useApp();
  if (!lib) return null;
  return (
    <main id="main">
      <PageHeader back="profile" title={t('preview.title')} sub={t('preview.intro')} />
      <p className="small">Content-Version: <code>{lib.manifest.version}</code> · Schema {lib.manifest.schema} · <a href={href('preview/sounds')}>Sounds</a> · <a href={href('preview/figures')}>Figures</a> · <a href={href('preview/games')}>Games</a></p>
      {lib.catalog.topics.map((tp) => (
        <section key={tp.id} className="card flat" style={{ marginBottom: 12 }}>
          <h2>{tp.title} <span className="small muted">({tp.id})</span> <a className="small" href={href(`preview/figures/${tp.id}`)}>figures</a></h2>
          {tp.units.map((u) => (
            <div key={u.id}>
              <h3 className="small muted" style={{ marginTop: 8 }}>{u.title}</h3>
              <ul>
                {[...new Set(u.concepts.map((c) => lib.catalog.concepts[c]?.group ?? c))].map((g) => (
                  <li key={g}><a href={href(`preview/${g}`)}>{lib.catalog.concepts[lib.lessonsOf(g)[0]]?.title}</a> <code className="small">{g}</code> <span className="small muted">· {lib.lessonsOf(g).length} {lib.lessonsOf(g).length === 1 ? 'lesson' : 'lessons'}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}

export function PreviewConcept({ conceptId }: { conceptId: string }) {
  const { t, lib } = useApp();
  const [concept, setConcept] = useState<Concept | null>(null);
  // authors see the concept as they wrote it; `lessons` shows how it is cut for learners
  const lessons = lib?.lessonsOf(lib.catalog.concepts[conceptId]?.group ?? conceptId) ?? [];
  useEffect(() => {
    lib?.group(lib.catalog.concepts[conceptId]?.group ?? conceptId).then(setConcept);
  }, [lib, conceptId]);
  const issues = useMemo(() => (concept ? evalConcept(concept, undefined, { variantSamples: 4, fuzzRuns: 6 }) : []), [concept]);
  if (!concept) return <main id="main"><p>{t('loading')}</p></main>;
  const byStep = new Map<string, Issue[]>();
  for (const i of issues) byStep.set(i.step ?? '', [...(byStep.get(i.step ?? '') ?? []), i]);
  return (
    <main id="main">
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <a className="icon-btn" style={{ marginLeft: -10 }} href={href('preview')} aria-label={t('onb.back')}><Icon name="back" /></a>
        <span className="row wrap" style={{ gap: 6 }}>
          {lessons.map((id) => {
            const m = lib?.catalog.concepts[id];
            return <a key={id} className="btn primary small" href={href(`learn/${id}`)}>▶ {m && (m.depth ?? 1) > 1 ? t(`depth.name${m.depth}`) : `${m?.part ?? 1}/${m?.parts ?? 1}`} · {m?.steps}</a>;
          })}
        </span>
      </div>
      <h1>{concept.title}</h1>
      <p className="small muted">{concept.id} · {concept.license} · {concept.authors.join(', ')} · Skills: {concept.skills.join(', ')}</p>
      {(byStep.get('') ?? []).map((i, k) => <IssueLine key={k} issue={i} />)}
      {!issues.some((i) => i.level !== 'info') && <p className="feedback ok"><span className="fb-icon">✓</span> {t('preview.ok')}</p>}
      {concept.steps.map((s, idx) => (
        <section key={s.id} className="card" style={{ margin: '12px 0' }}>
          <p className="small muted" style={{ marginTop: 0 }}>#{idx} · {s.kind} {s.kind === 'problem' ? `· ${s.widget}` : ''} · <code>{s.id}</code></p>
          {s.kind === 'explain' ? (
            <>
              <Markdown text={s.body} />
              {s.visual && <Visual widget={s.visual.widget} params={s.visual.params} locale={concept.locale} />}
            </>
          ) : s.kind === 'talk' ? (
            <TalkPreview step={s} locale={concept.locale} />
          ) : (
            <ProblemPreview step={s} locale={concept.locale} />
          )}
          {(byStep.get(s.id) ?? []).map((i, k) => <IssueLine key={k} issue={i} />)}
        </section>
      ))}
    </main>
  );
}

function IssueLine({ issue }: { issue: Issue }) {
  return <div className={`issue ${issue.level}`}><strong>{issue.level}</strong> [{issue.code}] {issue.message}</div>;
}

/** A beat of a lesson with Lux, written out: goal, words, board, every reply and hint. */
function TalkPreview({ step, locale }: { step: TalkStep; locale: string }) {
  const task = step.task ? talkProblem(step) : null;
  return (
    <>
      <p className="small muted">{step.goal}</p>
      <Markdown text={step.say} />
      {step.board && <Visual widget={step.board.widget} params={step.board.params} locale={locale} interactive={step.board.interactive} />}
      {task && <ProblemPreview step={task} locale={locale} />}
      {step.choices?.map((c, i) => <div key={i} className="small" style={{ margin: '6px 0' }}><strong>{c.correct ? '✓' : '·'} {inline(c.label)}</strong> <Markdown text={c.reply} /></div>)}
      {step.ask && <p className="small" style={{ overflowWrap: 'anywhere' }}>{step.ask.keywords.map((g) => g.join('/')).join(' + ')} → {step.ask.sample}</p>}
      {[...step.watch.map((w) => `${w.when} → ${w.say}`), ...step.nudges, step.done ? `✓ ${step.done}` : ''].filter(Boolean).map((x, i) => <p key={i} className="small faint" style={{ overflowWrap: 'anywhere' }}>{inline(x)}</p>)}
    </>
  );
}

function ProblemPreview({ step, locale }: { step: ProblemStep; locale: string }) {
  const { t } = useApp();
  const [seed, setSeed] = useState(0);
  const rp = useMemo(() => {
    try {
      return resolveProblem(step, seed, locale);
    } catch (e) {
      return e as Error;
    }
  }, [step, seed, locale]);
  const [state, setState] = useState<unknown>(() => (rp instanceof Error ? null : initialState(rp)));
  useEffect(() => {
    if (!(rp instanceof Error)) setState(initialState(rp));
  }, [rp]);
  if (rp instanceof Error) return <div className="issue error">{rp.message}</div>;
  const View = VIEWS[rp.widget.kind];
  return (
    <div>
      {rp.body && <Markdown text={rp.body} />}
      {rp.visual && <Visual widget={rp.visual.widget} params={rp.visual.params} locale={locale} />}
      <p style={{ fontWeight: 700 }}>{inline(rp.prompt)}</p>
      {View && <View params={rp.params} state={state} dispatch={(a) => setState((s: unknown) => rp.widget.applyAction(s, a, rp.params))} readOnly={false} locale={locale} />}
      <p className="small muted">{rp.widget.describe(state, rp.params, locale)}</p>
      {rp.hints.length > 0 && <p className="small">💡 {rp.hints.join(' · ')}</p>}
      <div className="row wrap">
        <button className="btn small" onClick={() => { const s = referenceSolve(rp); if (s) setState(s.state); }}>{t('preview.solve')}</button>
        {step.variants && <button className="btn small" onClick={() => setSeed(randomSeed())}>{t('preview.variant')} {seed ? `(seed ${seed})` : ''}</button>}
        <button className="btn small" onClick={() => setState(initialState(rp))}>{t('player.reset')}</button>
      </div>
    </div>
  );
}

/** Where each sound is heard, in the order a learner meets them; a number is a version of the sound. */
const SOUND_BOARD: { name: SoundName; when: string; versions?: [string, number][] }[] = [
  { name: 'tap', when: 'A key, a slider step, an option' },
  { name: 'correct', when: 'Right answer; climbs with a run of right answers', versions: [['1', 1], ['2', 2], ['3', 3], ['4+', 4]] },
  { name: 'wrong', when: 'Not yet' },
  { name: 'streak', when: '3, 5, 10 … right in a row (follows “correct”)' },
  { name: 'hint', when: 'A hint appears' },
  { name: 'reveal', when: 'Something is uncovered; first touch of a visual' },
  { name: 'pop', when: 'Playing with a visual; climbs with every move', versions: [0, 1, 2, 3, 4, 5, 6, 7].map((n): [string, number] => [`${n + 1}`, n]) },
  { name: 'achievement', when: 'A visual is solved; a new badge' },
  { name: 'boing', when: 'Lux pops in' },
  { name: 'message', when: 'Lux answers in the chat' },
  { name: 'complete', when: 'Lesson done' },
  { name: 'ignite', when: 'Streak screen: the flame catches' },
  { name: 'streakUp', when: 'Streak screen: the day counts' },
  { name: 'levelUp', when: 'A new level; a streak milestone' },
];

/** Every sound of the app on one page, to listen to them side by side. */
export function PreviewSounds() {
  return (
    <main id="main">
      <PageHeader back="preview" title="Sounds" sub="Every sound of the app. They play here even if sounds are switched off in the settings." />
      <div className="list">
        {SOUND_BOARD.map((s) => (
          <div key={s.name} className="list-row" style={{ flexWrap: 'wrap' }}>
            <span className="lbl"><strong>{s.name}</strong><span className="small muted" style={{ display: 'block' }}>{s.when}</span></span>
            <span className="row wrap" style={{ gap: 6 }}>
              {(s.versions ?? [['', 0] as [string, number]]).map(([label, arg]) => (
                <button key={label} type="button" className="btn small" onClick={() => play(true, s.name, arg)} aria-label={`${s.name} ${label}`.trim()}>
                  <Icon name="play" size={14} /> {label}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
    </main>
  );
}

/** What the checks say about a figure: schema errors and lint warnings. */
function figureIssues(params: Record<string, unknown>, locale: string): string[] {
  const def = getWidget('figure')!;
  const parsed = def.params.safeParse(params);
  if (!parsed.success) return parsed.error.issues.map((i) => `error: ${i.path.join('.')} ${i.message}`);
  return (def.lint?.(parsed.data, undefined, locale) ?? []).map((i) => `${i.level}: ${i.message}`);
}

/**
 * Every figure scene side by side (#/preview/figures), or every picture of one course with
 * the task it belongs to (#/preview/figures/<topic>) – to look over a course's figures at a glance.
 */
export function PreviewFigures({ topicId }: { topicId?: string }) {
  const { lib, settings } = useApp();
  const [steps, setSteps] = useState<{ concept: string; step: ExplainStep | ProblemStep }[] | null>(null);
  useEffect(() => {
    setSteps(null);
    if (!lib || !topicId) return;
    let live = true;
    void lib.topic(topicId).then((tp) => {
      if (live) setSteps(tp.concepts.flatMap((c) => c.steps.flatMap((s) => (s.kind !== 'talk' && s.visual?.widget === 'figure' ? [s] : [])).map((step) => ({ concept: c.id, step }))));
    });
    return () => { live = false; };
  }, [lib, topicId]);
  if (topicId) {
    const topic = lib?.catalog.topics.find((tp) => tp.id === topicId);
    return (
      <main id="main">
        <PageHeader back="preview/figures" title={`${topic?.title ?? topicId} – figures`} sub={steps ? `${steps.length} steps with a figure` : '…'} />
        <div className="fig-gallery">
          {(steps ?? []).map(({ concept, step }) => {
            let rp: ReturnType<typeof resolveProblem> | null = null;
            try {
              rp = step.kind === 'problem' ? resolveProblem(step, 0, settings.locale) : null;
            } catch {
              rp = null;
            }
            const visual = rp?.visual ?? step.visual!;
            const issues = figureIssues(visual.params, settings.locale);
            return (
              <section key={`${concept}/${step.id}`} className="fig-sample">
                <p className="tiny faint"><a href={href(`preview/${concept}`)}>{concept}</a> / {step.id}{step.kind === 'problem' ? ` · ${step.widget}` : ' · explain'}</p>
                <Visual widget="figure" params={visual.params} locale={settings.locale} />
                <p className="fig-sample-prompt">{inline(rp?.prompt ?? (step.kind === 'explain' ? step.body.slice(0, 160) : step.prompt))}</p>
                {issues.map((i, k) => <div key={k} className={`issue ${i.startsWith('error') ? 'error' : 'warning'}`}>{i}</div>)}
              </section>
            );
          })}
        </div>
      </main>
    );
  }
  return (
    <main id="main">
      <PageHeader back="preview" title="Figures" sub="Every scene of the figure widget. A course's own figures: Author preview → figures." />
      <div className="fig-gallery">
        {FIGURE_SAMPLES.map((s) => (
          <section key={s.title} className="fig-sample">
            <p className="tiny faint">{s.title}</p>
            <Visual widget="figure" params={s.params} locale={settings.locale} />
            {figureIssues(s.params, settings.locale).map((i, k) => <div key={k} className={`issue ${i.startsWith('error') ? 'error' : 'warning'}`}>{i}</div>)}
          </section>
        ))}
      </div>
    </main>
  );
}

/** Every game once, playable; `?solved` shows the reference solution below it. */
export function GameGallery({ only }: { only?: string }) {
  const { settings } = useApp();
  return (
    <main id="main">
      <PageHeader back="preview" title="Games" />
      {Object.entries(GAME_SAMPLES).filter(([k]) => !only || k === only).map(([k, params]) => <GameSample key={k} kind={k} params={params} locale={settings.locale} />)}
    </main>
  );
}

function GameSample({ kind, params, locale }: { kind: string; params: Record<string, unknown>; locale: string }) {
  const rp = useMemo(() => resolveProblem({ kind: 'problem', id: `sample/${kind}`, widget: kind, params, prompt: kind, hints: [], feedback: [], difficulty: 1 } as ProblemStep, 0, locale), [kind, params, locale]);
  const [state, setState] = useState<unknown>(() => initialState(rp));
  const View = VIEWS[kind];
  return (
    <section className="card flat" style={{ marginBottom: 16 }} id={`game-${kind}`}>
      <div className="row" style={{ marginBottom: 10 }}>
        <strong>{rp.widget.title[locale.startsWith('de') ? 'de' : 'en']}</strong>
        <span className="spacer" />
        <button className="btn small" onClick={() => setState(initialState(rp))}>0</button>
        <button className="btn small" onClick={() => setState(referenceSolve(rp)?.state ?? initialState(rp))}>✓</button>
      </div>
      <View params={rp.params} state={state} dispatch={(a) => setState((s: unknown) => rp.widget.applyAction(s, a, rp.params))} readOnly={false} locale={locale} />
    </section>
  );
}
