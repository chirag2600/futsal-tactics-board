import {
  applyActions,
  ballAtFeet,
  detectTeam,
  normalizeFormation,
  resolvePlayer,
  resolveZone,
  type BoardAction,
} from "../model/actions";
import { distance, forwardSign } from "../model/court";
import type { DocAction } from "../model/docActions";
import type { Board, Player, TeamId } from "../model/types";

/**
 * The offline parser. It understands a small, predictable set of coaching phrases with
 * regular expressions, so the demo works with no API key and no network. The language
 * model handles everything it can't, and both produce the same BoardAction list.
 */
export interface ParseResult {
  actions: DocAction[];
  /** Parts of the command the parser could not understand. */
  unmatched: string[];
}

const VERBS = "move|send|put|pass|switch|set|clear|reset|press|drop|shift|give|play|draw|bring|push|slide";

export function splitClauses(text: string): string[] {
  return text
    .toLowerCase()
    .replace(new RegExp(`\\band (?=(${VERBS})\\b)`, "g"), ";")
    .split(/\s*(?:;|,|\.\s|\band then\b|\bthen\b)\s*/)
    .map((c) => c.replace(/[.!?]+$/, "").trim())
    .filter(Boolean);
}

function metersIn(clause: string, fallback: number): number {
  const m = clause.match(/(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)\b/);
  return m ? Math.min(15, Number(m[1])) : fallback;
}

/** The player of a team who is closest to the ball: the one who "has it". */
export function ballHolder(board: Board, team: TeamId): Player | null {
  const players = board.players.filter((p) => p.team === team);
  if (players.length === 0) return null;
  return players.reduce((best, p) => (distance(p, board.ball) < distance(best, board.ball) ? p : best));
}

type Matcher = (clause: string, board: Board) => DocAction[] | null;

const keyframes: Matcher = (c) => {
  if (/\b(clear|remove|delete|erase)\b.*\b(key ?)?frames?\b/.test(c)) return [{ type: "clear_keyframes" }];
  if (/\b(add|save|capture|record|take|mark)\b.*\b(key ?)?frame\b/.test(c) || /^(key ?)?frame$/.test(c))
    return [{ type: "add_keyframe" }];
  return null;
};

const reset: Matcher = (c) => (/^(reset|start over|start again|kick ?off)\b/.test(c) ? [{ type: "reset" }] : null);

const clearArrows: Matcher = (c) =>
  /\b(clear|remove|delete|erase)\b.*\b(arrows?|lines?|drawings?|runs|passes)\b/.test(c) ? [{ type: "clear_arrows" }] : null;

const formation: Matcher = (c) => {
  if (!/\b(formation|switch(es)?|change|set|use|play|go|goes|line up|lines up|shape)\b/.test(c)) return null;
  const f = normalizeFormation(c);
  return f ? [{ type: "set_formation", team: detectTeam(c), formation: f }] : null;
};

const pass: Matcher = (c, board) => {
  const withFrom = c.match(/\bpass(?:es)?(?: the ball| it)? from (.+?) to (.+)$/);
  const subjectFirst = c.match(/^(.+?) pass(?:es)?(?: the ball| it)? to (.+)$/);
  const noFrom = c.match(/^(?:pass|play it|play the ball|give it|give the ball|square it)(?: back)? to (.+)$/);

  let fromRef: string | null = null;
  let toRef: string;
  if (withFrom) [fromRef, toRef] = [withFrom[1], withFrom[2]];
  else if (subjectFirst) [fromRef, toRef] = [subjectFirst[1], subjectFirst[2]];
  else if (noFrom) toRef = noFrom[1];
  else return null;

  const target = resolvePlayer(toRef, board);
  const from = fromRef ? resolvePlayer(fromRef, board) : ballHolder(board, target?.team ?? detectTeam(c));
  if (!from) return null;

  if (target) {
    return [
      { type: "add_arrow", kind: "pass", from_player: from.id, to_player: target.id },
      { type: "move_ball", x: ballAtFeet(target).x, y: ballAtFeet(target).y },
    ];
  }
  const spot = resolveZone(toRef, from.team, from);
  if (!spot) return null;
  return [
    { type: "add_arrow", kind: "pass", from_player: from.id, to_zone: toRef },
    { type: "move_ball", x: spot.x, y: spot.y },
  ];
};

const run: Matcher = (c, board) => {
  const m = c.match(
    /^(.+?) (?:runs?|makes? (?:a|the) run|sprints?|cuts?|overlaps?|darts?|drifts?)(?: in| inside| out)?(?: to| into| towards| down| up| in behind| behind)*(?: the)? (.+)$/,
  );
  if (!m) return null;
  const player = resolvePlayer(m[1], board);
  if (!player || !resolveZone(m[2], player.team, player)) return null;
  return [{ type: "add_arrow", kind: "run", from_player: player.id, to_zone: m[2] }];
};

const ball: Matcher = (c, board) => {
  const toPlayer = c.match(/^(?:give |put |move )?(?:the )?ball to (.+)$/);
  if (toPlayer) {
    const p = resolvePlayer(toPlayer[1], board);
    return p ? [{ type: "move_ball", to_player: p.id }] : null;
  }
  const toZone = c.match(/^(?:put|move|place) (?:the )?ball (?:in|on|at|to|into) (?:the )?(.+)$/);
  if (toZone && resolveZone(toZone[1], "home", board.ball)) return [{ type: "move_ball", zone: toZone[1] }];
  return null;
};

const move: Matcher = (c, board) => {
  const m =
    c.match(
      /^(?:move|send|put|bring|push|drop|place|get|take|shift|slide) (.+?) (?:up |back |over |across )?(?:to|into|in|on|onto|at|towards|near) (?:the )?(.+)$/,
    ) ?? c.match(/^(?:the )?(.+?) (?:to|into|goes to|moves to|moves into) (?:the )?(.+)$/);
  if (!m) return null;
  const player = resolvePlayer(m[1], board);
  if (!player || !resolveZone(m[2], player.team, player)) return null;
  return [{ type: "move_player", player: player.id, zone: m[2] }];
};

/** One player stepping forward or back by a distance: "their fixo drops 4 m". */
const step: Matcher = (c, board) => {
  const m = c.match(
    /^(.+?) (drops?(?: back| off)?|falls? back|retreats?|steps? up|pushes? up|moves? up|moves? back|goes forward|goes back)\b(.*)$/,
  );
  if (!m) return null;
  const player = resolvePlayer(m[1], board);
  if (!player) return null;
  const back = /drop|fall|retreat|back/.test(m[2]);
  const d = metersIn(m[3], 3) * (back ? -1 : 1) * forwardSign(player.team);
  return [{ type: "move_player", player: player.id, x: player.x + d, y: player.y }];
};

const shift: Matcher = (c) => {
  const team = detectTeam(c);
  if (/\b(press(es)?|push up|push forward|step up|go high|squeeze up|move up)\b/.test(c))
    return [{ type: "shift_team", team, direction: "forward", meters: metersIn(c, 5) }];
  if (/\b(drops?|fall back|sit deep|sit back|retreat|defend deep|drop back|low block)\b/.test(c))
    return [{ type: "shift_team", team, direction: "back", meters: metersIn(c, 5) }];
  const side = c.match(/\b(?:shift|slide|move)\b.*\b(left|right)\b/);
  if (side && /\b(team|everyone|all|block|us|them|home|away)\b/.test(c))
    return [{ type: "shift_team", team, direction: side[1] as "left" | "right", meters: metersIn(c, 3) }];
  return null;
};

// Order matters: specific phrases first, the loose "X to Y" form last.
const MATCHERS: Matcher[] = [keyframes, reset, clearArrows, formation, pass, run, ball, move, step, shift];

export function parseCommand(text: string, start: Board): ParseResult {
  const actions: DocAction[] = [];
  const unmatched: string[] = [];
  // Each clause sees the board as the clauses before it left it,
  // so "pass to the pivot, then the pivot runs into the box" starts the run from the new spot.
  let board = start;
  for (const clause of splitClauses(text)) {
    let found: DocAction[] | null = null;
    for (const matcher of MATCHERS) {
      found = matcher(clause, board);
      if (found) break;
    }
    if (found) {
      actions.push(...found);
      const boardOnly = found.filter((a): a is BoardAction => a.type !== "add_keyframe" && a.type !== "clear_keyframes");
      board = applyActions(board, boardOnly).board;
    } else unmatched.push(clause);
  }
  return { actions, unmatched };
}
