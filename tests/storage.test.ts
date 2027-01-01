import { describe, expect, it } from "vitest";
import { parseTacticFile, serializeTactic } from "../src/storage/docFile";
import { AUTOSAVE_NAME, memoryRepo } from "../src/storage/repo";
import { initialBoard } from "../src/model/formations";
import { captureFrame } from "../src/model/playback";

describe("tactic files", () => {
  it("round-trips a tactic through JSON", () => {
    const board = { ...initialBoard(), arrows: [{ id: "arrow1", kind: "pass" as const, from: { x: 5, y: 5 }, to: { x: 10, y: 8 } }] };
    const doc = { board, frames: [captureFrame(board)] };
    expect(parseTacticFile(serializeTactic(doc))).toEqual(doc);
  });

  it("rejects files that aren't tactics and cleans bad values", () => {
    expect(() => parseTacticFile("not json")).toThrow();
    expect(() => parseTacticFile('{"hello":1}')).toThrow();
    const doc = parseTacticFile(JSON.stringify({ board: { players: [{ id: "H5", x: 1e9, y: "x" }, { id: "Z9", x: 1, y: 1 }] } }));
    expect(doc.board.players).toHaveLength(10);
    expect(doc.board.players.find((p) => p.id === "H5")).toMatchObject({ x: initialBoard().players[4].x });
  });
});

describe("memory repo", () => {
  it("saves, lists newest first, hides the autosave and deletes", async () => {
    const repo = memoryRepo();
    const doc = { board: initialBoard(), frames: [] };
    await repo.put({ name: "A", doc, updatedAt: 1 });
    await repo.put({ name: "B", doc, updatedAt: 2 });
    await repo.put({ name: AUTOSAVE_NAME, doc, updatedAt: 3 });
    expect((await repo.list()).map((t) => t.name)).toEqual(["B", "A"]);
    await repo.remove("A");
    expect((await repo.list()).map((t) => t.name)).toEqual(["B"]);
    expect(await repo.get(AUTOSAVE_NAME)).toBeDefined();
  });
});
