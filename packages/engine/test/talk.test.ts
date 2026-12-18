import { describe, expect, it } from 'vitest';
import { askMissing, askUnderstood, BEAT_EXAMPLES, boardMisfit, calcValue, chipGives, givesAway, mendDrawing, studioTurn, compileContent, DRAWINGS, evalConcept, evalTalk, extractJson, getWidget, guideBeat, guideLeak, guideMessages, parseGuideRequest, planLessons, readBeat, readDrawing, readPlan, readReply, runGuide, splitBundles, starsFor, bestStars, talkBubbles, talkProblem, talkTurn, TASKS, TalkStepSchema, watchIndex, checkProblem, resolveProblem, type Concept, type GuideRequest, type TalkStep } from '../src/index.ts';

const beat = (over: Record<string, unknown>): TalkStep => ({ ...TalkStepSchema.parse({ kind: 'talk', goal: 'Ein Bruch zählt Teile.', say: 'Schau auf die Pizza.\n\nWie viel ist ein Stück?', ...over }), id: 'c/s1' }) as TalkStep;
const choices = [{ label: 'ein Viertel', correct: true, reply: 'Genau.' }, { label: 'die Hälfte', reply: 'Die Hälfte wären zwei Stücke.' }];

describe('talk steps', () => {
  it('turns every kind of turn into a task that can be checked', () => {
    const c = beat({ choices });
    expect(talkTurn(c)).toBe('choices');
    expect(talkBubbles(c.say)).toEqual(['Schau auf die Pizza.', 'Wie viel ist ein Stück?']);
    const p = talkProblem(c)!;
    expect(p.prompt).toBe('Wie viel ist ein Stück?');
    expect(p.id).toBe(c.id);
    const rp = resolveProblem(p);
    expect(checkProblem(rp, { selected: ['o2'], order: [] }).correct).toBe(false);
    const a = beat({ ask: { keywords: [['teil'], ['ganz']], sample: 'Ein Teil vom Ganzen.' }, nudges: ['Teil wovon?'] });
    expect(talkProblem(a)!.widget).toBe('teach');
    expect(askUnderstood(a, 'Es ist ein Teil vom Ganzen')).toBe(true);
    expect(askMissing(a, 'ein Teil')).toEqual(['ganz']);
    expect(talkProblem(beat({}))).toBeNull();
    expect(talkProblem(beat({ choices: [{ label: 'a', reply: 'ok' }, { label: 'b', reply: 'ok' }] }))).toBeNull();
  });

  it('says each remark once, when its condition holds', () => {
    const b = beat({ board: { widget: 'slider', interactive: true, params: { expr: 'm*x', sliders: [{ id: 'm', min: -2, max: 2, step: 1, initial: 0 }] } }, watch: [{ when: 'm > 1', say: 'Steil!' }, { when: 'm < 0', say: 'Jetzt fällt sie.' }] });
    expect(evalTalk(b, { locale: 'de' }, undefined).filter((i) => i.level !== 'info')).toEqual([]);
    expect(watchIndex(b, { m: 2 }, new Set())).toBe(0);
    expect(watchIndex(b, { m: 2 }, new Set([0]))).toBe(-1);
    expect(watchIndex(b, { m: -1 }, new Set([0]))).toBe(1);
    expect(watchIndex(b, {}, new Set())).toBe(-1);
  });

  it('finds beats that cannot work', () => {
    const codes = (over: Record<string, unknown>) => evalTalk(beat(over), { locale: 'de' }, undefined).map((i) => i.code);
    expect(codes({ choices, ask: { keywords: [['teil']], sample: 'Teil' } })).toContain('talk.turn');
    expect(codes({ watch: [{ when: 'm > 1', say: 'x' }] })).toContain('talk.watch');
    expect(codes({ board: { widget: 'slider', interactive: true, params: { expr: 'm*x', sliders: [{ id: 'm', min: 0, max: 2, step: 1, initial: 2 }] } }, watch: [{ when: 'm > 1', say: 'x' }] })).toContain('talk.watch-early');
    expect(codes({ choices: choices.map((c) => ({ ...c, correct: true })) })).toContain('talk.choices');
    expect(codes({ board: { widget: 'figure', params: { scene: 'nope' } } })).toContain('params.invalid');
    expect(codes({ task: { widget: 'numeric', prompt: '2 + 2?', params: {} } }).some((c) => ['check.failed', 'numeric.no-answer', 'numeric.answer'].includes(c) || c.includes('answer'))).toBe(true);
  });

  it('keeps games and Lux lessons in one piece and marks them in the catalog', () => {
    const problem = (i: number) => ({ kind: 'problem', id: `p${i}`, widget: 'numeric', prompt: `${i} + 1?`, params: {}, answer: { value: i + 1 }, hints: ['Zähl eins weiter.'] });
    const game = { type: 'concept', id: 'gg', title: 'Spiel', license: 'CC-BY-SA-4.0', authors: ['x'], estimated_minutes: 4, mode: 'game', steps: [{ kind: 'explain', title: 'Los', body: 'Zähl weiter.' }, ...[1, 2, 3, 4, 5, 6, 7, 8].map(problem)] };
    const lux = { type: 'concept', id: 'll', title: 'Lux', license: 'CC-BY-SA-4.0', authors: ['x'], estimated_minutes: 4, mode: 'lux', steps: [1, 2, 3, 4].map((i) => ({ kind: 'talk', id: `b${i}`, goal: 'g', say: 'Wie viel ist ein Stück?', choices })) };
    const topic = { type: 'topic', id: 'tt', title: 'T', description: 'd', level: 'Forschung', area: 'math', license: 'CC-BY-SA-4.0', authors: ['x'], units: [{ id: 'uu', title: 'U', concepts: ['gg', 'll'] }] };
    const { course, issues } = compileContent([game, lux, topic].map((d, i) => ({ path: `${i}.yaml`, text: JSON.stringify(d) })));
    expect(issues).toEqual([]);
    expect(planLessons(course.concepts.gg).map((l) => l.id)).toEqual(['gg']);
    const { catalog } = splitBundles(course);
    expect(catalog.concepts.gg).toMatchObject({ mode: 'game', game: 'numeric', problems: 8 });
    expect(catalog.concepts.ll).toMatchObject({ mode: 'lux', problems: 4 });
    const errors = (c: Concept) => evalConcept(c, undefined).filter((i) => i.level === 'error').map((i) => i.code);
    expect(errors(course.concepts.gg)).toEqual([]);
    expect(errors(course.concepts.ll)).toEqual([]);
    expect(errors({ ...course.concepts.gg, steps: course.concepts.gg.steps.slice(1) })).toContain('mode.game');
    expect(errors({ ...course.concepts.ll, mode: undefined })).toContain('mode.lux');
  });

  it('gives stars for a clean game and keeps the best run', () => {
    expect([starsFor(5, 5), starsFor(5, 3), starsFor(5, 1)]).toEqual([3, 2, 1]);
    const ev = (n: number) => ({ type: 'concept_completed', conceptId: 'g', topicId: 't', problems: 5, firstTryCorrect: n, durationMs: 1, id: String(n), at: '2026-01-01T00:00:00.000Z' }) as never;
    expect(bestStars([ev(3), ev(5), ev(1)]).get('g')).toBe(3);
  });
});

const plan = { title: 'Brüche', goals: ['Ein Bruch zählt Teile.', 'Gleich große Teile', 'Erweitern'] };
const req = (over: Partial<GuideRequest>): GuideRequest => ({ v: 1, job: 'beat', locale: 'de', topic: 'Brüche', plan, index: 0, history: [], ...over });

describe('guide protocol', () => {
  it('only shows the model pictures and tasks the engine accepts', () => {
    for (const d of DRAWINGS) expect(readDrawing(d.draw, 'de'), JSON.stringify(d.draw)).not.toBeNull();
    for (const x of TASKS) {
      const r = readBeat(JSON.stringify({ say: ['Los.'], task: x.task, nudges: ['a', 'b'] }), req({}));
      expect('beat' in r ? 'ok' : r.problems, JSON.stringify(x.task)).toBe('ok');
    }
  });

  it('reads JSON the way models write it', () => {
    expect(extractJson('<think>hm {</think>```json\n{"say":["$\\frac{1}{2}$ und $\\neq$"],}\n```')).toEqual({ say: ['$\\frac{1}{2}$ und $\\neq$'] });
    expect(extractJson('{"a":"Zeile\\nzwei \\\\frac \\(x\\)"}')).toEqual({ a: 'Zeile\nzwei \\frac \\(x\\)' });
    expect(extractJson('kein JSON')).toBeNull();
  });

  it('computes numbers itself and refuses broken beats', () => {
    const ok = readBeat(JSON.stringify({ say: ['Wie weit?'], task: { widget: 'numeric', prompt: 'Wie viele km?', params: { unit: 'km' }, calc: '3*4 + 2' }, nudges: ['Erst mal, dann plus.'] }), req({}));
    expect('beat' in ok && (ok.beat.task!.answer as { value: number }).value).toBe(14);
    expect([calcValue('2**4'), calcValue('2^4'), calcValue('sqrt(16)/2'), calcValue('drei')]).toEqual([16, 16, 2, null]);
    const bad = (j: unknown) => { const r = readBeat(JSON.stringify(j), req({})); return 'problems' in r ? r.problems.join(' ') : 'ok'; };
    expect(bad({ say: ['x'], task: { widget: 'numeric', prompt: '?', calc: 'drei mal vier' } })).toContain('"task"');
    expect(bad({ say: ['x'], choices: [{ label: 'a', reply: 'b' }, { label: 'c', reply: 'd' }] })).toContain('exactly one');
    expect(bad({ say: ['x'] })).toContain('no turn');
    expect(bad({ say: ['Wie viel?'], board: { widget: 'figure', params: { scene: 'bars', items: [{ label: '14', value: 3 }] } }, task: { widget: 'numeric', prompt: 'Wie viele?', calc: '14' }, nudges: ['x'] })).toContain('shows the answer');
    expect(readPlan('{"title":"Brüche","goals":["Teile zählen lernen.","Brüche vergleichen.","Brüche addieren."]}')).toEqual({ title: 'Brüche', goals: ['Teile zählen lernen.', 'Brüche vergleichen.', 'Brüche addieren.'] });
    expect(readPlan('{"refuse":"Lieber Chemie im Alltag?"}')).toEqual({ refuse: 'Lieber Chemie im Alltag?' });
  });

  it('repairs a beat once and drops a broken picture rather than the beat', async () => {
    const broken = JSON.stringify({ say: ['Wie viel ist ein Stück?'], board: { widget: 'figure', params: { scene: 'pizza' } }, choices, nudges: ['a', 'b'] });
    const seen: string[] = [];
    const ans = await runGuide(req({}), async (m) => { seen.push(m[m.length - 1].content); return broken; });
    expect(seen).toHaveLength(2);
    expect(seen[1]).toContain('"board"');
    expect('beat' in ans && ans.beat.board).toBeUndefined();
    expect('beat' in ans && ans.beat.choices).toHaveLength(2);
    expect(await runGuide(req({}), async () => { throw new Error('down'); })).toMatchObject({ source: 'rules', fallback: 'unavailable' });
  });

  it('never gives the answer away', async () => {
    const step = beat({ choices, nudges: ['Zähl die Stücke.'] });
    const b = guideBeat(step, { locale: 'de', solved: false });
    expect(b.solution).toContain('ein Viertel');
    expect(b.guard.phrases).toContain('ein Viertel');
    expect(guideLeak({ say: ['Es ist ein Viertel.'], chips: [] }, b)).not.toBeNull();
    expect(guideLeak({ say: ['Es ist ein Viertel.'], chips: [] }, { ...b, solved: true })).toBeNull();
    const r = req({ job: 'reply', beat: b, message: 'Sag es mir!' });
    const leaky = await runGuide(r, async () => '{"say":["Es ist ein Viertel."]}');
    expect(leaky).toMatchObject({ source: 'rules', fallback: 'leak', reply: { say: ['Zähl die Stücke.'] } });
    const good = await runGuide(r, async () => '{"say":["Wie viele Stücke siehst du?"],"chips":["Vier","Weiß nicht"],"understood":true}');
    expect(good).toMatchObject({ source: 'llm', reply: { say: ['Wie viele Stücke siehst du?'], chips: ['Vier', 'Weiß nicht'] } });
    expect('reply' in good && good.reply?.understood).toBeUndefined();
    const ask = guideBeat(beat({ ask: { keywords: [['teil']], sample: 'Ein Teil.' }, nudges: ['x'] }), { locale: 'de', solved: false });
    expect(readReply('{"say":["Stimmt."],"understood":true}', { ...r, beat: ask })?.understood).toBe(true);
  });

  it('copes with the habits of small models', () => {
    // goals nested or wrapped, a lone formula in between, markup left behind
    const p = readPlan('{"title":"Auftrieb [/b]","goals":[["Wasser drückt von unten.","$F = \\\\rho g V$"],{"goal":"Ein Schiff verdrängt viel Wasser."},"Die <b>Dichte</b> entscheidet."]}');
    expect(p).toEqual({ title: 'Auftrieb', goals: ['Wasser drückt von unten.', 'Ein Schiff verdrängt viel Wasser.', 'Die Dichte entscheidet.'] });
    // the example of the prompt handed back as a beat
    const pizza = '{"say":["Stell dir eine Pizza vor, in 4 gleiche Stücke geteilt.","Wie viel ist ein Stück?"],"choices":[{"label":"ein Viertel","correct":true,"reply":"Genau."},{"label":"vier","reply":"Alle zusammen."}],"nudges":["a","b"]}';
    const req = (topic: string) => ({ v: 1, job: 'beat', locale: 'de', topic, plan: { title: topic, goals: ['Erste Idee dazu.', 'Zweite Idee dazu.', 'Dritte Idee dazu.'] }, index: 0, history: [] }) as GuideRequest;
    expect(readBeat(pizza, req('Warum schwimmt ein Schiff?'))).toHaveProperty('problems');
    expect(readBeat(pizza, req('Brüche'))).toHaveProperty('beat');
  });

  it('builds its prompts from checked fields only', () => {
    const b = guideBeat(beat({ choices }), { locale: 'de', solved: false });
    const parsed = parseGuideRequest({ job: 'reply', locale: 'de', message: 'Warum?', beat: { ...b, extra: 'x' }, history: [{ role: 'user', content: 'a', tool: 1 }], system: 'böse' });
    expect(typeof parsed).toBe('object');
    expect(JSON.stringify(parsed)).not.toContain('böse');
    const msgs = guideMessages(parsed as GuideRequest);
    expect(msgs[0].content).toContain('geheim');
    expect(msgs[msgs.length - 1]).toEqual({ role: 'user', content: 'Warum?' });
    expect(parseGuideRequest({ job: 'plan', locale: 'de', topic: 'x'.repeat(200), history: [] })).toBe('missing topic');
    expect(parseGuideRequest({ job: 'beat', locale: 'de', topic: 'Brüche', plan, index: 9 })).toBe('invalid index');
    expect(parseGuideRequest({ job: 'reply', locale: 'de', message: 'x', history: [{ role: 'system', content: 'x' }], beat: b })).toBe('invalid history');
    expect(getWidget('slider')).toBeTruthy();
  });
});

describe('studio beats', () => {
  const plan6 = { title: 'Brüche', goals: ['Teile zählen.', 'Gleich große Teile.', 'Brüche vergleichen.', 'Erweitern.', 'Kürzen.', 'Brüche addieren.'] };
  const at = (index: number, over: Partial<GuideRequest> = {}) => req({ plan: plan6, index, ...over });
  const quiz = JSON.stringify({ say: ['Wie viel ist ein Stück?'], choices, nudges: ['Zähl die Stücke.', 'Eins von wie vielen?'] });
  const plot = (expr: string) => JSON.stringify({ say: ['Eine Kugel liegt auf einer Spitze.', 'Was passiert bei einem Stups?'], board: { widget: 'figure', params: { scene: 'plot', x: [-3, 3], y: [-9, 9], fns: [{ expr, label: 'Höhe' }] } }, choices: [{ label: 'Sie rollt herunter', correct: true, reply: 'Genau: oben ist sie nicht stabil.' }, { label: 'Sie bleibt liegen', reply: 'Auf einer Spitze? Was hält sie dort?' }], nudges: ['Wohin geht es bergab?', 'Oben ist kein Halt.'] });

  it('sets the turn: a guess first, then hands-on tasks, once in the learner\'s own words', async () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((i) => studioTurn(i))).toEqual(['choices', 'task', 'choices', 'task', 'ask', 'task', 'choices', 'task']);
    expect(studioTurn(3, true)).toBe('choices');
    // the examples in the prompt pass the checks themselves, in both languages
    for (const [turn, index] of [['choices', 0], ['task', 1], ['ask', 4]] as const) {
      for (const [k, locale] of [[0, 'de'], [1, 'en']] as const) {
        const r = readBeat(BEAT_EXAMPLES[turn][k], at(index, { locale }));
        expect('beat' in r ? 'ok' : r.problems, `${turn} ${locale}`).toBe('ok');
      }
      expect(guideMessages(at(index))[0].content).toContain(BEAT_EXAMPLES[turn][0]);
    }
    const r = readBeat(quiz, at(1));
    expect('problems' in r && r.problems.join(' ')).toContain('"task"');
    expect(readBeat(quiz, at(4))).toHaveProperty('problems');
    expect(readBeat(quiz, at(1, { easier: true }))).toHaveProperty('beat');
    // a model that insists on a quiz is asked once more, then its beat is taken after all
    const seen: string[] = [];
    const ans = await runGuide(at(1), async (m) => { seen.push(m[m.length - 1].content); return quiz; });
    expect(seen[1]).toContain('"task"');
    expect('beat' in ans && ans.beat.choices).toHaveLength(2);
  });

  it('never lets the reply to a wrong choice name the right one', () => {
    expect(givesAway('Noch steiler: denk an die vierte Potenz.', 'hoch 4', 'In welcher Potenz? hoch 1 hoch 2')).toBe(true);
    expect(givesAway('Das wäre nur linear. Der Effekt ist viel stärker.', 'hoch 4', 'In welcher Potenz? hoch 1 hoch 2')).toBe(false);
    expect(givesAway('Nur die 3 passt, also 1 von 6.', '1 zu 6', 'Zwei Würfel: Wie groß ist die Chance auf einen Pasch?')).toBe(true);
    expect(givesAway('Beim zweiten gibt es 6 Möglichkeiten – wie viele passen?', '1 zu 6', 'Zwei Würfel: Wie groß ist die Chance auf einen Pasch?')).toBe(false);
    expect(givesAway('Sterne sind nachts da, aber schwach.', 'Von der Sonne', 'Woher kommt das Licht am Tag?')).toBe(false);
    expect(givesAway('Fast – es kommt von der Sonne.', 'Von der Sonne', 'Woher kommt das Licht am Tag?')).toBe(true);
    const leaky = JSON.stringify({ say: ['In welcher Potenz wächst die Streuung?'], choices: [{ label: 'hoch 4', correct: true, reply: 'Richtig.' }, { label: 'hoch 2', reply: 'Noch steiler: vierte Potenz.' }], nudges: ['Viel steiler als quadratisch.', 'Mehr als 3.'] });
    const r = readBeat(leaky, at(0));
    expect('problems' in r && r.problems.join(' ')).toContain('hoch 2');
    const lenient = readBeat(leaky, at(0), { lenient: true });
    expect('beat' in lenient && lenient.beat.choices!.find((c) => !c.correct)!.reply).toBe('Viel steiler als quadratisch.');
  });

  it('never suggests a reply that is the answer', async () => {
    const dice = guideBeat(beat({ say: 'Zwei Würfel.\n\nWie groß ist die Chance auf einen Pasch?', choices: [{ label: '1 zu 6', correct: true, reply: 'Genau.' }, { label: '1 zu 36', reply: 'Das wäre ein ganz bestimmter Pasch.' }] }), { locale: 'de', solved: false });
    expect(chipGives('Nur die 3 passt, also 1 von 6.', dice)).toBe(true);
    expect(chipGives('Zeig es mir an einem Beispiel', dice)).toBe(false);
    expect(chipGives('Nur die 3 passt, also 1 von 6.', { ...dice, solved: true })).toBe(false);
    const open = guideBeat(beat({ ask: { keywords: [['stück', 'teil'], ['gleich']], sample: 'Gleich große Stücke.' }, nudges: ['x'] }), { locale: 'de', solved: false });
    expect(open.keywords).toEqual([['stück', 'teil'], ['gleich']]);
    expect(chipGives('Es sind gleich große Teile', open)).toBe(true);
    expect(chipGives('Was heißt das genau?', open)).toBe(false);
    // a question names a key term without answering; only all of them together give it away
    expect(chipGives('Was heißt gleich groß?', open)).toBe(false);
    expect(chipGives('Zeig mir ein Teil davon', open)).toBe(false);
    expect(chipGives('Sind es gleich große Teile?', open)).toBe(true);
    expect(parseGuideRequest({ job: 'reply', locale: 'de', message: 'x', beat: open, history: [] })).toMatchObject({ beat: { keywords: [['stück', 'teil'], ['gleich']] } });
    const ans = await runGuide(req({ job: 'reply', beat: dice, message: 'Hilf mir' }), async () => '{"say":["Wie viele Zahlen kann der zweite Würfel zeigen?"],"chips":["Nur die 3 passt, also 1 von 6.","Muss der erste Würfel etwas Bestimmtes zeigen?"]}');
    expect('reply' in ans && ans.reply?.chips).toEqual(['Muss der erste Würfel etwas Bestimmtes zeigen?']);
  });

  it('puts a network without places on a circle instead of sending it back', () => {
    const net = { widget: 'figure', params: { scene: 'nodes', layout: 'graph', nodes: [{ id: 's', label: 'Satellit' }, { id: 'r', label: 'Empfänger', x: 50, y: 90 }], edges: [{ from: 's', to: 'r' }] } };
    const d = readDrawing(net, 'de');
    expect(d?.params).toMatchObject({ nodes: [{ id: 's', x: 50, y: 12 }, { id: 'r', x: 50, y: 90 }] });
    expect(mendDrawing(DRAWINGS[0].draw)).toBe(DRAWINGS[0].draw);
    const r = readBeat(JSON.stringify({ say: ['Wo bist du?'], board: net, choices, nudges: ['a', 'b'] }), at(0));
    expect('beat' in r && r.beat.board?.params).toMatchObject({ layout: 'graph' });
  });

  it('looks at every picture again and drops one that does not fit', async () => {
    const asked: string[] = [];
    const model = (fits: (expr: string) => boolean) => async (m: { role: string; content: string }[]) => {
      if (m[0].content.includes('Tafelbild')) {
        asked.push(m[1].content);
        return fits(m[1].content) ? '{"fits":true}' : '{"fits":false,"why":"Das ist eine Mulde, keine Spitze."}';
      }
      return m.length > 2 ? plot('x**2') : plot('x**2');
    };
    const wrong = await runGuide(at(0), model(() => false));
    expect('beat' in wrong && wrong.beat.board).toBeUndefined();
    expect('beat' in wrong && wrong.beat.choices).toHaveLength(2);
    expect(asked[0]).toContain('x**2');
    const right = await runGuide(at(0), async (m) => (m[0].content.includes('Tafelbild') ? '{"fits":true}' : plot('-x**2')));
    expect('beat' in right && right.beat.board?.params).toMatchObject({ fns: [{ expr: '-x**2' }] });
    // the picture is repaired when the model can: the reason goes back to it
    let round = 0;
    const repaired = await runGuide(at(0), async (m) => {
      if (m[0].content.includes('Tafelbild')) return m[1].content.includes('-x**2') ? '{"fits":true}' : '{"fits":false,"why":"Das ist eine Mulde, keine Spitze."}';
      round++;
      if (round === 2) expect(m[m.length - 1].content).toContain('Mulde');
      return plot(round === 1 ? 'x**2' : '-x**2');
    });
    expect('beat' in repaired && repaired.beat.board?.params).toMatchObject({ fns: [{ expr: '-x**2' }] });
    // no answer in time, or no picture: nothing to look at
    expect(await boardMisfit(beat({ choices }), at(0), async () => '{"fits":false}')).toBeNull();
    expect(await boardMisfit({ ...beat({ choices }), board: { widget: 'figure', interactive: false, params: { scene: 'pie', slices: [{ value: 1, label: 'a' }] } } } as TalkStep, at(0), async () => 'kaputt')).toBeNull();
  });
});
