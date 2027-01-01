import { MAX_FRAMES, useBoard } from "../store/boardStore";

interface FramesPanelProps {
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
}

export function FramesPanel({ playing, onPlay, onStop }: FramesPanelProps) {
  const frames = useBoard((s) => s.history.present.frames);
  const segmentMs = useBoard((s) => s.segmentMs);
  const { addFrame, deleteFrame, goToFrame, setSegmentMs } = useBoard.getState();

  return (
    <section className="panel" aria-label="Keyframes">
      <h2>Keyframes</h2>
      <p className="note">Set up the players, add a frame, move them, add another. Play animates between frames.</p>
      <div className="row">
        <button onClick={addFrame} disabled={playing || frames.length >= MAX_FRAMES}>
          + Add frame
        </button>
        {playing ? (
          <button onClick={onStop}>Stop</button>
        ) : (
          <button onClick={onPlay} disabled={frames.length < 2}>
            ▶ Play
          </button>
        )}
      </div>
      <label className="inline">
        Speed
        <select value={segmentMs} onChange={(e) => setSegmentMs(Number(e.target.value))} disabled={playing}>
          <option value={2000}>Slow</option>
          <option value={1200}>Normal</option>
          <option value={700}>Fast</option>
        </select>
      </label>
      <ol className="frames">
        {frames.map((_, i) => (
          <li key={i}>
            <button className="link" onClick={() => goToFrame(i)} disabled={playing} title="Put the board at this frame">
              Frame {i + 1}
            </button>
            <button className="icon" onClick={() => deleteFrame(i)} disabled={playing} aria-label={`Delete frame ${i + 1}`}>
              ×
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
