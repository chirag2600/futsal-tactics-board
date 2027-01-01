import { validateActions } from "../model/actions";
import type { DocAction } from "../model/docActions";
import { ROLE_LABEL } from "../model/formations";
import type { Board } from "../model/types";
import { FORMATIONS } from "../model/types";

/**
 * Language model support. The model never edits the board directly: it can only call the
 * tools below, and every call goes through validateActions before anything moves.
 *
 * Two providers:
 *  - Gemini, through Google's generateContent REST endpoint with function calling.
 *  - Any OpenAI-compatible chat endpoint with tools, which covers a local open-source
 *    model in Ollama (http://localhost:11434/v1) as well as hosted open-model APIs.
 */
export type Provider = "offline" | "gemini" | "openai";

export interface AiSettings {
  provider: Provider;
  /** Stored only in this browser's localStorage. */
  apiKey: string;
  model: string;
  /** For the OpenAI-compatible provider. */
  baseUrl: string;
  /** Language the microphone listens for, as a BCP 47 tag such as hi-IN. */
  voiceLang: string;
}

export const DEFAULT_SETTINGS: AiSettings = {
  provider: "offline",
  apiKey: "",
  model: "gemini-3.5-flash-lite",
  baseUrl: "http://localhost:11434/v1",
  voiceLang: "en-IN",
};

export const DEFAULT_MODEL: Record<Exclude<Provider, "offline">, string> = {
  gemini: "gemini-3.5-flash-lite",
  openai: "qwen2.5:7b",
};

interface ToolSchema {
  name: DocAction["type"];
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description?: string; enum?: string[] }>;
    required?: string[];
  };
}

const PLAYER = { type: "string", description: "Player id such as H5 or A2." };
const TEAM = { type: "string", enum: ["home", "away"] };
const ZONE = {
  type: "string",
  description:
    "Zone from the moving team's point of view, e.g. 'left wing', 'high right', 'box', 'halfway', 'own box', 'deep centre'. Parts left out keep the player's current value.",
};

export const TOOLS: ToolSchema[] = [
  {
    name: "move_player",
    description: "Move one player to a zone, or to exact x/y metres.",
    parameters: {
      type: "object",
      properties: {
        player: PLAYER,
        zone: ZONE,
        x: { type: "number", description: "Metres along the length, 0-40." },
        y: { type: "number", description: "Metres across the width, 0-20." },
      },
      required: ["player"],
    },
  },
  {
    name: "move_ball",
    description: "Move the ball to a player's feet, a zone (home team's view) or exact x/y metres.",
    parameters: {
      type: "object",
      properties: { to_player: PLAYER, zone: ZONE, x: { type: "number" }, y: { type: "number" } },
    },
  },
  {
    name: "set_formation",
    description: "Put a whole team into a preset formation.",
    parameters: {
      type: "object",
      properties: { team: TEAM, formation: { type: "string", enum: [...FORMATIONS] } },
      required: ["team", "formation"],
    },
  },
  {
    name: "add_arrow",
    description: "Draw a pass (to a player) or a run (to a zone). Arrows show intent and do not move anyone.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["run", "pass"] },
        from_player: PLAYER,
        to_player: PLAYER,
        to_zone: ZONE,
      },
      required: ["from_player"],
    },
  },
  {
    name: "shift_team",
    description: "Shift every outfield player of a team, e.g. forward 5 m to press high.",
    parameters: {
      type: "object",
      properties: {
        team: TEAM,
        direction: { type: "string", enum: ["forward", "back", "left", "right"] },
        meters: { type: "number" },
      },
      required: ["team", "direction"],
    },
  },
  { name: "clear_arrows", description: "Remove all arrows.", parameters: { type: "object", properties: {} } },
  { name: "reset", description: "Reset the board to kick-off positions.", parameters: { type: "object", properties: {} } },
  {
    name: "add_keyframe",
    description:
      "Save where everyone is now as the next keyframe. Call it between steps of a described move so the move can be played back.",
    parameters: { type: "object", properties: {} },
  },
  { name: "clear_keyframes", description: "Remove all keyframes.", parameters: { type: "object", properties: {} } },
];

/** A short plain-text picture of the board for the model. */
export function describeBoard(board: Board): string {
  const lines = board.players.map(
    (p) =>
      `${p.id}: ${p.team} ${ROLE_LABEL[p.role].toLowerCase()} #${p.number} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`,
  );
  return [...lines, `Ball at (${board.ball.x.toFixed(1)}, ${board.ball.y.toFixed(1)})`, `Arrows: ${board.arrows.length}`].join(
    "\n",
  );
}

export function systemPrompt(board: Board): string {
  return [
    "You control a futsal tactics board. Turn the coach's instruction into tool calls.",
    "The court is 40 m long (x) and 20 m wide (y). Home attacks towards x = 40; its left is y = 0.",
    "Away attacks towards x = 0; its left is y = 20. Roles: keeper, fixo (last defender), left ala, right ala, pivot.",
    "'Their', 'opponents' or 'away' means the away team; otherwise assume home.",
    "The coach may write or speak in any language or script, or mix languages (for example Hindi, Marathi, Hinglish, Spanish, Portuguese, Arabic). Understand it and act; zone names in tool arguments stay in English.",
    "Make every change the coach describes, in order, using as many tool calls as needed.",
    "When the coach describes a sequence or a move to animate, first set the starting positions and call add_keyframe, then make each next step's changes and call add_keyframe again after each step.",
    "Prefer zones over raw coordinates. Use only the tools. Do not invent players.",
    "",
    "Current board:",
    describeBoard(board),
  ].join("\n");
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface LlmResult {
  actions: DocAction[];
  errors: string[];
}

/** Turns raw tool calls (name + args) into checked actions. */
export function toolCallsToActions(calls: { name: string; args: unknown }[]): LlmResult {
  const raw = calls.map((c) => ({ ...(c.args && typeof c.args === "object" ? c.args : {}), type: c.name }));
  return validateActions(raw);
}

export function parseGeminiResponse(json: unknown): { name: string; args: unknown }[] {
  const parts = (json as { candidates?: { content?: { parts?: unknown[] } }[] })?.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((p) => (p as { functionCall?: { name: string; args: unknown } }).functionCall)
    .filter((c): c is { name: string; args: unknown } => !!c && typeof c.name === "string");
}

export function parseOpenAiResponse(json: unknown): { name: string; args: unknown }[] {
  const message = (json as { choices?: { message?: Record<string, unknown> }[] })?.choices?.[0]?.message ?? {};
  const toolCalls = (message.tool_calls as { function?: { name: string; arguments: string } }[] | undefined) ?? [];
  const calls = toolCalls
    .map((t) => t.function)
    .filter((f): f is { name: string; arguments: string } => !!f)
    .map((f) => ({ name: f.name, args: safeJson(f.arguments) }));
  if (calls.length > 0) return calls;
  // Some small local models answer with JSON text instead of tool calls.
  const content = typeof message.content === "string" ? message.content : "";
  const parsed = safeJson(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1));
  const list = (parsed as { actions?: unknown[] })?.actions;
  return Array.isArray(list)
    ? list.map((a) => ({ name: String((a as { type?: string }).type), args: a }))
    : [];
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function post(fetchFn: FetchLike, url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`The model returned HTTP ${res.status}.`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function askModel(
  command: string,
  board: Board,
  settings: AiSettings,
  fetchFn: FetchLike = (u, i) => fetch(u, i),
): Promise<LlmResult> {
  if (settings.provider === "gemini") {
    if (!settings.apiKey) throw new Error("Add a Gemini API key in AI settings.");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`;
    const json = await post(fetchFn, url, { "x-goog-api-key": settings.apiKey }, {
      systemInstruction: { parts: [{ text: systemPrompt(board) }] },
      contents: [{ role: "user", parts: [{ text: command }] }],
      tools: [{ functionDeclarations: TOOLS }],
      toolConfig: { functionCallingConfig: { mode: "ANY" } },
      generationConfig: { temperature: 0 },
    });
    return toolCallsToActions(parseGeminiResponse(json));
  }
  if (settings.provider === "openai") {
    const url = `${settings.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const headers: Record<string, string> = settings.apiKey ? { Authorization: `Bearer ${settings.apiKey}` } : {};
    const json = await post(fetchFn, url, headers, {
      model: settings.model,
      temperature: 0,
      messages: [
        { role: "system", content: systemPrompt(board) },
        { role: "user", content: command },
      ],
      tools: TOOLS.map((t) => ({ type: "function", function: t })),
      tool_choice: "required",
    });
    return toolCallsToActions(parseOpenAiResponse(json));
  }
  return { actions: [], errors: [] };
}
