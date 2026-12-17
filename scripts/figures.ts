/**
 * Authoring tool for the pictures that go with tasks (widget "figure", see docs/content-format.md).
 *
 *   node scripts/figures.ts list <topic-folder>...      tasks that still stand there without a picture
 *     --explain                                        also plain explain screens without a picture
 *   node scripts/figures.ts apply <patch.yaml> [--dry]  write figures into the German and the English lesson
 *   node scripts/figures.ts stats                       how many tasks have a picture, per subject
 *
 * A patch maps concept ids to step ids to the figure's params:
 *
 *   geo.circles.area:
 *     pizza: { scene: shapes, items: [{ shape: circle, w: 30, labels: { dia: 30 cm } }, { shape: circle, w: 20, n: 2, labels: { dia: 20 cm } }] }
 *     s4: null          # takes the figure away again
 *
 * Every string may carry both languages as "Deutsch || English" (write \|| for a literal "||");
 * `{ de: {...}, en: {...} }` gives two separate figures. Numbers may come from the task's variant: "{{a}}".
 * A figure shows the situation, never the result – `apply` refuses figures the engine cannot draw and
 * reports the ones that print the answer.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, parse, visit } from 'yaml';
import { ConceptSchema, figureSpoiler, figureWidget, resolveProblem, type ProblemStep } from '../packages/engine/src/index.ts';
import { americanSpelling, englishStyle } from '../packages/engine/src/compile.ts';

type Lang = 0 | 1;
type Any = Record<string, any>;
const LOCALES = ['de', 'en'] as const;
const SEP = /\s*\|\|\s*/;
/** Keys whose values are code or settings – never split on "||". */
const CODE = new Set(['scene', 'expr', 'code', 'tex', 'id', 'from', 'to', 'tone', 'shape', 'layout', 'kind', 'dir', 'formula', 'who', 'lang']);

function loc<T>(v: T, lang: Lang, key = ''): T {
  if (CODE.has(key)) return v;
  if (typeof v === 'string') {
    const parts = v.replace(/\\\|\|/g, '\u0000').split(SEP).map((x) => x.replace(/\u0000/g, '||'));
    return (parts.length > 1 ? parts[Math.min(lang, parts.length - 1)] : parts[0]) as T;
  }
  if (Array.isArray(v)) return v.map((x) => loc(x, lang, key)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, loc(x, lang, k)])) as T;
  return v;
}

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const topicDirs = () => readdirSync('content/topics').filter((t) => existsSync(join('content/topics', t, 'concepts')));
const lessonFiles = (t: string) => readdirSync(join('content/topics', t, 'concepts')).filter((f) => f.endsWith('.yaml') && !/\.[a-z]{2}\.yaml$/.test(f)).map((f) => join('content/topics', t, 'concepts', f));

function conceptFiles(): Map<string, string> {
  const map = new Map<string, string>();
  for (const t of topicDirs()) {
    for (const path of lessonFiles(t)) {
      const m = /^id:\s*(\S+)/m.exec(readFileSync(path, 'utf8'));
      if (m) map.set(m[1], path);
    }
  }
  return map;
}

/** Tasks of these widgets are words and numbers only – they are the ones a figure helps. */
const TEXT_WIDGETS = new Set(['numeric', 'choice', 'teach', 'cloze', 'expression', 'estimate']);

// ------------------------------------------------------------------ list
function list(topics: string[], explain = false) {
  for (const t of topics) {
    const topic = parse(readFileSync(join('content/topics', t, 'topic.yaml'), 'utf8'));
    const byId = new Map<string, Any>();
    for (const path of lessonFiles(t)) {
      const c = parse(readFileSync(path, 'utf8'));
      byId.set(c.id, c);
    }
    console.log(`\n##### ${t} · ${topic.id} · ${topic.title} [${topic.area}/${topic.level}]`);
    for (const u of topic.units) {
      for (const cid of u.concepts) {
        const c = byId.get(cid);
        if (!c) continue;
        const open = (c.steps as Any[]).filter((s) => s.kind === 'problem' && !s.visual && TEXT_WIDGETS.has(s.widget));
        console.log(`# ${cid} «${c.title}» – ${open.length} of ${(c.steps as Any[]).filter((s) => s.kind === 'problem').length} tasks without a picture`);
        for (const s of open) {
          const p = s.params ?? {};
          let ans = '';
          if (s.widget === 'choice') ans = (p.options ?? []).map((o: Any) => `${o.correct ? '✔' : '·'}${clip(o.label, 34)}`).join(' ');
          else if (s.answer) ans = clip(JSON.stringify(s.answer), 70);
          else if (s.check) ans = clip(s.check.predicate, 70);
          else ans = clip(JSON.stringify(p), 110);
          const vars = s.variants ? ` vars=${clip(JSON.stringify(s.variants.defaults ?? s.variants.params), 80)}` : '';
          console.log(`  ${s.id} [${s.widget}${s.depth ? ` d${s.depth}` : ''}]${vars} ${s.body ? `(${clip(s.body, 110)}) ` : ''}${clip(s.prompt, 170)} ⇒ ${ans}`);
        }
        // --explain: plain explain screens (no picture, no interactive widget) as well
        if (explain) {
          for (const s of (c.steps as Any[]).filter((x) => x.kind === 'explain' && !x.visual && !x.widget)) {
            console.log(`  ${s.id} [explain${s.depth ? ` d${s.depth}` : ''}] ${s.title ? `«${clip(s.title, 60)}» ` : ''}${clip(s.body, 260)}`);
          }
        }
      }
    }
  }
}

// ------------------------------------------------------------------ stats
function stats() {
  const rows = new Map<string, { problems: number; pictured: number; figure: number; self: number }>();
  for (const t of topicDirs()) {
    const area = String(parse(readFileSync(join('content/topics', t, 'topic.yaml'), 'utf8')).area);
    const r = rows.get(area) ?? { problems: 0, pictured: 0, figure: 0, self: 0 };
    rows.set(area, r);
    for (const path of lessonFiles(t)) {
      for (const s of parse(readFileSync(path, 'utf8')).steps as Any[]) {
        if (s.kind !== 'problem') continue;
        r.problems++;
        if (s.visual?.widget === 'figure') r.figure++;
        if (s.visual) r.pictured++;
        else if (!TEXT_WIDGETS.has(s.widget)) r.self++;
      }
    }
  }
  const all = { problems: 0, pictured: 0, figure: 0, self: 0 };
  const line = (name: string, r: typeof all) => console.log(`${name.padEnd(12)} ${String(r.problems).padStart(5)} tasks · ${String(r.pictured).padStart(5)} with a picture (${String(r.figure).padStart(4)} figures) · ${String(r.self).padStart(4)} to touch or move · ${String(r.problems - r.pictured - r.self).padStart(5)} text only (${Math.round((100 * (r.problems - r.pictured - r.self)) / Math.max(1, r.problems))} %)`);
  for (const [area, r] of [...rows].sort()) {
    line(area, r);
    for (const k of Object.keys(all) as (keyof typeof all)[]) all[k] += r[k];
  }
  line('all', all);
}

// ------------------------------------------------------------------ apply
const STEP = /^  - kind: (explain|problem)\s*$/;

/** Puts (or removes, with `params: null`) the figure of one step. Returns the new text. */
function setFigure(text: string, stepId: string, params: Any | null, path: string, replaceOther: boolean): string {
  const lines = text.split('\n');
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (!STEP.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !STEP.test(lines[j]) && !/^\S/.test(lines[j])) j++;
    if (lines.slice(i, j).some((l) => l.replace(/\s+$/, '') === `    id: ${stepId}`)) {
      start = i;
      end = j;
      break;
    }
  }
  if (start < 0) throw new Error(`${path}: no step with id ${stepId}`);
  const block = lines.slice(start, end);
  // an earlier figure of this step goes first
  const vi = block.findIndex((l) => /^    visual:\s*$/.test(l) || /^    visual: \{/.test(l));
  if (vi >= 0) {
    let ve = vi + 1;
    while (ve < block.length && /^ {5,}\S/.test(block[ve])) ve++;
    const old = block.slice(vi, ve).join('\n');
    if (!/widget: figure\b/.test(old) && !replaceOther) throw new Error(`${path}: step ${stepId} already has a ${/widget: (\S+)/.exec(old)?.[1] ?? 'visual'} – pass --replace to swap it for a figure`);
    block.splice(vi, ve - vi);
  }
  if (params) {
    const idAt = block.findIndex((l) => l.replace(/\s+$/, '') === `    id: ${stepId}`);
    // one line of flow YAML; a string with line breaks (code) is written double-quoted with \n,
    // a block scalar would break the one-line `params:` the lesson file expects
    const doc = new Document(params);
    visit(doc, { Scalar(_k, node) { if (typeof node.value === 'string' && node.value.includes('\n')) node.type = 'QUOTE_DOUBLE'; } });
    const flow = doc.toString({ lineWidth: 0, doubleQuotedMinMultiLineLength: Infinity, collectionStyle: 'flow', defaultStringType: 'PLAIN', defaultKeyType: 'PLAIN' }).trimEnd();
    block.splice(idAt + 1, 0, '    visual:', '      widget: figure', `      params: ${flow}`);
  }
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join('\n');
}

/** What the engine says about the figure of one step in a finished lesson text. */
function verify(text: string, stepId: string, locale: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const doc = ConceptSchema.safeParse(parse(text));
  if (!doc.success) return { errors: [`lesson no longer valid: ${doc.error.issues[0]?.path.join('.')} ${doc.error.issues[0]?.message}`], warnings };
  const step = doc.data.steps.find((s, i) => (s.id ?? `s${i + 1}`) === stepId);
  if (!step?.visual) return { errors, warnings };
  const seeds = step.kind === 'problem' && step.variants ? [0, 7919, 15838, 23757] : [0];
  for (const seed of seeds) {
    let raw: unknown = step.visual.params;
    let rp: ReturnType<typeof resolveProblem> | null = null;
    if (step.kind === 'problem') {
      try {
        rp = resolveProblem({ ...step, id: stepId } as ProblemStep, seed, locale);
        raw = rp.visual?.params;
      } catch (e) {
        errors.push(`task does not resolve: ${(e as Error).message}`);
        break;
      }
    }
    const p = figureWidget.params.safeParse(raw);
    if (!p.success) {
      errors.push(`${p.error.issues[0]?.path.join('.')}: ${p.error.issues[0]?.message}${seed ? ` (variant seed ${seed})` : ''}`);
      break;
    }
    for (const i of figureWidget.lint?.(p.data, undefined, locale) ?? []) (i.level === 'error' ? errors : warnings).push(`${i.message}${seed ? ` (variant seed ${seed})` : ''}`);
    if (seed === 0 && locale === 'en') {
      const odd: string[] = [];
      englishStyle(step.visual.params, '', odd);
      if (odd.length) warnings.push(`English style: write €80 and 45% (not 80 € or 45 %) – ${odd.slice(0, 3).join(', ')}`);
      const us: string[] = [];
      americanSpelling(step.visual.params, '', us);
      if (us.length) warnings.push(`British spelling: colour, centre, neighbour, grey, labelled … – ${us.slice(0, 3).join(', ')}`);
    }
    if (seed === 0 && rp) {
      const hit = figureSpoiler(rp);
      if (hit) warnings.push(`the figure prints the answer (${hit})`);
    }
    if (errors.length) break;
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

// the spoiler rule is the engine's own (evals.ts), so the tool and `lumen check` agree

function apply(patchPath: string, dry: boolean, replaceOther: boolean) {
  const patch = parse(readFileSync(patchPath, 'utf8')) as Record<string, Record<string, Any | null>>;
  const files = conceptFiles();
  let written = 0;
  let removed = 0;
  let failed = 0;
  let warned = 0;
  for (const [cid, steps] of Object.entries(patch ?? {})) {
    const base = files.get(cid);
    if (!base) {
      console.log(`✖ ${cid}: unknown concept`);
      failed += Object.keys(steps ?? {}).length;
      continue;
    }
    const paths = [base, base.replace(/\.yaml$/, '.en.yaml')];
    const texts = paths.map((p) => (existsSync(p) ? readFileSync(p, 'utf8') : null));
    for (const [stepId, spec] of Object.entries(steps ?? {})) {
      const next: (string | null)[] = [];
      const problems: string[] = [];
      const notes: string[] = [];
      LOCALES.forEach((locale, lang) => {
        const text = texts[lang];
        if (text === null) {
          next.push(null);
          return;
        }
        try {
          const own = spec && typeof spec === 'object' && ('de' in spec || 'en' in spec) ? (spec[locale] ?? spec.de) : spec;
          const out = setFigure(text, String(stepId), own ? loc(own, lang as Lang) : null, paths[lang], replaceOther);
          const v = verify(out, String(stepId), locale);
          problems.push(...v.errors.map((e) => `${locale}: ${e}`));
          notes.push(...v.warnings.map((w) => `${locale}: ${w}`));
          next.push(out);
        } catch (e) {
          problems.push(`${locale}: ${(e as Error).message}`);
          next.push(null);
        }
      });
      if (problems.length) {
        failed++;
        console.log(`✖ ${cid} / ${stepId}\n    ${[...new Set(problems)].join('\n    ')}`);
        continue;
      }
      if (notes.length) {
        warned++;
        console.log(`! ${cid} / ${stepId}\n    ${[...new Set(notes)].join('\n    ')}`);
      }
      next.forEach((t, lang) => {
        if (t !== null) texts[lang] = t;
      });
      if (spec) written++;
      else removed++;
    }
    if (!dry) texts.forEach((t, lang) => t !== null && writeFileSync(paths[lang], t));
  }
  console.log(`${dry ? '(dry run) ' : ''}${written} figures written, ${removed} removed, ${warned} with warnings, ${failed} refused`);
  if (failed) process.exitCode = 1;
}

const [cmd, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const args = rest.filter((a) => !a.startsWith('--'));
if (cmd === 'list' && args.length) list(args, flags.has('--explain'));
else if (cmd === 'stats') stats();
else if (cmd === 'apply' && args.length === 1) apply(args[0], flags.has('--dry'), flags.has('--replace'));
else {
  console.log('node scripts/figures.ts list <topic-folder>... | apply <patch.yaml> [--dry] [--replace] | stats');
  process.exitCode = 1;
}
