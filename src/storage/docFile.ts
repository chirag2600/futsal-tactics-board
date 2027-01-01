import { FORMATIONS, type TacticDoc } from "../model/types";
import { clampToPitch } from "../model/court";
import { initialBoard } from "../model/formations";

/** Checks a JSON file before it replaces the board. Unknown players and bad numbers are dropped. */
export function parseTacticFile(text: string): TacticDoc {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  const d = data as { board?: { players?: unknown[]; ball?: unknown; arrows?: unknown[] }; frames?: unknown[] };
  if (!d?.board || !Array.isArray(d.board.players)) throw new Error("That file isn't a tactic from this board.");

  const base = initialBoard();
  const point = (v: unknown) => {
    const p = v as { x?: unknown; y?: unknown };
    return typeof p?.x === "number" && typeof p?.y === "number" ? clampToPitch({ x: p.x, y: p.y }) : null;
  };
  const players = base.players.map((p) => {
    const found = (d.board!.players as { id?: unknown }[]).find((q) => q?.id === p.id);
    return { ...p, ...(point(found) ?? {}) };
  });
  const arrows = (Array.isArray(d.board.arrows) ? d.board.arrows : [])
    .slice(0, 200)
    .map((a, i) => {
      const r = a as { kind?: unknown; from?: unknown; to?: unknown };
      const from = point(r.from);
      const to = point(r.to);
      return from && to ? { id: `arrow${i + 1}`, kind: r.kind === "pass" ? ("pass" as const) : ("run" as const), from, to } : null;
    })
    .filter((a) => a !== null);
  const frames = (Array.isArray(d.frames) ? d.frames : []).slice(0, 50).map((f) => {
    const fr = f as { players?: Record<string, unknown>; ball?: unknown };
    const ps: Record<string, { x: number; y: number }> = {};
    for (const p of players) ps[p.id] = point(fr?.players?.[p.id]) ?? { x: p.x, y: p.y };
    return { players: ps, ball: point(fr?.ball) ?? base.ball };
  });
  return { board: { players, ball: point(d.board.ball) ?? base.ball, arrows }, frames };
}

export function serializeTactic(doc: TacticDoc): string {
  return JSON.stringify({ app: "futsal-tactics-board", version: 1, formations: FORMATIONS, ...doc }, null, 2);
}
