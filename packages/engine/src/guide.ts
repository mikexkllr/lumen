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
import { evalTalk } from './evals.ts';
import { evaluate } from './expr.ts';
import { resolveNumber } from './math.ts';
import { TalkStepSchema, type TalkStep } from './schema.ts';
import { describeState, resolveProblem } from './runtime.ts';
import { talkBubbles, talkProblem, talkTurn } from './talk.ts';
import { buildTutorContext, findLeak, isEcho, type ChatMessage, type TutorGuard } from './tutor.ts';
import { getWidget } from './widgets/registry.ts';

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
  { use: ['Reaktionsgleichung ausgleichen', 'balance an equation'], task: { widget: 'reaction', prompt: '…', params: { left: ['H2', 'O2'], right: ['H2O'] } } },
];
const TASK_WIDGETS = new Set(TASKS.map((x) => x.task.widget as string));
const DRAW_WIDGETS = new Set(['figure', 'slider', 'chart', 'numberline', 'balance']);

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
    '- British English, short sentences, plain words. Explain every technical word in a clause the first time.',
    '- First the picture or example, then the term, then the formula.',
    '- No emojis in the text, no filler, no exaggerated praise. Formulas as $...$.',
    '- Only state facts that are true. If you are unsure or something is disputed, say so.',
  ],
];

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
        '- "chips": 2 kurze Sätze, die die Person als Nächstes sagen könnte, aus ihrer Sicht.',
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
        '- "chips": 2 short sentences the learner might say next, from their point of view.',
      ];
  return [
    ...VOICE[d ? 0 : 1],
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
    ...VOICE[d ? 0 : 1],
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

function beatSystem(req: GuideRequest): string {
  const d = de(req.locale);
  const plan = req.plan!;
  const i = req.index ?? 0;
  const goal = plan.goals[i] ?? plan.goals[plan.goals.length - 1];
  const log = (req.log ?? []).slice(-6).map((l) => `- ${l.goal} → ${d ? { right: 'sofort richtig', helped: 'mit Hilfe', stuck: 'hing fest' }[l.result] : { right: 'right at once', helped: 'with help', stuck: 'got stuck' }[l.result]}${l.note ? ` (${l.note})` : ''}`);
  return [
    ...VOICE[d ? 0 : 1],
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
          '- "board": ein Bild, das die Idee zeigt. Es verrät die Antwort nicht.',
          '- Dann ist die Person dran, mit genau einem von drei: "choices" (2 bis 4 kurze Antworten, genau eine mit "correct": true, jede mit eigener "reply": warum sie stimmt oder welcher Denkfehler dahintersteckt), "task" (siehe Liste) oder "ask" (offene Frage; "keywords" sind 2 bis 3 Gruppen von Wortstämmen, "sample" ist eine Musterantwort, die sie enthält).',
          '- Wechsle die Art der Aufgabe von Schritt zu Schritt ab. Lass die Person erst vermuten, dann erklärst du.',
          '- "nudges": 2 Hilfen, die zweite deutlicher als die erste, beide ohne Lösung.',
          '- "done": ein Satz, der die Idee auf den Punkt bringt und zum nächsten Schritt führt.',
          '- Rechne nach: Alles muss stimmen.',
        ]
      : [
          '- "say": 1 or 2 speech bubbles, at most 40 words together. The last one ends with the question or the instruction.',
          '- "board": a picture that shows the idea. It does not give the answer away.',
          '- Then it is the learner’s turn, with exactly one of three: "choices" (2 to 4 short answers, exactly one with "correct": true, each with its own "reply": why it is right or which slip is behind it), "task" (see the list) or "ask" (an open question; "keywords" are 2 to 3 groups of word stems, "sample" is a model answer that contains them).',
          '- Vary the kind of task from step to step. Let the learner guess first, then explain.',
          '- "nudges": 2 hints, the second clearer than the first, neither with the solution.',
          '- "done": one sentence that sums up the idea and leads to the next step.',
          '- Check your maths: everything must be right.',
        ]),
    '',
    d ? `Antworte nur mit JSON. Ein Beispiel zu einem anderen Thema (Brüche) – übernimm nur die Form und schreib über »${req.topic}«:` : `Answer with JSON only. An example for another topic (fractions) – take only its shape and write about “${req.topic}”:`,
    d
      ? '{"say":["Stell dir eine Pizza vor, in 4 gleiche Stücke geteilt.","Du isst ein Stück. Wie viel ist das?"],"board":{"widget":"figure","params":{"scene":"fractions","items":[{"parts":4,"shaded":1}]}},"choices":[{"label":"ein Viertel","correct":true,"reply":"Genau: eins von vier gleichen Stücken."},{"label":"vier","reply":"Vier ist die Zahl aller Stücke. Wie viele davon hast du?"}],"nudges":["Zähl erst alle Stücke.","Eines von wie vielen?"],"done":"Ein Bruch zählt Teile eines Ganzen."}'
      : '{"say":["Picture a pizza cut into 4 equal slices.","You eat one slice. How much is that?"],"board":{"widget":"figure","params":{"scene":"fractions","items":[{"parts":4,"shaded":1}]}},"choices":[{"label":"a quarter","correct":true,"reply":"Exactly: one of four equal slices."},{"label":"four","reply":"Four is the number of all slices. How many of them do you have?"}],"nudges":["Count all the slices first.","One out of how many?"],"done":"A fraction counts parts of a whole."}',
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

/** A picture that parses as one of the widgets Lux may draw with, or null. */
export function readDrawing(v: unknown, locale: string): GuideDrawing | null {
  if (!v || typeof v !== 'object') return null;
  const { widget, params } = v as { widget?: unknown; params?: unknown };
  if (typeof widget !== 'string' || !DRAW_WIDGETS.has(widget) || !params || typeof params !== 'object') return null;
  const w = getWidget(widget);
  const parsed = w?.params.safeParse(params);
  if (!w || !parsed?.success) return null;
  try {
    if ((w.lint?.(parsed.data, undefined, locale) ?? []).some((i) => i.level === 'error' && !i.code.endsWith('no-answer'))) return null;
    if (!w.describe(w.init(parsed.data, { locale, seed: 1 }), parsed.data, locale)) return null;
  } catch {
    return null;
  }
  return { widget, params: params as Record<string, unknown> };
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

/** A beat as the model wrote it, or the reasons why it cannot be shown. */
export function readBeat(text: string, req: GuideRequest): { beat: TalkStep } | { problems: string[] } {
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
  else if (j.board) problems.push('"board" does not match any of the listed shapes');
  if (j.task) {
    raw.task = readTask(j.task) ?? undefined;
    if (!raw.task) problems.push('"task" does not match any of the listed shapes');
  } else if (Array.isArray(j.choices)) {
    const choices = j.choices
      .map((c) => ({ label: asText((c as Record<string, unknown>)?.label, 120), reply: asText((c as Record<string, unknown>)?.reply, 300), correct: (c as Record<string, unknown>)?.correct === true }))
      .filter((c): c is { label: string; reply: string; correct: boolean } => !!c.label && !!c.reply)
      .slice(0, 4);
    if (choices.length < 2 || choices.filter((c) => c.correct).length !== 1) problems.push('"choices" needs 2 to 4 answers with a reply each, exactly one of them correct');
    else raw.choices = shuffled(choices, index + goal.length).map((c) => (c.correct ? c : { label: c.label, reply: c.reply }));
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
  if (!problems.some((p) => p.startsWith('"task"') || p.startsWith('"ask"') || p.startsWith('"choices"') || p.startsWith('the learner'))) {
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
function salvage(text: string, req: GuideRequest): TalkStep | null {
  const j = extractJson(text) as Record<string, unknown> | null;
  if (!j) return null;
  const { board: _drop, ...rest } = j;
  const r = readBeat(JSON.stringify(rest), req);
  return 'beat' in r ? r.beat : null;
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
        if ('beat' in r) return { source: 'llm', model, beat: r.beat };
        why.push(...r.problems);
      } else {
        const reply = readReply(text, req);
        const leak = reply && guideLeak(reply, req.beat);
        if (reply && !leak && !isEcho(reply.say.join(' '), req.history)) return { source: 'llm', model, reply };
        if (leak) {
          fallback = 'leak';
          why.push(d ? 'Du hast die Lösung verraten. Gib nur einen Denkanstoß.' : 'You gave the solution away. Only give a nudge.');
        } else why.push(reply ? (d ? 'Das hast du schon gesagt. Erkläre es anders.' : 'You already said that. Explain it differently.') : 'no valid JSON');
      }
      repair = `${d ? 'So geht es noch nicht' : 'This does not work yet'}: ${why.join('; ').replace(/\.$/, '')}. ${d ? 'Schick das ganze JSON noch einmal, verbessert.' : 'Send the whole JSON again, corrected.'}`;
    }
    if (req.job === 'beat') {
      const beat = salvage(last, req);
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
    const g = x.guard;
    if (!g || !Array.isArray(g.numbers) || !Array.isArray(g.phrases) || !Array.isArray(g.letters) || g.numbers.length + g.phrases.length + g.letters.length > 24) return 'invalid beat.guard';
    if (!g.numbers.every((n: unknown) => typeof n === 'number') || !g.phrases.every((p: unknown) => str(p, 200)) || !g.letters.every((l: unknown) => str(l, 1))) return 'invalid beat.guard';
    req.message = b.message;
    req.beat = { goal: x.goal, said: x.said, board: x.board, turn: x.turn, question: x.question, options: x.options, learner: x.learner, solved: x.solved === true, solution: x.solution, help: x.help, guard: { numbers: g.numbers, phrases: g.phrases, letters: g.letters } };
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
