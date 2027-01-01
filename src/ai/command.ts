import type { DocAction } from "../model/docActions";
import { applyDocActions } from "../model/docActions";
import type { TacticDoc } from "../model/types";
import { askModel, type AiSettings, type FetchLike } from "./llm";
import { parseCommand } from "./ruleParser";

export type CommandSource = "offline" | "model" | "fallback";

export interface CommandResult {
  doc: TacticDoc;
  actions: DocAction[];
  source: CommandSource;
  /** One line per change that was made. */
  done: string[];
  /** What was not understood or could not be applied. */
  problems: string[];
}

const NON_ENGLISH = /[^\u0000-\u007f]/;

/**
 * Runs one text or voice command against the whole tactic (board and keyframes).
 * With a model configured it asks the model first; if the model fails or returns nothing
 * usable, the offline parser takes over, so a command never silently does nothing.
 * The result is one new tactic, which the store records as a single undo step.
 */
export async function runCommand(
  text: string,
  doc: TacticDoc,
  settings: AiSettings,
  fetchFn?: FetchLike,
): Promise<CommandResult> {
  const command = text.trim().slice(0, 1000);
  if (!command) return { doc, actions: [], source: "offline", done: [], problems: ["Type a command first."] };

  let source: CommandSource = "offline";
  let actions: DocAction[] = [];
  const problems: string[] = [];

  if (settings.provider !== "offline") {
    try {
      const reply = await askModel(command, doc.board, settings, fetchFn);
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
    const parsed = parseCommand(command, doc.board);
    actions = parsed.actions;
    for (const part of parsed.unmatched) problems.push(`I didn't understand "${part}".`);
    if (parsed.unmatched.length > 0 && NON_ENGLISH.test(command)) {
      problems.push("The offline parser only knows English phrases. For other languages, choose Gemini or a local model in AI settings.");
    }
  }

  const applied = applyDocActions(doc, actions);
  return { doc: applied.doc, actions, source, done: applied.done, problems: [...problems, ...applied.skipped] };
}
