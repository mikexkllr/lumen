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
      { say: [p('Licht ist eine Welle. Schieb den Regler: kürzere Wellen schwingen dichter.', 'Light is a wave. Move the slider: shorter waves oscillate closer together.'), p('Welche Farbe hat die kürzeren Wellen?', 'Which colour has the shorter waves?')], board: { widget: 'slider', params: { expr: 'sin(k*x)', sliders: [{ id: 'k', label: 'k', min: 1, max: 4, step: 0.5, initial: 1 }], x: [0, 6], y: [-2, 2] } }, choices: [{ label: p('Blau', 'Blue'), correct: true, reply: p('Ja: Blau hat etwa 450 Nanometer, Rot rund 700.', 'Yes: blue is about 450 nanometres, red around 700.') }, { label: p('Rot', 'Red'), reply: p('Rot hat die langen, gemächlichen Wellen. Und wer schwingt am schnellsten?', 'Red has the long, slow waves. So which one oscillates fastest?') }], nudges: ['…', '…'], done: p('Kurze Welle, blaues Licht.', 'Short wave, blue light.') },
      { say: [p('Die Luft lenkt kurze Wellen viel stärker ab als lange.', 'Air deflects short waves far more than long ones.'), p('Sortiere vom am wenigsten zum am stärksten abgelenkten Licht.', 'Order from least to most deflected light.')], task: { widget: 'order', prompt: p('Von wenig nach viel abgelenkt', 'From little to much deflected'), params: { items: [{ label: p('Rot', 'Red') }, { label: p('Gelb', 'Yellow') }, { label: p('Blau', 'Blue') }] } }, nudges: [p('Lange Wellen gehen fast geradeaus.', 'Long waves go almost straight.'), p('Rot hat die längsten Wellen.', 'Red has the longest waves.')], done: p('Blau wird überallhin verteilt – der ganze Himmel leuchtet blau.', 'Blue is scattered everywhere – the whole sky glows blue.') },
      { say: [p('Die Streuung wächst mit der vierten Potenz. Halbe Wellenlänge heißt: $2^4$-mal so viel Streuung.', 'Scattering grows with the fourth power. Half the wavelength means $2^4$ times the scattering.')], board: { widget: 'figure', params: { scene: 'formula', tex: 'S \\propto \\frac{1}{\\lambda^4}' } }, task: { widget: 'numeric', prompt: p('Wie viel Mal so stark wird gestreut?', 'How many times as strong is the scattering?'), params: {}, calc: '2**4' }, nudges: [p('2 · 2 · 2 · 2', '2 · 2 · 2 · 2'), p('4 · 4', '4 · 4')], done: p('Ein kleiner Unterschied in der Wellenlänge wird riesig.', 'A small difference in wavelength becomes huge.') },
      { say: [p('Abends läuft das Licht einen viel längeren Weg durch die Luft.', 'In the evening light takes a much longer way through the air.'), p('Warum sieht die Sonne dann rot aus?', 'Why does the sun look red then?')], board: { widget: 'figure', params: { scene: 'bars', items: [{ label: p('Mittag', 'Noon'), value: 1 }, { label: p('Abend', 'Evening'), value: 38 }], values: false } }, ask: { keywords: [[p('blau', 'blue')], [p('weg', 'scatter'), p('gestreut', 'gone'), p('verteilt', 'lost')]], sample: p('Das blaue Licht ist unterwegs schon weg gestreut, übrig bleibt Rot.', 'The blue light has been scattered away on the long path, red is left.') }, nudges: [p('Was passiert unterwegs mit dem Blau?', 'What happens to the blue on the way?'), p('Was bleibt übrig, wenn Blau fehlt?', 'What is left when blue is missing?')], done: p('Beim Sonnenuntergang siehst du, was das Blau übrig lässt.', 'At sunset you see what the blue leaves behind.') },
      { say: [p('Violett hat noch kürzere Wellen als Blau. Der Himmel müsste violett sein!', 'Violet has even shorter waves than blue. The sky ought to be violet!'), p('Warum sehen wir trotzdem Blau?', 'Why do we see blue all the same?')], choices: [{ label: p('Unser Auge sieht Violett schlecht', 'Our eyes are weak at violet'), correct: true, reply: p('Ja – und die Sonne schickt auch weniger Violett.', 'Yes – and the sun sends less violet, too.') }, { label: p('Violett gibt es im Sonnenlicht nicht', 'Sunlight contains no violet'), reply: p('Doch, im Regenbogen siehst du es ganz innen.', 'It does: you see it at the inner edge of a rainbow.') }], nudges: ['…', '…'], done: p('Farbe entsteht erst im Auge.', 'Colour only arises in the eye.') },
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
