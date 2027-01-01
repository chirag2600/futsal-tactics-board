import { useEffect, useState } from "react";
import type { SavedTactic, TacticRepo } from "../storage/repo";
import { useBoard } from "../store/boardStore";

export function SavedPanel({ repo, locked }: { repo: TacticRepo | null; locked: boolean }) {
  const [items, setItems] = useState<SavedTactic[]>([]);
  const [name, setName] = useState("");

  const refresh = () => repo?.list().then(setItems);
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo]);

  async function save() {
    const clean = name.trim().slice(0, 60);
    if (!repo || !clean) return;
    await repo.put({ name: clean, doc: useBoard.getState().history.present, updatedAt: Date.now() });
    setName("");
    await refresh();
  }

  return (
    <section className="panel" aria-label="Saved tactics">
      <h2>Saved tactics</h2>
      {repo && !repo.persistent && (
        <p className="note warn">This preview can't use browser storage, so saves last until you close the page.</p>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Corner routine A" aria-label="Tactic name" />
        <button type="submit" disabled={!name.trim() || locked}>
          Save
        </button>
      </form>
      <ul className="saved">
        {items.length === 0 && <li className="note">Nothing saved yet.</li>}
        {items.map((t) => (
          <li key={t.name}>
            <button className="link" disabled={locked} onClick={() => useBoard.getState().loadDoc(t.doc)}>
              {t.name}
            </button>
            <button
              className="icon"
              aria-label={`Delete ${t.name}`}
              onClick={async () => {
                await repo?.remove(t.name);
                await refresh();
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
