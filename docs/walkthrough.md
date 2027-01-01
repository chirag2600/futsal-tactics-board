# Walkthrough

A guide to how the board is built and why, in the order you would explain it to someone reading the code for the first time.

## 1. The model is in metres, not pixels

Every position in the app is stored in metres on a 40 m x 20 m court (`src/model/court.ts`). Pixels exist only at the edge, in `toPx` and `toMeters`, using one number: pixels per metre.

Why it matters:

- The board resizes to any screen by changing one scale factor. No saved data changes.
- Saved tactics, undo history and keyframes don't depend on the screen they were made on.
- The AI and the offline parser reason in the same units a coach uses ("drop 4 m").

`teamRelative(team, depth, side)` describes a spot from a team's own point of view: depth 0 is its own goal, 1 is the opponent's goal, side 0 is its left. Home attacks to the right, away to the left, so the same formation table works for both teams by mirroring.

## 2. State and undo

`src/store/boardStore.ts` is a Zustand store. The saved state is a `TacticDoc`: the board (players, ball, arrows) and the keyframes.

Undo (`src/model/history.ts`) keeps whole snapshots in `past`, `present` and `future` arrays. A tactic is a few dozen numbers, so snapshots are cheaper and simpler than a command pattern with inverse operations, and they can't get out of sync. The history is capped at 100 steps.

Every change goes through `commit`, so it becomes exactly one undo step:

- A drag commits once on drag end, not on every mouse move.
- An AI command that moves five players is still one step.

State updates are immutable, so a no-op returns the same object and `push` skips it.

## 3. Rendering with Konva

`src/components/Pitch.tsx` draws one `Stage` with one `Layer`:

1. Court markings in a group with `listening={false}`, so Konva skips them in hit detection.
2. Arrows, with a wide invisible hit area so thin lines are easy to click or tap.
3. Player tokens as draggable groups (circle, number, role label).
4. The ball.

Dragging: `dragBoundFunc` keeps a token on the stage while it moves. On drag end the position is converted to metres, clamped, written back to the node and committed. Writing it back matters: if the clamped value equals the old one, React would not re-render and the node would be left where the pointer dropped it.

Drawing arrows: in Run or Pass mode the stage listens to pointer down, move and up. Pointer events cover mouse, pen and touch, and `touch-action: none` stops the page from scrolling while drawing. Arrow ends snap to a player within 1.2 m.

## 4. Keyframes and playback

A keyframe (`src/model/playback.ts`) stores each token's position. Playback runs a `requestAnimationFrame` loop that asks `frameAt(frames, elapsedMs, segmentMs)` where everything is, with ease-in-out between frames.

During playback the positions go into a separate `preview` field, not into the board. So playback never creates undo steps, and stopping it leaves the board exactly as it was. Editing is locked while it plays.

## 5. The AI command

The key design choice: **the model never edits the board**. It can only call nine typed tools (`move_player`, `move_ball`, `set_formation`, `add_arrow`, `shift_team`, `clear_arrows`, `reset`, `add_keyframe`, `clear_keyframes`), defined once in `src/ai/llm.ts` and sent to either provider.

Flow (`src/ai/command.ts`):

1. With a provider set, the command and a text description of the board go to the model with the tool list. Gemini gets `functionDeclarations` with `mode: ANY`; OpenAI-compatible servers get `tools` with `tool_choice: required`.
2. The tool calls are turned into action objects and checked by `validateActions`: unknown tools are dropped, required fields are checked, numbers are clamped, and there are at most 20 actions.
3. `applyDocActions` applies them in order to a copy of the tactic and reports what it did and what it skipped ("I couldn't tell which player 'the referee' is"). Board actions go through `applyActions`; the two keyframe actions work on the keyframe list. Because order is kept, one prompt can build a whole move: starting positions, `add_keyframe`, the next changes, `add_keyframe` again. The system prompt asks the model to do exactly that when a coach describes a sequence.
4. If the model call fails, times out (20 s) or returns nothing usable, the offline parser handles the same text, and the result says so.

Any language: the system prompt tells the model the instruction may be in any language or a mix, while tool arguments stay in English. So a Hindi or Portuguese instruction produces the same tool calls as an English one, and nothing downstream changes. The offline parser is English-only and says so when a non-English command fails.

Voice (`src/ai/speech.ts`): the browser's Web Speech API turns speech into text in the language picked under the command box, showing partial text while you speak. The final text runs through the same pipeline as a typed command, so voice needed no new AI code. The module takes the window object as a parameter, which makes it testable with a fake recognizer.

Why zones instead of coordinates: models are unreliable with raw numbers but good with words. A zone such as "left wing" or "high right" is resolved in code (`resolveZone`), from the moving team's point of view. Any part the zone doesn't mention keeps its current value, so "left wing" keeps the pivot's depth and only changes the side.

The offline parser (`src/ai/ruleParser.ts`) splits a command into clauses on commas, "then" and "and" followed by a verb, then tries a list of regular-expression matchers in order. Each clause sees the board as the previous clauses left it, so "pass to the pivot, then the pivot runs into the box" starts the run from where the ball arrived.

Safety details:

- The API key is kept in the browser's local storage, sent in a header (not the URL), and only to the chosen endpoint.
- The service worker caches only same-origin GET requests, so model calls are never cached.
- Imported JSON goes through `parseTacticFile`, which keeps only known players and valid numbers, refuses files over 1 MB or from a newer file version, and caps arrows and keyframes. An import is one undo step, so a wrong file is one Undo away.

## 6. Offline storage

`src/storage/dexieRepo.ts` stores named tactics and an autosave in IndexedDB through Dexie, behind a small `TacticRepo` interface. If IndexedDB is blocked (some sandboxed previews), the app falls back to an in-memory repo and says so. Tests use the memory version.

## 7. Tests

`npm test` runs Vitest on the pure logic: geometry, formations, history, playback, action validation and application, the parser, model reply parsing with a mocked `fetch`, the fallback path, and file import. Each example command in the README has a test.

## 8. What I'd add next

- Drawing tools: free-hand lines, zones and text labels.
- Per-keyframe arrows, so arrows appear and disappear during playback.
- Templates: saved starting set-ups such as corners, kick-ins and power play.
- Video export of a playback (MediaRecorder on the canvas stream).
- Sharing a tactic by link.

## Questions to be ready for

- **Why Konva and not plain canvas or SVG?** Konva gives a scene graph, hit detection, drag and drop and touch on top of canvas, so the app stays fast with many shapes while the code stays declarative through react-konva. SVG would also work at this size; canvas scales better to animation and hundreds of shapes, and exports to PNG directly.
- **How do you stop the model doing something harmful?** It can only call the listed tools; every argument is validated and clamped; unknown tools are dropped; and one undo reverts the whole command.
- **What happens offline?** The app is cached by the service worker, tactics are in IndexedDB, and commands fall back to the rule parser.
- **How would this scale to a real product?** Move the model call to a small server so keys aren't in the browser, add accounts and sync on top of the same repo interface, and add end-to-end tests with Playwright.
