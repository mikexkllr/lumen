/** Breadth-first search for small puzzles: the shortest way from a start to a goal. */
export interface Found<S, A> {
  path: A[];
  state: S;
}

export function shortest<S, A>(start: S, o: { actions(s: S): A[]; apply(s: S, a: A): S; goal(s: S): boolean; key(s: S): string; maxNodes?: number }): Found<S, A> | null {
  if (o.goal(start)) return { path: [], state: start };
  const max = o.maxNodes ?? 60000;
  const nodes: { s: S; from: number; a: A | null }[] = [{ s: start, from: -1, a: null }];
  const seen = new Set([o.key(start)]);
  for (let i = 0; i < nodes.length; i++) {
    for (const a of o.actions(nodes[i].s)) {
      const s = o.apply(nodes[i].s, a);
      const k = o.key(s);
      if (seen.has(k)) continue;
      seen.add(k);
      nodes.push({ s, from: i, a });
      if (o.goal(s)) {
        const path: A[] = [];
        for (let n = nodes[nodes.length - 1]; n.a !== null; n = nodes[n.from]) path.unshift(n.a);
        return { path, state: s };
      }
      if (nodes.length > max) return null;
    }
  }
  return null;
}
