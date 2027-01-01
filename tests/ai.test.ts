import { describe, expect, it, vi } from "vitest";
import { parseCommand, splitClauses } from "../src/ai/ruleParser";
import { askModel, DEFAULT_SETTINGS, parseGeminiResponse, parseOpenAiResponse, TOOLS } from "../src/ai/llm";
import { runCommand } from "../src/ai/command";
import { applyActions } from "../src/model/actions";
import { initialBoard } from "../src/model/formations";

const board = initialBoard();
const find = (id: string, b = board) => b.players.find((p) => p.id === id)!;

describe("offline parser", () => {
  it("splits commands on commas, 'then' and 'and <verb>'", () => {
    expect(splitClauses("Switch to 2-2 and press high, then clear arrows.")).toEqual([
      "switch to 2-2",
      "press high",
      "clear arrows",
    ]);
  });

  it("moves the pivot to the left wing", () => {
    const { actions, unmatched } = parseCommand("move the pivot to the left wing", board);
    expect(unmatched).toEqual([]);
    const after = applyActions(board, actions).board;
    expect(find("H5", after).y).toBeLessThan(4);
  });

  it("handles a pass followed by a run from the new position", () => {
    const { actions } = parseCommand("pass from the fixo to the pivot, then the pivot runs into the box", board);
    expect(actions.map((a) => a.type)).toEqual(["add_arrow", "move_ball", "add_arrow"]);
    const after = applyActions(board, actions).board;
    expect(after.arrows.map((a) => a.kind)).toEqual(["pass", "run"]);
    expect(after.arrows[1].to.x).toBeGreaterThan(34);
  });

  it("passes from whoever is nearest the ball when no passer is named", () => {
    const { actions } = parseCommand("play it to the right ala", board);
    expect(actions[0]).toMatchObject({ type: "add_arrow", to_player: "H4" });
  });

  it("understands formations, pressing and dropping for either team", () => {
    const { actions } = parseCommand("switch to 2-2 and press high; their fixo drops 4 m", board);
    expect(actions).toEqual([
      { type: "set_formation", team: "home", formation: "2-2" },
      { type: "shift_team", team: "home", direction: "forward", meters: 5 },
      { type: "move_player", player: "A2", x: find("A2").x + 4, y: find("A2").y },
    ]);
  });

  it("lets a whole team drop off", () => {
    const { actions } = parseCommand("away team drops back 6 m", board);
    expect(actions).toEqual([{ type: "shift_team", team: "away", direction: "back", meters: 6 }]);
  });

  it("reports the parts it didn't understand", () => {
    const { actions, unmatched } = parseCommand("reset, then do a backflip", board);
    expect(actions).toEqual([{ type: "reset" }]);
    expect(unmatched).toEqual(["do a backflip"]);
  });
});

describe("model replies", () => {
  it("reads Gemini function calls", () => {
    const calls = parseGeminiResponse({
      candidates: [
        {
          content: {
            parts: [{ text: "ok" }, { functionCall: { name: "move_player", args: { player: "H5", zone: "box" } } }],
          },
        },
      ],
    });
    expect(calls).toEqual([{ name: "move_player", args: { player: "H5", zone: "box" } }]);
  });

  it("reads OpenAI-style tool calls and JSON-in-text replies", () => {
    const tools = parseOpenAiResponse({
      choices: [{ message: { tool_calls: [{ function: { name: "clear_arrows", arguments: "{}" } }] } }],
    });
    expect(tools).toEqual([{ name: "clear_arrows", args: {} }]);
    const text = parseOpenAiResponse({
      choices: [{ message: { content: 'Sure: {"actions":[{"type":"reset"}]}' } }],
    });
    expect(text).toEqual([{ name: "reset", args: { type: "reset" } }]);
  });

  it("sends tools and the board to Gemini, with the key in a header", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ functionCall: { name: "set_formation", args: { team: "away", formation: "3-1" } } }] } }],
        }),
      ),
    );
    const result = await askModel("their team goes 3-1", board, { ...DEFAULT_SETTINGS, provider: "gemini", apiKey: "test-key" }, fetchFn);
    expect(result.actions).toEqual([{ type: "set_formation", team: "away", formation: "3-1" }]);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(init.body));
    expect(body.tools[0].functionDeclarations).toHaveLength(TOOLS.length);
    expect(body.systemInstruction.parts[0].text).toContain("H5: home pivot");
  });
});

describe("running a command", () => {
  it("works offline with no settings", async () => {
    const r = await runCommand("move the pivot to the left wing", board, DEFAULT_SETTINGS);
    expect(r.source).toBe("offline");
    expect(r.done).toHaveLength(1);
  });

  it("falls back to the offline parser when the model call fails", async () => {
    const failing = vi.fn(async () => new Response("nope", { status: 500 }));
    const r = await runCommand("clear arrows", board, { ...DEFAULT_SETTINGS, provider: "openai" }, failing);
    expect(r.source).toBe("fallback");
    expect(r.problems[0]).toContain("HTTP 500");
    expect(r.done).toEqual(["Cleared the arrows."]);
  });

  it("ignores a model that asks for actions that don't exist", async () => {
    const rogue = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: "delete_database", arguments: "{}" } }] } }] })),
    );
    const r = await runCommand("move the pivot to the box", board, { ...DEFAULT_SETTINGS, provider: "openai" }, rogue);
    expect(r.source).toBe("fallback");
    expect(find("H5", r.board).x).toBeGreaterThan(34);
  });
});

describe("README examples", () => {
  it.each([
    "move the pivot to the left wing",
    "pass from the fixo to the pivot, then the pivot runs into the box",
    "switch to 2-2 and press high",
    "their fixo drops 4 m",
    "away team goes 3-1, clear arrows",
  ])("understands %s", (command) => {
    expect(parseCommand(command, board).unmatched).toEqual([]);
  });
});
