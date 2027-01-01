import { applyActions, type BoardAction } from "./actions";
import { captureFrame } from "./playback";
import type { TacticDoc } from "./types";

/** Keyframes live on the whole tactic, not on the board, so these two actions are handled here. */
export type DocAction = BoardAction | { type: "add_keyframe" } | { type: "clear_keyframes" };

export const MAX_FRAMES = 20;

export interface DocResult {
  doc: TacticDoc;
  done: string[];
  skipped: string[];
}

/**
 * Applies a list of actions in order. This is what lets one prompt build a whole move:
 * set the start, add a keyframe, move players, add another keyframe, and so on.
 */
export function applyDocActions(start: TacticDoc, actions: DocAction[]): DocResult {
  let doc = start;
  const done: string[] = [];
  const skipped: string[] = [];
  for (const action of actions) {
    if (action.type === "add_keyframe") {
      if (doc.frames.length >= MAX_FRAMES) {
        skipped.push(`A tactic can hold ${MAX_FRAMES} keyframes at most.`);
        continue;
      }
      doc = { ...doc, frames: [...doc.frames, captureFrame(doc.board)] };
      done.push(`Added keyframe ${doc.frames.length}.`);
    } else if (action.type === "clear_keyframes") {
      doc = { ...doc, frames: [] };
      done.push("Cleared the keyframes.");
    } else {
      const r = applyActions(doc.board, [action]);
      if (r.board !== doc.board) doc = { ...doc, board: r.board };
      done.push(...r.done);
      skipped.push(...r.skipped);
    }
  }
  return { doc, done, skipped };
}
