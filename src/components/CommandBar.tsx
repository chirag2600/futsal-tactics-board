import { useState } from "react";
import { runCommand, type CommandResult } from "../ai/command";
import { useBoard } from "../store/boardStore";

const EXAMPLES = [
  "move the pivot to the left wing",
  "pass from the fixo to the pivot, then the pivot runs into the box",
  "switch to 2-2 and press high",
  "their fixo drops 4 m",
];

const SOURCE_LABEL: Record<CommandResult["source"], string> = {
  offline: "offline parser",
  model: "model",
  fallback: "offline parser (model failed)",
};

export function CommandBar({ locked, onOpenSettings }: { locked: boolean; onOpenSettings: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CommandResult | null>(null);
  const ai = useBoard((s) => s.ai);

  async function submit(command: string) {
    if (busy || locked) return;
    setBusy(true);
    try {
      const board = useBoard.getState().history.present.board;
      const r = await runCommand(command, board, ai);
      if (r.board !== board) useBoard.getState().setBoard(r.board);
      setResult(r);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="command" aria-label="AI command">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tell the board what to do, e.g. move the pivot to the left wing"
          aria-label="Command"
          maxLength={500}
          disabled={locked}
        />
        <button type="submit" disabled={busy || locked || !text.trim()}>
          {busy ? "Thinking…" : "Run"}
        </button>
        <button type="button" className="ghost" onClick={onOpenSettings} title="AI settings">
          {ai.provider === "offline" ? "Offline" : ai.provider === "gemini" ? "Gemini" : "Local model"} ⚙
        </button>
      </form>
      <div className="examples">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            className="chip"
            disabled={locked || busy}
            onClick={() => {
              setText(ex);
              void submit(ex);
            }}
          >
            {ex}
          </button>
        ))}
      </div>
      {result && (
        <div className="result" role="status">
          <span className="source">via {SOURCE_LABEL[result.source]}</span>
          {result.done.map((d, i) => (
            <div key={`d${i}`} className="ok">
              {d}
            </div>
          ))}
          {result.problems.map((p, i) => (
            <div key={`p${i}`} className="warn">
              {p}
            </div>
          ))}
          {result.done.length > 0 && <div className="hint">One Undo reverts the whole command.</div>}
        </div>
      )}
    </section>
  );
}
