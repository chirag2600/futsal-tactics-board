import { useState } from "react";
import { DEFAULT_MODEL, type AiSettings, type Provider } from "../ai/llm";
import { useBoard } from "../store/boardStore";

export function AiSettingsDialog({ onClose }: { onClose: () => void }) {
  const saved = useBoard((s) => s.ai);
  const [draft, setDraft] = useState<AiSettings>(saved);

  const setProvider = (provider: Provider) =>
    setDraft((d) => ({
      ...d,
      provider,
      model: provider === "offline" ? d.model : provider === saved.provider ? saved.model : DEFAULT_MODEL[provider],
    }));

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="AI settings" onClick={(e) => e.stopPropagation()}>
        <h2>AI settings</h2>
        <fieldset>
          <legend>Who reads the command</legend>
          {(
            [
              ["offline", "Offline parser: no key, no network, fixed phrases"],
              ["gemini", "Gemini (Google AI Studio key)"],
              ["openai", "OpenAI-compatible endpoint, e.g. a local model in Ollama"],
            ] as [Provider, string][]
          ).map(([id, label]) => (
            <label key={id} className="radio">
              <input type="radio" name="provider" checked={draft.provider === id} onChange={() => setProvider(id)} />
              {label}
            </label>
          ))}
        </fieldset>
        {draft.provider !== "offline" && (
          <>
            <label>
              Model
              <input value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} />
            </label>
            {draft.provider === "openai" && (
              <label>
                Base URL
                <input value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} />
              </label>
            )}
            <label>
              API key {draft.provider === "openai" && "(leave empty for Ollama)"}
              <input
                type="password"
                autoComplete="off"
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              />
            </label>
            <p className="note">
              The key stays in this browser's local storage and is sent only to the endpoint above. If the model fails, the
              offline parser runs instead.
            </p>
          </>
        )}
        <div className="row">
          <button className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            onClick={() => {
              useBoard.getState().setAi(draft);
              onClose();
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
