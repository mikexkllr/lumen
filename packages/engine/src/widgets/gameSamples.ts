/** One real example per game, for the tests and the gallery at #/preview/games. */
export const GAME_SAMPLES: Record<string, Record<string, unknown>> = {
  rewrite: { start: 'M I', target: 'M I U', rules: [{ from: 'I $', to: 'I U' }, { from: '^ M *x', to: 'M *x *x' }] },
  hunt: { mode: 'number', min: 1, max: 100, tries: 7 },
  codebreak: { symbols: ['A', 'C', 'G', 'T'], secret: [1, 0, 3], tries: 6 },
  racer: { map: ['##########', '#S.......#', '#........#', '#....#...#', '#....#..F#', '##########'], maxMoves: 9 },
  outbreak: {
    nodes: [['a', 10, 50], ['b', 30, 30], ['c', 30, 70], ['d', 50, 50], ['e', 70, 30], ['f', 70, 70], ['g', 90, 50]].map(([id, x, y]) => ({ id, x, y })),
    edges: [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'e'], ['d', 'f'], ['e', 'g'], ['f', 'g']],
    source: ['a'], save: 4,
  },
  reaction: { left: ['CH4', 'O2'], right: ['CO2', 'H2O'] },
  bonds: { atoms: [{ el: 'O', x: 0, y: 0 }, { el: 'C', x: 1, y: 0 }, { el: 'O', x: 2, y: 0 }] },
  curve: { expr: 'a*(x - b)^2 + c', params: [{ id: 'a', min: -2, max: 2, step: 0.5, initial: 1 }, { id: 'b', min: -3, max: 3, step: 1, initial: 0 }, { id: 'c', min: -3, max: 3, step: 1, initial: 0 }], stars: [{ x: 2, y: -1 }, { x: 4, y: 1 }, { x: 0, y: 1 }] },
  stream: { lanes: ['Prim', 'Nicht prim'], cards: [{ text: '7', lane: 0 }, { text: '9', lane: 1 }, { text: '15', lane: 1 }, { text: '11', lane: 0 }, { text: '13', lane: 0 }] },
  memory: { pairs: [{ a: '2³', b: '8' }, { a: '3²', b: '9' }, { a: '2⁴', b: '16' }] },
  merge: { chain: ['2', '4', '8', '16', '32', '64', '128', '256'], target: 6 },
  jugs: { jugs: [3, 5], goal: 4, maxMoves: 8 },
  river: {
    driver: { label: 'Bauer', icon: '🧑‍🌾' },
    cargo: [{ id: 'w', label: 'Wolf', icon: '🐺' }, { id: 'z', label: 'Ziege', icon: '🐐' }, { id: 'k', label: 'Kohl', icon: '🥬' }],
    never: [{ pair: ['w', 'z'], why: 'Der Wolf frisst die Ziege.' }, { pair: ['z', 'k'], why: 'Die Ziege frisst den Kohl.' }],
  },
  laser: { map: ['>...?', '.....', '#...T'] },
  qubit: { qubits: 2, gates: ['H', 'CX'], target: ['H 0', 'CX 0 1'] },
  wires: { map: ['─┐.', '.┘←'], lamp: 2 },
  boundary: { triangles: [[2, 4], [6, 6], [8, 7]], circles: [[2, 1], [4, 3], [8, 5]] },
  duel: { opponent: 'tit-for-tat', rounds: 6, goal: 20 },
};
