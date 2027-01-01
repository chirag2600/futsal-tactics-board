import { useRef, useState } from "react";
import { runCommand, type CommandResult } from "../ai/command";
import { listen, speechSupported, VOICE_LANGUAGES } from "../ai/speech";
import { useBoard } from "../store/boardStore";

const EXAMPLES = [
  "move the pivot to the left wing",
  "pass from the fixo to the pivot, then the pivot runs into the box",
  "add frame, switch to 2-2 and press high, add frame",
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
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [result, setResult] = useState<CommandResult | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const ai = useBoard((s) => s.ai);
  const canListen = speechSupported();

  async function submit(command: string) {
    if (busy || locked || !command.trim()) return;
    setBusy(true);
    try {
      const doc = useBoard.getState().history.present;
      const r = await runCommand(command, doc, ai);
      if (r.doc !== doc) useBoard.getState().commit(() => r.doc);
      setResult(r);
    } finally {
      setBusy(false);
    }
  }

  function toggleVoice() {
    if (listening) {
      stopRef.current?.();
      return;
    }
    setVoiceError(null);
    setListening(true);
    stopRef.current = listen(ai.voiceLang, {
      onPartial: setText,
      onFinal: (spoken) => {
        setText(spoken);
        void submit(spoken);
      },
      onError: setVoiceError,
      onEnd: () => {
        setListening(false);
        stopRef.current = null;
      },
    });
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
          placeholder={listening ? "Listening…" : "Type or say what should happen, in any language"}
          aria-label="Command"
          maxLength={1000}
          disabled={locked}
        />
        <button
          type="button"
          className={listening ? "active" : ""}
          onClick={toggleVoice}
          disabled={locked || busy || !canListen}
          aria-pressed={listening}
          title={canListen ? "Speak a command" : "Voice input needs Chrome, Edge or Safari"}
        >
          {listening ? "Stop" : "🎤 Speak"}
        </button>
        <button type="submit" disabled={busy || locked || !text.trim()}>
          {busy ? "Thinking…" : "Run"}
        </button>
      </form>
      <div className="command-settings">
        <label>
          Voice language
          <select
            value={ai.voiceLang}
            onChange={(e) => useBoard.getState().setAi({ ...ai, voiceLang: e.target.value })}
            disabled={listening}
          >
            {VOICE_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ghost" onClick={onOpenSettings} title="AI settings">
          AI: {ai.provider === "offline" ? "offline parser" : ai.provider === "gemini" ? "Gemini" : "local model"} ⚙
        </button>
      </div>
      {voiceError && <div className="warn small">{voiceError}</div>}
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
