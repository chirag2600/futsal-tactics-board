import { applyActions, type BoardAction } from "../model/actions";
import type { Board } from "../model/types";
import { askModel, type AiSettings, type FetchLike } from "./llm";
import { parseCommand } from "./ruleParser";

export type CommandSource = "offline" | "model" | "fallback";

export interface CommandResult {
  board: Board;
  actions: BoardAction[];
  source: CommandSource;
  /** One line per change that was made. */
  done: string[];
  /** What was not understood or could not be applied. */
  problems: string[];
}

/**
 * Runs one text command. With a model configured it asks the model first; if the model
 * fails or returns nothing usable, the offline parser takes over, so a command never
 * silently does nothing. The result is one new board, which the store records as a single undo step.
 */
export async function runCommand(
  text: string,
  board: Board,
  settings: AiSettings,
  fetchFn?: FetchLike,
): Promise<CommandResult> {
  const command = text.trim().slice(0, 500);
  if (!command) return { board, actions: [], source: "offline", done: [], problems: ["Type a command first."] };

  let source: CommandSource = "offline";
  let actions: BoardAction[] = [];
  const problems: string[] = [];

  if (settings.provider !== "offline") {
    try {
      const reply = await askModel(command, board, settings, fetchFn);
      actions = reply.actions;
      problems.push(...reply.errors);
      source = "model";
      if (actions.length === 0) throw new Error("The model returned no usable actions.");
    } catch (error) {
      source = "fallback";
      actions = [];
      problems.length = 0;
      problems.push(`${error instanceof Error ? error.message : "The model call failed."} Used the offline parser instead.`);
    }
  }

  if (source !== "model") {
    const parsed = parseCommand(command, board);
    actions = parsed.actions;
    for (const part of parsed.unmatched) problems.push(`I didn't understand "${part}".`);
  }

  const applied = applyActions(board, actions);
  return { board: applied.board, actions, source, done: applied.done, problems: [...problems, ...applied.skipped] };
}
