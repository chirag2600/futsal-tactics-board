import { describe, expect, it } from "vitest";
import { clampToPitch, COURT, teamRelative, toMeters, toPx, toTeamRelative, viewportForWidth } from "../src/model/court";
import { applyFormation, formationPlayers, initialBoard } from "../src/model/formations";
import { canRedo, canUndo, createHistory, HISTORY_LIMIT, push, redo, undo } from "../src/model/history";
import { applyFrame, captureFrame, frameAt, interpolateFrames, playbackDuration } from "../src/model/playback";
import { FORMATIONS } from "../src/model/types";

describe("court geometry", () => {
  it("converts metres to pixels and back", () => {
    const v = viewportForWidth(880); // 20 px per metre
    expect(v.scale).toBe(20);
    const p = { x: 12.5, y: 7.25 };
    expect(toMeters(toPx(p, v), v)).toEqual(p);
  });

  it("keeps points on the court plus its run-off", () => {
    expect(clampToPitch({ x: -10, y: 50 })).toEqual({ x: -1.5, y: 21.5 });
    expect(clampToPitch({ x: 20, y: 10 })).toEqual({ x: 20, y: 10 });
  });

  it("mirrors team-relative positions for the away team", () => {
    expect(teamRelative("home", 1, 0)).toEqual({ x: 40, y: 0 });
    expect(teamRelative("away", 1, 0)).toEqual({ x: 0, y: 20 });
    const p = { x: 30, y: 4 };
    const rel = toTeamRelative("away", p);
    expect(teamRelative("away", rel.depth, rel.side)).toEqual(p);
  });
});

describe("formations", () => {
  it("places five players per team inside the court for every formation", () => {
    for (const f of FORMATIONS) {
      for (const team of ["home", "away"] as const) {
        const players = formationPlayers(team, f);
        expect(players).toHaveLength(5);
        for (const p of players) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(COURT.length);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(COURT.width);
        }
      }
    }
  });

  it("keeps each team in its own half at kick-off, keepers in goal", () => {
    const board = initialBoard();
    const homeKeeper = board.players.find((p) => p.id === "H1")!;
    const awayKeeper = board.players.find((p) => p.id === "A1")!;
    expect(homeKeeper.x).toBeLessThan(3);
    expect(awayKeeper.x).toBeGreaterThan(37);
  });

  it("moves only the chosen team", () => {
    const board = initialBoard();
    const next = applyFormation(board, "home", "2-2");
    expect(next.players.filter((p) => p.team === "away")).toEqual(board.players.filter((p) => p.team === "away"));
    expect(next.players.find((p) => p.id === "H5")).not.toEqual(board.players.find((p) => p.id === "H5"));
  });
});

describe("undo and redo history", () => {
  it("undoes and redoes in order", () => {
    let h = createHistory(1);
    h = push(h, 2);
    h = push(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    expect(h.present).toBe(2);
    expect(canRedo(h)).toBe(true);
  });

  it("drops redo steps after a new change", () => {
    let h = push(push(createHistory("a"), "b"), "c");
    h = push(undo(h), "d");
    expect(h.future).toEqual([]);
    expect(h.past).toEqual(["a", "b"]);
  });

  it("ignores no-op pushes and caps its length", () => {
    let h = createHistory(0);
    expect(push(h, 0)).toBe(h);
    for (let i = 1; i <= HISTORY_LIMIT + 50; i++) h = push(h, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });
});

describe("keyframe playback", () => {
  const board = initialBoard();
  const a = captureFrame(board);
  const moved = { ...board, ball: { x: 30, y: 5 }, players: board.players.map((p) => (p.id === "H5" ? { ...p, x: 36 } : p)) };
  const b = captureFrame(moved);

  it("starts at the first frame and ends at the second", () => {
    expect(interpolateFrames(a, b, 0).ball).toEqual(a.ball);
    expect(interpolateFrames(a, b, 1).ball).toEqual(b.ball);
  });

  it("is halfway at the middle of a segment", () => {
    const mid = interpolateFrames(a, b, 0.5);
    expect(mid.ball.x).toBeCloseTo(25);
    expect(mid.players.H5.x).toBeCloseTo((a.players.H5.x + 36) / 2);
  });

  it("walks through several frames by time", () => {
    const c = captureFrame({ ...moved, ball: { x: 38, y: 10 } });
    expect(playbackDuration(3, 1000)).toBe(2000);
    expect(frameAt([a, b, c], 1000, 1000)!.ball).toEqual(b.ball);
    expect(frameAt([a, b, c], 5000, 1000)!.ball).toEqual(c.ball);
    expect(frameAt([a], 0, 1000)).toBeNull();
  });

  it("applies a frame to the board", () => {
    expect(applyFrame(board, b).ball).toEqual({ x: 30, y: 5 });
  });
});
