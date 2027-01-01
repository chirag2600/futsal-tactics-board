import { describe, expect, it } from "vitest";
import { applyActions, MAX_ACTIONS, normalizeFormation, resolvePlayer, resolveZone, validateActions } from "../src/model/actions";
import { initialBoard } from "../src/model/formations";

const board = initialBoard();
const find = (id: string, b = board) => b.players.find((p) => p.id === id)!;

describe("finding players", () => {
  it.each([
    ["H5", "H5"],
    ["the pivot", "H5"],
    ["their pivot", "A5"],
    ["#3", "H3"],
    ["away number 2", "A2"],
    ["left winger", "H3"],
    ["right ala", "H4"],
    ["keeper", "H1"],
    ["opponents' fixo", "A2"],
  ])("%s -> %s", (ref, id) => {
    expect(resolvePlayer(ref, board)?.id).toBe(id);
  });

  it("returns null for an unclear reference", () => {
    expect(resolvePlayer("the ala", board)).toBeNull();
    expect(resolvePlayer("the referee", board)).toBeNull();
  });
});

describe("zones", () => {
  it("keeps the depth when only a side is named", () => {
    const pivot = find("H5");
    const to = resolveZone("left wing", "home", pivot)!;
    expect(to.x).toBeCloseTo(pivot.x);
    expect(to.y).toBeLessThan(4);
  });

  it("reads zones from the away team's point of view", () => {
    const to = resolveZone("high left", "away", find("A5"))!;
    expect(to.x).toBeLessThan(15); // away attacks towards x = 0
    expect(to.y).toBeGreaterThan(16); // away's left is the bottom
  });

  it("knows the box, halfway and the own box", () => {
    expect(resolveZone("the box", "home", { x: 10, y: 10 })!.x).toBeGreaterThan(34);
    expect(resolveZone("halfway", "home", { x: 10, y: 10 })!.x).toBe(20);
    expect(resolveZone("own box", "home", { x: 20, y: 10 })!.x).toBeLessThan(6);
    expect(resolveZone("somewhere nice", "home", { x: 20, y: 10 })).toBeNull();
  });
});

describe("formation names", () => {
  it.each([
    ["2-2", "2-2"],
    ["a 3 1", "3-1"],
    ["diamond", "1-2-1"],
    ["1-2-1", "1-2-1"],
    ["square", "2-2"],
    ["5-5", null],
  ])("%s -> %s", (input, out) => expect(normalizeFormation(input)).toBe(out));
});

describe("validating untrusted actions", () => {
  it("keeps good actions and reports bad ones", () => {
    const { actions, errors } = validateActions([
      { type: "move_player", player: "H5", zone: "box" },
      { type: "move_player", player: "H5" },
      { type: "delete_everything" },
      { type: "set_formation", team: "away", formation: "2-2" },
      "nonsense",
    ]);
    expect(actions.map((a) => a.type)).toEqual(["move_player", "set_formation"]);
    expect(errors).toHaveLength(3);
  });

  it("caps the number of actions and the size of a shift", () => {
    const many = Array.from({ length: 100 }, () => ({ type: "clear_arrows" }));
    expect(validateActions(many).actions).toHaveLength(MAX_ACTIONS);
    const shift = validateActions([{ type: "shift_team", team: "home", direction: "forward", meters: 500 }]);
    expect(shift.actions[0]).toMatchObject({ meters: 15 });
  });
});

describe("applying actions", () => {
  it("moves a player and clamps raw coordinates to the pitch", () => {
    const r = applyActions(board, [{ type: "move_player", player: "H2", x: 999, y: -40 }]);
    expect(find("H2", r.board)).toMatchObject({ x: 41.5, y: -1.5 });
  });

  it("draws a pass between players and gives the ball to the receiver", () => {
    const r = applyActions(board, [
      { type: "add_arrow", from_player: "H2", to_player: "H5" },
      { type: "move_ball", to_player: "H5" },
    ]);
    expect(r.board.arrows).toHaveLength(1);
    expect(r.board.arrows[0].kind).toBe("pass");
    expect(r.board.ball.x).toBeCloseTo(find("H5").x + 1.1);
  });

  it("shifts outfield players but not the keeper", () => {
    const r = applyActions(board, [{ type: "shift_team", team: "away", direction: "forward", meters: 5 }]);
    expect(find("A1", r.board)).toEqual(find("A1"));
    expect(find("A5", r.board).x).toBeCloseTo(find("A5").x - 5);
  });

  it("reports what it skipped instead of guessing", () => {
    const r = applyActions(board, [{ type: "move_player", player: "the referee", zone: "box" }]);
    expect(r.board).toBe(board);
    expect(r.skipped).toHaveLength(1);
  });

  it("does not change the board it was given", () => {
    const before = JSON.stringify(board);
    applyActions(board, [{ type: "reset" }, { type: "set_formation", team: "home", formation: "4-0" }]);
    expect(JSON.stringify(board)).toBe(before);
  });
});
