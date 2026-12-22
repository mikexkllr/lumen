/** One emoji per kind of game – its face in lists. */
const FACE: Record<string, string> = { rewrite: '🔀', hunt: '🧭', codebreak: '🔐', racer: '🚀', outbreak: '🛡️', reaction: '⚗️', bonds: '🧬', curve: '⭐', stream: '🌊', memory: '🃏', merge: '🧱', jugs: '🫗', river: '🛶', laser: '🔦', qubit: '⚛️', duel: '🤝', wires: '💡', boundary: '📐', robot: '🤖', nim: '🪨', hanoi: '🗼', swap: '🔃', tiles: '🧩', pixels: '🎨', swipe: '👆', 'logic-grid': '🕵️', network: '🕸️', venn: '🔎' };
export const gameFace = (kind?: string): string => FACE[kind ?? ''] ?? '🎮';
