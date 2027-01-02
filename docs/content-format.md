# Content-Format v0.1

Alle Inhalte liegen als YAML unter `content/`. Jede Datei hat ein Feld `type`. Editoren mit YAML-Language-Server validieren gegen `content/lumen.schema.json` (`lumen schema` erzeugt die Datei neu).

```
content/
  skills.yaml                      type: skills     – Skill-Graph mit Voraussetzungen
  placement.yaml                   type: placement  – Einstufungstest
  paths/<pfad>.yaml                type: path       – Lernpfad = geordnete Topics
  topics/<topic>/topic.yaml        type: topic      – Units mit Concept-IDs
  topics/<topic>/concepts/*.yaml   type: concept    – Steps
```

## Concept

```yaml
id: alg.linear.balance-01        # Kleinbuchstaben, Ziffern, . _ -
type: concept
title: Gleichungen als Waage
summary: Ein Satz für Karten und Suche.
locale: de                       # Übersetzungen: gleiche id, andere locale, Datei name.<locale>.yaml
license: CC-BY-SA-4.0            # Pflicht
authors: ["@maria"]              # Pflicht
skills: [alg.balance]
estimated_minutes: 7
steps: [...]
srs:
  cards_from: ["steps[2]", "rechnen"]   # Index (0-basiert) oder Step-id
```

## Steps

**Erklär-Screen** – maximal ~40 Wörter, eine Idee:

Topics haben zusätzlich `icon` (Motiv für das generierte Cover: fraction, balance, puzzle, percent, negative, ratio, terms, function, geometry, dice, chart, robot, ai …) und `color` (#rrggbb).

```yaml
- kind: explain
  body: |
    Der **Nenner** sagt, in wie viele gleiche Teile das Ganze geteilt ist.
    Inline-Mathe mit $\frac{3}{4}$.
  visual: { widget: fraction, params: { parts: 4, shaded: [0, 1, 2] } }   # Anzeige; mit interactive: true zum Ausprobieren
```

**Einleitung** (`intro: true`): Jede Lektion beginnt mit einem Willkommens-Screen. Er zeigt Kurs, Lektion, Dauer und Zahl der Aufgaben, darunter ein kurzer Text (≤ 40 Wörter: warum das Thema spannend ist und was man ausprobieren soll) und eine **interaktive** Visualisierung. Wer damit spielt, bekommt Klang, Funken und Lob; danach geht es mit »Los geht’s« in die Aufgaben. Einleitungen stehen nur ganz am Anfang (`intro.position`) und bekommen keinen Kurz-Check.

```yaml
- kind: explain
  intro: true
  title: Teile vom Ganzen            # 2–5 Wörter, macht neugierig
  body: Ein Bruch beschreibt einen **Teil vom Ganzen**. Tippe auf die Stücke des Sechsecks und färbe sie.
  visual: { widget: fraction, interactive: true, params: { parts: 6, shape: hexagon, shaded: [0], showShare: true } }
  watch:
    - when: "shadedCount == 3"
      say: "Drei gefärbt und drei frei. Genau die Hälfte!"
    - when: "shadedCount < 3"
      say: "Noch sind mehr Felder frei als gefärbt. Färbe eines dazu."
    - when: "shadedCount > 3"
      say: "Mehr als die Hälfte ist gefärbt. Tippe ein farbiges Feld erneut an."
```

Bei interaktiven Erklärungen zeigt Lux nach jeder Änderung den ersten passenden `watch`-Hinweis. Die Bedingungen verwenden `state`, `params` und die berechneten Werte des Widgets. Beim Bruch zeigt `showShare` zusätzlich den Anteil als Prozentzahl und Balken. Schätzungen im normalen Lernmodus werden mit dem Richtwert verglichen und bleiben unbewertet.

Als Visualisierung taugt jedes Widget mit festen Werten (Bruchformen, Waage, Labor-Szenen, Regler, Zahlenstrahl …). Wo keines passt, deckt man mit `flip` Karten auf (siehe Tabelle).

**Aufdecken** (aktives Erinnern): erst überlegen, dann antippen.

```yaml
- kind: explain
  body: Wie weit kommst du mit 8 Bits?
  reveal: { body: "Bis 255 – das sind 256 Werte." }
```

**Aufgabe**:

```yaml
- kind: problem
  id: rechnen                      # stabil halten – Fortschritt und Wiederholung hängen daran
  widget: numeric
  prompt: "Löse: $x + {{a}} = {{a + b}}$"
  body: optionaler Kontext über der Aufgabe
  visual: { widget: balance, params: {...} }      # optional, nur Anzeige
  answer: { value: "{{b}}" }        # widget-spezifisch, ODER:
  check: { predicate: "state.left.x == 1 && state.balanced" }
  feedback:                         # gezieltes Feedback bei Fehlvorstellungen (erste passende Regel)
    - when: "numval(state.input) == a + (a + b)"
      misconception: inverse-op
      text: Du hast addiert. Nimm auf beiden Seiten {{a}} weg.
  hints: [Erster Hinweis, Zweiter Hinweis]       # der Player zeigt höchstens 2 Stufen
  explanation: Wird nach dem Lösen bzw. nach dem 2. Fehlversuch gezeigt.
  difficulty: 2                     # 1–3 = XP
  depth: 2                          # Tiefenstufe 1–3 (Kern · Tiefer · Experte), siehe unten
  unique: true                      # Eindeutigkeit erzwingen (Choice und Logikgitter immer)
  solution: { state: {...} }        # optional: Musterzustand für den Referenzlöser
  variants:
    params: { a: "int[2,9]", b: "int[1,9]" }     # int[a,b] · nonzero[a,b] · choice[x,y,…] · step[a,b,s]
    derive: { c: "a + b" }
    constraints: ["a != b"]
    defaults: { a: 5, b: 7 }        # Lektion; Wiederholungen ziehen neue Werte
```

## Spiele und Lektionen mit Lux (`mode`)

Ein Concept ist normalerweise eine Lektion aus Erklärungen und Aufgaben. Mit dem Feld `mode` wird es etwas anderes. Beide Arten bleiben **eine** Lektion (sie werden nicht geschnitten), stehen wie jede andere in einer Unit und zählen für den Kurs. Wer an ihnen vorbeigegangen ist, wird nicht zurückgeholt, und sie halten keinen Folgekurs verschlossen.

### `mode: game` – ein Spiel

```yaml
id: math.vectors.race
type: concept
mode: game
steps:
  - kind: explain                # Startbildschirm: Titel, die Regel in ein, zwei Sätzen
    title: Vektor-Rennen
    body: Deine Rakete behält ihr Tempo. Du änderst es pro Zug nur um **ein Kästchen**.
  - kind: problem                # ab hier nur noch Runden, mindestens drei
    widget: racer
    prompt: Flieg geradeaus ins Ziel.
    params: { map: ["..........", "S........F", ".........."], maxMoves: 8 }
    hints: [Gib ein paar Züge lang Schub nach rechts.]
    explanation: "Jeder Schub kommt zum Tempo dazu: Vektoren addieren sich."
```

Gespielt wird mit drei Herzen. Jede verlorene Runde kostet eins. Ohne Herzen geht es mit neuen weiter oder von vorn los – niemand wird ausgesperrt. Am Ende gibt es ein bis drei Sterne (`starsFor`). Alle Spiele stehen gesammelt unter `#/games`. Unter **Kurse → Fach** führen **Spiele** und **Mit Lux** zu den passenden Lektionen des Fachs.

Eine gute Runde **ist** der Stoff: Im Vektor-Rennen addiert man Vektoren, ohne das Wort zu brauchen. Runde 1 lehrt die Bedienung, die letzte ist das Finale, und jede `explanation` verrät eine Einsicht.

Spiel-Widgets haben eine Funktion `outcome` (»won«, »lost« oder noch offen). Die App wertet sie von selbst aus. Auch andere interaktive Aufgaben wie `pixels`, `network` oder `venn` eignen sich als Spielrunden. Bei ihnen schickt man die Lösung mit »Prüfen« ab. Spiel-Widgets dürfen auch als Aufgabe in gewöhnlichen Lektionen stehen.

### `mode: lux` – Lux führt durch die Lektion

Eine geführte Lektion besteht nur aus `talk`-Steps, den **Beats**. In jedem sagt Lux etwas, zeigt etwas an der Tafel, und die Lernenden tun **eine** Sache:

```yaml
- kind: talk
  id: rest
  goal: Den Rest entdecken            # was der Beat erreichen soll – für das Sprachmodell, nicht für den Bildschirm
  say: |
    Teile 31 durch jede Primzahl auf unserer Liste.

    Welcher Rest bleibt immer übrig?  # eine Leerzeile beginnt eine neue Sprechblase (höchstens drei)
  board: { widget: slider, interactive: true, params: { … } }   # die Tafel: jedes Widget
  watch:                              # Bemerkungen, während man an der Tafel (oder in der Aufgabe) spielt
    - { when: "m > 2", say: "Siehst du, wie steil sie wird?" }
  choices:                            # genau eins von dreien: choices · task · ask (oder nichts, dann »Weiter«)
    - { label: Immer Rest 1, correct: true, reply: 30 geht überall auf. Nur die 1 stört. }
    - { label: Immer Rest 0, reply: "Probier 31 : 2 – was bleibt übrig?" }
  nudges: [30 ist durch 2, 3 und 5 teilbar.]   # Tipps, wenn jemand hängt (höchstens drei)
  done: Was Lux nach der Lösung sagt.
```

- `choices`: zwei bis vier Antworten, jede mit einer Erwiderung. Ohne `correct` ist es eine Vermutung oder Meinung – nichts ist falsch.
- `task`: eine Aufgabe wie ein `problem`-Step, nur ohne `kind`, `id`, `visual` und `variants`.
- `ask: { keywords: [[Synonyme], …], min, sample, placeholder }`: in eigenen Worten antworten. Die Kernideen werden an den Wörtern erkannt; mit Sprachmodell beurteilt es zusätzlich den Wortlaut.

**Mit und ohne Sprachmodell.** Der geschriebene Beat trägt die Lektion allein: offline, ohne Einwilligung und für alle unter 16. Mit Modell kann man Lux jederzeit unterbrechen, frei fragen und sich Dinge zeichnen lassen. Was das Modell zeichnet, prüft die Engine, bevor es jemand sieht (siehe [Lux-Studio](#lux-studio-lektionen-zu-jedem-thema)).

Beats sind Aufgaben wie alle anderen: Evals lösen sie, sie geben XP, und falsche kommen im Fehler-Rückblick wieder.

### Tiefenstufen

Jedes Concept beginnt so einfach wie möglich und wird Schritt für Schritt schwerer. Das Feld `depth` (auch an Erklär-Screens) teilt es in drei Stufen:

| `depth` | Stufe | Inhalt |
|---|---|---|
| 1 (Standard) | Kern | die Idee in wenigen Minuten: Schätzfrage, Erklärung, einfache Aufgaben, kurze Wiederholung |
| 2 | Tiefer | warum es gilt, kniffligere Aufgaben, Anwendungen |
| 3 | Experte | Grenzfälle, Beweise, Bezüge auf Hochschulniveau, »Erklär’s Lux« |

Die Stufen dürfen nur steigen (`depth.order`), und ein Concept beginnt mit Stufe 1 (`depth.start`). Die ersten Aufgaben der Kern-Stufe sollen leichte Erfolge sein – was Vorwissen oder längeres Rechnen braucht, gehört weiter nach hinten oder in Stufe 2.

### Aus einem Concept werden kurze Lektionen

Autor:innen schreiben ein Concept mit drei Stufen – Lernende bekommen daraus mehrere **kurze Lektionen** mit höchstens sechs Steps. Den Zuschnitt macht die Engine beim Bauen der Bundles (`packages/engine/src/lessons.ts`), in den YAML-Dateien ändert sich nichts:

- Jede Stufe wird für sich geschnitten, nie über Stufen hinweg. Eine Stufe mit bis zu sechs Steps ist eine Lektion, längere werden gleichmäßig geteilt (mindestens drei Steps pro Teil).
- Ein Schnitt fällt bevorzugt **vor** einen Erklär-Screen (dort beginnt eine neue Idee) und möglichst nie direkt **dahinter** (die Erklärung verlöre ihre Übungsaufgabe). Wer die Teile steuern will, ordnet die Steps entsprechend an.
- Die **Kern-Lektionen** stehen im Lernpfad. »Tiefer« und »Experte« sind **Bonus-Lektionen**: Sie hängen unter der letzten Kern-Lektion ihres Concepts, werden nach deren Abschluss angeboten und zählen nicht für den Kursabschluss. Wer im Profil eine größere »Lerntiefe« wählt, bekommt sie fest in den Weg gelegt.
- Lektionen heißen `<concept>~c1`, `~c2` (Kern), `~d1` (Tiefer) und `~x1` (Experte). Passt ein Concept in eine einzige Lektion, behält sie die ID des Concepts.
- Step-IDs bleiben `concept/step`. Fortschritt, Fehler-Rückblick und Wiederholung hängen an ihnen, nicht am Zuschnitt – ein Concept darf also später anders geschnitten werden. Abschlüsse aus der Zeit vor den kurzen Lektionen (sie nennen das ganze Concept) zählen für dessen Kern-Lektionen.
- `estimated_minutes` gilt für das ganze Concept und wird anteilig auf die Lektionen verteilt. Die Einleitung (`intro: true`) öffnet die erste Kern-Lektion; alle weiteren Lektionen begrüßt Lux kurz.

Die Autor:innen-Vorschau zeigt das Concept am Stück und daneben, in welche Lektionen es geschnitten wird.

### Prüfung der ausgelieferten Lektionen

Nach `npm run build:content` prüft `npm run check:learning` alle Sprachpakete. Es gleicht Lektionen mit dem Katalog ab, prüft die Lösungen und Übungsvarianten, testet den Kontext für Lux und rendert jede Aufgabe vor und nach dem Lösen. Für Layout und Bedienung im Browser gibt es zusätzlich die Playwright-Tests.

### Kurz-Check auf Erklär-Screens

Ein reiner Text-Screen endet nicht mit »Weiter«, sondern mit einem Ein-Tipp-Check: Ein Kernbegriff des Textes wird ausgeblendet, zur Wahl stehen der richtige Begriff und zwei bereits eingeführte Begriffe aus der laufenden oder abgeschlossenen Lektionen desselben Kurses. Fehlen passende Begriffe, entfällt der Check. Richtig getippt geht es von selbst weiter; es gibt weder Punkte noch Abzug, und überspringen ist erlaubt.

Dafür muss niemand etwas schreiben – außer **einen Kernbegriff pro Erklär-Screen fett zu setzen**. Als Ziel taugt ein Wort oder eine kurze Wendung (bis vier Wörter). Formeln, Zahlen und bloße Betonungen wie **alle** oder **nicht** überspringt die Engine. Screens mit `reveal` oder interaktivem `visual` bekommen keinen Check; sie sind schon aktiv. `node scripts/audit-lessons.ts` zeigt unter `passive`, welche Screens weder das eine noch das andere haben.

Auf Erklär-Screens bietet Lux vier Wege an: **einfacher**, **Beispiel**, **tiefer** und **Quiz mich**. Dazu kommt Vorlesen. Die Texte dafür muss niemand schreiben.

`{{ausdruck}}` funktioniert in allen Strings von params, answer, prompt, hints, feedback und explanation. Besteht ein String nur aus einer Vorlage, bleibt der Wert eine Zahl bzw. ein Boolean.

### Ausdruckssprache (Prädikate, derive, Vorlagen)

Sicher ausgewertet, ohne `eval`. Unterstützt werden `+ - * / % **`, Vergleiche, `&& || !`, `?:`, Arrays und Objekte, `.length`, `.includes()`, `.indexOf()`, `.join()`, `.slice()`. `==` vergleicht strukturell und toleriert Rundungsfehler bei Zahlen.

Funktionen: `abs min max round floor ceil sqrt exp ln log10 log2 pow sign gcd lcm mod bin hex chr ord len sum count keys values sorted int num str isInt approx numval mean median`. `bin(5)` → "101", `chr(0)` → "A", `ord("C")` → 2.

`numval("3/4")` liest Eingaben wie `3/4`, `0,75` oder `1 1/2`.

Im Scope stehen: `state`, `params`, alle Varianten-Variablen und widget-spezifische Hilfen (siehe unten).

## Aufgabentypen

| widget | params (Auswahl) | answer / Ziel | Scope-Hilfen |
|---|---|---|---|
| `choice` | `options: [{label, correct, feedback}]`, `multiple`, `layout: list\|grid` | aus `correct` | – |
| `numeric` | `unit`, `placeholder`, `keypad` | `value` (Zahl, `"3/4"`, Ausdruck), `tolerance`, `form: any\|fraction\|simplified\|integer\|decimal` | – |
| `expression` | `variables` | `equivalentTo`, `form: any\|expanded\|factored` | – |
| `order` | `items` (in **richtiger** Reihenfolge), `direction`, `startLabel`, `endLabel` | optional `anyOf` | – |
| `tiles` | `tiles`, `slots` | `sequence` \| `anyOf` \| `evaluatesTo` \| `equivalentTo` | – |
| `graph` | `x`, `y`, `grid`, `points`, `lines`, `segments`, `functions` | `points: {A: {x, y}}` oder Prädikat | `slope('A','B')`, `dist('A','B')` |
| `slider` | `expr` (z. B. `m*x + b`), `sliders`, `target`, `markers` (mit `group: a\|b` für zwei Farben), `showCoordinates`, `showFormula` (ohne Angabe nur bei kurzen Formeln) | `values` oder `matchTarget` | Reglerwerte direkt (`m`, `b`) |
| `balance` | `left/right: {x, units}`, `allow`, `oneSided`, `reveal` | x allein und im Gleichgewicht | `balanced` |
| `fraction` | `parts`, `shape: bar\|circle\|square\|triangle\|hexagon` (alle Teile flächengleich; `square` als Raster bis 100 Teile, z. B. 10 × 10 für Prozent), `shaded`, `partOptions`, `reference` | `fraction: "3/4"`, `equivalent`, `parts` | `shadedCount`, `value` |
| `numberline` | `min`, `max`, `ticks`, `labels`, `markers` | `value`, `tolerance` | – |
| `logic-grid` | `categories`, `ordered`, `clues: [{text, rule \| rules}]` | eindeutige Lösung des Rätsels | – |
| `robot` | `grid` (`.` `#` `S` `G` `*`), `dir`, `blocks`, `repeatCounts`, `maxBlocks`, `goal: reach\|collect`, `program` (vorbelegt, fürs Debuggen) | Ziel erreicht bzw. alle Kristalle, höchstens `maxBlocks` Blöcke | `blocks`, `crashed`, `success` |
| `chart` | `labels`, `values`, `editable`, `min`, `max`, `step`, `show: [mean, median]` | `values` oder Prädikat | `values`, `avg`, `med` (+ `mean()`, `median()`) |
| `distribution` | `mode: chance\|tokens`, `context`, `items: [{label, weight \| logit}]`, `temperature`, `sample` | Prädikat | `prob('x')`, `freq('x')`, `count('x')` (Label oder Index ab 0 – der Index bleibt in Übersetzungen gleich), `draws`, `temperature`, `top`, `topIndex` |
| `buckets` | `buckets: [{label}]`, `items: [{label, bucket}]` (bucket = id oder Label) | alle Karten in der richtigen Gruppe | `placed`, `correct` |
| `match` | `pairs: [{left, right}]`, `leftTitle`, `rightTitle` | alle Paare richtig verbunden | `links`, `correct` |
| `pixels` | `rows`/`cols` oder `cells` (`.` `#` Ziffern), `locked`, `numbers: {start}`, `labels`, `mirror`, `shades`, `counter` | `pattern` oder Prädikat | `on`, `onLabels`, `cell(r,c)`, `row(r)`, `col(c)`, `symmetric('v'\|'h')`, `pattern` |
| `bits` | `bits`, `initial`, `placeValues`, `showValue`, `locked`, `labels` | `value` | `value`, `ones`, `bitstr` |
| `gates` | `inputs: [{id, value, fixed}]`, `gates: [{id, type, in, options}]` (`type: '?'` = wählbar; Rückkopplung erlaubt – zwei gekreuzte NOR sind ein Flipflop, das sich seinen Zustand merkt), `outputs: [{id, from}]`, `goal` | `goal` oder Prädikat | Ausgänge per id, `table('Q')` (Wahrheitstabelle), `inputs`, `types` |
| `venn` | `sets` (2–3), `outside`, `counts: {A: 3, AB: 1}`, `universe` | `regions: [A, AB, O]` | `shaded`, `has('AB')` |
| `network` | `nodes: [{id, x, y}]` (0–100), `edges: [{a, b, w}]`, `mode: path\|color\|select`, `start`, `end`, `colors`, `unit` | kürzester Weg · konfliktfreie Färbung · minimaler Spannbaum – oder Prädikat | `cost`, `complete`, `conflicts`, `selectedWeight`, `isTree`, `shortest`, `mst`, `color(id)` |
| `estimate` | `min`, `max`, `step`, `scale: linear\|log`, `unit` | `value` mit `tolerance` (absolut) oder `within` (Prozent, Standard 20) | `value` |
| `swipe` | `cards: [{text, right, why}]` (2–8), `left`, `right` (Seitennamen) | jede Karte auf der richtigen Seite | `correct`, `picks` |
| `cloze` | `text` mit `[[Lücke]]`, `distractors` | jedes Wort in seiner Lücke | `correct` |
| `teach` | `keywords: [[Synonym, …], …]` (Kernideen), `min`, `sample` (Musterantwort), `placeholder` | genug Kernideen in der eigenen Erklärung; danach antwortet Lux auf den Wortlaut | `hits`, `words` |
| `flip` (nur Visual) | `cards: [{icon, front, back}]` (2–6; Emoji, Titel ≤ 40, Rückseite ≤ 120 Zeichen), `layout: grid\|flow\|cycle` (flow und cycle öffnen der Reihe nach, cycle führt zurück zum Anfang) | – (zeigt, prüft nicht) | – |
| `sim` | `scene`, `controls: {id: {value, min, max, step, fixed}}`, `show`, `target`, `expr`, `interval`, `points` | `{name: Zahl \| [von, bis]}` für Regler und Ergebnisse – oder Prädikat | alle Regler und Ergebnisse per id, `touched` |

**Spiel-Widgets.** Sie enden von selbst; der Referenzlöser beweist, dass jedes Rätsel lösbar ist, auch in der erlaubten Zugzahl.

| widget | Spiel | params |
|---|---|---|
| `rewrite` | eine Zeichenfolge nach Regeln umformen (Beweise, Grammatiken, DNA, Algebra) | `start`, `target`, `rules: [{name?, from, to, both?}]`, `maxMoves`, `maxLength` – Symbole durch Leerzeichen getrennt; `?x` steht für ein Symbol, `*x` für beliebig viele, `^` und `$` für Anfang und Ende |
| `hunt` | Suchen mit Rückmeldung: höher/tiefer, Schatz mit Abstand, blind ins Tal | `mode: number\|grid\|valley`, `tries`, `min`, `max`, `cols`, `rows`, `treasure`, `metric: direct\|steps`, `expr`, `tolerance` |
| `codebreak` | Code knacken | `symbols` oder `colors`, `secret: [Index]`, `tries`, `clues`, `distinct` |
| `racer` | nur über Beschleunigung ins Ziel steuern; mit `gravity` eine Landung | `map` (`.` frei, `#` Wand, `S` Start, `F` Ziel, `*` Stern), `maxMoves`, `gravity`, `landing`, `velocity` |
| `outbreak` | eine Ausbreitung im Netz stoppen | `nodes: [{id, x, y}]`, `edges`, `source`, `perTurn`, `before`, `save`, `theme: virus\|fire\|malware\|rumour\|blackout` |
| `reaction` | Reaktionsgleichung ausgleichen | `left`, `right`, `max`, `names` |
| `bonds` | Atome verbinden, bis alle Bindungen stimmen | `atoms: [{el, x, y, bonds?}]`, `links`, `maxOrder`, `style: atoms\|islands` |
| `curve` | eine Kurve durch alle Sterne legen | `expr`, `params: [{id, min, max, step, initial}]`, `x`, `y`, `stars`, `rocks`, `tolerance` |
| `stream` | Karten vom Förderband rechtzeitig zuordnen | `lanes` (2–3), `cards: [{text, lane, why?}]`, `misses`, `seconds` |
| `memory` | Paare aufdecken | `pairs: [{a, b}]`, `open` |
| `merge` | gleiche Steine verschmelzen, wie 2048 mit eigener Kette | `size`, `chain`, `target` (Index), `seed`, `maxMoves` |
| `jugs` | umfüllen, bis die Menge stimmt | `jugs`, `goal`, `start`, `tap`, `maxMoves`, `unit` |
| `river` | alle heil über den Fluss bringen | `driver`, `cargo: [{id, label, icon}]`, `seats`, `never: [{pair, why}]`, `maxMoves` |
| `laser` | Spiegel stellen, bis der Strahl trifft | `map` (`>` Laser, `T` Ziel, `#` Wand, `/` `\` feste Spiegel, `?` Platz für einen eigenen, `+` Strahlteiler), `mirrors` |
| `qubit` | einen Quantenzustand aus Gattern bauen | `qubits`, `gates`, `target: ["H 0", "CX 0 1"]`, `start`, `maxGates`, `onlyChances` |
| `duel` | wiederholtes Gefangenendilemma | `opponent`, `rounds`, `payoff`, `goal`, `moves`, `name` |
| `wires` | Kabel und Dioden drehen, bis der Stromkreis geschlossen ist | `map` mit 1–5 Zeilen und 2–5 Spalten, z. B. `["─┐.", ".┘←"]` (`.` leer, `─│└┌┐┘` Kabel, `→↓←↑` Dioden in Durchlassrichtung). `source` und `lamp` sind die Anschlusszeilen links und rechts, jeweils ab 1 (Standard 1). Im Beispiel ist `lamp: 2` nötig. |
| `boundary` | Eine Trennlinie so einstellen, dass Dreiecke auf oder über ihr liegen und Kreise darunter | `triangles` und `circles` mit je 1–10 verschiedenen Punkten `[x, y]` (x von 1 bis 9, y von 1 bis 7). `start: [links, rechts]` gibt die Höhen von 0 bis 8 vor (Standard `[1, 1]`). `flat: true` koppelt die Höhen. `errors` erlaubt 0–4 Fehler (Standard 0). |

Für Hinweise mit `watch` liefert `wires` die Anzahl verbundener Teile (`connected`), eine sperrende Diode (`blocked`) und den Zustand der Lampe (`lit`). Bei `boundary` gibt es `left`, `right`, `hits` und `errors`. Das Lux-Studio kann beide Spiele als `task` erzeugen. Die Engine prüft vor der Anzeige, ob sich die Runde lösen lässt und ob sie noch einen Spielzug erfordert.

Ein Beispiel je Spiel steht in `packages/engine/src/widgets/gameSamples.ts`, zum Ausprobieren unter `#/preview/games`. Auch `nim`, `hanoi`, `robot` und `swap` eignen sich als Runden.

`estimate`, `swipe`, `cloze`, `teach` und `sim` geben selbst gezielte Rückmeldung (`autoHints`); `hints` sind dort freiwillig.

**Labor-Szenen** (`sim`): Regler → Ergebnisse. Mit `*` markierte Regler sind fest und lassen sich mit `controls: {g: {fixed: false}}` freischalten.

| `scene` | Regler | Ergebnisse |
|---|---|---|
| `fxHedge` | `spot` (Eurocent je Dollar), `hedged` (Anteil in Prozent) | `market`, `cost` (Euro für 1000 Dollar ohne und mit Absicherung zu 85 Cent) |
| `projectile` | `angle`, `speed`, `g`* | `range`, `height`, `time` |
| `pendulum` | `length`, `mass`, `g`* | `period`, `frequency` |
| `wave` | `amplitude`, `wavelength`, `frequency` | `speed`, `period` |
| `circuit` | `voltage`, `resistance` | `current`, `power` |
| `gas` | `temperature`, `volume`, `amount`* | `pressure` |
| `lever` | `m1`, `d1`, `m2`, `d2` | `left`, `right`, `tilt` |
| `tangent` (`expr`) | `x`, `h` | `secant`, `slope`, `y` |
| `riemann` (`expr`, `interval`) | `n` | `sum`, `exact`, `error` |
| `unitcircle` | `angle` | `cos`, `sin` |
| `neuron` (`points`) | `w1`, `w2`, `b` | `correct`, `total`, `errors` |
| `descent` | `rate`, `steps` | `x`, `loss` |
| `normal` (`interval`) | `mean`, `sd` | `share` |
| `decay` | `halflife`, `time` | `left`, `halvings` |
| `growth` | `rate`, `years`, `start`* | `value`, `linear`, `factor` |
| `lens` | `object`, `focal` | `image`, `magnification` |
| `orbit` | `radius`, `speed` | `circular`, `escape`, `ecc`, `kind`, `period` (h) |
| `arrhenius` | `temperature` (°C), `ea`, `catalyst`* | `factor` (gegenüber 25 °C), `eaeff` |
| `spring` | `mass`, `stiffness`, `amplitude`* | `period`, `frequency`, `energy` |
| `population` | `rate`, `capacity`, `gens`, `start`* | `size`, `unlimited`, `share` |
| `epidemic` (SIR) | `r0`, `vaccinated`, `recovery`* | `peak`, `total`, `herd`, `reff` |
| `hardy` | `p` | `q`, `AA`, `Aa`, `aa` |
| `enzyme` | `substrate`, `km`, `inhibitor`*, `vmax`* | `rate`, `kmeff` |
| `predator` | `birth`, `hunt` | `preymax`, `predmax`, `preymean`, `predmean` |
| `rc` | `resistance` (kΩ), `capacitance` (µF), `time` (ms), `voltage`* | `tau`, `charge`, `uc`, `taus` |
| `divider` | `voltage`, `r1`, `r2`, `load`* | `out`, `current`, `ratio` |
| `lowpass` | `resistance` (kΩ), `capacitance` (nF), `frequency` (Hz) | `cutoff`, `gain`, `db` |
| `resonance` | `inductance` (mH), `capacitance` (µF) | `f0`, `period` |
| `transformer` | `n1`, `n2`, `u1`*, `i2`* | `u2`, `i1`, `ratio` |
| `sampling` | `signal`, `rate` | `nyquist`, `seen`, `aliased` |

```yaml
- kind: problem
  widget: sim
  prompt: Stell das Pendel so ein, dass eine Schwingung 2 Sekunden dauert.
  params: { scene: pendulum }
  answer: { period: [1.95, 2.05] }
```

Eine neue Szene besteht aus zwei Teilen: Regler, Ergebnisse und `compute` in `packages/engine/src/widgets/sim.ts` und die Zeichnung in `apps/web/src/widgets/Sim.tsx`.

Logikgitter-Regeln: `is: [a, b]`, `not: [a, b]`, `either: [a, b, c]`, `less: [a, b]`, `adjacent: [a, b]`, `offset: [a, b, n]`. Die drei letzten brauchen eine geordnete Kategorie (`ordered`). Der Löser beweist die Eindeutigkeit und meldet überflüssige Hinweise.

## Bilder zu Aufgaben (`figure`)

Eine Aufgabe, die nur aus Text besteht, verschenkt den halben Bildschirm. Das Widget `figure` zeichnet die **Situation** der Aufgabe: zwei Pizzen, einen Stromkreis, einen Würfelwurf, eine Tabelle. Es ist reine Anzeige (nichts zum Antippen) und steht als `visual` an Aufgaben und Erklär-Screens – im Player zwischen Einleitungstext und Frage.

```yaml
- kind: problem
  id: pizza
  widget: choice
  prompt: Was ist mehr Pizza – eine mit 30 cm Durchmesser oder zwei mit je 20 cm?
  visual:
    widget: figure
    params: { scene: shapes, items: [{ shape: circle, w: 30, labels: { dia: 30 cm } }, { shape: circle, w: 20, n: 2, labels: { dia: 20 cm } }] }
```

Regeln für gute Bilder:

- **Die Situation zeigen, nie das Ergebnis.** Gesuchtes heißt `?`. `lumen check` warnt mit `visual.spoiler`, wenn das Bild die Lösung druckt.
- **Nur was die Aufgabe nennt.** Zahlen und Namen im Bild stimmen mit dem Text überein; nichts dazuerfinden.
- **Wenig Text**: Beschriftungen sind Wörter und Zahlen, keine Sätze. Die Längen prüft der Lint (`visual.labels`, `visual.dense`).
- **Varianten**: Zahlen kommen aus der Aufgabe – `"{{a}}"` ergibt die Zahl, `"{{a}} cm"` den Text. Rechnen geht auch: `"{{360 - w}}"`.
- **Kein Bild ist besser als ein nichtssagendes.** Reine Wissens- und Definitionsfragen bleiben ohne.
- Farben: `tone` ist `accent` (Kursfarbe), `a`–`e` (feste Reihenfolge: `a` Kursfarbe, `b` bernstein, `c` türkis, `d` pink, `e` himmelblau – Wasser, Glas, Kälte), `ok` (grün), `bad` (rot), `warn` (gelb) oder `muted` (grau). Ohne Angabe wechseln die Töne von selbst.
- Die Textbeschreibung für Screenreader und für Lux entsteht aus den Parametern (`describe()`); ein eigenes `alt` ist nicht nötig.

| `scene` | zeigt | Parameter |
|---|---|---|
| `tape` | Streifenmodell: Teile und Ganzes, Vergleich, Verhältnis | `rows: [{ label?, parts: [{ size, text?, tone?, n? }], total?, braces?: [{ from, to, label }] }]`, `stretch?`, `caption?` – Breite der Teile nach `size`; `n` wiederholt einen Teil (`n: "{{b}}"` für b gleiche Teile); `braces` klammern einen Teil der Teile (gezählt wie gezeichnet, ab 0); `stretch: true` macht alle Reihen gleich breit. Text, der nicht in seinen Teil passt, steht darüber. |
| `dots` | Dinge zum Zählen | Gruppen `groups: [{ n, icon?, label?, tone? }]` **oder** Feld `rows, cols, marked?` (die ersten `marked` gefärbt), `icon?`, `shape: dot\|square`, `caption?` |
| `pie` | Anteile | `slices: [{ value, label?, tone? }]`, `ring?`, `center?` (Text in der Ringmitte) |
| `shapes` | Formen und Körper mit Maßen | `items: [{ shape, w, h?, n?, tone?, caption?, sides?, cut?, labels: { w, h, d, r, dia, hyp, a, b, angle, angle2, angle3, diag, center } }]`, `scale: true\|fit`, `caption?` (eine Zeile unter allen Formen). Formen: circle, square, rect, triangle, rtriangle, parallelogram, trapezoid, polygon (regelmäßig, `sides` 3–12), lshape (`cut: [b, h]` schneidet oben rechts ab; `a` = obere, `b` = rechte Kante), cube, cuboid, cylinder, sphere, cone, pyramid. Dreieck: `legs: [links, rechts]` zeichnet es aus den drei Seiten maßstäblich (auch stumpfwinklig, die Höhe liegt dann außerhalb), `apex` (0 … 1) setzt die Spitze frei über die Grundseite. Winkel: `angle` unten links, `angle2` unten rechts (rtriangle: oben), `angle3` oben; `diag` = Diagonale (Rechteck, Quadrat) bzw. Raumdiagonale (Würfel, Quader); `ext` = Außenwinkel des Dreiecks rechts unten. Vieleck: `corners: ["100°", "110°", …]` beschriftet jede Ecke, links unten beginnend im Uhrzeigersinn (für unregelmäßige Vielecke, auf ein regelmäßiges gezeichnet). `scale: true` (Standard) zeichnet alle im selben Maßstab. |
| `table` | Wertetabelle, Vierfeldertafel | `head?`, `rows: [[…]]`, `rowHead?`, `marked: [[zeile, spalte]]`, `markedRows`, `markedCols`, `struck: [[zeile, spalte]]` (durchgestrichen – das Sieb des Eratosthenes), `caption?` – bis 10 Spalten und 10 Zeilen; ab 7 Spalten nur kurze Einträge (höchstens 3 Zeichen, z. B. eine Bit-Tafel) |
| `cells` | Array, Stapel, Bits, Speicher | `items`, `index?` (true oder Startzahl), `marked`, `dim`, `pointers: [{ at, label }]`, `layout: row\|stack`, `caption?` |
| `nodes` | Ablauf, Baum, Kreislauf, Graph | `layout: flow\|tree\|cycle\|graph`, `nodes: [{ id, label, sub?, icon?, tone?, x?, y? }]`, `edges: [{ from, to, label?, dashed?, tone?, directed? }]`, `directed?`, `caption?`. Ein `directed` an der Kante gilt nur für sie: ein Ursache-Pfeil neben einer bloßen Verbindung. Passt eine Beschriftung nicht zwischen zwei nahe Knoten, steht sie darunter. `flow` und `cycle` verbinden ohne `edges` der Reihe nach; `graph` braucht `x`/`y` (0–100). `tree` stellt jeden Knoten mittig über seine Kinder (Faktorbäume kreuzen sich nicht); zwei Pfeile in beide Richtungen zwischen denselben Knoten laufen nebeneinander. |
| `clock` | Uhrzeit ablesen, Zeitspanne zwischen zwei Uhren | `clocks: [{ h (0–23), m?, label?, digital?, tone? }]` (1–3 Uhren; `digital` schreibt 19:45 darunter), `sep?` (Text auf dem Pfeil zwischen den Uhren: »?«, »+ 1 h 25 min«; bei drei Uhren höchstens 3 Zeichen), `caption?` |
| `column` | Schriftliches Rechnen: Addition, Subtraktion, binäre Addition | `op: +\|−`, `rows: [Zahl oder Ziffernfolge]` (2–4, rechtsbündig; `?` für eine gesuchte Ziffer), `result?`, `carry?` (rechtsbündig wie die Ziffern: `"11 "` setzt eine 1 über Hunderter und Zehner), `places?` (Spaltenköpfe: H, Z, E oder 8, 4, 2, 1), `marked: [Spalte]` (von rechts gezählt, 0 = Einer), `dropped` (vordere Ziffern des Ergebnisses durchgestrichen – Überlauf), `caption?` |
| `cell` | Zelle wie im Lehrbuch: Tier-, Pflanzen-, Bakterienzelle | `kind: animal\|plant\|bacterium`, `labels: { teil: Text }` (Beschriftung mit Linie zum Teil; `?` fragt nach dem Namen), `marked?` (ein Teil gestrichelt eingekreist), `caption?`. Teile – Tier: membrane, cytoplasm, nucleus, mitochondrion, ribosome, er, golgi; Pflanze: wall, membrane, cytoplasm, nucleus, vacuole, chloroplast, mitochondrion, ribosome, er; Bakterium: wall, membrane, cytoplasm, dna, plasmid, ribosome, flagellum. Höchstens 8 Beschriftungen zu je 14 Zeichen |
| `pendulum` | Pendel: Schwingung, Energieumwandlung | `angle?` (größter Ausschlag in Grad, 5–70), `at: left\|middle\|right` (wo die Kugel hängt), `ghosts?` (blasse Kugeln an den anderen Stellen), `length?`, `height?` (Höhenunterschied als Maßpfeil), `labels: { left?, middle?, right? }` (Wörter an den drei Stellen: Lageenergie, Bewegungsenergie), `icon?`, `caption?` |
| `orbit` | Kreisbewegung, Umlaufbahn | `center: { icon?, label? }`, `body: { icon?, label? }`, `angle?` (Stelle auf dem Kreis, Grad gegen den Uhrzeigersinn von rechts), `velocity?` (Pfeil entlang der Bahn), `force?` (Pfeil zur Mitte), `radius?`, `clockwise?`, `caption?` |
| `lens` | Linse: Gegenstand, Bild, Hauptstrahlen | `kind: converging\|diverging`, `f` (Brennweite), `object` (Gegenstandsweite g, gleiche Einheit), `image?` (Bild zeichnen; reell = umgekehrt, scheinbar = gestrichelt), `rays?`, `labels: { f?, object?, image?, g?, b? }` (höchstens 12 Zeichen; `g`/`b` als Maßlinien), `caption?`. Lage und Größe des Bildes rechnet die Szene selbst aus (Linsengleichung) – bei Aufgaben, die nach dem Bild fragen, `image: false`. |
| `ray` | Reflexion, Brechung, Totalreflexion | `kind: reflect\|refract`, `angle` (Einfallswinkel zum Lot), `out?` (Brechungswinkel) oder `n: [n₁, n₂]` (dann nach Snellius, über dem Grenzwinkel Totalreflexion), `media?: [oben, unten]`, `labels: { in?, out?, reflected? }`, `reflected?` (schwacher reflektierter Strahl), `caption?`. Der optisch dichtere Stoff wird eingefärbt. |
| `motion` | Stöße, Rückstoß, Impuls vorher/nachher | `rows: [{ label?, bodies: [{ label?, icon?, tone?, v?, vLabel? }], joined?, spring?, wall?: left\|right }]` (1–3 Zeilen, 1–3 Körper). `v` mit Vorzeichen (+ nach rechts); die Pfeillängen folgen den Beträgen über alle Zeilen. |
| `dice` | Würfel | `values: [1–6]`, `caption?` |
| `coins` | Münzen | `faces: [K, Z, …]`, `caption?` |
| `urn` | Urne mit Kugeln (immer gleich gemischt) | `balls: [{ n, tone, label? }]`, `caption?` |
| `cards` | Spielkarten | `cards: [A♠, K♥, 10♦, ?]` (`?` = verdeckt), `caption?` |
| `scale` | Zahlenstrahl, Skala mit Marken und Bereichen (pH, Temperatur, Zeit), Sprünge, Doppelskala | `min, max, step?`, `marks: [{ at, label?, tone?, dot? }]` (`dot: open\|closed` = Intervallende als Punkt auf der Linie), `ranges: [{ from, to, label?, tone? }]`, `jumps: [{ from, to, label?, tone?, side? }]` (Bögen: +5, −3, Zählen in Schritten; `side: below` hängt einen zweiten Rhythmus unter die Zahlen), `numbers: auto\|none\|ends\|pow10`, `denominator?` (Striche als Brüche: 8 = Achtel), `minor?` (kurze Zwischenstriche ohne Zahl: 10 = Millimeter am Lineal, 4 = Viertelstunden), `second?: { factor, offset?, unit? }` (zweite Zahlenreihe: % über €; Wert · factor + offset, also °C über K mit factor 1, offset 273), `vertical?` (senkrecht: Thermometer, Tiefe), `unit?`, `ends?: [unten/links, oben/rechts]` (Wörter wie kalt … heiß; die Zahlen an den Enden zeichnet die Skala selbst), `caption?` |
| `forces` | Kräfte an einem Körper | `body?`, `shape: box\|ball`, `arrows: [{ dir: up\|down\|left\|right\|Grad, label, size?, tone? }]`, `ground?`, `incline?` (Grad) |
| `circuit` | Stromkreis | `source?` (z. B. `9 V`), `ac?` (Wechselspannung: Kreis mit ~ statt Batterie), `parts: [{ kind, label? } \| { parallel: [2–3 Teile] }]`. Bauteile: resistor, lamp, switch, open-switch, led, capacitor, ammeter, voltmeter, motor, coil, fuse, diode, diode-reverse (höchstens 4 in Reihe) |
| `gates` | Logikschaltung aus Gattern | `inputs: [{ id, label, value?: 0\|1 }]` (1–4), `gates: [{ id, kind: and\|or\|not\|nand\|nor\|xor\|xnor, in: [ids], label?, tone? }]` (1–6; `not` hat einen Eingang, die anderen zwei oder drei), `outputs: [{ from, label }]` (1–3), `names?` (false: ohne Gatternamen, wenn die Aufgabe danach fragt), `ask: [ids]` (dieser Wert und alles dahinter bleibt verborgen), `caption?`. Haben alle Eingänge einen Wert, rechnet die Szene jede Leitung selbst aus. Ein Gatter, das ein späteres als Eingang nennt, ergibt eine Rückkopplung (Flipflop). |
| `opamp` | Operationsverstärker-Schaltung | `kind: inverting\|noninverting\|follower\|comparator\|differential`, `labels: { r1?, r2?, r3?, r4?, uin?, uin2?, uout? }` (nur die Teile, die die Schaltung hat), `caption?` |
| `transistor` | Transistor: Symbol, Schalter, CMOS-Inverter | `kind: npn\|pnp\|nmos\|pmos\|switch\|cmos`, `labels: { b?, c?, e? }` bzw. `{ g?, d?, s? }`, bei `switch` `{ rb?, load?, vcc?, vin? }`, bei `cmos` `{ vin?, vout?, vcc? }`, `on?` (nur `switch`: Lampe leuchtet, beide Ströme eingezeichnet), `input?: 0\|1` (nur `cmos`: welche Hälfte leitet), `caption?` |
| `atom` | Schalenmodell | `symbol`, `shells: [2, 8, 1]`, `nucleus?`, `charge?`, `caption?` |
| `molecule` | Kugel-Stab-Modell | `formula` (H2, O2, N2, Cl2, HCl, HF, CO, NaCl, H2O, H2S, CO2, SO2, O3, NH3, CH4, H2O2, C2H6, C2H4, C2H2, CH3OH, C2H5OH) **oder** eigene `atoms: [{ el, x, y }]` + `bonds: [[i, j, ordnung]]`, `caption?` |
| `beaker` | Gefäße mit Füllstand und Teilchen | `vessels: [{ level (0–1), label?, tone?, particles: [{ n, tone }], layers?: [{ level, tone?, label? }], caption? }]` – `layers` von unten nach oben, jede bis zu ihrem `level` (Saft unter Wasser, Öl auf Wasser) |
| `plot` | Koordinatensystem | `x: [min, max]`, `y: [min, max]`, `xLabel?`, `yLabel?`, `fns: [{ expr, label?, tone?, dashed? }]`, `points: [{ x, y, label? }]`, `lines: [{ from, to, label?, arrow?, dashed? }]`, `areas: [{ expr, from, to }]`, `circles: [{ x, y, r, label?, tone?, dashed? }]` (Ring um die nächsten Nachbarn, einen Haufen), `grid?`, `numbers?` (false: Achsen mit Pfeilspitzen, ohne Zahlen – für einen Trend), `axes?` (false: freie Skizze mit gleichem Maßstab in x und y – ein Tisch von oben), `yBreak?` (Zickzack: die y-Achse beginnt nicht bei 0), `caption?`. Ausdrücke wie in Prädikaten: `x**2`, `sqrt(x)`, `sin(x)`, `pi`. Höchstens 4 Kurven, 12 Linien, 3 Flächen; ohne Achsen ist ein Punkt ohne `label` nur ein Punkt. |
| `code` | Programmtext | `code`, `marked: [Zeilen ab 1]`, `lang?`, `caption?` – höchstens 14 Zeilen zu 44 Zeichen |
| `icons` | Dinge als Symbole, Vergleich, Rechnung in Bildern | `items: [{ icon, n?, label?, sub?, dim? }]`, `sep?` (`+`, `=`, `→`, `vs`, `:`) – `n: 0` zeigt einen leeren Platz |
| `bars` | Größen im Vergleich | `items: [{ label, value, text?, tone? }]` oder gestapelt `items: [{ label, parts: [{ value, label?, tone? }] }]` (2–4 Teile, Legende darunter: Zinsen und Tilgung), `max?`, `start?` (abgeschnittene Achse – das irreführende Diagramm; eine Achsenzeile zeigt den Beginn), `values?` (false: nur Längen, keine Zahlen), `unit?`, `caption?` – negative Werte wachsen links von einer Nulllinie (Jahr mit −5 %) |
| `formula` | eine Formel groß gesetzt | `tex`, `note?` |
| `net` | neuronales Netz | `layers: [3, 4, 2]`, `labels?`, `marked: [[schicht, neuron]]` |
| `chat` | Dialog mit einer KI | `messages: [{ who: user\|ai\|system\|tool, text, name? }]` |
| `venn` | Mengendiagramm mit 2–3 Kreisen | `sets: [{ label, tone? }]`, `regions: [{ in: [0, 1], label?, marked? }]` (`in: []` = außerhalb), `universe?` (Rahmen), `caption?` |
| `fractions` | Bruchbilder nebeneinander: Vergleich, Addition, gleichwertige Brüche | `items: [{ parts, shaded, shape: circle\|bar, label?, tone? }]` (bis 5), `sep?`, `caption?` – nur Streifen stehen untereinander, gleich breit |
| `area` | Flächenmodell: Produkt zerlegt (13 · 7 = 10 · 7 + 3 · 7), Bruch von Bruch, Fläche mit Ausschnitt | `cols: [{ size, label? }]`, `rows: [{ size, label? }]`, `cells?: [[…]]`, `marked: [[zeile, spalte]]`, `markedRows`, `markedCols` (überlagert: ⅔ von ¾), `cut: [[zeile, spalte]]`, `total?: { cols?, rows? }` (Klammer über alle Spalten bzw. neben allen Zeilen: 20 über 18 | 2), `caption?` |
| `blocks` | Zehnerblöcke: Hunderterplatten, Zehnerstangen, Einerwürfel; Bündeln | `groups: [{ hundreds?, tens?, ones?, label?, tone? }]` (bis 3), `sep?`, `caption?` |
| `angles` | Winkel an einem Punkt: Neben-, Scheitel-, gestreckter, rechter Winkel | `rays: [Grad]` (0 = rechts, 90 = oben), `arcs: [{ from, to, label?, tone?, right? }]` (gegen den Uhrzeigersinn von Strahl `from` zu `to`), `names?` (`null` lässt einen Strahl unbenannt), `vertex?`, `caption?` |
| `lever` | Hebel, Wippe, Brechstange | `length`, `pivot`, `loads: [{ at, label?, icon?, size?, tone? }]`, `forces: [{ at, dir: down\|up, label? }]`, `arms: [{ at, label }]` (Maßlinien vom Drehpunkt), `pivotLabel?` (Scharnier, Achse), `tilt?` (Grad), `caption?` |

Alle Szenen mit Beispielen zeigt die Autor:innen-Vorschau unter `#/preview/figures`; `#/preview/figures/<topic-id>` zeigt jedes Bild eines Kurses neben seiner Aufgabe. Eine neue Szene besteht aus drei Teilen: Schema, Beschreibung und Lint in `packages/engine/src/widgets/figure.ts`, ein Beispiel in `figure-samples.ts` (die Tests laufen über alle Beispiele) und die Zeichnung in `apps/web/src/widgets/Figure.tsx` (HTML), `FigureSvg.tsx`, `FigureMath.tsx`, `FigurePhysics.tsx`, `FigureBio.tsx` oder `FigureElectronics.tsx` (SVG).

### Bilder in vielen Lektionen ergänzen

`scripts/figures.ts` trägt Bilder aus einer Patch-Datei in die deutsche und die englische Lektion ein. Texte stehen wie überall als `Deutsch || English`:

```yaml
geo.circles.area:                 # Concept
  pizza: { scene: shapes, items: [{ shape: circle, w: 30, labels: { dia: 30 cm } }, { shape: circle, w: 20, n: 2, labels: { dia: 20 cm } }] }
  ma-d2: { scene: shapes, items: [{ shape: circle, w: 10, labels: { r: 5 cm }, caption: "außen || outer" }, { shape: circle, w: 6, labels: { r: 3 cm }, caption: "innen || inner" }] }
  alt-s3: null                    # nimmt ein Bild wieder weg
```

```bash
node scripts/figures.ts list brueche kreise      # Aufgaben ohne Bild, mit Step-ID, Lösung und Variablen
node scripts/figures.ts apply bilder.yaml --dry  # prüfen, ohne zu schreiben
node scripts/figures.ts apply bilder.yaml        # schreiben (ein Bild, das die Engine nicht zeichnen kann, wird abgelehnt)
node scripts/figures.ts stats                    # wie viele Aufgaben je Fach ein Bild haben
```

## Lux-Studio: Lektionen zu jedem Thema

Im Tab »Lux« nennt man ein Thema und ein Niveau, und Lux baut eine Lektion dazu – Beat für Beat, während sie läuft. Dieselben `talk`-Steps wie oben, nur vom Sprachmodell geschrieben. Das Protokoll steht in `packages/engine/src/guide.ts`, der Server reicht es unter `POST /v1/guide` durch, und ein eigener API-Schlüssel spricht es direkt vom Gerät aus.

| `job` | Antwort |
|---|---|
| `plan` | Titel und fünf bis sieben Ziele, vom Alltagsbild bis in die Tiefe – oder eine freundliche Absage |
| `beat` | der nächste `talk`-Step; `log` sagt dem Modell, was gleich saß und was nicht, `easier: true` verlangt einen einfacheren Anlauf |
| `reply` | Antwort auf eine freie Nachricht, auf Wunsch mit Zeichnung, dazu Vorschläge zum Antippen |

**Nichts kommt ungeprüft auf den Bildschirm.** Das Modell wählt Zeichnungen und Aufgaben aus einem festen Menü. Die Engine prüft die Parameter, rechnet die Lösung einer Zahlenaufgabe selbst aus (das Modell liefert nur den Rechenausdruck), löst jede Aufgabe mit dem Referenzlöser und lässt die Evals darüberlaufen. Fällt ein Beat durch, bekommt das Modell einen Versuch, ihn zu reparieren; danach wird er ohne die kaputte Zeichnung gezeigt oder übersprungen. Ein Leak-Schutz verwirft Antworten, die die Lösung der laufenden Aufgabe verraten.

## Zwischenspiele (nichts zu schreiben)

Nach einer Lektion bietet die App ein Spiel von etwa einer Minute an, sobald genug Stoff für vier Karten oder drei Paare da ist. Die Engine mischt es aus dem, was in diesem Kurs schon gelernt ist (`packages/engine/src/interlude.ts`), halb aus der neuen Lektion, halb aus früheren:

| Spiel | Woraus |
|---|---|
| Blitzrunde | `swipe`-Karten, Lücken aus `cloze`, fett gesetzte Begriffe aus Erklärungen, kurze `choice`-Aufgaben |
| Sortier-Strudel | eine `buckets`- oder `stream`-Aufgabe ab vier Karten |
| Paare finden | eine `match`- oder `memory`-Aufgabe ab drei Paaren |

Übernommen wird nur, was ohne die Lektion verständlich ist: keine `variants`, kein `visual`, kein `body`, kurze Texte. Wer gute Swipe-, Sortier- und Zuordnungsaufgaben mit `why` schreibt, bekommt das Zwischenspiel geschenkt.

## Evals

`lumen check` lässt für jede Aufgabe und jede gezogene Variante laufen:

- **Schema** und **Referenzen**: Units, Topics, Skills, `cards_from`; keine Zyklen im Skill- und Topic-Graph
- **Lizenz** `CC-BY-SA-4.0` und Autor:innen
- **nicht trivial**: Der Startzustand ist nicht schon richtig.
- **lösbar**: Der Referenzlöser (Musterzustand, Widget-Löser oder Breitensuche über die Aktionen) findet einen Zustand, den die Prüfung als richtig erkennt.
- **eindeutig**, wo gefordert
- **Fuzzing**: Zufällige Aktionsfolgen erzeugen keine unmöglichen Zustände; Prüfung und `describe()` werfen nie Fehler.
- **Feedback-Regeln** sind auswertbar und treffen nicht auf die richtige Lösung zu.
- **Layout-Lint**: Überlappungen, zu dichte Raster, zu viele Objekte
- **Spiele**: ein Startbildschirm, dann mindestens drei Runden, jede lösbar
- **Lux-Lektionen**: mindestens vier Beats, höchstens eine Aufgabe je Beat; jede `watch`-Bedingung ist auswertbar und gilt nicht schon am Anfang
- **Ganzer Kurs** (`course.*`): Jeder Kurs auf einem Lernpfad hat mindestens ein Minigame (`mode: game`), mindestens eine Lektion mit Lux (`mode: lux`), mindestens 20 Aufgaben, und mindestens 30 % davon sind zum Anfassen (alles außer `choice`, `numeric` und `expression`).
- **Tiefenstufen**: `depth` steigt nur, die Lektion beginnt mit Stufe 1.
- **Text**: ≤ 40 Wörter pro Screen, Lesbarkeitsindex ≥ 40 (Amstad), Hinweise vorhanden
- **Alt-Texte**: Bilder brauchen `alt`; Visuals bekommen ihre Beschreibung aus `describe()`.
- **Bilder** (`figure`): gültige Parameter für jede gezogene Variante, lesbare Beschriftungen (`visual.labels`, `visual.dense`) und kein Bild, das die Lösung druckt (`visual.spoiler`)
- **Übersetzungen** (`i18n.parity`, nur bei `--locale` ≠ `de`): siehe unten.

## Viele Lektionen auf einmal erweitern

`scripts/extend-lessons.ts` hängt Steps aus einer kompakten, zweisprachigen Patch-Datei an bestehende Lektionen an oder legt neue Lektionen an. Deutsch und Englisch stehen in einem String, getrennt durch `||`; das Werkzeug schreibt beide Dateien und hält sie strukturgleich.

```yaml
math.fractions.compare:            # bestehende Lektion: Steps anhängen
  - hook                           # Abschnitt: hook (ganz vorn) · core · deep · expert
  - est: 'Schätz mal: … || Take a guess: …'
    r: [1, 200]                    # Skala, optional drittes Element log
    a: 39
    tol: 8
    why: 'Erklärung || explanation'
  - deep
  - mc: 'Frage || question'
    o: ['*richtig || correct', 'falsch :: Rückmeldung || wrong :: feedback']
    h: 'Hinweis || hint'
    why: 'Erklärung || explanation'

+sci.motion.energy:                # neue Lektion
  topic: bewegung                  # Ordner unter content/topics
  unit: sci.motion.u2
  after: sci.motion.fall           # oder first: true
  title: 'Energie der Bewegung || Energy of motion'
  summary: '… || …'
  skills: []
  steps: [ … ]
  srs: [c3, c4, d1]
```

Jedes Widget ist auch selbst eine Kurzform – `racer: 'Auftrag || task'` mit `p:` (params) und `a:` (answer). Spiele und Lux-Lektionen sind neue Lektionen mit `mode:`; ein Beat heißt `talk`:

```yaml
+math.primes.infinite:
  topic: primzahlen
  unit: math.primes.u2
  mode: lux
  title: 'Hören Primzahlen je auf? || Do primes ever end?'
  summary: '… || …'
  steps:
    - talk: |-
        Erste Sprechblase.

        Und die Frage? || First bubble.

        And the question?
      goal: '… || …'
      board: [figure, { scene: tape, rows: [ … ] }]     # [widget, params, alt?]; still: true macht die Tafel starr
      watch: [['m > 2', 'Bemerkung || remark']]
      pick: ['*richtig :: Antwort || right :: reply', 'falsch :: Antwort || wrong :: reply']
      # oder   task: { num: '… || …', a: 31 }
      # oder   ask: [['fehlt || missing', 'neue || new']]  mit sample: '… || …'
      nudges: ['Tipp || hint']
      done: '… || …'
```

Ein neuer Kurs beginnt mit `=`, seine Lektionen folgen als `+`:

```yaml
=math.topology:
  dir: topologie
  title: '… || …'
  description: '… || …'
  level: Forschung
  area: math
  icon: function
  color: "#4f46e5"
  prerequisites: [math.calculus]
  path: mathematik                  # content/paths/mathematik.yaml, ans Ende
  units: [{ id: math.topology.u1, title: '… || …' }]
```

Ein wörtliches `||` (etwa im Zellschema `Zn | Zn²⁺ || Cu²⁺ | Cu`) schreibt man als `\||`.

Kurzformen: `est`, `swipe`, `cloze`, `teach`, `num`, `mc`, `order`, `match`, `sort`, `sim`, `explain` (mit `title`, `visual`, `reveal` und `intro: true`) und `raw` (voller Step). Eine Einleitung kommt als `explain` mit `intro: true` in den Abschnitt `hook`. Die Steps bekommen die ids `hook`, `cN`, `dN`, `xN`; ein Patch lässt sich deshalb gefahrlos erneut anwenden. Neue Steps landen hinter dem letzten vorhandenen Step, der nicht tiefer ist als sie selbst – ein Kern-Step also vor der Stufe »Tiefer«, auch wenn die Lektion schon eine Experten-Stufe hat.

**Ein Patch ersetzt in einer Lektion nur die Abschnitte, die er selbst nennt.** Ein zweiter Patch mit `hook` lässt `deep` und `expert` eines früheren Patches stehen. Zwei Patches, die denselben Abschnitt derselben Lektion füllen, überschreiben sich dagegen. Wer später etwas nachträgt, gibt dem Patch deshalb einen eigenen Namensraum:

```yaml
_ns: lab                           # ids werden zu lab-c1, lab-d1 … und gehören nur diesem Patch
sci.circuits.power:
  - core
  - sim: 'Die Lampe soll an 12 V genau 24 W leisten. || The lamp should deliver exactly 24 W at 12 V.'
    scene: circuit
    a: { voltage: 12, power: 24 }
```

Die Ausgabe nennt, wie viele frühere Schritte ersetzt wurden – bei einem neuen Patch muss dort 0 stehen. Danach lohnt ein Blick auf `node scripts/audit-lessons.ts`: Die Gesamtzahl der Steps darf nur wachsen.

```bash
node scripts/extend-lessons.ts patch.yaml --dry   # nur prüfen
node scripts/extend-lessons.ts patch.yaml
node scripts/digest.ts brueche kreise             # Lektionen eines Kurses in Kurzform lesen
node scripts/audit-lessons.ts                     # Kennzahlen je Lektion: Länge, Formate, Tiefe, Einleitungen
node scripts/check-topics.ts brueche kreise        # alle Evals nur für diese Kurse, Deutsch und Englisch
```

## Übersetzungen

Jede Datei (Concept, Topic, Pfad, Skills, Einstufung) kann Übersetzungen haben. Eine Übersetzung liegt als `name.<locale>.yaml` neben `name.yaml`, trägt dieselbe `id` und `locale: <locale>` und ist eine vollständige Kopie, in der nur der Wortlaut übersetzt ist. Bei Lücken wählt die App zuerst die englische Fassung und danach das deutsche Original. Die Prüfung meldet fehlende Übersetzungen mit `i18n.missing` als Hinweis.

Die Eval `i18n.parity` vergleicht jede Übersetzung mit dem Original. Gleich bleiben müssen: alle Schlüssel und IDs, Widgets, Zahlen und Wahrheitswerte, Anzahl der Steps, Hinweise, Optionen und Regeln, `when`-Bedingungen, der ganze `variants`-Block, `skills`, `prerequisites`, `level` und alle `{{…}}`-Vorlagen. Zahlen in Vorlagen formatiert die Engine je nach Sprache (`3,5` bzw. `3.5`).

```bash
node packages/cli/src/cli.ts check content --locale en --strict   # alle englischen Inhalte
node scripts/check-translation.ts en brueche kreise                # nur diese Topics, inkl. fehlender Übersetzungen
```

Der Build und der Entwicklungsserver erkennen die Sprachen aus den YAML-Dateien. Mit `--locales de,en,es` lässt sich die Ausgabe eingrenzen. Neben Englisch enthält jedes weitere Sprachpaket außer Deutsch nur die übersetzten Pfade und die betroffenen Kurse. Die App prüft die Prüfsummen von Basiskatalog und Ergänzungen und führt beide anhand der IDs zusammen. So bleibt der Lernstand bei einem Sprachwechsel erhalten.

Für eine neue Sprache ergänze Eigennamen und Sprachbezeichnung in `packages/engine/src/languages.ts`, die Oberfläche in `apps/web/src/lib/translations.ts` und die ersten Lektionen als `*.<locale>.yaml`. Die Vorlesefunktion folgt der Sprache der jeweiligen Lektion. Zusätzliche Sprachen nutzen Stimmen des Geräts. Fehlende Texte der Oberfläche und regelbasierte Hilfen erscheinen auf Englisch.
