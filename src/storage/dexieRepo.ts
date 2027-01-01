import Dexie, { type Table } from "dexie";
import { AUTOSAVE_NAME, memoryRepo, type SavedTactic, type TacticRepo } from "./repo";

class TacticDb extends Dexie {
  tactics!: Table<SavedTactic, string>;
  constructor() {
    super("futsal-tactics-board");
    this.version(1).stores({ tactics: "name, updatedAt" });
  }
}

/**
 * Opens IndexedDB. Some sandboxed previews block storage; then the board still works,
 * but saving only lasts until the page is closed.
 */
export async function openRepo(): Promise<TacticRepo> {
  try {
    const db = new TacticDb();
    await db.open();
    return {
      persistent: true,
      async list() {
        const all = await db.tactics.orderBy("updatedAt").reverse().toArray();
        return all.filter((t) => t.name !== AUTOSAVE_NAME);
      },
      get: (name) => db.tactics.get(name),
      async put(tactic) {
        await db.tactics.put(tactic);
      },
      async remove(name) {
        await db.tactics.delete(name);
      },
    };
  } catch {
    return memoryRepo();
  }
}
