# Futsal Tactics Board

An interactive futsal tactics board built with **React, TypeScript and Konva**. Drag players and the ball, draw runs and passes, record keyframes and play them back, save tactics offline, and type or say a coaching instruction, in any language, such as *"move the pivot to the left wing"* or *"पिवट को बॉक्स में भेजो"*. One instruction can make many changes, including a whole animated move.

The command box works three ways: with **Gemini** (function calling), with an **open-source model** through any OpenAI-compatible endpoint such as Ollama, or with a built-in **offline parser** that needs no key and no network.

![Board with a pass and two runs](docs/board.png)

## Features

- **Canvas board:** a 40 m x 20 m court drawn to scale with Konva, resized to fit any screen, with touch support.
- **Draggable tokens:** five players a side plus the ball, kept inside the court.
- **Runs and passes:** draw dashed runs and solid passes; arrow ends snap to the nearest player. Click an arrow and press Delete to remove it.
- **Formations:** 1-2-1, 2-2, 3-1 and 4-0 presets for either team.
- **Keyframes:** capture positions, then play them back with eased movement at three speeds.
- **Undo and redo** for every change, including a whole AI command as one step (Ctrl+Z, Ctrl+Shift+Z).
- **Offline save:** named tactics and an autosave in IndexedDB (Dexie); a service worker caches the app after the first visit.
- **Export:** PNG image and JSON file; JSON import is validated before it touches the board.
- **AI command:** the model can only call nine typed tools, and every call is checked before anything moves. One prompt can set up a move step by step and save a keyframe after each step, so it can be played back straight away.
- **Voice and any language:** speak a command with the microphone button (Web Speech API) in 15 languages, including Hindi, Marathi and Portuguese. With Gemini or a local model, typed commands work in any language too.
- **Import and export:** PNG, JSON export with a version number, JSON import by file picker or by dropping the file on the court. Imports are validated, capped in size and undoable.

## Try it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (Vitest)
npm run build    # type-check and build to dist/
```

Commands to try in the box:

- `move the pivot to the left wing`
- `pass from the fixo to the pivot, then the pivot runs into the box`
- `switch to 2-2 and press high`
- `their fixo drops 4 m`
- `away team goes 3-1, clear arrows`
- `add frame, pass from the fixo to the right ala, add frame, the right ala runs into the box, move the right ala to the box, add frame`, then press Play

### Using a model

Open **AI settings** (the button next to Run):

- **Gemini:** paste a key from Google AI Studio. The default model is `gemini-3.5-flash-lite`, the low-cost tier; you can change it.
- **Local model:** run Ollama with a model that supports tools (for example `ollama pull qwen2.5:7b`), then keep the base URL `http://localhost:11434/v1`. Leave the key empty. If the page is served from another origin, start Ollama with `OLLAMA_ORIGINS` set to allow it.

The key is kept in your browser's local storage and sent only to the endpoint you chose. If the model fails or returns nothing usable, the offline parser runs and the result says so.

### Languages and voice

- **With a model:** type or speak in any language or a mix such as Hinglish. The model reads the instruction and calls the same English-named tools.
- **Offline:** the built-in parser understands a fixed set of English phrases only, and says so when it can't read a command.
- **Voice:** pick the language under the command box and press Speak. Voice uses the browser's own speech recognition, which works in Chrome, Edge and Safari; Chrome and Edge send the audio to their speech service to turn it into text. The text then runs like a typed command.

## How it works

```
voice ─► text command ──► model (tools) ──┐
                │                         ├─► validateActions ─► applyDocActions ─► new tactic ─► one undo step
                └──► offline parser ──────┘
```

- `src/model/` holds pure, framework-free logic: court geometry in metres, formations, undo history, keyframe interpolation and the board actions. Everything here is unit tested.
- `src/ai/` turns text into actions: `ruleParser.ts` (offline), `llm.ts` (Gemini and OpenAI-compatible tool calling), `command.ts` (tries the model, falls back to the parser) and `speech.ts` (voice input).
- `src/store/boardStore.ts` is a Zustand store that records each change in the history.
- `src/components/` is the React and Konva UI.
- `src/storage/` is the IndexedDB repository and the JSON import/export.

A longer walkthrough of the design decisions is in [docs/walkthrough.md](docs/walkthrough.md).

## Deploying

`.github/workflows/ci.yml` runs the tests and the build on every push and pull request, and publishes `dist/` to GitHub Pages from `main`. Turn Pages on once under **Settings > Pages > Source: GitHub Actions**. The build uses relative paths, so any static host works too.

## License

MIT
