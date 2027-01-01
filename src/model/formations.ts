import { teamRelative } from "./court";
import type { Board, Formation, Player, Role, TeamId } from "./types";

/** Position of each role as (depth, side) from the team's own point of view. See teamRelative. */
type Shape = Record<Role, [depth: number, side: number]>;

const GK: [number, number] = [0.04, 0.5];

export const SHAPES: Record<Formation, Shape> = {
  // Diamond: fixo at the back, two alas wide, pivot up front.
  "1-2-1": { GK, FIXO: [0.25, 0.5], ALA_L: [0.45, 0.18], ALA_R: [0.45, 0.82], PIVOT: [0.68, 0.5] },
  // Square: two players behind, two ahead.
  "2-2": { GK, FIXO: [0.27, 0.32], ALA_R: [0.27, 0.68], ALA_L: [0.6, 0.25], PIVOT: [0.6, 0.75] },
  // Three across the back, pivot alone up front.
  "3-1": { GK, FIXO: [0.28, 0.5], ALA_L: [0.36, 0.15], ALA_R: [0.36, 0.85], PIVOT: [0.7, 0.5] },
  // Flat line of four for rotation play.
  "4-0": { GK, ALA_L: [0.42, 0.1], FIXO: [0.38, 0.37], PIVOT: [0.38, 0.63], ALA_R: [0.42, 0.9] },
};

export const ROLES: Role[] = ["GK", "FIXO", "ALA_L", "ALA_R", "PIVOT"];

export const ROLE_LABEL: Record<Role, string> = {
  GK: "Keeper",
  FIXO: "Fixo",
  ALA_L: "Left ala",
  ALA_R: "Right ala",
  PIVOT: "Pivot",
};

export function playerId(team: TeamId, role: Role): string {
  return `${team === "home" ? "H" : "A"}${ROLES.indexOf(role) + 1}`;
}

export function formationPlayers(team: TeamId, formation: Formation): Player[] {
  const shape = SHAPES[formation];
  return ROLES.map((role, i) => {
    const [depth, side] = shape[role];
    return { id: playerId(team, role), team, role, number: i + 1, ...teamRelative(team, depth, side) };
  });
}

export function initialBoard(): Board {
  return {
    players: [...formationPlayers("home", "1-2-1"), ...formationPlayers("away", "1-2-1")],
    ball: { x: 20, y: 10 },
    arrows: [],
  };
}

/** Moves one team into a formation and leaves everything else as it is. */
export function applyFormation(board: Board, team: TeamId, formation: Formation): Board {
  const target = new Map(formationPlayers(team, formation).map((p) => [p.id, p]));
  return {
    ...board,
    players: board.players.map((p) => {
      const t = target.get(p.id);
      return t ? { ...p, x: t.x, y: t.y } : p;
    }),
  };
}
