import { FORMATIONS, type Formation, type TeamId } from "../model/types";
import { canRedo, canUndo } from "../model/history";
import { useBoard, type Mode } from "../store/boardStore";

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "select", label: "Move", hint: "Drag players and the ball (V)" },
  { id: "run", label: "Draw run", hint: "Drag to draw a dashed run (R)" },
  { id: "pass", label: "Draw pass", hint: "Drag from one player to another for a pass (P)" },
];

interface ToolbarProps {
  locked: boolean;
  onExportPng: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
}

export function Toolbar({ locked, onExportPng, onExportJson, onImportJson }: ToolbarProps) {
  const mode = useBoard((s) => s.mode);
  const history = useBoard((s) => s.history);
  const selectedArrowId = useBoard((s) => s.selectedArrowId);
  const { setMode, undo, redo, setFormation, clearArrows, resetBoard, deleteArrow } = useBoard.getState();

  const formation = (team: TeamId) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (e.target.value) setFormation(team, e.target.value as Formation);
    e.target.value = "";
  };

  return (
    <div className="toolbar" role="toolbar" aria-label="Board tools">
      <div className="group" role="radiogroup" aria-label="Tool">
        {MODES.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={mode === m.id}
            className={mode === m.id ? "active" : ""}
            title={m.hint}
            disabled={locked}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="group">
        <button onClick={undo} disabled={locked || !canUndo(history)} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button onClick={redo} disabled={locked || !canRedo(history)} title="Redo (Ctrl+Shift+Z)">
          Redo
        </button>
      </div>
      <div className="group">
        <select aria-label="Home formation" onChange={formation("home")} disabled={locked} defaultValue="">
          <option value="">Home shape…</option>
          {FORMATIONS.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <select aria-label="Away formation" onChange={formation("away")} disabled={locked} defaultValue="">
          <option value="">Away shape…</option>
          {FORMATIONS.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      <div className="group">
        {selectedArrowId && (
          <button onClick={() => deleteArrow(selectedArrowId)} title="Delete the selected arrow (Delete)">
            Delete arrow
          </button>
        )}
        <button onClick={clearArrows} disabled={locked}>
          Clear arrows
        </button>
        <button onClick={resetBoard} disabled={locked}>
          Reset
        </button>
      </div>
      <div className="group">
        <button onClick={onExportPng}>PNG</button>
        <button onClick={onExportJson}>Export</button>
        <label className="button">
          Import
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportJson(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>
    </div>
  );
}
