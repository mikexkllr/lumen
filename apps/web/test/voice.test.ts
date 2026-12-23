import { describe, expect, it } from 'vitest';
import { beats, deviceVoice, speakable, spokenLabel } from '../src/lib/voice.ts';

describe('speakable', () => {
  it('drops markup and reads formulas out', () => {
    expect(speakable('Das macht der **Stellenwert**. Die _7_ in `4 728`.', 'de')).toBe('Das macht der Stellenwert. Die 7 in 4 728.');
    expect(speakable('Rechne $\\frac{3}{4} \\cdot 8 = 6$ aus.', 'de')).toBe('Rechne 3 durch 4 mal 8 gleich 6 aus.');
    expect(speakable('Work out $\\frac{3}{4} \\cdot 8 = 6$.', 'en')).toBe('Work out 3 over 4 times 8 equals 6.');
    expect(speakable('$x^2 + 3 \\le 12$ und $\\sqrt{16}$', 'de')).toBe('x hoch 2 plus 3 kleiner oder gleich 12 und Wurzel aus 16');
    expect(speakable('$90^\\circ$, $2^{10}$, $\\pi r^2$', 'en')).toBe('90 degrees, 2 to the power of 10, Pi r squared');
  });

  it('reads advanced formulas instead of skipping their commands', () => {
    expect(speakable('$\\sin x + \\int f$', 'de')).toBe('Sinus x plus Integral f');
    expect(speakable('$\\forall x\\, \\exists y\\; x < y$', 'de')).toBe('für alle x es gibt ein y x kleiner als y');
    expect(speakable('$\\aleph_0 \\cdot \\aleph_0 = \\aleph_0$', 'en')).toBe('aleph 0 times aleph 0 equals aleph 0');
    expect(speakable('$\\binom{5}{2}$, $\\dot{x} = v$, $K^\\top$, $\\mathfrak{c}$', 'de')).toBe('5 über 2, x Punkt gleich v, K transponiert, c');
    expect(speakable('$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$', 'en')).toBe('1, 2, 3, 4');
    expect(speakable('$e^\\lambda$ und $p_\\theta$', 'de')).toBe('e hoch Lambda und p Theta');
  });

  it('gives screen readers words for labels with formulas and leaves the others alone', () => {
    expect(spokenLabel('$n \\mapsto 2n$', 'de')).toBe('n wird zu 2n');
    expect(spokenLabel('x = 3 **und** y', 'de')).toBe('x = 3 und y');
  });

  it('reads signs and numbers the way a person would', () => {
    expect(speakable('3 · 4 = 12 und 10 − 4 ≈ 6', 'de')).toBe('3 mal 4 gleich 12 und 10 minus 4 ungefähr 6');
    expect(speakable('In 4 728 steht die 7 bei den Hundertern.', 'de')).toBe('In 4728 steht die 7 bei den Hundertern.');
    expect(speakable('Bei -5 °C – also kalt – friert es.', 'de')).toBe('Bei minus 5 Grad Celsius – also kalt – friert es.');
    expect(speakable('👆 Tipp drauf und probier’s aus', 'de')).toBe('Tipp drauf und probier’s aus');
  });

  it('flattens lists and links and stops at a sentence when the text is long', () => {
    expect(speakable('# Titel\n- eins\n- zwei\n\n[Mehr](https://example.org) dazu.', 'de')).toBe('Titel eins zwei Mehr dazu.');
    const long = Array.from({ length: 40 }, (_, i) => `Satz Nummer ${i} ist hier.`).join(' ');
    const out = speakable(long, 'de', 200);
    expect(out.length).toBeLessThanOrEqual(200);
    expect(out.endsWith('.')).toBe(true);
  });
});

describe('beats', () => {
  it('cuts a text into a sentence or two at a time', () => {
    const text = 'Auf jedem Preisschild zählt, wo eine Ziffer steht. Zieh die drei Regler hin und her. Der Einer-Regler bewegt die Linie kaum, der Hunderter-Regler lässt sie springen. Das macht der **Stellenwert**.';
    const b = beats(text);
    expect(b.join(' ')).toBe(text);
    expect(b.length).toBeGreaterThan(1);
    expect(b.every((x) => /[.!?]$/.test(x))).toBe(true);
  });

  it('keeps abbreviations, ordinals and formulas whole', () => {
    expect(beats('Das gilt z. B. für die 3. Stelle. Fertig.')).toEqual(['Das gilt z. B. für die 3. Stelle. Fertig.']);
    const b = beats('Es gilt $a. B = 2$ immer. Ein zweiter, deutlich längerer Satz folgt hier und füllt die Zeile bis zum Rand auf. Und noch ein dritter Satz kommt dazu.');
    expect(b[0]).toContain('$a. B = 2$');
    expect(b.join(' ')).toContain('Und noch ein dritter Satz kommt dazu.');
  });

  it('keeps lists as one beat and never makes more beats than asked', () => {
    expect(beats('Merke:\n\n- eins. Zwei.\n- drei')).toEqual(['Merke:', '- eins. Zwei.\n- drei']);
    const many = Array.from({ length: 30 }, (_, i) => `Das hier ist der ziemlich lange Satz mit der Nummer ${i}, der allein schon eine Zeile füllt.`).join(' ');
    expect(beats(many, 4)).toHaveLength(4);
  });
});

describe('deviceVoice', () => {
  const v = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;
  it('matches regional voices by language without inserting English words into other languages', () => {
    const voices = [v('Anna', 'en-US'), v('Jun', 'ja-JP'), v('Luísa', 'pt_BR')];
    expect(deviceVoice('ja', voices)?.voice.name).toBe('Jun');
    expect(deviceVoice('pt', voices)?.voice.name).toBe('Luísa');
    expect(deviceVoice('it', voices)).toBeNull();
    expect(speakable('100 − 30 = 70 €', 'it')).toBe('100 − 30 = 70 €');
  });

  it('prefers a natural voice of the language and says whether it is good enough to talk unasked', () => {
    const voices = [v('Albert', 'en-US'), v('Anna', 'de-DE'), v('Anna (Enhanced)', 'de-DE'), v('Samantha', 'en-US'), v('Google Deutsch', 'de-DE')];
    expect(deviceVoice('de', voices)).toMatchObject({ voice: { name: 'Anna (Enhanced)' }, good: true });
    expect(deviceVoice('en', voices)).toMatchObject({ voice: { name: 'Samantha' }, good: false });
    expect(deviceVoice('de', [v('Samantha', 'en-US')])).toBeNull();
  });
});
