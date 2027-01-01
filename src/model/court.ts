import type { Point, TeamId } from "./types";

export const COURT = {
  length: 40,
  width: 20,
  /** Run-off around the court, so tokens and arrows can sit just outside the lines. */
  margin: 2,
  goalWidth: 3,
  penaltyRadius: 6,
  penaltySpot: 6,
  secondPenaltySpot: 10,
  centerCircleRadius: 3,
} as const;

export const TOTAL = {
  width: COURT.length + COURT.margin * 2,
  height: COURT.width + COURT.margin * 2,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keeps a point inside the court plus its run-off area. */
export function clampToPitch(p: Point): Point {
  return {
    x: round2(clamp(p.x, -COURT.margin + 0.5, COURT.length + COURT.margin - 0.5)),
    y: round2(clamp(p.y, -COURT.margin + 0.5, COURT.width + COURT.margin - 0.5)),
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Converts between metres (the model) and pixels (the Konva stage). */
export interface Viewport {
  scale: number; // pixels per metre
}

export function toPx(p: Point, v: Viewport): Point {
  return { x: (p.x + COURT.margin) * v.scale, y: (p.y + COURT.margin) * v.scale };
}

export function toMeters(p: Point, v: Viewport): Point {
  return { x: round2(p.x / v.scale - COURT.margin), y: round2(p.y / v.scale - COURT.margin) };
}

export function viewportForWidth(pixelWidth: number): Viewport {
  return { scale: pixelWidth / TOTAL.width };
}

/**
 * Converts a point described from a team's own point of view into court coordinates.
 * depth: 0 = own goal line, 1 = opponent's goal line.
 * side: 0 = that team's left touchline, 1 = its right touchline.
 * Home attacks to +x, so its left is the top (y = 0). Away attacks to -x, so its left is the bottom.
 */
export function teamRelative(team: TeamId, depth: number, side: number): Point {
  const d = clamp(depth, 0, 1);
  const s = clamp(side, 0, 1);
  if (team === "home") return { x: round2(d * COURT.length), y: round2(s * COURT.width) };
  return { x: round2((1 - d) * COURT.length), y: round2((1 - s) * COURT.width) };
}

/** Inverse of teamRelative. */
export function toTeamRelative(team: TeamId, p: Point): { depth: number; side: number } {
  if (team === "home") return { depth: p.x / COURT.length, side: p.y / COURT.width };
  return { depth: 1 - p.x / COURT.length, side: 1 - p.y / COURT.width };
}

/** Which way "forward" points for a team, as a sign on the x axis. */
export function forwardSign(team: TeamId): 1 | -1 {
  return team === "home" ? 1 : -1;
}
