import type { Board, Frame, Point } from "./types";

export function captureFrame(board: Board): Frame {
  const players: Record<string, Point> = {};
  for (const p of board.players) players[p.id] = { x: p.x, y: p.y };
  return { players, ball: { ...board.ball } };
}

/** Ease in and out, so tokens start and stop smoothly. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function interpolateFrames(a: Frame, b: Frame, t: number): Frame {
  const e = easeInOut(Math.min(1, Math.max(0, t)));
  const players: Record<string, Point> = {};
  for (const id of Object.keys(a.players)) {
    players[id] = b.players[id] ? lerp(a.players[id], b.players[id], e) : a.players[id];
  }
  return { players, ball: lerp(a.ball, b.ball, e) };
}

/** Total length of a playback in milliseconds: one segment between each pair of frames. */
export function playbackDuration(frameCount: number, segmentMs: number): number {
  return Math.max(0, frameCount - 1) * segmentMs;
}

/** Where every token is `elapsedMs` into the playback. Returns null with fewer than two frames. */
export function frameAt(frames: Frame[], elapsedMs: number, segmentMs: number): Frame | null {
  if (frames.length < 2 || segmentMs <= 0) return null;
  const total = playbackDuration(frames.length, segmentMs);
  const clamped = Math.min(Math.max(0, elapsedMs), total);
  const index = Math.min(frames.length - 2, Math.floor(clamped / segmentMs));
  const t = (clamped - index * segmentMs) / segmentMs;
  return interpolateFrames(frames[index], frames[index + 1], t);
}

/** Applies a frame to the board, for showing it or for jumping to it. */
export function applyFrame(board: Board, frame: Frame): Board {
  return {
    ...board,
    players: board.players.map((p) => (frame.players[p.id] ? { ...p, ...frame.players[p.id] } : p)),
    ball: { ...frame.ball },
  };
}
