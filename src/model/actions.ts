import { clampToPitch, forwardSign, round2, teamRelative, toTeamRelative } from "./court";
import { applyFormation, initialBoard, ROLE_LABEL } from "./formations";
import type { Arrow, ArrowKind, Board, Formation, Player, Point, Role, TeamId } from "./types";
import { FORMATIONS } from "./types";

/**
 * Board actions are the one language that both the offline parser and the language model speak.
 * A command becomes a list of actions, the actions are checked, then applied as a single undo step.
 */
export type BoardAction =
  | { type: "move_player"; player: string; zone?: string; x?: number; y?: number }
  | { type: "move_ball"; to_player?: string; zone?: string; x?: number; y?: number }
  | { type: "set_formation"; team: TeamId; formation: Formation }
  | { type: "add_arrow"; kind?: ArrowKind; from_player: string; to_player?: string; to_zone?: string }
  | { type: "shift_team"; team: TeamId; direction: "forward" | "back" | "left" | "right"; meters: number }
  | { type: "clear_arrows" }
  | { type: "reset" };

/** Actions that change keyframes rather than the board. See docActions.ts. */
export type FrameAction = { type: "add_keyframe" } | { type: "clear_keyframes" };

export const ACTION_TYPES = [
  "move_player",
  "move_ball",
  "set_formation",
  "add_arrow",
  "shift_team",
  "clear_arrows",
  "reset",
  "add_keyframe",
  "clear_keyframes",
] as const;

export const MAX_ACTIONS = 40;

// ---------------------------------------------------------------------------
// Finding players from words like "their pivot", "#3", "H5" or "left wing".
// ---------------------------------------------------------------------------

const ROLE_WORDS: [Role, RegExp][] = [
  ["GK", /\b(goal ?keeper|keeper|goalie|gk|goleiro)\b/],
  ["ALA_L", /\b(left (ala|wing(er)?|winger)|ala left|left)\b/],
  ["ALA_R", /\b(right (ala|wing(er)?|winger)|ala right|right)\b/],
  ["FIXO", /\b(fixo|defender|last man|anchor)\b/],
  ["PIVOT", /\b(pivot|piv[oô]|striker|target man|forward)\b/],
];

export function detectTeam(text: string, fallback: TeamId = "home"): TeamId {
  const t = text.toLowerCase();
  if (/\b(away|their|theirs|opponents?|opposition|them|red|other team)\b/.test(t)) return "away";
  if (/\b(home|our|ours|us|blue)\b/.test(t)) return "home";
  return fallback;
}

/** Finds a player from a short reference. Returns null when the reference is unclear. */
export function resolvePlayer(ref: string, board: Board): Player | null {
  const text = ref.toLowerCase().trim();
  const byId = text.match(/^\s*([ha])([1-5])\s*$/);
  if (byId) return board.players.find((p) => p.id === `${byId[1].toUpperCase()}${byId[2]}`) ?? null;

  const team = detectTeam(text);
  const num = text.match(/(?:#|number |no\.? ?)([1-5])\b/) ?? text.match(/^\s*([1-5])\s*$/);
  if (num) return board.players.find((p) => p.team === team && p.number === Number(num[1])) ?? null;

  for (const [role, pattern] of ROLE_WORDS) {
    if (pattern.test(text)) return board.players.find((p) => p.team === team && p.role === role) ?? null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Turning zone words into a point, from the moving team's point of view.
// ---------------------------------------------------------------------------

const DEPTH_WORDS: [number, RegExp][] = [
  [0.04, /\b(in goal|own goal( line)?|goal line)\b/],
  [0.12, /\bown (box|area|penalty area|d)\b/],
  [0.97, /\bcorner\b/],
  [0.88, /\b(box|penalty area|area|near (the )?goal|front of (the )?goal|goal ?mouth|far post|back post)\b/],
  [0.5, /\b(halfway( line)?|half way|midfield|cent(er|re) circle|middle of the (court|pitch))\b/],
  [0.25, /\b(back|deep|defensive( third)?|defen[cs]e|own half)\b/],
  [0.75, /\b(high|up|upfield|attacking( third)?|final third|forward|their half|opponents'? half)\b/],
];

const SIDE_WORDS: [number, RegExp][] = [
  [0.12, /\bleft\b/],
  [0.88, /\bright\b/],
  [0.5, /\b(cent(er|re)|central|middle)\b/],
];

/**
 * Resolves a zone such as "left wing", "high right", "the box" or "halfway".
 * Any part the zone does not mention (depth or side) stays where the player already is.
 */
export function resolveZone(zone: string, team: TeamId, current: Point): Point | null {
  const text = zone.toLowerCase();
  const now = toTeamRelative(team, current);
  let depth: number | null = null;
  let side: number | null = null;
  for (const [value, pattern] of DEPTH_WORDS) {
    if (pattern.test(text)) {
      depth = value;
      break;
    }
  }
  for (const [value, pattern] of SIDE_WORDS) {
    if (pattern.test(text)) {
      side = value;
      break;
    }
  }
  if (depth === null && side === null) return null;
  // "centre circle" names a spot, so it sets the side too.
  if (/cent(er|re) circle/.test(text)) side = 0.5;
  return clampToPitch(teamRelative(team, depth ?? now.depth, side ?? now.side));
}

export function normalizeFormation(value: string): Formation | null {
  const t = value.toLowerCase().replace(/\s+/g, " ").trim();
  if (/diamond/.test(t)) return "1-2-1";
  if (/square|box/.test(t)) return "2-2";
  if (/rotation|flat/.test(t)) return "4-0";
  const digits = t.match(/([1-4])\s*[- ]?\s*([0-4])(?:\s*[- ]?\s*([0-4]))?/);
  if (!digits) return null;
  const candidate = digits[3] ? `${digits[1]}-${digits[2]}-${digits[3]}` : `${digits[1]}-${digits[2]}`;
  return (FORMATIONS as readonly string[]).includes(candidate) ? (candidate as Formation) : null;
}

// ---------------------------------------------------------------------------
// Checking untrusted input (for example a model's reply) before it touches the board.
// ---------------------------------------------------------------------------

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};
const team = (v: unknown): TeamId | undefined => {
  const s = str(v)?.toLowerCase();
  if (!s) return undefined;
  return detectTeam(s, s === "away" ? "away" : "home");
};

/** Turns loose objects into well-formed actions. Anything malformed is reported, never applied. */
export function validateActions(input: unknown): { actions: (BoardAction | FrameAction)[]; errors: string[] } {
  const list = Array.isArray(input) ? input : [input];
  const actions: (BoardAction | FrameAction)[] = [];
  const errors: string[] = [];
  for (const raw of list.slice(0, MAX_ACTIONS)) {
    if (!raw || typeof raw !== "object") {
      errors.push("An action was not an object.");
      continue;
    }
    const a = raw as Record<string, unknown>;
    const type = str(a.type);
    switch (type) {
      case "move_player": {
        const player = str(a.player);
        const zone = str(a.zone);
        const x = num(a.x);
        const y = num(a.y);
        if (!player || (!zone && (x === undefined || y === undefined))) {
          errors.push("move_player needs a player and either a zone or x and y.");
          break;
        }
        actions.push({ type, player, zone, x, y });
        break;
      }
      case "move_ball": {
        const to_player = str(a.to_player);
        const zone = str(a.zone);
        const x = num(a.x);
        const y = num(a.y);
        if (!to_player && !zone && (x === undefined || y === undefined)) {
          errors.push("move_ball needs a player, a zone, or x and y.");
          break;
        }
        actions.push({ type, to_player, zone, x, y });
        break;
      }
      case "set_formation": {
        const formation = normalizeFormation(str(a.formation) ?? "");
        if (!formation) {
          errors.push(`Unknown formation "${String(a.formation)}".`);
          break;
        }
        actions.push({ type, team: team(a.team) ?? "home", formation });
        break;
      }
      case "add_arrow": {
        const from_player = str(a.from_player);
        const to_player = str(a.to_player);
        const to_zone = str(a.to_zone);
        const kind = str(a.kind)?.toLowerCase();
        if (!from_player || (!to_player && !to_zone)) {
          errors.push("add_arrow needs from_player and a to_player or to_zone.");
          break;
        }
        actions.push({
          type,
          from_player,
          to_player,
          to_zone,
          kind: kind === "run" || kind === "pass" ? kind : undefined,
        });
        break;
      }
      case "shift_team": {
        const direction = str(a.direction)?.toLowerCase();
        const meters = num(a.meters) ?? 4;
        if (direction !== "forward" && direction !== "back" && direction !== "left" && direction !== "right") {
          errors.push("shift_team needs a direction: forward, back, left or right.");
          break;
        }
        actions.push({ type, team: team(a.team) ?? "home", direction, meters: Math.min(15, Math.abs(meters)) });
        break;
      }
      case "clear_arrows":
      case "reset":
      case "add_keyframe":
      case "clear_keyframes":
        actions.push({ type });
        break;
      default:
        errors.push(`Unknown action "${String(a.type)}".`);
    }
  }
  if (list.length > MAX_ACTIONS) errors.push(`Only the first ${MAX_ACTIONS} actions were used.`);
  return { actions, errors };
}

// ---------------------------------------------------------------------------
// Applying actions.
// ---------------------------------------------------------------------------

export function nextArrowId(board: Board): string {
  const max = board.arrows.reduce((m, a) => Math.max(m, Number(a.id.replace(/\D/g, "")) || 0), 0);
  return `arrow${max + 1}`;
}

function describe(p: Player): string {
  return `${p.team === "home" ? "Home" : "Away"} ${ROLE_LABEL[p.role].toLowerCase()} (#${p.number})`;
}

function movePlayerTo(board: Board, id: string, to: Point): Board {
  return { ...board, players: board.players.map((p) => (p.id === id ? { ...p, ...clampToPitch(to) } : p)) };
}

/** Puts the ball at a player's feet, a metre towards the goal they attack, just clear of the token. */
export function ballAtFeet(p: Player): Point {
  return clampToPitch({ x: p.x + 1.1 * forwardSign(p.team), y: p.y });
}

export interface ApplyResult {
  board: Board;
  done: string[];
  skipped: string[];
}

export function applyActions(start: Board, actions: BoardAction[]): ApplyResult {
  let board = start;
  const done: string[] = [];
  const skipped: string[] = [];

  for (const action of actions) {
    switch (action.type) {
      case "move_player": {
        const player = resolvePlayer(action.player, board);
        if (!player) {
          skipped.push(`I couldn't tell which player "${action.player}" is.`);
          break;
        }
        const to =
          action.x !== undefined && action.y !== undefined
            ? { x: action.x, y: action.y }
            : resolveZone(action.zone ?? "", player.team, player);
        if (!to) {
          skipped.push(`I don't know the zone "${action.zone}".`);
          break;
        }
        board = movePlayerTo(board, player.id, to);
        done.push(`Moved ${describe(player)}${action.zone ? ` to ${action.zone}` : ""}.`);
        break;
      }
      case "move_ball": {
        let to: Point | null = null;
        if (action.to_player) {
          const player = resolvePlayer(action.to_player, board);
          if (!player) {
            skipped.push(`I couldn't tell which player "${action.to_player}" is.`);
            break;
          }
          to = ballAtFeet(player);
          done.push(`Gave the ball to ${describe(player)}.`);
        } else if (action.x !== undefined && action.y !== undefined) {
          to = clampToPitch({ x: action.x, y: action.y });
          done.push("Moved the ball.");
        } else {
          to = resolveZone(action.zone ?? "", "home", board.ball);
          if (to) done.push(`Moved the ball to ${action.zone}.`);
        }
        if (!to) {
          skipped.push(`I don't know the zone "${action.zone}".`);
          break;
        }
        board = { ...board, ball: to };
        break;
      }
      case "set_formation":
        board = applyFormation(board, action.team, action.formation);
        done.push(`Set ${action.team} to ${action.formation}.`);
        break;
      case "add_arrow": {
        const from = resolvePlayer(action.from_player, board);
        if (!from) {
          skipped.push(`I couldn't tell which player "${action.from_player}" is.`);
          break;
        }
        let to: Point | null = null;
        let kind: ArrowKind = action.kind ?? "run";
        if (action.to_player) {
          const target = resolvePlayer(action.to_player, board);
          if (!target) {
            skipped.push(`I couldn't tell which player "${action.to_player}" is.`);
            break;
          }
          to = { x: target.x, y: target.y };
          kind = action.kind ?? "pass";
        } else {
          to = resolveZone(action.to_zone ?? "", from.team, from);
        }
        if (!to) {
          skipped.push(`I don't know the zone "${action.to_zone}".`);
          break;
        }
        const arrow: Arrow = { id: nextArrowId(board), kind, from: { x: from.x, y: from.y }, to };
        board = { ...board, arrows: [...board.arrows, arrow] };
        done.push(`Drew a ${kind} for ${describe(from)}.`);
        break;
      }
      case "shift_team": {
        const sign = forwardSign(action.team);
        const d = action.meters;
        const delta: Point =
          action.direction === "forward"
            ? { x: d * sign, y: 0 }
            : action.direction === "back"
              ? { x: -d * sign, y: 0 }
              : action.direction === "left"
                ? { x: 0, y: -d * sign }
                : { x: 0, y: d * sign };
        board = {
          ...board,
          players: board.players.map((p) =>
            p.team === action.team && p.role !== "GK"
              ? { ...p, ...clampToPitch({ x: round2(p.x + delta.x), y: round2(p.y + delta.y) }) }
              : p,
          ),
        };
        done.push(`Shifted ${action.team} ${action.direction} ${d} m.`);
        break;
      }
      case "clear_arrows":
        board = { ...board, arrows: [] };
        done.push("Cleared the arrows.");
        break;
      case "reset":
        board = initialBoard();
        done.push("Reset the board.");
        break;
    }
  }
  return { board, done, skipped };
}
