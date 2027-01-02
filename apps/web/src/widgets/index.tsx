import type { ComponentType } from 'react';
import { getWidget, watchIndex, type ExplainStep } from '@lumen/engine';
import { OrderView, TilesView } from './Arrange.tsx';
import { GraphView, SliderView } from './Graphs.tsx';
import { ChoiceView, ExpressionView, NumericView } from './Inputs.tsx';
import { BalanceView, FractionView, LogicGridView, NumberLineView } from './Manipulatives.tsx';
import { ChartView, DistributionView, RobotView } from './Explore.tsx';
import { BitsView, BucketsView, GatesView, MatchView, NetworkView, PixelsView, VennView } from './Interactive.tsx';
import { AngleView, HanoiView, NimView, RectView, SwapView } from './Games.tsx';
import { EstimateView, SwipeView, ClozeView, TeachView, FlipView } from './Micro.tsx';
import { SimView } from './Sim.tsx';
import { FigureView } from './Figure.tsx';
import { BondsView, CurveView, HuntView, JugsView, LaserView, OutbreakView, RacerView, RiverView } from './ArcadeBoards.tsx';
import { BoundaryView, WiresView } from './LabGames.tsx';
import { CodebreakView, DuelView, MemoryView, MergeView, QubitView, ReactionView, RewriteView, StreamView } from './ArcadeCards.tsx';
import { useEffect, useRef, useState } from 'react';
import type { WidgetViewProps } from './types.ts';

export const VIEWS: Record<string, ComponentType<WidgetViewProps>> = {
  choice: ChoiceView,
  numeric: NumericView,
  expression: ExpressionView,
  order: OrderView,
  tiles: TilesView,
  graph: GraphView,
  slider: SliderView,
  balance: BalanceView,
  fraction: FractionView,
  numberline: NumberLineView,
  'logic-grid': LogicGridView,
  robot: RobotView,
  chart: ChartView,
  distribution: DistributionView,
  buckets: BucketsView,
  match: MatchView,
  pixels: PixelsView,
  bits: BitsView,
  gates: GatesView,
  venn: VennView,
  network: NetworkView,
  nim: NimView,
  hanoi: HanoiView,
  angle: AngleView,
  rect: RectView,
  swap: SwapView,
  estimate: EstimateView,
  swipe: SwipeView,
  cloze: ClozeView,
  teach: TeachView,
  sim: SimView,
  flip: FlipView,
  figure: FigureView,
  rewrite: RewriteView,
  hunt: HuntView,
  codebreak: CodebreakView,
  racer: RacerView,
  outbreak: OutbreakView,
  reaction: ReactionView,
  bonds: BondsView,
  curve: CurveView,
  stream: StreamView,
  memory: MemoryView,
  merge: MergeView,
  jugs: JugsView,
  river: RiverView,
  laser: LaserView,
  qubit: QubitView,
  duel: DuelView,
  wires: WiresView,
  boundary: BoundaryView,
};

/** Widgets that draw no own surface get a card behind them. */
const CARDED = new Set(['fraction', 'balance', 'distribution', 'bits', 'pixels', 'chart', 'logic-grid', 'robot']);

/** Display-only rendering of a widget (explain visuals, problem visuals). `onChange` hears every interaction (intro rewards). */
export function Visual({ widget, params, locale, alt, interactive = false, watch, onChange }: { widget: string; params: Record<string, unknown>; locale: string; alt?: string; interactive?: boolean; watch?: ExplainStep['watch']; onChange?(info: { moves: number; solved: boolean; state: unknown; description: string }): void }) {
  const def = getWidget(widget);
  const View = VIEWS[widget];
  // a picture with broken params is left out; it must never take the lesson down with it (evals report it)
  const parsed = def?.params.safeParse(params);
  const p = parsed?.success ? parsed.data : undefined;
  const [state, setState] = useState<unknown>(() => (def && parsed?.success ? def.init(p, { locale, seed: 1 }) : null));
  const moves = useRef(0);
  const caption = watch?.length && moves.current && def && parsed?.success
    ? watch[watchIndex({ watch }, { ...def.scope?.(state, p), state, params: p })]?.say : undefined;
  const listener = useRef(onChange);
  listener.current = onChange;
  useEffect(() => {
    if (!moves.current || !def) return;
    let solved = false;
    try {
      solved = !!def.isSolved?.(state, p);
    } catch {
      /* a visual without a goal */
    }
    listener.current?.({ moves: moves.current, solved, state, description: [caption, def.describe(state, p, locale)].filter(Boolean).join(' ').slice(0, 550) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  if (!def || !View || !parsed?.success) return null;
  return (
    <figure className={`visual ${CARDED.has(widget) ? 'visual-card' : ''}`}>
      <View
        params={p}
        state={state}
        dispatch={(a) => {
          if (!interactive) return;
          setState((s: unknown) => {
            const next = def.applyAction(s, a, p);
            return next;
          });
          moves.current++;
        }}
        readOnly={!interactive}
        locale={locale}
      />
      {watch?.length ? <div className="visual-reaction" role="status">{caption && <><strong>Lux</strong> {caption}</>}</div> : null}
      <figcaption className="sr-only">{alt ?? def.describe(state, p, locale)}</figcaption>
    </figure>
  );
}

export type { WidgetViewProps };
