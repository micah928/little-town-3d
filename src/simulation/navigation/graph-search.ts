/**
 * Generic shortest-path search over an id-keyed graph. Transport vehicles and
 * river boats both need A* over a network that is not the pedestrian graph, so
 * the search is written once here and stays independent of either data model.
 */
export interface GraphArc<T> {
  to: string;
  cost: number;
  payload: T;
}

export interface SearchGraph<T> {
  adjacency: Map<string, GraphArc<T>[]>;
  /** Must never exceed the true remaining cost (admissibility). */
  heuristic: (fromId: string, toId: string) => number;
}

export type SearchResult<T> =
  | { ok: true; nodeIds: string[]; payloads: T[]; cost: number }
  | { ok: false; reason: "unknown-start" | "unknown-target" | "no-path" | "unreachable"; visited: number };

interface HeapEntry {
  node: string;
  priority: number;
}

class MinHeap {
  private readonly items: HeapEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  push(entry: HeapEntry): void {
    this.items.push(entry);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent]!.priority <= this.items[index]!.priority) break;
      [this.items[parent], this.items[index]] = [this.items[index]!, this.items[parent]!];
      index = parent;
    }
  }

  pop(): HeapEntry | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (!top || !last) return top;
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.items[left]!.priority < this.items[smallest]!.priority) smallest = left;
        if (right < this.items.length && this.items[right]!.priority < this.items[smallest]!.priority) smallest = right;
        if (smallest === index) break;
        [this.items[smallest], this.items[index]] = [this.items[index]!, this.items[smallest]!];
        index = smallest;
      }
    }
    return top;
  }
}

export function searchGraph<T>(
  graph: SearchGraph<T>,
  startId: string,
  endId: string,
  options: { maxVisited?: number } = {},
): SearchResult<T> {
  const maxVisited = options.maxVisited ?? 40000;
  if (!graph.adjacency.has(startId)) return { ok: false, reason: "unknown-start", visited: 0 };
  if (!graph.adjacency.has(endId)) return { ok: false, reason: "unknown-target", visited: 0 };
  if (startId === endId) return { ok: true, nodeIds: [startId], payloads: [], cost: 0 };

  const open = new MinHeap();
  const gScore = new Map<string, number>([[startId, 0]]);
  const cameFrom = new Map<string, { node: string; payload: T }>();
  open.push({ node: startId, priority: graph.heuristic(startId, endId) });
  const closed = new Set<string>();
  let visited = 0;

  while (open.size > 0) {
    const current = open.pop()!;
    if (closed.has(current.node)) continue;
    closed.add(current.node);
    visited += 1;
    if (visited > maxVisited) return { ok: false, reason: "unreachable", visited };
    if (current.node === endId) {
      const nodeIds = [endId];
      const payloads: T[] = [];
      let cursor = endId;
      for (;;) {
        const step = cameFrom.get(cursor);
        if (!step) break;
        payloads.unshift(step.payload);
        nodeIds.unshift(step.node);
        cursor = step.node;
      }
      return { ok: true, nodeIds, payloads, cost: gScore.get(endId) ?? 0 };
    }
    const arcs = graph.adjacency.get(current.node) ?? [];
    for (const arc of arcs) {
      if (closed.has(arc.to)) continue;
      const tentative = (gScore.get(current.node) ?? Number.POSITIVE_INFINITY) + arc.cost;
      const existing = gScore.get(arc.to);
      if (existing !== undefined && tentative >= existing - 1e-9) continue;
      gScore.set(arc.to, tentative);
      cameFrom.set(arc.to, { node: current.node, payload: arc.payload });
      open.push({ node: arc.to, priority: tentative + graph.heuristic(arc.to, endId) });
    }
  }
  return { ok: false, reason: "no-path", visited };
}
