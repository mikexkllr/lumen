import { useEffect, useState } from 'react';
import type { ResolvedProblem } from '@lumen/engine';
import { Markdown } from '../lib/markdown.tsx';
import { useApp } from '../lib/store.tsx';
import { recapCards, type Support } from '../lib/scaffolding.ts';
import { Visual } from '../widgets/index.tsx';
import { Lux } from './Lux.tsx';

export function LearningAid({ returned, support, examples, locale, ask, onExample, onObservation, onPractice }: {
  returned?: boolean;
  support: Support;
  examples: ResolvedProblem[];
  locale: string;
  ask(): void;
  onExample(example?: ResolvedProblem): void;
  onObservation?(text: string): void;
  onPractice(example: ResolvedProblem): void;
}) {
  const { t } = useApp();
  const { idea, opening, firstCalculation } = support;
  const [index, setIndex] = useState(0);
  const example = examples[index];
  const [expanded, setExpanded] = useState(!returned && (opening || (firstCalculation && !!example)));
  const [practice, setPractice] = useState(!!example && (!opening || !idea));
  const [show, setShow] = useState(false);
  const clearTrial = () => {
    setShow(false);
    onObservation?.('');
  };
  useEffect(() => { onExample(expanded && practice ? example : undefined); }, [expanded, practice, example, onExample]);
  if (!example && !idea) return null;
  const cards = practice ? [] : recapCards(idea);
  const visual = practice ? example.visual : idea?.visual;
  return (
    <section className="learning-aid">
      <button type="button" className="aid-toggle" aria-expanded={expanded} onClick={() => {
        setExpanded(!expanded);
        onObservation?.('');
      }}>
        <span aria-hidden="true"><Lux mood="think" size={32} still /></span>
        {practice ? t('lux.chip.example') : idea?.title ?? t('player.idea')}
        <span aria-hidden="true">{expanded ? '−' : '+'}</span>
      </button>
      {expanded && <div className="aid-body">
        {practice ? <>
          {example.body && <Markdown text={example.body} />}
          <Markdown text={example.prompt} />
        </> : <Markdown text={idea!.body} />}
        {cards.length > 0 && <dl className="aid-cards">{cards.map(({ icon, front, back }, i) => <div key={i}>
          <dt>{icon} {front}</dt><dd><Markdown text={back} /></dd>
        </div>)}</dl>}
        {!practice && idea?.reveal && <Markdown text={idea.reveal.body} />}
        {!cards.length && visual && <Visual watch={practice ? undefined : idea?.watch} key={practice ? index : 'idea'} {...visual} locale={locale} onChange={(info) => onObservation?.(info.description)} />}
        {practice && <div aria-live="polite" className="aid-method">
          {example.hints[0] && <Markdown text={example.hints[0]} />}
          {show ? <Markdown text={example.explanation!} /> : <div className="row wrap">
            <button type="button" className="btn small" onClick={() => setShow(true)}>{t('player.solution')}</button>
            <button type="button" className="btn small" onClick={() => onPractice(example)}>{t('player.practice')}</button>
          </div>}
        </div>}
        <div className="row wrap">
          {idea && example && <button type="button" className="lux-chip" onClick={() => {
            clearTrial();
            setPractice(!practice);
          }}>{practice ? t('player.idea') : t('lux.chip.example')}</button>}
          {practice && examples.length > 1 && <button type="button" className="lux-chip" onClick={() => {
            const next = (index + 1) % examples.length;
            setIndex(next);
            clearTrial();
          }}>{t('stage.chip.example')}</button>}
          <button type="button" className="lux-chip" onClick={ask}>Lux · {t(practice ? 'lux.chip.explain-step' : 'lux.chip.explain-task')}</button>
        </div>
      </div>}
    </section>
  );
}
