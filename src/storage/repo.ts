import type { TacticDoc } from "../model/types";

export interface SavedTactic {
  name: string;
  doc: TacticDoc;
  updatedAt: number;
}

/** Where tactics are saved. The app uses IndexedDB (through Dexie); tests use the memory version. */
export interface TacticRepo {
  readonly persistent: boolean;
  list(): Promise<SavedTactic[]>;
  get(name: string): Promise<SavedTactic | undefined>;
  put(tactic: SavedTactic): Promise<void>;
  remove(name: string): Promise<void>;
}

export const AUTOSAVE_NAME = "__autosave__";

export function memoryRepo(): TacticRepo {
  const items = new Map<string, SavedTactic>();
  return {
    persistent: false,
    async list() {
      return [...items.values()].filter((t) => t.name !== AUTOSAVE_NAME).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async get(name) {
      return items.get(name);
    },
    async put(tactic) {
      items.set(tactic.name, structuredClone(tactic));
    },
    async remove(name) {
      items.delete(name);
    },
  };
}
