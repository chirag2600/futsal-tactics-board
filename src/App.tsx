import { useEffect, useRef, useState } from "react";
import type Konva from "konva";
import { Pitch } from "./components/Pitch";
import { Toolbar } from "./components/Toolbar";
import { CommandBar } from "./components/CommandBar";
import { FramesPanel } from "./components/FramesPanel";
import { SavedPanel } from "./components/SavedPanel";
import { AiSettingsDialog } from "./components/AiSettingsDialog";
import { viewportForWidth } from "./model/court";
import { frameAt, playbackDuration } from "./model/playback";
import { useBoard } from "./store/boardStore";
import { openRepo } from "./storage/dexieRepo";
import { AUTOSAVE_NAME, type TacticRepo } from "./storage/repo";
import { describeDoc, exportFileName, readTacticFile, serializeTactic } from "./storage/docFile";

/** Embedded previews (an iframe) often block downloads, so there the export opens in a dialog instead. */
const embedded = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

type ExportView = { kind: "png"; url: string } | { kind: "json"; text: string } | null;

function download(filename: string, href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
}

export default function App() {
  const doc = useBoard((s) => s.history.present);
  const preview = useBoard((s) => s.preview);
  const mode = useBoard((s) => s.mode);
  const selectedArrowId = useBoard((s) => s.selectedArrowId);
  const store = useBoard.getState();

  const stageRef = useRef<Konva.Stage>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [repo, setRepo] = useState<TacticRepo | null>(null);
  const [playing, setPlaying] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [exportView, setExportView] = useState<ExportView>(null);
  const [dragOver, setDragOver] = useState(false);

  // Fit the court to the space available, on phones too.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.floor(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Open storage and restore the last session.
  useEffect(() => {
    void openRepo().then(async (r) => {
      setRepo(r);
      const last = await r.get(AUTOSAVE_NAME);
      if (last) useBoard.getState().loadDoc(last.doc);
    });
  }, []);

  // Autosave half a second after the last change.
  useEffect(() => {
    if (!repo) return;
    const t = setTimeout(() => void repo.put({ name: AUTOSAVE_NAME, doc, updatedAt: Date.now() }), 500);
    return () => clearTimeout(t);
  }, [doc, repo]);

  // Playback: interpolate between keyframes on every animation frame.
  useEffect(() => {
    if (!playing) return;
    const { frames } = useBoard.getState().history.present;
    const segmentMs = useBoard.getState().segmentMs;
    const total = playbackDuration(frames.length, segmentMs);
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      useBoard.getState().setPreview(frameAt(frames, elapsed, segmentMs));
      if (elapsed < total) raf = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      useBoard.getState().setPreview(null);
    };
  }, [playing]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select")) return;
      const s = useBoard.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        s.redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selectedArrowId) {
        s.deleteArrow(s.selectedArrowId);
      } else if (!mod && e.key === "v") s.setMode("select");
      else if (!mod && e.key === "r") s.setMode("run");
      else if (!mod && e.key === "p") s.setMode("pass");
      else if (e.key === "Escape") s.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const viewport = viewportForWidth(width);

  async function importFile(file: File) {
    try {
      const imported = await readTacticFile(file);
      useBoard.getState().commit(() => imported);
      setMessage(`Loaded ${file.name}: ${describeDoc(imported)}. Undo brings back the board you had.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That file couldn't be loaded.");
    }
  }

  return (
    <div className="app">
      <header>
        <h1>Futsal Tactics Board</h1>
        <p>Drag players, draw runs and passes, animate keyframes, or type or say a command in any language. Drop a tactic file on the court to open it.</p>
      </header>
      <main>
        <div className="board-column">
          <Toolbar
            locked={playing}
            onExportPng={() => {
              const url = stageRef.current?.toDataURL({ pixelRatio: 2 });
              if (!url) return;
              if (embedded) setExportView({ kind: "png", url });
              else download(exportFileName("png"), url);
            }}
            onExportJson={() => {
              const text = serializeTactic(useBoard.getState().history.present);
              if (embedded) return setExportView({ kind: "json", text });
              const blob = new Blob([text], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              download(exportFileName("json"), url);
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
            onImportJson={(file) => void importFile(file)}
          />
          {message && (
            <div className="message" role="status" onClick={() => setMessage(null)}>
              {message}
            </div>
          )}
          <div
            className={`pitch-wrap${dragOver ? " drop" : ""}`}
            ref={wrapRef}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                setDragOver(true);
              }
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files[0];
              if (file && !playing) void importFile(file);
            }}
          >
            <Pitch
              ref={stageRef}
              board={doc.board}
              preview={preview}
              viewport={viewport}
              mode={mode}
              selectedArrowId={selectedArrowId}
              locked={playing}
              onMovePlayer={store.movePlayer}
              onMoveBall={store.moveBall}
              onAddArrow={store.addArrow}
              onSelectArrow={store.select}
            />
          </div>
          <CommandBar locked={playing} onOpenSettings={() => setSettingsOpen(true)} />
        </div>
        <aside>
          <FramesPanel playing={playing} onPlay={() => setPlaying(true)} onStop={() => setPlaying(false)} />
          <SavedPanel repo={repo} locked={playing} />
          <section className="panel legend" aria-label="Legend">
            <h2>Legend</h2>
            <ul>
              <li><span className="dot home" /> Home (attacks right)</li>
              <li><span className="dot away" /> Away</li>
              <li><span className="swatch run" /> Run</li>
              <li><span className="swatch pass" /> Pass</li>
              <li>GK keeper, FX fixo, AL/AR alas, PV pivot</li>
            </ul>
          </section>
        </aside>
      </main>
      {settingsOpen && <AiSettingsDialog onClose={() => setSettingsOpen(false)} />}
      {exportView && (
        <div className="dialog-backdrop" onClick={() => setExportView(null)}>
          <div className="dialog" role="dialog" aria-modal="true" aria-label="Export" onClick={(e) => e.stopPropagation()}>
            <h2>Export</h2>
            {exportView.kind === "png" ? (
              <>
                <p className="note">This preview blocks downloads. Right-click or long-press the image to save it.</p>
                <img src={exportView.url} alt="The current board" style={{ width: "100%", borderRadius: 8 }} />
              </>
            ) : (
              <>
                <p className="note">This preview blocks downloads. Copy the JSON and import it later.</p>
                <textarea readOnly value={exportView.text} rows={10} aria-label="Tactic JSON" />
                <button onClick={() => navigator.clipboard?.writeText(exportView.text).catch(() => undefined)}>Copy</button>
              </>
            )}
            <div className="row">
              <button className="ghost" onClick={() => setExportView(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
