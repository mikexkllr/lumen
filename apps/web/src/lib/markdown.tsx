/**
 * Safe Markdown subset for content: paragraphs, line breaks, lists, **bold**,
 * *italic*, `code`, $inline math$ and $$display math$$. Only KaTeX output is
 * injected as HTML; everything else goes through React (auto-escaped).
 */
import katex from 'katex';
import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react';

const katexHtml = (tex: string, display: boolean) => katex.renderToString(tex, { throwOnError: false, displayMode: display, output: 'htmlAndMathml', trust: false });

/** Below this share of its size a formula is no longer readable; then it scrolls instead. */
const MIN_SCALE = 0.6;

/** A formula on its own line. It shrinks until it fits, so nothing is cut off on a phone. */
export function DisplayMath({ tex, className }: { tex: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      if (el.scrollWidth <= el.clientWidth + 1 || !el.clientWidth) return;
      const full = parseFloat(getComputedStyle(el).fontSize);
      el.style.fontSize = `${Math.floor(full * Math.max(MIN_SCALE, (el.clientWidth - 2) / el.scrollWidth) * 10) / 10}px`;
    };
    fit();
    // the formula fonts only start to load once a formula is on the page, and they are wider than the fallback
    const fonts = document.fonts;
    fonts?.addEventListener?.('loadingdone', fit);
    const stop = () => fonts?.removeEventListener?.('loadingdone', fit);
    if (typeof ResizeObserver === 'undefined') return stop;
    let width = el.clientWidth;
    const seen = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    seen.observe(el);
    return () => {
      stop();
      seen.disconnect();
    };
  }, [tex]);
  return <div ref={ref} className={`math-display ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: katexHtml(tex, true) }} />;
}

/** Always inside a line: a formula set as a block within a paragraph crashes Chrome (149) together with `text-wrap: pretty`. */
const math = (tex: string, key: string): ReactNode => <span key={key} className="math" dangerouslySetInnerHTML={{ __html: katexHtml(tex, false) }} />;

export function inline(text: string, keyBase = 'i'): ReactNode[] {
  const parts = text.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$|\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    const key = `${keyBase}-${i}`;
    if (p.startsWith('$$') && p.endsWith('$$') && p.length > 4) return math(`\\displaystyle ${p.slice(2, -2)}`, key);
    if (p.startsWith('$') && p.endsWith('$') && p.length > 2) return math(p.slice(1, -1), key);
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={key}>{inline(p.slice(2, -2), key)}</strong>;
    if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={key}>{inline(p.slice(1, -1), key)}</em>;
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={key}>{p.slice(1, -1)}</code>;
    return <Fragment key={key}>{raised(p, key)}</Fragment>;
  });
}

/** Splits R_C, T_warm, R_DS(on), 10^6 and 2^(n−1) into the text on the line and what sits below or above it. */
export function scripts(s: string): { text: string; at: 'line' | 'low' | 'up' }[] {
  const out: { text: string; at: 'line' | 'low' | 'up' }[] = [];
  const re = /(?<![\w\p{L}])(\p{L})_(?:\{([^{}]+)\}|(\p{L}+(?:\(\p{L}+\))?|\d+))(?![\w\p{L}])|(?<=[\p{L}\d)])\^(?:\(((?:[^()\n]|\([^()\n]*\)){1,24})\)|([−-]?\d+|\p{L})(?![\p{L}\d]))/gu;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const low = m[2] ?? m[3], up = m[4] ?? m[5];
    const before = s.slice(last, m.index) + (low !== undefined ? m[1] : '');
    if (before) out.push({ text: before, at: 'line' });
    out.push(low !== undefined ? { text: low, at: 'low' } : { text: up.replace('-', '−'), at: 'up' });
    last = re.lastIndex;
  }
  if (last < s.length || !out.length) out.push({ text: s.slice(last), at: 'line' });
  return out;
}

/** The same in running text, set as it would be in print. */
function raised(s: string, key: string): ReactNode[] {
  return scripts(s).flatMap((p, i): ReactNode[] => (p.at === 'low' ? [<sub key={`${key}-s${i}`}>{p.text}</sub>] : p.at === 'up' ? [<sup key={`${key}-s${i}`}>{p.text}</sup>] : fractions(p.text, `${key}-${i}`)));
}

/**
 * A plain fraction in running text (»3/4 der Pizza«) is set like the ones written as $\\frac{3}{4}$.
 * Digit groups belong to their number (1/206 265). Left alone: parts of longer numbers and paths (0.1/24, 2024/25/26), words (km/h) and »50/50«.
 */
function fractions(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(^|[^\w/.,])(\d{1,3}(?:[ \u00a0\u202f]\d{3})*)\/(\d{1,3}(?:[ \u00a0\u202f]\d{3}(?!\d))*)(?![\w/]|[.,]\d)/g;
  const group = (n: string) => n.replace(/\s/g, '\\,');
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m[2] === m[3] && m[2] !== '1') continue;
    const start = m.index + m[1].length;
    if (start > last) out.push(typo(s.slice(last, start)));
    out.push(math(`\\tfrac{${group(m[2])}}{${group(m[3])}}`, `${key}-f${start}`));
    last = re.lastIndex;
  }
  if (last < s.length) out.push(typo(s.slice(last)));
  return out;
}

/** Keep numbers and their units together (no line break in »40 %«). */
const typo = (s: string) => s.replace(/(\d) (%|€|°|km\/h|km|cm|mm|m²|m³|cm²|cm³|m|kg|g|MB|GB|kB|kWh|Wh|W|V|A|Ω|h|s|ms|Min\.|Jahre|Uhr)(?=$|[\s.,;:!?)–])/g, '$1\u00a0$2');

export function Markdown({ text, className }: { text: string; className?: string }) {
  // a displayed formula is a block of its own, even when it was written in the middle of a sentence
  const blocks = text.trim().replace(/\s*(\$\$[^$]+\$\$)\s*/g, '\n\n$1\n\n').trim().split(/\n\s*\n/);
  return (
    <div className={`md ${className ?? ''}`}>
      {blocks.map((b, bi) => {
        const formula = /^\$\$([^$]+)\$\$$/.exec(b.trim());
        if (formula) return <DisplayMath key={bi} tex={formula[1]} />;
        const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length && lines.every((l) => /^[-*] /.test(l))) {
          return (
            <ul key={bi}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.slice(2), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l, `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/** Plain text for aria labels. */
export function plain(text: string): string {
  return text.replace(/\$([^$]+)\$/g, '$1').replace(/[*`]/g, '').replace(/\\frac\{\s*([^}]*)\}\{\s*([^}]*)\}/g, '$1/$2');
}
