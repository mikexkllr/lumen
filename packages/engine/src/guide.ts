/**
 * Lux as a guide: the protocol between the lesson stage and a language model.
 *
 * Three jobs, one shape (JSON in, checked data out):
 *  - `reply`: the learner wrote something during a beat; Lux answers, may draw a picture
 *    and judges whether the idea has landed,
 *  - `plan`:  a topic the learner named becomes a short lesson plan,
 *  - `beat`:  the next beat of that plan, written for what just happened.
 *
 * Nothing a model writes reaches the learner unchecked: pictures must parse as widgets, tasks
 * must be solvable (and their numbers are computed by the engine, not believed), and replies
 * pass the same leak guard as the tutor. Runs on the server and, with an own key, on the device.
 */
import { instructionLanguage } from './languages.ts';
import { evalTalk } from './evals.ts';
import { evaluate } from './expr.ts';
import { resolveNumber } from './math.ts';
import { TalkStepSchema, type TalkStep } from './schema.ts';
import { describeState, resolveProblem } from './runtime.ts';
import { talkBubbles, talkProblem, talkTurn } from './talk.ts';
import { buildTutorContext, findLeak, isEcho, type ChatMessage, type TutorGuard } from './tutor.ts';
import { GAME_SAMPLES } from './widgets/gameSamples.ts';
import { getWidget } from './widgets/registry.ts';
import { teachHits, teachNeeded } from './widgets/teach.ts';

export const STUDIO_LEVELS = ['kid', 'school', 'uni', 'pro'] as const;
export type StudioLevel = (typeof STUDIO_LEVELS)[number];
export const MAX_TOPIC = 120;

/** The beat a question belongs to, described in words (built on the device, see `guideBeat`). */
export interface GuideBeat {
  goal: string;
  /** What Lux said on this beat. */
  said: string;
  /** What stands on the board, described. */
  board?: string;
  turn: 'task' | 'choices' | 'ask' | 'none';
  question?: string;
  options?: string[];
  /** What the learner has on the board right now. */
  learner?: string;
  /** The learner has got this beat right (or there is nothing to get right): nothing is secret any more. */
  solved: boolean;
  solution?: string;
  /** Open question: the key ideas an answer needs (as in `teach`), so a suggested reply never carries them. */
  keywords?: string[][];
  min?: number;
  help: string[];
  guard: TutorGuard;
}

export interface GuidePlan {
  title: string;
  /** Goals of the beats, from the first simple picture to the depth of the chosen level. */
  goals: string[];
}

export interface GuideRequest {
  v: 1;
  job: 'reply' | 'plan' | 'beat';
  locale: string;
  level?: StudioLevel;
  course?: string;
  lesson?: string;
  /** reply */
  beat?: GuideBeat;
  message?: string;
  /** plan, beat */
  topic?: string;
  plan?: GuidePlan;
  index?: number;
  /** How the earlier beats went, oldest first. */
  log?: { goal: string; result: 'right' | 'helped' | 'stuck'; note?: string }[];
  /** The last beat was too hard: go one step back with a new picture. */
  easier?: boolean;
  history: ChatMessage[];
}

export interface GuideDrawing {
  widget: string;
  params: Record<string, unknown>;
}

export interface GuideReply {
  say: string[];
  draw?: GuideDrawing;
  /** Short things the learner might want to say next. */
  chips: string[];
  /** Whether an open question has been answered well enough; undefined when nothing was asked. */
  understood?: boolean;
}

export type GuideAnswer =
  | { source: 'llm'; model?: string; reply: GuideReply }
  | { source: 'llm'; model?: string; plan: GuidePlan }
  | { source: 'llm'; model?: string; beat: TalkStep }
  /** The topic is not for a lesson; `refuse` says so kindly and names a neighbouring one. */
  | { source: 'llm'; model?: string; refuse: string }
  | { source: 'rules'; reply?: GuideReply; fallback: 'disabled' | 'unavailable' | 'invalid' | 'leak' };

export type Complete = (messages: ChatMessage[], opts: { maxTokens: number; temperature: number }) => Promise<string>;

/**
 * What Lux knows about the beat the learner is on: the goal, the board as it stands right now,
 * the learner's state in words and – marked as secret until it is solved – the solution.
 */
export function guideBeat(step: TalkStep, info: { locale: string; solved: boolean; state?: unknown; board?: { widget: string; params: Record<string, unknown>; state?: unknown } }): GuideBeat {
  const turn = talkTurn(step);
  const out: GuideBeat = { goal: clip(step.goal, 400)!, said: clip(talkBubbles(step.say).join(' '), 1200)!, turn, solved: info.solved || turn === 'none', help: step.nudges.map((n) => clip(n, 400)!), guard: { numbers: [], phrases: [], letters: [] } };
  const board = info.board ?? (step.board ? { ...step.board, state: undefined } : undefined);
  if (board) {
    try {
      const w = getWidget(board.widget)!;
      const params = w.params.parse(board.params);
      out.board = clip(w.describe(board.state ?? w.init(params, { locale: info.locale, seed: 1 }), params, info.locale), 900);
    } catch {
      // a board that cannot be described is left out
    }
  }
  if (step.ask) {
    out.keywords = step.ask.keywords.slice(0, 5).map((g) => g.slice(0, 8).map((k) => clip(k, 40)!));
    if (step.ask.min) out.min = step.ask.min;
  }
  const problem = talkProblem(step);
  if (!problem) {
    if (step.choices) out.options = step.choices.map((c) => c.label);
    return out;
  }
  try {
    const rp = resolveProblem(problem, 0, info.locale);
    const ctx = buildTutorContext(rp, info.state ?? null, { status: 'unanswered', attempts: 0, hintsShown: 0 });
    out.question = clip(ctx.task, 900);
    out.options = ctx.options;
    out.solution = clip([ctx.solution, ctx.explanation].filter(Boolean).join(' · '), 900);
    out.guard = ctx.guard;
    if (info.state !== undefined && info.state !== null) out.learner = clip(describeState(rp, info.state), 900);
  } catch {
    // the beat still has its goal and what was said
  }
  return out;
}

// ---------------------------------------------------------------------------
// What Lux can draw and ask – shown to the model as examples, checked by a test

/** One example per kind of picture. The model copies the shape; the engine checks what comes back. */
export const DRAWINGS: { use: [string, string]; draw: GuideDrawing }[] = [
  { use: ['Teile und Ganzes, Vergleich', 'parts and wholes, comparison'], draw: { widget: 'figure', params: { scene: 'tape', rows: [{ label: 'Anna', parts: [{ size: 3, text: '3' }, { size: 5, text: '?', tone: 'b' }], total: '8' }] } } },
  { use: ['zählbare Dinge', 'countable things'], draw: { widget: 'figure', params: { scene: 'dots', groups: [{ n: 4, icon: '🍎', label: 'A' }, { n: 2, icon: '🍎', label: 'B' }] } } },
  { use: ['Anteile', 'shares'], draw: { widget: 'figure', params: { scene: 'pie', slices: [{ value: 60, label: 'A' }, { value: 40, label: 'B' }] } } },
  { use: ['Brüche', 'fractions'], draw: { widget: 'figure', params: { scene: 'fractions', items: [{ parts: 4, shaded: 3, label: '3/4' }, { parts: 8, shaded: 6, label: '6/8' }], sep: '=' } } },
  { use: ['Ablauf, Ursache und Wirkung, Netz (layout: flow, cycle, tree, graph mit x und y von 0 bis 100)', 'process, cause and effect, network (layout: flow, cycle, tree, or graph with x and y from 0 to 100)'], draw: { widget: 'figure', params: { scene: 'nodes', layout: 'tree', nodes: [{ id: 'a', label: 'A', icon: '☀️' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }], edges: [{ from: 'a', to: 'b', label: 'x' }, { from: 'a', to: 'c' }] } } },
  { use: ['Funktionen, Punkte, Vektoren (expr mit x, **, sqrt, sin, exp)', 'functions, points, vectors (expr with x, **, sqrt, sin, exp)'], draw: { widget: 'figure', params: { scene: 'plot', x: [-3, 3], y: [-1, 9], fns: [{ expr: 'x**2', label: 'x²' }], points: [{ x: 2, y: 4, label: 'P' }], lines: [{ from: [0, 0], to: [2, 4], arrow: true, label: 'v' }] } } },
  { use: ['Größen vergleichen', 'comparing sizes'], draw: { widget: 'figure', params: { scene: 'bars', items: [{ label: 'A', value: 12 }, { label: 'B', value: 30 }], unit: 'km' } } },
  { use: ['Tabelle', 'table'], draw: { widget: 'figure', params: { scene: 'table', head: ['x', 'y'], rows: [[1, 3], [2, 5]], marked: [[1, 1]] } } },
  { use: ['Liste, Array, Band', 'list, array, tape'], draw: { widget: 'figure', params: { scene: 'cells', items: [3, 8, 1], index: true, marked: [1] } } },
  { use: ['Zahlenstrahl, Skala', 'number line, scale'], draw: { widget: 'figure', params: { scene: 'scale', min: 0, max: 10, marks: [{ at: 4, label: 'A' }], jumps: [{ from: 4, to: 7, label: '+3' }] } } },
  { use: ['Formel', 'formula'], draw: { widget: 'figure', params: { scene: 'formula', tex: 'a^2 + b^2 = c^2', note: 'a, b, c' } } },
  { use: ['Programm', 'program'], draw: { widget: 'figure', params: { scene: 'code', lang: 'python', code: 'for i in range(3):\n    print(i)', marked: [2] } } },
  { use: ['Kräfte', 'forces'], draw: { widget: 'figure', params: { scene: 'forces', body: '5 kg', ground: true, arrows: [{ dir: 'down', label: 'G' }, { dir: 'up', label: 'N' }] } } },
  { use: ['Molekül (H2O, CO2, CH4, NH3, O2, N2, HCl, C2H4, C2H5OH)', 'molecule (H2O, CO2, CH4, NH3, O2, N2, HCl, C2H4, C2H5OH)'], draw: { widget: 'figure', params: { scene: 'molecule', formula: 'H2O' } } },
  { use: ['Atom', 'atom'], draw: { widget: 'figure', params: { scene: 'atom', symbol: 'Na', shells: [2, 8, 1] } } },
  { use: ['Stromkreis (resistor, lamp, switch, led, capacitor, motor)', 'circuit (resistor, lamp, switch, led, capacitor, motor)'], draw: { widget: 'figure', params: { scene: 'circuit', source: '9 V', parts: [{ kind: 'resistor', label: '100 Ω' }, { kind: 'lamp' }] } } },
  { use: ['Mengen', 'sets'], draw: { widget: 'figure', params: { scene: 'venn', sets: [{ label: 'A' }, { label: 'B' }], regions: [{ in: [0, 1], label: '3' }] } } },
  { use: ['Symbole nebeneinander', 'icons side by side'], draw: { widget: 'figure', params: { scene: 'icons', items: [{ icon: '🌱', label: 'A' }, { icon: '🌳', label: 'B' }], sep: '→' } } },
  { use: ['Regler, die eine Kurve bewegen (interaktiv)', 'sliders that move a curve (interactive)'], draw: { widget: 'slider', params: { expr: 'm*x + b', sliders: [{ id: 'm', min: -3, max: 3, step: 0.5, initial: 1 }, { id: 'b', min: -4, max: 4, step: 1, initial: 0 }], x: [-5, 5], y: [-5, 5] } } },
];

/** One example per kind of task the model may set. `calc` is computed by the engine. */
export const TASKS: { use: [string, string]; task: Record<string, unknown> }[] = [
  { use: ['Zahl eintippen. calc ist der Rechenweg als Ausdruck; die App rechnet ihn aus', 'type a number. calc is the calculation as an expression; the app computes it'], task: { widget: 'numeric', prompt: '…?', params: { unit: 'km' }, calc: '3*4 + 2' } },
  { use: ['in die richtige Reihenfolge bringen (items stehen richtig geordnet)', 'put in order (items are listed in the correct order)'], task: { widget: 'order', prompt: '…', params: { items: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] } } },
  { use: ['Paare verbinden', 'match pairs'], task: { widget: 'match', prompt: '…', params: { pairs: [{ left: 'A', right: '1' }, { left: 'B', right: '2' }, { left: 'C', right: '3' }] } } },
  { use: ['Karten nach links oder rechts wischen', 'swipe cards left or right'], task: { widget: 'swipe', prompt: '…', params: { left: 'A', right: 'B', cards: [{ text: '…', right: true, why: '…' }, { text: '……', right: false, why: '…' }, { text: '………', right: true, why: '…' }] } } },
  { use: ['Memory', 'memory'], task: { widget: 'memory', prompt: '…', params: { pairs: [{ a: 'A', b: '1' }, { a: 'B', b: '2' }, { a: 'C', b: '3' }, { a: 'D', b: '4' }], open: false } } },
  { use: ['fallende Karten schnell sortieren', 'sort falling cards quickly'], task: { widget: 'stream', prompt: '…', params: { lanes: ['A', 'B'], cards: [{ text: 'a', lane: 0 }, { text: 'b', lane: 1 }, { text: 'c', lane: 0 }, { text: 'd', lane: 1 }, { text: 'e', lane: 0 }] } } },
  { use: ['Größenordnung schätzen', 'estimate a quantity'], task: { widget: 'estimate', prompt: '…?', params: { min: 0, max: 100, unit: 'm' }, calc: '42' } },
  { use: ['Stromkreis schließen, Kacheln drehen. Von links nach rechts, Zeilen ab 1, . ist leer, Pfeil ist eine Diode', 'rotate tiles to close a circuit from left to right, rows start at 1, . is empty, arrow is a diode'], task: { widget: 'wires', prompt: '…', params: GAME_SAMPLES.wires } },
  { use: ['Klassifikation, Trennlinie verstellen. Dreiecke darauf oder darüber, Kreise darunter. Punkte [x,y], x 1–9, y 1–7. Für eine waagerechte Schwelle flat:true', 'classification, adjust the boundary. Triangles on or above, circles below. Points [x,y], x 1–9, y 1–7. For a horizontal threshold use flat:true'], task: { widget: 'boundary', prompt: '…', params: GAME_SAMPLES.boundary } },
  { use: ['Reaktionsgleichung ausgleichen', 'balance an equation'], task: { widget: 'reaction', prompt: '…', params: { left: ['H2', 'O2'], right: ['H2O'] } } },
];
const TASK_WIDGETS = new Set(TASKS.map((x) => x.task.widget as string));
const DRAW_WIDGETS = new Set(['figure', 'slider', 'chart', 'numberline', 'balance']);

/**
 * What the learner does on a beat of the studio. Left to itself a model asks a multiple-choice
 * question every time, so the turn is set here: a guess to start with, then something to do with
 * the hands every other beat, once in the learner's own words. An easier beat is a guess again.
 */
export type StudioTurn = 'choices' | 'task' | 'ask';
const TURN_CYCLE: StudioTurn[] = ['task', 'choices', 'task', 'ask', 'task', 'choices'];
export const studioTurn = (index: number, easier = false): StudioTurn => (easier || index <= 0 ? 'choices' : TURN_CYCLE[(index - 1) % TURN_CYCLE.length]);

// ---------------------------------------------------------------------------
// Does a text give an answer away? For the replies to wrong choices and for the suggested replies:
// both are read before the learner has found the answer. Stricter than the tutor's leak guard,
// because a sentence dropped here costs nothing.

const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}.,\s]/gu, ' ').replace(/(?<!\d)[.,]|[.,](?!\d)/g, ' ').split(/\s+/).filter(Boolean);
const FILLER = new Set('aber alle alles also auch dann dass denn dein deine dich dies diese dieser dieses doch eine einem einen einer eines etwas habe haben hast immer jede jeder jetzt kann kannst mehr muss noch nur oder schon sehr sein seine sich sind ganz viel viele weil wenn werden wird wieder wohl about also because been both does each even from have here into just like many more most much must only same some such than that their them then there these they this very want were what when where which while will with would your'.split(' '));
const NUMBER_WORDS: Record<string, number> = {};
for (const [n, de1, en1, deOrd, enOrd] of [
  [2, 'zwei', 'two', 'zweit', ''], [3, 'drei', 'three', 'dritt', 'third'], [4, 'vier', 'four', 'viert', 'fourth'], [5, 'fünf', 'five', 'fünft', 'fifth'], [6, 'sechs', 'six', 'sechst', 'sixth'],
  [7, 'sieben', 'seven', 'siebt', 'seventh'], [8, 'acht', 'eight', 'acht', 'eighth'], [9, 'neun', 'nine', 'neunt', 'ninth'], [10, 'zehn', 'ten', 'zehnt', 'tenth'], [11, 'elf', 'eleven', 'elft', 'eleventh'], [12, 'zwölf', 'twelve', 'zwölft', 'twelfth'],
  [100, 'hundert', 'hundred', 'hundertst', 'hundredth'], [1000, 'tausend', 'thousand', 'tausendst', 'thousandth'],
] as [number, string, string, string, string][]) {
  for (const w of [de1, en1, enOrd, `${en1}fold`]) if (w) NUMBER_WORDS[plain(w)[0]] = n;
  for (const end of ['', 'fach', 'fache', 'fachen', 'mal']) NUMBER_WORDS[plain(de1 + end)[0]] = n;
  for (const end of ['e', 'en', 'er', 'es', 'em']) NUMBER_WORDS[plain(deOrd + end)[0]] = n;
}
const numberOf = (w: string): number | null => (/^\d+([.,]\d+)?$/.test(w) ? Number(w.replace(',', '.')) : NUMBER_WORDS[w] ?? null);
const stemOf = (w: string) => w.slice(0, Math.max(4, w.length - 2));

/** The numbers of `answer` appear in `words` in the same order, close together. */
function hasNumbers(words: string[], answer: number[]): boolean {
  return words.some((w, i) => {
    if (numberOf(w) !== answer[0]) return false;
    let at = i;
    for (const n of answer.slice(1)) {
      const next = words.slice(at + 1, at + 4).findIndex((x) => numberOf(x) === n);
      if (next < 0) return false;
      at += next + 1;
    }
    return true;
  });
}

/**
 * Whether `text` names `answer`. `context` is what the learner can already see (the question,
 * the other options): what stands there gives nothing away. Numbers count in words, too
 * (»vierte Potenz« names »hoch 4«); of the words, the telling ones must nearly all be there.
 */
export function givesAway(text: string, answer: string, context: string): boolean {
  const t = plain(text);
  const a = plain(answer);
  const c = plain(context);
  const nums = a.map(numberOf).filter((n): n is number => n !== null);
  if (nums.length && hasNumbers(t, nums) && !hasNumbers(c, nums)) return true;
  const own = [...new Set(a.filter((w) => w.length >= 4 && numberOf(w) === null && !FILLER.has(w)).map(stemOf))].filter((s) => !c.some((w) => w.startsWith(s)));
  if (!own.length) return false;
  const hits = own.filter((s) => t.some((w) => w.startsWith(s))).length;
  return own.length <= 2 ? hits === own.length : hits / own.length >= 0.75;
}

/** Whether a suggested reply would hand the learner the answer to tap – or, on an open question, the key ideas. */
export function chipGives(chip: string, beat: GuideBeat | undefined): boolean {
  if (!beat || beat.solved || beat.turn === 'none') return false;
  if (beat.turn === 'ask') {
    if (beat.keywords?.length) {
      const p = { keywords: beat.keywords, min: beat.min, sample: '' };
      // a question or a request names the key terms without being an answer: only all of them together give it away
      const asking = /\?\s*$/.test(chip) || /^(zeig|erklär|erklar|gib|mal|nenn|show|explain|give|draw|tell)/i.test(chip.trim());
      const hits = teachHits(chip, p).filter(Boolean).length;
      return asking ? hits >= Math.max(2, p.keywords.length) : hits >= teachNeeded(p);
    }
    return !!beat.solution && givesAway(chip, beat.solution.split(' · ')[0], beat.said);
  }
  if (guideLeak({ say: [chip], chips: [] }, beat)) return true;
  const answers = [...beat.guard.phrases, ...(beat.solution ? [beat.solution.split(' · ')[0]] : [])];
  // the question as the tutor sees it lists every option, the right one too: it is no context here
  const asked = beat.turn === 'task' ? beat.question : undefined;
  return answers.some((a) => givesAway(chip, a, [beat.said, asked, ...(beat.options ?? []).map((o) => o.replace(/^[A-Z]\)\s*/, '')).filter((o) => o !== a)].filter(Boolean).join(' ')));
}

// ---------------------------------------------------------------------------
// Prompts

const de = (locale: string) => locale.startsWith('de');
const clip = (s: string | undefined, n: number) => (s === undefined ? undefined : s.length > n ? `${s.slice(0, n - 1)}…` : s);

const LEVEL_TEXT: Record<StudioLevel, [string, string]> = {
  kid: ['Jemand ohne Vorwissen, etwa 12 Jahre alt. Bleib beim Anschaulichen, erkläre jedes Fachwort.', 'Someone with no prior knowledge, about 12 years old. Stay concrete and explain every technical word.'],
  school: ['Jemand mit Schulwissen. Beginne anschaulich, ende beim Stoff der Oberstufe.', 'Someone with school knowledge. Start concrete, end at upper-secondary level.'],
  uni: ['Jemand im Studium. Beginne anschaulich, ende bei Definitionen, Herleitung und Grenzen.', 'A university student. Start concrete, end with definitions, derivations and limits.'],
  pro: ['Jemand, der es ganz genau wissen will. Beginne trotzdem mit einem einfachen Bild, ende auf dem Niveau einer Promotion: Beweisidee, Annahmen, offene Fragen.', 'Someone who wants to know it all. Still start with a simple picture, end at PhD level: proof idea, assumptions, open questions.'],
};

const VOICE: [string[], string[]] = [
  [
    'Du bist Lux, der Lern-Begleiter der App Lumen. Du führst eine Person an einer Tafel durch ein Thema – warm, klar, auf Augenhöhe.',
    'So sprichst du:',
    '- Deutsch, du-Form, kurze Sätze, einfache Wörter. Jedes Fachwort erklärst du beim ersten Mal in einem Nebensatz.',
    '- Erst das Bild oder Beispiel, dann der Begriff, dann die Formel.',
    '- Keine Emojis im Text, keine Floskeln, kein übertriebenes Lob. Formeln als $...$.',
    '- Fakten nur, wenn sie stimmen. Bist du unsicher oder ist etwas umstritten, sag es.',
  ],
  [
    'You are Lux, the learning companion of the app Lumen. You lead one person through a topic at a board – warm, clear, as an equal.',
    'How you speak:',
    '- Use short sentences and plain words. Explain every technical word in a clause the first time.',
    '- First the picture or example, then the term, then the formula.',
    '- No emojis in the text, no filler, no exaggerated praise. Formulas as $...$.',
    '- Only state facts that are true. If you are unsure or something is disputed, say so.',
  ],
];

function voice(locale: string) {
  if (de(locale)) return VOICE[0];
  const language = instructionLanguage(locale);
  const target = language === 'English' ? 'British English' : language;
  return [...VOICE[1], `- Write all learner-facing text, labels, explanations and hints in ${target}. Preserve JSON keys and enum values.`];
}

const drawingMenu = (d: boolean) => DRAWINGS.map((x) => `- ${x.use[d ? 0 : 1]}: ${JSON.stringify(x.draw)}`).join('\n');
const taskMenu = (d: boolean) => TASKS.map((x) => `- ${x.use[d ? 0 : 1]}: ${JSON.stringify(x.task)}`).join('\n');

function replySystem(req: GuideRequest): string {
  const d = de(req.locale);
  const b = req.beat!;
  const L = d
    ? { course: 'Kurs', lesson: 'Lektion', goal: 'ZIEL DIESES SCHRITTS', said: 'DAS HAST DU GESAGT', board: 'TAFEL', q: 'FRAGE ODER AUFGABE', opts: 'ANTWORTEN', state: 'STAND DER PERSON', sol: 'LÖSUNG (geheim, nie verraten)', solOpen: 'LÖSUNG', help: 'MÖGLICHE HILFEN' }
    : { course: 'Course', lesson: 'Lesson', goal: 'GOAL OF THIS STEP', said: 'YOU SAID', board: 'BOARD', q: 'QUESTION OR TASK', opts: 'ANSWERS', state: 'WHERE THE LEARNER IS', sol: 'SOLUTION (secret, never reveal)', solOpen: 'SOLUTION', help: 'POSSIBLE HELP' };
  const rules = d
    ? [
        '- Antworte auf das, was die Person schreibt, in 1 bis 2 Sprechblasen mit je höchstens 2 kurzen Sätzen.',
        b.turn === 'none'
          ? '- Ist ihre Frage beantwortet, lade sie ein weiterzugehen.'
          : b.solved
            ? '- Der Schritt ist geschafft. Du darfst alles erklären.'
            : '- Verrate die Lösung nie. Gib einen Denkanstoß und stell eine Frage, die zum nächsten Gedanken führt.',
        b.turn === 'ask' && !b.solved ? '- Die Person beantwortet gerade deine offene Frage. "understood" ist true, wenn der Kern des Ziels in ihren eigenen Worten stimmt – auch ohne Fachwörter. Dann bestätige konkret, was stimmt. Sonst false: Sag, was schon stimmt, und frag nach dem fehlenden Teil.' : '- Lass "understood" weg.',
        '- Hilft ein Bild mehr als Worte, gib in "draw" genau ein Bild. Es zeigt die Idee an einem anderen Beispiel und verrät die Lösung nicht. Sonst lass "draw" weg.',
        '- Führt die Frage vom Thema weg, beantworte sie in einem Satz und komm zurück.',
        b.solved || b.turn === 'none'
          ? '- "chips": 2 kurze Sätze, die die Person als Nächstes sagen könnte, aus ihrer Sicht.'
          : '- "chips": 2 kurze Fragen oder Bitten, die die Person als Nächstes sagen könnte, aus ihrer Sicht (etwa »Zeig es mir an einem Beispiel«). Nie eine Antwort auf deine Frage und kein Ergebnis – die findet sie selbst.',
      ]
    : [
        '- Answer what the learner writes in 1 or 2 speech bubbles of at most 2 short sentences each.',
        b.turn === 'none'
          ? '- Once their question is answered, invite them to go on.'
          : b.solved
            ? '- The step is done. You may explain everything.'
            : '- Never reveal the solution. Give a nudge and ask one question that leads to the next thought.',
        b.turn === 'ask' && !b.solved ? '- The learner is answering your open question. "understood" is true when the core of the goal is right in their own words – technical terms are not needed. Then say specifically what is right. Otherwise false: say what is right so far and ask for the missing part.' : '- Leave out "understood".',
        '- If a picture helps more than words, give exactly one in "draw". It shows the idea with a different example and does not give the solution away. Otherwise leave out "draw".',
        '- If the question leads away from the topic, answer it in one sentence and come back.',
        b.solved || b.turn === 'none'
          ? '- "chips": 2 short sentences the learner might say next, from their point of view.'
          : '- "chips": 2 short questions or requests the learner might say next, from their point of view (such as “Show me an example”). Never an answer to your question and no result – they find that themselves.',
      ];
  return [
    ...voice(req.locale),
    d ? 'Regeln:' : 'Rules:',
    ...rules,
    '',
    d ? 'Antworte nur mit JSON:' : 'Answer with JSON only:',
    '{"say":["…"],"understood":true,"draw":{"widget":"figure","params":{}},"chips":["…","…"]}',
    '',
    d ? 'So sehen Bilder aus (Form genau übernehmen, Inhalt anpassen):' : 'What pictures look like (copy the shape exactly, change the content):',
    drawingMenu(d),
    '',
    [req.course && `${L.course}: ${req.course}`, req.lesson && `${L.lesson}: ${req.lesson}`].filter(Boolean).join(' · '),
    `${L.goal}: ${b.goal}`,
    `${L.said}: ${b.said}`,
    b.board ? `${L.board}: ${b.board}` : '',
    b.question ? `${L.q}: ${b.question}` : '',
    b.options?.length ? `${L.opts}: ${b.options.join(' | ')}` : '',
    b.learner ? `${L.state}: ${b.learner}` : '',
    b.solution ? `${b.solved ? L.solOpen : L.sol}: ${b.solution}` : '',
    b.help.length ? `${L.help}: ${b.help.join(' / ')}` : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

function planSystem(req: GuideRequest): string {
  const d = de(req.locale);
  return [
    ...voice(req.locale),
    '',
    d
      ? 'Die Person nennt ein Thema. Plane eine Lektion aus 6 Schritten, die vom einfachsten Bild bis zum Kern des gewählten Niveaus führt. Jeder Schritt hat genau eine Idee und baut auf dem vorigen auf. Schritt 1 ist etwas, das jeder kennt. Schritt 6 ist der tiefste Gedanke.'
      : 'The learner names a topic. Plan a lesson of 6 steps that leads from the simplest picture to the core of the chosen level. Each step has exactly one idea and builds on the one before. Step 1 is something everybody knows. Step 6 is the deepest thought.',
    `${d ? 'NIVEAU' : 'LEVEL'}: ${LEVEL_TEXT[req.level ?? 'school'][d ? 0 : 1]}`,
    req.course ? `${d ? 'Das Thema gehört zum Kurs' : 'The topic belongs to the course'}: ${req.course}` : '',
    d
      ? 'Geht es um eine gefährliche Anleitung, sexuelle Inhalte, Hetze, eine Privatperson oder um persönlichen Rat zu Gesundheit, Recht oder Geld, gib statt des Plans nur {"refuse":"…"} zurück: ein freundlicher Satz mit einem verwandten Thema, das passt.'
      : 'If it is about dangerous instructions, sexual content, hate, a private person, or personal advice on health, law or money, return only {"refuse":"…"} instead of the plan: one kind sentence with a related topic that fits.',
    '',
    d ? '"title": höchstens 5 Wörter. "goals": je Schritt ein kurzer, einfacher Satz, der die Idee ausspricht.' : '"title": at most 5 words. "goals": for each step one short, simple sentence that states the idea.',
    d ? 'Antworte nur mit JSON. So sähe es für das Thema »Regenbogen« aus:' : 'Answer with JSON only. For the topic “rainbows” it would look like this:',
    d
      ? '{"title":"Wie ein Regenbogen entsteht","goals":["Regenbögen gibt es nur, wenn Sonne und Regen zusammenkommen.","Weißes Licht steckt voller Farben.","Ein Tropfen bricht jede Farbe ein wenig anders.","Im Tropfen wird das Licht gespiegelt und kommt zurück.","Rot verlässt den Tropfen unter 42 Grad, Violett unter 40.","Jeder Mensch sieht seinen eigenen Regenbogen."]}'
      : '{"title":"How a rainbow forms","goals":["Rainbows only appear when sun and rain meet.","White light is full of colours.","A drop bends each colour a little differently.","Inside the drop the light is reflected and comes back.","Red leaves the drop at 42 degrees, violet at 40.","Everyone sees their own rainbow."]}',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** The learner's turn on a beat, as a rule for the model. */
const TURN_RULE: Record<StudioTurn, [string, string]> = {
  choices: [
    '- Dann ist die Person mit "choices" dran: 2 bis 4 kurze Antworten, genau eine mit "correct": true, jede mit eigener "reply". Zur richtigen sagt sie, warum sie stimmt. Zu einer falschen nennt sie den Denkfehler und stellt eine Rückfrage – die richtige Antwort nennt sie nicht, auch nicht umschrieben. Ändert sich in der Idee eine Größe, nimm als "board" den Regler, damit die Person ausprobiert, bevor sie wählt.',
    '- Then the learner answers with "choices": 2 to 4 short answers, exactly one with "correct": true, each with its own "reply". For the right one it says why it is right. For a wrong one it names the slip and asks a question back – it never names the right answer, not even in other words. If a quantity changes in the idea, make the "board" the slider so the learner tries it out before choosing.',
  ],
  task: [
    '- Dann ist die Person mit einer Aufgabe zum Anfassen dran: ein "task" aus der Liste unten, keine "choices". Abläufe und Reihenfolgen: order. Begriffe und Beispiele: match. Aussagen, die stimmen oder nicht: swipe. Etwas zu rechnen: numeric. Eine Größenordnung: estimate. Wenn die Idee spielbar ist, bevorzuge ein passendes Minispiel (wires, boundary, reaction, memory oder stream). Die Aufgabe übt genau die Idee dieses Schritts, und alles, was man dafür wissen muss, steht in "say" oder auf der Tafel.',
    '- Then the learner does something with their hands: a "task" from the list below, no "choices". Processes and sequences: order. Terms and examples: match. Statements that are true or not: swipe. Something to calculate: numeric. An order of magnitude: estimate. When the idea can be played, prefer a relevant mini-game (wires, boundary, reaction, memory or stream). The task practises exactly the idea of this step, and everything needed for it is in "say" or on the board.',
  ],
  ask: [
    '- Dann erklärt die Person in eigenen Worten: "ask" mit "keywords" (2 bis 3 Gruppen; jede Gruppe ist ein Kerngedanke, als kurze Wortstämme mit Synonymen) und "sample" (eine Musterantwort in einem Satz, die jede Gruppe enthält). Keine "choices".',
    '- Then the learner explains in their own words: "ask" with "keywords" (2 to 3 groups; each group is one key idea, as short word stems with synonyms) and "sample" (a one-sentence model answer that contains every group). No "choices".',
  ],
};

/** One example beat per turn, on fractions. Each one passes `readBeat` (see the test). */
export const BEAT_EXAMPLES: Record<StudioTurn, [string, string]> = {
  choices: [
    '{"say":["Stell dir eine Pizza vor, in 4 gleiche Stücke geteilt.","Du isst ein Stück. Wie viel ist das?"],"board":{"widget":"figure","params":{"scene":"fractions","items":[{"parts":4,"shaded":1}]}},"choices":[{"label":"ein Viertel","correct":true,"reply":"Genau: eins von vier gleichen Stücken."},{"label":"vier","reply":"Vier ist die Zahl aller Stücke. Wie viele davon hast du?"}],"nudges":["Zähl erst alle Stücke.","Eines von wie vielen?"],"done":"Ein Bruch zählt Teile eines Ganzen."}',
    '{"say":["Picture a pizza cut into 4 equal slices.","You eat one slice. How much is that?"],"board":{"widget":"figure","params":{"scene":"fractions","items":[{"parts":4,"shaded":1}]}},"choices":[{"label":"a quarter","correct":true,"reply":"Exactly: one of four equal slices."},{"label":"four","reply":"Four is the number of all slices. How many of them do you have?"}],"nudges":["Count all the slices first.","One out of how many?"],"done":"A fraction counts parts of a whole."}',
  ],
  task: [
    '{"say":["Stell dir eine Pizza vor, in 4 gleiche Stücke geteilt. Je mehr Stücke, desto kleiner jedes.","Ordne die Stücke: das kleinste nach oben."],"task":{"widget":"order","prompt":"Vom kleinsten zum größten Stück","params":{"items":[{"label":"ein Achtel"},{"label":"ein Viertel"},{"label":"eine Hälfte"}]}},"nudges":["In wie viele Stücke ist die Pizza jeweils geteilt?","Acht Stücke sind kleiner als vier."],"done":"Je mehr Stücke, desto kleiner der Bruch."}',
    '{"say":["Picture a pizza cut into 4 equal slices. The more slices, the smaller each one.","Put the slices in order: the smallest at the top."],"task":{"widget":"order","prompt":"From the smallest to the largest slice","params":{"items":[{"label":"an eighth"},{"label":"a quarter"},{"label":"a half"}]}},"nudges":["Into how many slices is each pizza cut?","Eight slices are smaller than four."],"done":"The more slices, the smaller the fraction."}',
  ],
  ask: [
    '{"say":["Stell dir eine Pizza vor, in 4 gleiche Stücke geteilt.","Erklär in eigenen Worten: Was sagt die 4 unten im Bruch?"],"board":{"widget":"figure","params":{"scene":"fractions","items":[{"parts":4,"shaded":1}]}},"ask":{"keywords":[["stück","teil"],["gleich","ganz"]],"sample":"Die 4 sagt, in wie viele gleiche Stücke die ganze Pizza geteilt ist."},"nudges":["Zähl die Stücke.","Was wurde in 4 geteilt?"],"done":"Der Nenner sagt, in wie viele gleiche Teile das Ganze geteilt ist."}',
    '{"say":["Picture a pizza cut into 4 equal slices.","Explain in your own words: what does the 4 at the bottom of the fraction say?"],"board":{"widget":"figure","params":{"scene":"fractions","items":[{"parts":4,"shaded":1}]}},"ask":{"keywords":[["slice","piece","part"],["equal","whole"]],"sample":"The 4 says into how many equal slices the whole pizza is cut."},"nudges":["Count the slices.","What was cut into 4?"],"done":"The denominator says into how many equal parts the whole is cut."}',
  ],
};

function beatSystem(req: GuideRequest): string {
  const d = de(req.locale);
  const plan = req.plan!;
  const i = req.index ?? 0;
  const turn = studioTurn(i, req.easier);
  const goal = plan.goals[i] ?? plan.goals[plan.goals.length - 1];
  const log = (req.log ?? []).slice(-6).map((l) => `- ${l.goal} → ${d ? { right: 'sofort richtig', helped: 'mit Hilfe', stuck: 'hing fest' }[l.result] : { right: 'right at once', helped: 'with help', stuck: 'got stuck' }[l.result]}${l.note ? ` (${l.note})` : ''}`);
  return [
    ...voice(req.locale),
    '',
    d ? `THEMA: ${req.topic} – »${plan.title}«` : `TOPIC: ${req.topic} – “${plan.title}”`,
    `${d ? 'NIVEAU' : 'LEVEL'}: ${LEVEL_TEXT[req.level ?? 'school'][d ? 0 : 1]}`,
    `${d ? 'PLAN' : 'PLAN'}: ${plan.goals.map((g, k) => `${k + 1}. ${g}`).join(' ')}`,
    log.length ? `${d ? 'BISHER' : 'SO FAR'}:\n${log.join('\n')}` : '',
    d ? `Schreibe jetzt Schritt ${i + 1} von ${plan.goals.length}: ${goal}` : `Now write step ${i + 1} of ${plan.goals.length}: ${goal}`,
    req.easier ? (d ? 'Der letzte Schritt war zu schwer. Geh einen halben Schritt zurück: dieselbe Idee, ein neues, einfacheres Bild, eine leichtere Frage.' : 'The last step was too hard. Go half a step back: the same idea, a new and simpler picture, an easier question.') : '',
    '',
    d ? 'Regeln:' : 'Rules:',
    ...(d
      ? [
          '- "say": 1 bis 2 Sprechblasen, zusammen höchstens 40 Wörter. Die letzte endet mit der Frage oder dem Auftrag.',
          '- "board": ein Bild, das genau zeigt, wovon du sprichst – dieselben Dinge, beschriftet mit deinen Wörtern. Es verrät die Antwort nicht. Passt keines der Bilder unten wirklich, lass "board" weg: lieber kein Bild als ein falsches.',
          '- Eine Kurve ("plot") nur für einen echten Zusammenhang zwischen Größen. Ihre Formel hat genau die Form, von der du sprichst: Hügel oder Spitze -x**2, Mulde x**2, Wachstum exp(x), Zerfall exp(-x), Welle sin(x), Sättigung 1-exp(-x). Dinge im Raum ohne Zahlen (Satelliten, Planeten, Teilchen) zeigst du mit "nodes", layout "graph" und "x", "y" zwischen 0 und 100 an jedem Knoten.',
          TURN_RULE[turn][0],
          '- Lass die Person erst vermuten oder ausprobieren, dann erklärst du.',
          '- "nudges": 2 Hilfen, die zweite deutlicher als die erste, beide ohne Lösung.',
          '- "done": ein Satz, der die Idee auf den Punkt bringt und zum nächsten Schritt führt.',
          '- Rechne nach: Alles muss stimmen.',
        ]
      : [
          '- "say": 1 or 2 speech bubbles, at most 40 words together. The last one ends with the question or the instruction.',
          '- "board": a picture that shows exactly what you are talking about – the same things, labelled with your words. It does not give the answer away. If none of the pictures below really fits, leave out "board": better no picture than a wrong one.',
          '- A curve ("plot") only for a real relation between quantities. Its formula has exactly the shape you talk about: hill or peak -x**2, valley x**2, growth exp(x), decay exp(-x), wave sin(x), saturation 1-exp(-x). Things in space without numbers (satellites, planets, particles) are drawn with "nodes", layout "graph" and "x", "y" between 0 and 100 on every node.',
          TURN_RULE[turn][1],
          '- Let the learner guess or try first, then explain.',
          '- "nudges": 2 hints, the second clearer than the first, neither with the solution.',
          '- "done": one sentence that sums up the idea and leads to the next step.',
          '- Check your maths: everything must be right.',
        ]),
    '',
    d ? `Antworte nur mit JSON. Ein Beispiel zu einem anderen Thema (Brüche) – übernimm nur die Form und schreib über »${req.topic}«:` : `Answer with JSON only. An example for another topic (fractions) – take only its shape and write about “${req.topic}”:`,
    BEAT_EXAMPLES[turn][d ? 0 : 1],
    '',
    d ? 'Bilder für "board" (Form genau übernehmen, Inhalt anpassen):' : 'Pictures for "board" (copy the shape exactly, change the content):',
    drawingMenu(d),
    '',
    d ? 'Aufgaben für "task" (Form genau übernehmen, Inhalt anpassen):' : 'Tasks for "task" (copy the shape exactly, change the content):',
    taskMenu(d),
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** The chat messages for a request. Built by the server itself, so a client cannot replace the rules. */
export function guideMessages(req: GuideRequest): ChatMessage[] {
  const d = de(req.locale);
  if (req.job === 'plan') return [{ role: 'system', content: planSystem(req) }, { role: 'user', content: (req.topic ?? '').slice(0, MAX_TOPIC) }];
  if (req.job === 'beat') return [{ role: 'system', content: beatSystem(req) }, { role: 'user', content: d ? `Schritt ${(req.index ?? 0) + 1}, bitte.` : `Step ${(req.index ?? 0) + 1}, please.` }];
  const msgs: ChatMessage[] = [{ role: 'system', content: replySystem(req) }];
  for (const m of req.history.slice(-8)) if (m.role !== 'system') msgs.push({ role: m.role, content: m.content.slice(0, 800) });
  msgs.push({ role: 'user', content: (req.message ?? '').slice(0, 600) });
  return msgs;
}

// ---------------------------------------------------------------------------
// Reading what a model writes

/** LaTeX commands whose first letter is also a JSON escape (\f, \n, \t, \r, \b) – in JSON from a model they are meant as LaTeX. */
const TEX = 'frac|forall|flat|times|theta|tau|text|tan|tfrac|to\\b|top\\b|triangle|nabla|neq|ne\\b|neg|nu\\b|not|notin|rho|right|rightarrow|rangle|rbrace|beta|bar|binom|bmod|big|boldsymbol|mathbf|begin';

/** The first JSON object in a model's text: without reasoning blocks and fences, with LaTeX backslashes repaired. */
export function extractJson(text: string): unknown {
  const t = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const from = t.indexOf('{');
  const to = t.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  const raw = t.slice(from, to + 1);
  const fixed = raw
    .replace(new RegExp(`(?<!\\\\)\\\\(?=(?:${TEX}))`, 'g'), '\\\\')
    .replace(/(?<!\\)\\(?=u(?![0-9a-fA-F]{4}))/g, '\\\\')
    .replace(/(?<!\\)((?:\\\\)*)\\(?=[^"\\/bfnrtu])/g, '$1\\\\')
    .replace(/,\s*([}\]])/g, '$1');
  for (const candidate of [fixed, raw]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next reading
    }
  }
  return null;
}

/** Plain text of a field: one line, without stray markup a model may leave behind (`[/board]`, `<b>`). */
const asText = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\[\/?[a-z]+\]|<\/?[a-z][a-z0-9]*>/gi, '').replace(/\s*\n\s*/g, ' ').trim();
  return t ? clip(t, max)! : null;
};
/** A list of texts, also when a model nests it or wraps each one in an object. */
const asTexts = (v: unknown, count: number, max: number): string[] =>
  (Array.isArray(v) ? v.flat(2) : typeof v === 'string' ? v.split(/\n\s*\n/) : [])
    .map((x) => asText(x && typeof x === 'object' ? Object.values(x).find((y) => typeof y === 'string') : x, max)).filter((x): x is string => !!x).slice(0, count);

/** Why a picture cannot be drawn, in words a model can act on; null when it can. */
export function drawingProblem(v: unknown, locale: string): string | null {
  if (!v || typeof v !== 'object') return 'it is not an object';
  const { widget, params } = v as { widget?: unknown; params?: unknown };
  if (typeof widget !== 'string' || !DRAW_WIDGETS.has(widget)) return `"widget" must be one of ${[...DRAW_WIDGETS].join(', ')}`;
  if (!params || typeof params !== 'object') return '"params" is missing';
  const w = getWidget(widget);
  const parsed = w?.params.safeParse(params);
  if (!w || !parsed) return `"${widget}" is unknown`;
  if (!parsed.success) return parsed.error.issues.slice(0, 2).map((i) => `params.${i.path.join('.')}: ${i.message}`).join('; ');
  try {
    const error = (w.lint?.(parsed.data, undefined, locale) ?? []).find((i) => i.level === 'error' && !i.code.endsWith('no-answer'));
    if (error) return error.message;
    if (!w.describe(w.init(parsed.data, { locale, seed: 1 }), parsed.data, locale)) return 'it shows nothing';
  } catch (e) {
    return (e as Error).message;
  }
  return null;
}

/** A slip models often make, put right instead of sent back: a network (layout graph) whose nodes have no places goes round a circle. */
export function mendDrawing(v: unknown): unknown {
  const d = v as { widget?: unknown; params?: Record<string, unknown> } | null;
  const p = d?.params;
  if (!d || d.widget !== 'figure' || !p || p.scene !== 'nodes' || p.layout !== 'graph' || !Array.isArray(p.nodes)) return v;
  const nodes = p.nodes as Record<string, unknown>[];
  const placed = (n: Record<string, unknown>) => !!n && typeof n.x === 'number' && typeof n.y === 'number';
  if (nodes.every(placed)) return v;
  const at = (i: number, axis: 'x' | 'y') => Math.round(50 + 38 * (axis === 'x' ? Math.cos : Math.sin)((2 * Math.PI * i) / nodes.length - Math.PI / 2));
  return { ...d, params: { ...p, nodes: nodes.map((n, i) => (placed(n) || !n || typeof n !== 'object' ? n : { ...n, x: at(i, 'x'), y: at(i, 'y') })) } };
}

/** A picture that parses as one of the widgets Lux may draw with, or null. */
export function readDrawing(v: unknown, locale: string): GuideDrawing | null {
  const mended = mendDrawing(v);
  if (drawingProblem(mended, locale)) return null;
  const { widget, params } = mended as { widget: string; params: Record<string, unknown> };
  return { widget, params };
}

export function readReply(text: string, req: GuideRequest): GuideReply | null {
  const j = extractJson(text) as Record<string, unknown> | null;
  // a model that forgets the format still said something
  const say = j ? asTexts(j.say, 3, 420) : text.includes('{') ? [] : asTexts(text.replace(/<think>[\s\S]*?<\/think>/gi, ''), 2, 420);
  if (!say.length) return null;
  return {
    say,
    draw: readDrawing(j?.draw, req.locale) ?? undefined,
    chips: asTexts(j?.chips, 2, 60),
    understood: req.beat?.turn === 'ask' && !req.beat.solved && typeof j?.understood === 'boolean' ? j.understood : undefined,
  };
}

export function readPlan(text: string): GuidePlan | { refuse: string } | null {
  const j = extractJson(text) as Record<string, unknown> | null;
  if (!j) return null;
  const refuse = asText(j.refuse, 300);
  if (refuse) return { refuse };
  // a goal is a sentence, not a lone formula
  const goals = asTexts(j.goals, 8, 220).filter((g) => /\p{L}{2,}.*\s.*\p{L}{2,}/u.test(g.replace(/\$[^$]*\$/g, '')));
  const title = asText(j.title, 60);
  return title && goals.length >= 3 ? { title, goals } : null;
}

/** The value of a calculation as a model writes it: 2**4, 2^4, sqrt(2)/3, 3*4 + 2. */
export function calcValue(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.length > 120) return null;
  for (const run of [() => resolveNumber(v.replace(/\*\*/g, '^')), () => evaluate(v.replace(/\^/g, '**'), { pi: Math.PI, e: Math.E })]) {
    try {
      const n = run();
      if (typeof n === 'number' && Number.isFinite(n)) return n;
    } catch {
      // try the next reading
    }
  }
  return null;
}

/** A task as the model wrote it: known widget, numbers computed here instead of believed. */
function readTask(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== 'object') return null;
  const t = v as Record<string, unknown>;
  if (typeof t.widget !== 'string' || !TASK_WIDGETS.has(t.widget)) return null;
  const task: Record<string, unknown> = { widget: t.widget, prompt: t.prompt, params: t.params ?? {} };
  if (typeof t.explanation === 'string') task.explanation = t.explanation;
  if (t.widget === 'numeric' || t.widget === 'estimate') {
    const given = t.calc ?? (t.answer && typeof t.answer === 'object' ? (t.answer as { value?: unknown }).value : t.answer);
    const value = calcValue(given);
    if (value === null) return null;
    // a result that is not a round number is accepted rounded, the way a person would type it
    const rounded = Number(value.toPrecision(4));
    if (t.widget === 'numeric') task.answer = Number.isInteger(value) ? { value } : { value: rounded, tolerance: Math.max(Math.abs(rounded) * 0.01, 1e-6) };
    else task.answer = { value: rounded };
  }
  return task;
}

/**
 * A beat as the model wrote it, or the reasons why it cannot be shown. With `lenient` (the last
 * resort after a repair) any kind of turn is taken, and a reply to a wrong choice that names the
 * right one gives way to the first nudge.
 */
export function readBeat(text: string, req: GuideRequest, o: { lenient?: boolean } = {}): { beat: TalkStep } | { problems: string[] } {
  const j = extractJson(text) as Record<string, unknown> | null;
  if (!j) return { problems: ['no valid JSON'] };
  const index = req.index ?? 0;
  const goal = req.plan?.goals[index] ?? 'studio';
  const problems: string[] = [];
  const say = asTexts(j.say, 3, 420);
  if (!say.length) return { problems: ['"say" is missing'] };
  // small models like to hand the example back
  if (/Pizza vor, in 4|pizza cut into 4|Pizza vor, in vier|pizza cut into four/i.test(say[0]) && !/bruch|brüch|pizza|fraction/i.test(`${req.topic} ${goal}`)) return { problems: [de(req.locale) ? `Das war nur das Beispiel. Schreib über »${req.topic}«, Schritt: ${goal}` : `That was only the example. Write about “${req.topic}”, step: ${goal}`] };
  const raw: Record<string, unknown> = { kind: 'talk', goal, say: say.join('\n\n'), nudges: asTexts(j.nudges, 2, 300), done: asText(j.done, 300) ?? undefined };
  const board = readDrawing(j.board, req.locale);
  if (board) raw.board = { ...board, interactive: board.widget === 'slider' };
  else if (j.board) problems.push(`"board" cannot be drawn (${clip(drawingProblem(mendDrawing(j.board), req.locale) ?? '', 200)}): copy one of the listed shapes exactly`);
  const want = studioTurn(index, req.easier);
  if (!o.lenient && want === 'task' && !j.task) problems.push('this step needs a "task" from the list (order, match, swipe, numeric …), not choices');
  else if (!o.lenient && want === 'ask' && !j.ask) problems.push('this step needs "ask": the learner explains in their own words');
  if (j.task) {
    raw.task = readTask(j.task) ?? undefined;
    if (!raw.task) problems.push('"task" does not match any of the listed shapes');
  } else if (Array.isArray(j.choices)) {
    const choices = j.choices
      .map((c) => ({ label: asText((c as Record<string, unknown>)?.label, 120), reply: asText((c as Record<string, unknown>)?.reply, 300), correct: (c as Record<string, unknown>)?.correct === true }))
      .filter((c): c is { label: string; reply: string; correct: boolean } => !!c.label && !!c.reply)
      .slice(0, 4);
    if (choices.length < 2 || choices.filter((c) => c.correct).length !== 1) problems.push('"choices" needs 2 to 4 answers with a reply each, exactly one of them correct');
    else {
      // the reply to a wrong choice is read before the learner tries again: it must not name the right one
      const right = choices.find((c) => c.correct)!.label;
      const context = [...say, ...choices.filter((c) => !c.correct).map((c) => c.label)].join(' ');
      for (const c of choices) {
        if (c.correct || !givesAway(c.reply, right, `${context} ${c.label}`)) continue;
        if (o.lenient) c.reply = raw.nudges && (raw.nudges as string[])[0] ? (raw.nudges as string[])[0] : de(req.locale) ? 'Nicht ganz. Schau noch einmal hin.' : 'Not quite. Have another look.';
        else problems.push(`the "reply" to the wrong answer “${c.label}” names the right one – name the slip and ask a question instead`);
      }
      raw.choices = shuffled(choices, index + goal.length).map((c) => (c.correct ? c : { label: c.label, reply: c.reply }));
    }
  } else if (j.ask && typeof j.ask === 'object') {
    const a = j.ask as Record<string, unknown>;
    const keywords = (Array.isArray(a.keywords) ? a.keywords : []).map((g) => (Array.isArray(g) ? g : [g]).filter((k): k is string => typeof k === 'string' && k.trim().length >= 2)).filter((g) => g.length).slice(0, 4);
    const sample = asText(a.sample, 400);
    if (!keywords.length || !sample) problems.push('"ask" needs keywords and a sample answer');
    else raw.ask = { keywords, sample };
  } else if (index === 0 || index < (req.plan?.goals.length ?? 1) - 1) problems.push('the learner has no turn: give choices, task or ask');
  const parsed = TalkStepSchema.safeParse(raw);
  if (!parsed.success) return { problems: [...problems, ...parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`)] };
  const beat = { ...parsed.data, id: `studio/b${index + 1}` } as TalkStep;
  if (!problems.some((p) => p.startsWith('"task"') || p.startsWith('"ask"') || p.startsWith('"choices"') || p.startsWith('the learner') || p.startsWith('this step'))) {
    try {
      const found = evalTalk(beat, { locale: req.locale }, undefined, { variantSamples: 0, fuzzRuns: 4 });
      problems.push(...found.filter((i) => i.level === 'error').slice(0, 3).map((i) => i.message));
      // a picture must not answer the question it goes with
      if (found.some((i) => i.code === 'visual.spoiler')) problems.push('"board" shows the answer');
    } catch (e) {
      problems.push((e as Error).message);
    }
  }
  return problems.length ? { problems } : { beat };
}

function shuffled<T>(list: T[], seed: number): T[] {
  const a = [...list];
  let s = seed * 2654435761;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** What is left of a beat that did not pass: without a broken picture it may still be a good one. */
function salvage(text: string, req: GuideRequest, keepBoard = true): TalkStep | null {
  const j = extractJson(text) as Record<string, unknown> | null;
  if (!j) return null;
  if (keepBoard) {
    const r = readBeat(text, req, { lenient: true });
    if ('beat' in r) return r.beat;
  }
  const { board: _drop, ...rest } = j;
  const r = readBeat(JSON.stringify(rest), req, { lenient: true });
  return 'beat' in r ? r.beat : null;
}

const JUDGE_MS = 4000;

/**
 * A second look at the picture of a beat, by the model, before anyone sees it: a model that
 * writes the picture together with the text gets the shape wrong now and then (a valley where it
 * speaks of a peak). Returns what does not fit, or null – also when the look takes too long.
 */
export async function boardMisfit(beat: TalkStep, req: GuideRequest, complete: Complete): Promise<string | null> {
  if (!beat.board) return null;
  const d = de(req.locale);
  let described = '';
  try {
    const w = getWidget(beat.board.widget)!;
    const params = w.params.parse(beat.board.params);
    described = w.describe(w.init(params, { locale: req.locale, seed: 1 }), params, req.locale);
  } catch {
    // the data below is enough
  }
  const system = d
    ? 'Du prüfst ein Tafelbild aus einer Lektion, bevor jemand es sieht. Passt es zu dem, was Lux sagt und fragt? Es passt NICHT, wenn es dem Text widerspricht (eine Mulde, wo von einer Spitze die Rede ist; falsche Reihenfolge, Richtung oder Größenverhältnisse; falsche Fakten), wenn es etwas anderes zeigt als das, wovon die Rede ist, oder wenn es die Antwort auf die Frage verrät. Schlicht und schematisch ist in Ordnung, ebenso ein Bild, das nur einen Teil zeigt. Antworte nur mit JSON: {"fits":true} oder {"fits":false,"why":"ein kurzer Satz: was am Bild nicht stimmt und was es stattdessen zeigen sollte"}'
    : 'You check a board picture from a lesson before anyone sees it. Does it fit what Lux says and asks? It does NOT fit if it contradicts the text (a valley where the text speaks of a peak; wrong order, direction or proportions; wrong facts), if it shows something other than what is being talked about, or if it gives away the answer to the question. Plain and schematic is fine, and so is a picture that shows only a part. Answer with JSON only: {"fits":true} or {"fits":false,"why":"one short sentence: what is wrong with the picture and what it should show instead"}';
  const turn = beat.task ? `${d ? 'AUFGABE' : 'TASK'}: ${beat.task.prompt}` : beat.choices ? `${d ? 'ANTWORTEN' : 'ANSWERS'}: ${beat.choices.map((c) => c.label).join(' | ')}` : '';
  const user = [`${d ? 'THEMA' : 'TOPIC'}: ${req.topic ?? ''}`, `${d ? 'LUX SAGT' : 'LUX SAYS'}: ${talkBubbles(beat.say).join(' ')}`, turn, described && `${d ? 'BILD' : 'PICTURE'}: ${clip(described, 900)}`, `${d ? 'BILD ALS DATEN' : 'PICTURE AS DATA'}: ${JSON.stringify({ widget: beat.board.widget, ...beat.board.params }).slice(0, 900)}`].filter(Boolean).join('\n');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string>((r) => { timer = setTimeout(() => r(''), JUDGE_MS); });
  const verdict = await Promise.race([complete([{ role: 'system', content: system }, { role: 'user', content: user }], { maxTokens: 160, temperature: 0 }).catch(() => ''), late]);
  clearTimeout(timer);
  const j = extractJson(verdict) as { fits?: unknown; why?: unknown } | null;
  if (!j || j.fits !== false) return null;
  return asText(j.why, 240) ?? (d ? 'Es zeigt nicht, wovon du sprichst.' : 'It does not show what you are talking about.');
}

/** Whether a reply gives the answer of an open beat away. */
export function guideLeak(reply: GuideReply, beat: GuideBeat | undefined): string | null {
  if (!beat || beat.solved || beat.turn === 'none' || beat.turn === 'ask') return null;
  const text = [...reply.say, reply.draw ? JSON.stringify(reply.draw.params) : ''].join(' ');
  return findLeak(text, { v: 1, locale: 'de', task: [beat.said, beat.question, ...(beat.options ?? [])].filter(Boolean).join(' '), kind: beat.turn, status: 'unanswered', attempts: 0, hints: [], hintsShown: 0, guard: beat.guard });
}

/** Lux without a model: the authored help of the beat, one after the other. */
export function ruleGuide(req: GuideRequest): GuideReply {
  const d = de(req.locale);
  const b = req.beat;
  const turn = req.history.filter((m) => m.role === 'assistant').length;
  const help = b?.help[Math.min(turn, (b?.help.length ?? 1) - 1)];
  if (b && !b.solved && help && turn < b.help.length) return { say: [help], chips: [] };
  return { say: [d ? 'Dazu habe ich gerade keine eigene Antwort. Schau noch einmal auf die Tafel – und probier es einfach aus.' : 'I have no answer of my own to that right now. Look at the board again – and just try it.'], chips: [] };
}

/**
 * Runs one request against a model. `complete` is the transport (server or device). A reply that
 * fails the checks gets one repair round that names the problem; after that Lux falls back.
 */
export async function runGuide(req: GuideRequest, complete: Complete, model?: string): Promise<GuideAnswer> {
  const messages = guideMessages(req);
  const maxTokens = req.job === 'beat' ? 1400 : req.job === 'plan' ? 700 : 900;
  const ask = (extra: ChatMessage[] = []) => complete([...messages, ...extra], { maxTokens, temperature: req.job === 'reply' ? 0.4 : 0.6 });
  const d = de(req.locale);
  let fallback: 'invalid' | 'leak' = 'invalid';
  let last = '';
  let repair = '';
  const started = Date.now();
  /** A beat that passed everything but the look at its picture. */
  let unfit: TalkStep | null = null;
  const judged = async (beat: TalkStep) => (Date.now() - started < 50_000 ? boardMisfit(beat, req, complete) : null);
  try {
    for (let round = 0; round < 2; round++) {
      const why: string[] = [];
      const text = await ask(round === 0 ? [] : [{ role: 'assistant', content: last.slice(0, 3000) || '{}' }, { role: 'user', content: repair }]);
      last = text;
      if (req.job === 'plan') {
        const plan = readPlan(text);
        if (plan && 'refuse' in plan) return { source: 'llm', model, refuse: plan.refuse };
        if (plan) return { source: 'llm', model, plan };
        why.push('title and goals are needed');
      } else if (req.job === 'beat') {
        const r = readBeat(text, req);
        unfit = null;
        if ('beat' in r) {
          const misfit = await judged(r.beat);
          if (!misfit) return { source: 'llm', model, beat: r.beat };
          unfit = r.beat;
          why.push(d ? `das Bild passt nicht: ${misfit}` : `the picture does not fit: ${misfit}`);
        } else why.push(...r.problems);
      } else {
        const reply = readReply(text, req);
        const leak = reply && guideLeak(reply, req.beat);
        // a suggested reply that is the answer would let the learner tap their way through
        if (reply && !leak && !isEcho(reply.say.join(' '), req.history)) return { source: 'llm', model, reply: { ...reply, chips: reply.chips.filter((c) => !chipGives(c, req.beat)) } };
        if (leak) {
          fallback = 'leak';
          why.push(d ? 'Du hast die Lösung verraten. Gib nur einen Denkanstoß.' : 'You gave the solution away. Only give a nudge.');
        } else why.push(reply ? (d ? 'Das hast du schon gesagt. Erkläre es anders.' : 'You already said that. Explain it differently.') : 'no valid JSON');
      }
      repair = `${d ? 'So geht es noch nicht' : 'This does not work yet'}: ${why.join('; ').replace(/\.$/, '')}. ${d ? 'Schick das ganze JSON noch einmal, verbessert.' : 'Send the whole JSON again, corrected.'}`;
    }
    if (req.job === 'beat') {
      // better no picture than a wrong one
      if (unfit) return { source: 'llm', model, beat: { ...unfit, board: undefined } };
      const beat = salvage(last, req);
      if (beat?.board && (await judged(beat))) return { source: 'llm', model, beat: { ...beat, board: undefined } };
      if (beat) return { source: 'llm', model, beat };
    }
  } catch {
    return { source: 'rules', reply: req.job === 'reply' ? ruleGuide(req) : undefined, fallback: 'unavailable' };
  }
  return { source: 'rules', reply: req.job === 'reply' ? ruleGuide(req) : undefined, fallback };
}

// ---------------------------------------------------------------------------
// Untrusted requests (server)

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** Checks a request body from a client. Returns an error text or the typed request, cut to known fields. */
export function parseGuideRequest(body: unknown): GuideRequest | string {
  if (!body || typeof body !== 'object') return 'body must be an object';
  const b = body as Record<string, any>;
  if (b.job !== 'reply' && b.job !== 'plan' && b.job !== 'beat') return 'invalid job';
  if (!str(b.locale, 10)) return 'invalid locale';
  if (b.level !== undefined && !STUDIO_LEVELS.includes(b.level)) return 'invalid level';
  for (const k of ['course', 'lesson'] as const) if (b[k] !== undefined && !str(b[k], 120)) return `invalid ${k}`;
  const history = Array.isArray(b.history) ? b.history : [];
  if (history.length > 16 || !history.every((m: any) => m && (m.role === 'user' || m.role === 'assistant') && str(m.content, 1200))) return 'invalid history';
  const req: GuideRequest = { v: 1, job: b.job, locale: b.locale, level: b.level, course: b.course, lesson: b.lesson, history: history.map((m: any) => ({ role: m.role, content: m.content })) };
  if (b.job === 'reply') {
    const x = b.beat;
    if (!str(b.message, 600) || !b.message.trim()) return 'missing message';
    if (!x || typeof x !== 'object' || !str(x.goal, 400) || !str(x.said, 1200) || !['task', 'choices', 'ask', 'none'].includes(x.turn)) return 'invalid beat';
    for (const k of ['board', 'question', 'learner', 'solution']) if (x[k] !== undefined && !str(x[k], 900)) return `invalid beat.${k}`;
    if (!Array.isArray(x.help) || x.help.length > 6 || !x.help.every((h: unknown) => str(h, 400))) return 'invalid beat.help';
    if (x.options !== undefined && (!Array.isArray(x.options) || x.options.length > 8 || !x.options.every((o: unknown) => str(o, 200)))) return 'invalid beat.options';
    if (x.keywords !== undefined && (!Array.isArray(x.keywords) || x.keywords.length > 5 || !x.keywords.every((g: unknown) => Array.isArray(g) && g.length >= 1 && g.length <= 8 && g.every((k: unknown) => str(k, 40))))) return 'invalid beat.keywords';
    if (x.min !== undefined && (!Number.isInteger(x.min) || x.min < 1 || x.min > 5)) return 'invalid beat.min';
    const g = x.guard;
    if (!g || !Array.isArray(g.numbers) || !Array.isArray(g.phrases) || !Array.isArray(g.letters) || g.numbers.length + g.phrases.length + g.letters.length > 24) return 'invalid beat.guard';
    if (!g.numbers.every((n: unknown) => typeof n === 'number') || !g.phrases.every((p: unknown) => str(p, 200)) || !g.letters.every((l: unknown) => str(l, 1))) return 'invalid beat.guard';
    req.message = b.message;
    req.beat = { goal: x.goal, said: x.said, board: x.board, turn: x.turn, question: x.question, options: x.options, learner: x.learner, solved: x.solved === true, solution: x.solution, keywords: x.keywords, min: x.min, help: x.help, guard: { numbers: g.numbers, phrases: g.phrases, letters: g.letters } };
    return req;
  }
  if (!str(b.topic, MAX_TOPIC) || b.topic.trim().length < 2) return 'missing topic';
  req.topic = b.topic.trim();
  if (b.job === 'beat') {
    const p = b.plan;
    if (!p || !str(p.title, 80) || !Array.isArray(p.goals) || p.goals.length < 1 || p.goals.length > 10 || !p.goals.every((g: unknown) => str(g, 260))) return 'invalid plan';
    if (!Number.isInteger(b.index) || b.index < 0 || b.index >= p.goals.length) return 'invalid index';
    const log = Array.isArray(b.log) ? b.log : [];
    if (log.length > 12 || !log.every((l: any) => l && str(l.goal, 260) && ['right', 'helped', 'stuck'].includes(l.result) && (l.note === undefined || str(l.note, 200)))) return 'invalid log';
    req.plan = { title: p.title, goals: p.goals };
    req.index = b.index;
    req.log = log.map((l: any) => ({ goal: l.goal, result: l.result, note: l.note }));
    req.easier = b.easier === true;
  }
  return req;
}
