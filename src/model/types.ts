/** All positions are in metres on a 40 m x 20 m futsal court.
 *  x runs along the length (0 = left goal line, 40 = right goal line),
 *  y runs across the width (0 = top touchline, 20 = bottom touchline).
 *  The home team attacks to the right (towards x = 40). */
export interface Point {
  x: number;
  y: number;
}

export type TeamId = "home" | "away";

/** Futsal positions: goalkeeper, fixo (last defender), two alas (wingers), pivot (target forward). */
export type Role = "GK" | "FIXO" | "ALA_L" | "ALA_R" | "PIVOT";

export interface Player extends Point {
  id: string; // "H1".."H5" for home, "A1".."A5" for away
  team: TeamId;
  role: Role;
  number: number;
}

export type ArrowKind = "run" | "pass";

export interface Arrow {
  id: string;
  kind: ArrowKind;
  from: Point;
  to: Point;
}

export interface Board {
  players: Player[];
  ball: Point;
  arrows: Arrow[];
}

/** A keyframe stores where every token is. Arrows are drawn on top and are not animated. */
export interface Frame {
  players: Record<string, Point>;
  ball: Point;
}

/** Everything that is saved, undone and exported. */
export interface TacticDoc {
  board: Board;
  frames: Frame[];
}

export const FORMATIONS = ["1-2-1", "2-2", "3-1", "4-0"] as const;
export type Formation = (typeof FORMATIONS)[number];
