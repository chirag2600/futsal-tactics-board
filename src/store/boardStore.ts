import { create } from "zustand";
import { clampToPitch } from "../model/court";
import { applyFormation, initialBoard } from "../model/formations";
import { createHistory, push, redo, undo, type History } from "../model/history";
import { applyFrame, captureFrame } from "../model/playback";
import { nextArrowId } from "../model/actions";
import type { ArrowKind, Board, Formation, Frame, Point, TacticDoc, TeamId } from "../model/types";
import { DEFAULT_SETTINGS, type AiSettings } from "../ai/llm";

export type Mode = "select" | "run" | "pass";

export { MAX_FRAMES } from "../model/docActions";
import { MAX_FRAMES } from "../model/docActions";

interface BoardState {
  history: History<TacticDoc>;
  mode: Mode;
  selectedArrowId: string | null;
  /** Positions shown while a playback runs. The saved board does not change during playback. */
  preview: Frame | null;
  segmentMs: number;
  ai: AiSettings;

  /** Records a change as one undo step. */
  commit: (update: (doc: TacticDoc) => TacticDoc) => void;
  setBoard: (board: Board) => void;
  movePlayer: (id: string, to: Point) => void;
  moveBall: (to: Point) => void;
  addArrow: (kind: ArrowKind, from: Point, to: Point) => void;
  deleteArrow: (id: string) => void;
  clearArrows: () => void;
  setFormation: (team: TeamId, formation: Formation) => void;
  resetBoard: () => void;
  addFrame: () => void;
  deleteFrame: (index: number) => void;
  goToFrame: (index: number) => void;
  loadDoc: (doc: TacticDoc) => void;
  undo: () => void;
  redo: () => void;
  setMode: (mode: Mode) => void;
  select: (arrowId: string | null) => void;
  setPreview: (frame: Frame | null) => void;
  setSegmentMs: (ms: number) => void;
  setAi: (settings: AiSettings) => void;
}

const AI_KEY = "futsal-board-ai-settings";

function loadAiSettings(): AiSettings {
  try {
    const raw = globalThis.localStorage?.getItem(AI_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const emptyDoc = (): TacticDoc => ({ board: initialBoard(), frames: [] });

export const useBoard = create<BoardState>((set, get) => {
  const withBoard = (fn: (b: Board) => Board) => get().commit((doc) => ({ ...doc, board: fn(doc.board) }));

  return {
    history: createHistory(emptyDoc()),
    mode: "select",
    selectedArrowId: null,
    preview: null,
    segmentMs: 1200,
    ai: loadAiSettings(),

    commit: (update) =>
      set((s) => {
        const next = update(s.history.present);
        return next === s.history.present ? s : { history: push(s.history, next) };
      }),
    setBoard: (board) => withBoard(() => board),
    movePlayer: (id, to) =>
      withBoard((b) => ({ ...b, players: b.players.map((p) => (p.id === id ? { ...p, ...clampToPitch(to) } : p)) })),
    moveBall: (to) => withBoard((b) => ({ ...b, ball: clampToPitch(to) })),
    addArrow: (kind, from, to) =>
      withBoard((b) => ({
        ...b,
        arrows: [...b.arrows, { id: nextArrowId(b), kind, from: clampToPitch(from), to: clampToPitch(to) }],
      })),
    deleteArrow: (id) => {
      withBoard((b) => ({ ...b, arrows: b.arrows.filter((a) => a.id !== id) }));
      set({ selectedArrowId: null });
    },
    clearArrows: () => withBoard((b) => (b.arrows.length ? { ...b, arrows: [] } : b)),
    setFormation: (team, formation) => withBoard((b) => applyFormation(b, team, formation)),
    resetBoard: () => get().commit(() => emptyDoc()),
    addFrame: () =>
      get().commit((doc) =>
        doc.frames.length >= MAX_FRAMES ? doc : { ...doc, frames: [...doc.frames, captureFrame(doc.board)] },
      ),
    deleteFrame: (index) => get().commit((doc) => ({ ...doc, frames: doc.frames.filter((_, i) => i !== index) })),
    goToFrame: (index) =>
      get().commit((doc) => (doc.frames[index] ? { ...doc, board: applyFrame(doc.board, doc.frames[index]) } : doc)),
    loadDoc: (doc) => set({ history: createHistory(doc), selectedArrowId: null, preview: null }),
    undo: () => set((s) => ({ history: undo(s.history), selectedArrowId: null })),
    redo: () => set((s) => ({ history: redo(s.history), selectedArrowId: null })),
    setMode: (mode) => set({ mode, selectedArrowId: null }),
    select: (selectedArrowId) => set({ selectedArrowId }),
    setPreview: (preview) => set({ preview }),
    setSegmentMs: (segmentMs) => set({ segmentMs }),
    setAi: (ai) => {
      set({ ai });
      try {
        globalThis.localStorage?.setItem(AI_KEY, JSON.stringify(ai));
      } catch {
        // Storage can be blocked in a sandboxed preview; settings then last for this visit only.
      }
    },
  };
});
