/**
 * A stand-in language model for the led lessons: it answers the guide's prompts with the kind of
 * JSON a real model writes, so the stage and the studio can be tried and photographed without one.
 */
const pick = (de: boolean, a: string, b: string) => (de ? a : b);

export function fakeGuide(messages: { role: string; content: string }[]): string | null {
  const system = messages[0]?.content ?? '';
  const last = messages[messages.length - 1]?.content ?? '';
  const de = system.startsWith('Du bist Lux');
  if (!/Antworte nur mit JSON|Answer with JSON only/.test(system)) return null;
  const p = (a: string, b: string) => pick(de, a, b);
  // the second look at a picture
  if (/Tafelbild|board picture/.test(system)) return JSON.stringify({ fits: true });
  if (/Plane eine Lektion|Plan a lesson/.test(system)) {
    if (/bombe|bomb/i.test(last)) return JSON.stringify({ refuse: p('Dabei helfe ich nicht. Wie wäre es mit »Warum brennt Holz«?', 'I won’t help with that. How about “Why does wood burn”?') });
    return JSON.stringify({
      title: p('Warum der Himmel blau ist', 'Why the sky is blue'),
      goals: de
        ? ['Weißes Licht besteht aus allen Farben.', 'Licht ist eine Welle; Blau hat die kürzeren Wellen.', 'Kleine Teilchen lenken kurze Wellen viel stärker ab.', 'Wie stark: hoch vier.', 'Deshalb ist der Abendhimmel rot.', 'Warum der Himmel nicht violett ist.']
        : ['White light is made of all colours.', 'Light is a wave; blue has the shorter waves.', 'Small particles deflect short waves far more.', 'How much: to the fourth power.', 'That is why the evening sky is red.', 'Why the sky is not violet.'],
    });
  }
  const step = /(?:Schreibe jetzt Schritt|Now write step) (\d+)/.exec(system);
  if (step) {
    const beats = [
      { say: [p('Halt ein Glas Wasser in die Sonne: An der Wand erscheint ein Regenbogen.', 'Hold a glass of water up to the sun: a rainbow appears on the wall.'), p('Woher kommen die Farben?', 'Where do the colours come from?')], board: { widget: 'figure', params: { scene: 'nodes', layout: 'flow', nodes: [{ id: 'a', label: p('Sonne', 'Sun'), icon: '☀️' }, { id: 'b', label: p('Wasser', 'Water'), icon: '🥛' }, { id: 'c', label: '?', icon: '🌈' }] } }, choices: [{ label: p('Sie stecken schon im weißen Licht', 'They are already inside white light'), correct: true, reply: p('Genau. Das Wasser sortiert sie nur.', 'Exactly. The water only sorts them.') }, { label: p('Das Wasser färbt das Licht', 'The water dyes the light'), reply: p('Dann bräuchte das Wasser Farbe. Es ist aber klar – was macht es also mit dem Licht?', 'Then the water would need colour. But it is clear – so what does it do to the light?') }], nudges: [p('Das Wasser ist farblos.', 'The water has no colour.'), p('Was war vorher schon da?', 'What was there before?')], done: p('Weiß ist die Summe aller Farben.', 'White is the sum of all colours.') },
      { say: [p('Licht ist eine Welle. Rot hat lange Wellen, um 700 Nanometer, Blau kurze, um 450. Grün liegt dazwischen.', 'Light is a wave. Red has long waves, around 700 nanometres, blue short ones, around 450. Green lies in between.'), p('Verbinde jede Farbe mit ihrer Wellenlänge.', 'Match each colour with its wavelength.')], task: { widget: 'match', prompt: p('Farbe und Wellenlänge', 'Colour and wavelength'), params: { pairs: [{ left: p('Rot', 'Red'), right: '700 nm' }, { left: p('Grün', 'Green'), right: '530 nm' }, { left: p('Blau', 'Blue'), right: '450 nm' }] } }, nudges: [p('Rot hat die längsten Wellen.', 'Red has the longest waves.'), p('Grün liegt in der Mitte.', 'Green lies in the middle.')], done: p('Kurze Welle, blaues Licht.', 'Short wave, blue light.') },
      { say: [p('Die Luft lenkt kurze Wellen viel stärker ab als lange. Schieb den Regler: kürzere Wellen schwingen dichter.', 'Air deflects short waves far more than long ones. Move the slider: shorter waves oscillate closer together.'), p('Welche Farbe wird am stärksten abgelenkt?', 'Which colour is deflected the most?')], board: { widget: 'slider', params: { expr: 'sin(k*x)', sliders: [{ id: 'k', label: 'k', min: 1, max: 4, step: 0.5, initial: 1 }], x: [0, 6], y: [-2, 2] } }, choices: [{ label: p('Blau', 'Blue'), correct: true, reply: p('Ja: Blau hat die kürzesten Wellen der drei. Es wird überallhin verteilt – der ganze Himmel leuchtet.', 'Yes: it has the shortest waves of the three. It is scattered everywhere – the whole sky glows.') }, { label: p('Rot', 'Red'), reply: p('Rot hat die langen, gemächlichen Wellen. Welche waren die kurzen?', 'Red has the long, slow waves. Which ones were the short ones?') }], nudges: [p('Kurze Wellen werden stärker abgelenkt.', 'Short waves are deflected more.'), p('Welche Farbe hatte die kürzesten Wellen?', 'Which colour had the shortest waves?')], done: p('Blau wird überallhin verteilt – der ganze Himmel leuchtet blau.', 'Blue is scattered everywhere – the whole sky glows blue.') },
      { say: [p('Die Streuung wächst mit der vierten Potenz. Halbe Wellenlänge heißt: $2^4$-mal so viel Streuung.', 'Scattering grows with the fourth power. Half the wavelength means $2^4$ times the scattering.')], board: { widget: 'figure', params: { scene: 'formula', tex: 'S \\propto \\frac{1}{\\lambda^4}' } }, task: { widget: 'numeric', prompt: p('Wie viel Mal so stark wird gestreut?', 'How many times as strong is the scattering?'), params: {}, calc: '2**4' }, nudges: [p('2 · 2 · 2 · 2', '2 · 2 · 2 · 2'), p('4 · 4', '4 · 4')], done: p('Ein kleiner Unterschied in der Wellenlänge wird riesig.', 'A small difference in wavelength becomes huge.') },
      { say: [p('Abends läuft das Licht einen viel längeren Weg durch die Luft.', 'In the evening light takes a much longer way through the air.'), p('Warum sieht die Sonne dann rot aus?', 'Why does the sun look red then?')], board: { widget: 'figure', params: { scene: 'bars', items: [{ label: p('Mittag', 'Noon'), value: 1 }, { label: p('Abend', 'Evening'), value: 38 }], values: false } }, ask: { keywords: [[p('blau', 'blue')], [p('weg', 'scatter'), p('gestreut', 'gone'), p('verteilt', 'lost')]], sample: p('Das blaue Licht ist unterwegs schon weg gestreut, übrig bleibt Rot.', 'The blue light has been scattered away on the long path, red is left.') }, nudges: [p('Was passiert unterwegs mit dem Blau?', 'What happens to the blue on the way?'), p('Was bleibt übrig, wenn Blau fehlt?', 'What is left when blue is missing?')], done: p('Beim Sonnenuntergang siehst du, was das Blau übrig lässt.', 'At sunset you see what the blue leaves behind.') },
      { say: [p('Violett hat noch kürzere Wellen als Blau. Trotzdem sehen wir den Himmel blau.', 'Violet has even shorter waves than blue. Still we see a blue sky.'), p('Wisch jede Aussage: stimmt sie oder nicht?', 'Swipe each statement: is it true or not?')], task: { widget: 'swipe', prompt: p('Stimmt das?', 'Is it true?'), params: { left: p('stimmt nicht', 'not true'), right: p('stimmt', 'true'), cards: [{ text: p('Unser Auge ist für Violett wenig empfindlich.', 'Our eyes are not very sensitive to violet.'), right: true, why: p('Die Zapfen im Auge sprechen auf Blau viel stärker an.', 'The cones in the eye respond far more to blue.') }, { text: p('Die Sonne schickt weniger Violett als Blau.', 'The sun sends less violet than blue.'), right: true, why: p('Ihr Licht fällt zum Violett hin ab.', 'Its light falls off towards violet.') }, { text: p('Im Sonnenlicht gibt es kein Violett.', 'Sunlight contains no violet.'), right: false, why: p('Doch – im Regenbogen siehst du es ganz innen.', 'It does: you see it at the inner edge of a rainbow.') }] } }, nudges: [p('Denk an das Auge.', 'Think of the eye.'), p('Im Regenbogen gibt es Violett.', 'A rainbow has violet.')], done: p('Farbe entsteht erst im Auge.', 'Colour only arises in the eye.') },
    ];
    return JSON.stringify(beats[Math.min(beats.length, Number(step[1])) - 1]);
  }
  const open = /offene Frage|open question/.test(system);
  return JSON.stringify({
    say: [p('Gute Frage. Stell dir das Ganze mit Murmeln vor: kleine Murmeln werden leichter abgelenkt als große.', 'Good question. Picture it with marbles: small ones are deflected more easily than big ones.'), p('Was passiert also mit den kleinen?', 'So what happens to the small ones?')],
    draw: { widget: 'figure', params: { scene: 'dots', groups: [{ n: 8, tone: 'accent', label: p('klein', 'small') }, { n: 3, tone: 'b', label: p('groß', 'big') }] } },
    chips: [p('Sie fliegen überallhin', 'They fly everywhere'), p('Noch ein Beispiel', 'One more example')],
    ...(open ? { understood: last.length > 25 } : {}),
  });
}
