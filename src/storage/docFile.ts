import { FORMATIONS, type TacticDoc } from "../model/types";
import { clampToPitch } from "../model/court";
import { initialBoard } from "../model/formations";

export const FILE_VERSION = 1;

/** Checks a JSON file before it replaces the board. Unknown players and bad numbers are dropped. */
export function parseTacticFile(text: string): TacticDoc {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  const d = data as {
    version?: unknown;
    board?: { players?: unknown[]; ball?: unknown; arrows?: unknown[] };
    frames?: unknown[];
  };
  if (!d?.board || !Array.isArray(d.board.players)) throw new Error("That file isn't a tactic from this board.");
  if (typeof d.version === "number" && d.version > FILE_VERSION)
    throw new Error("That file was made by a newer version of this board.");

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
  return JSON.stringify({ app: "futsal-tactics-board", version: FILE_VERSION, formations: FORMATIONS, ...doc }, null, 2);
}

/** Largest tactic file accepted, to keep a wrong file from freezing the page. */
export const MAX_FILE_BYTES = 1_000_000;

export async function readTacticFile(file: { size: number; text(): Promise<string>; name: string }): Promise<TacticDoc> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is too large to be a tactic file.`);
  return parseTacticFile(await file.text());
}

/** A file name like tactic-2027-01-01-1430.json, in local time. */
export function exportFileName(ext: "json" | "png", now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `tactic-${stamp}.${ext}`;
}

export function describeDoc(doc: TacticDoc): string {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return `${n(doc.board.arrows.length, "arrow")} and ${n(doc.frames.length, "keyframe")}`;
}
