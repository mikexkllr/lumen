/**
 * A lesson's picture on the course path: the first figure of the lesson, drawn small.
 * It shows what the lesson is about – two pizzas, a number line, a circuit – the way an
 * illustration does, and it is the real thing the learner will meet inside.
 */
import { getWidget, resolveProblem, type Lesson, type ProblemStep } from '@lumen/engine';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/store.tsx';
import { FigureView } from '../widgets/Figure.tsx';

type Params = Record<string, unknown>;

/** Scenes that are mostly text; they only stand in when a lesson has nothing to look at. */
const TEXTY = new Set(['table', 'code', 'chat', 'formula']);

/** The picture of a lesson: an explain screen's figure first, then a task's; drawn scenes before text. */
export function lessonPicture(lesson: Lesson, locale: string): Params | null {
  let fallback: Params | null = null;
  for (const kind of ['explain', 'problem'] as const) {
    for (const s of lesson.steps) {
      if (s.kind !== kind || s.visual?.widget !== 'figure') continue;
      const scene = String((s.visual.params as Params).scene);
      if (TEXTY.has(scene) && fallback) continue;
      let params: Params = s.visual.params as Params;
      if (s.kind === 'problem') {
        try {
          // tasks with variants hold templates; the first variant fills them in
          params = (resolveProblem(s as ProblemStep, 0, locale).visual?.params as Params | undefined) ?? params;
        } catch {
          continue;
        }
      }
      if (!TEXTY.has(scene)) return params;
      fallback = params;
    }
  }
  return fallback;
}

/** Pictures of every lesson of a course, once its bundle is loaded (it is needed to start a lesson anyway). */
export function useLessonPictures(topicId: string): Map<string, Params> | null {
  const { lib } = useApp();
  const [pictures, setPictures] = useState<Map<string, Params> | null>(null);
  useEffect(() => {
    if (!lib) return;
    let live = true;
    // a picture must never take the page down: a sync throw counts like a failed load
    Promise.resolve()
      .then(() => lib.topic(topicId))
      .then((bundle) => {
        if (!live) return;
        const out = new Map<string, Params>();
        for (const lesson of bundle.concepts) {
          const p = lessonPicture(lesson, lib.locale);
          if (p) out.set(lesson.id, p);
        }
        setPictures(out);
      })
      .catch(() => {
        /* no pictures: the path still works */
      });
    return () => {
      live = false;
    };
  }, [lib, topicId]);
  return pictures;
}

/**
 * A figure scaled down to fit its box. It is laid out at `base` px width (as on a phone)
 * and then shrunk as a whole, so it keeps its proportions; decorative to screen readers.
 * `zoom` > 1 crops the edges a little so that wide, flat pictures (a number line) stay legible.
 */
export function FigureThumb({ params, locale, base = 260, zoom = 1 }: { params: Params; locale: string; base?: number; zoom?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const parsed = useMemo(() => getWidget('figure')?.params.safeParse(params), [params]);
  useLayoutEffect(() => {
    const b = box.current;
    const i = inner.current;
    if (!b || !i) return;
    const fit = () => {
      const w = i.offsetWidth;
      const h = i.offsetHeight;
      const fitW = b.clientWidth / w;
      const fitH = b.clientHeight / h;
      // never larger than drawn: a picture blown up looks coarse
      if (w && h) setScale(Math.min(Math.min(fitW, fitH) * zoom, Math.max(fitW, fitH), 1));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    ro.observe(i);
    return () => ro.disconnect();
  }, [parsed, zoom]);
  if (!parsed?.success) return null;
  return (
    <div ref={box} className="fig-thumb" aria-hidden="true" inert>
      <div ref={inner} className="fig-thumb-in" style={{ width: base, transform: `translate(-50%, -50%) scale(${scale})`, visibility: scale ? 'visible' : 'hidden' }}>
        <FigureView params={parsed.data} state={null} dispatch={() => {}} readOnly locale={locale} />
      </div>
    </div>
  );
}
