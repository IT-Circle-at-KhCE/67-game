import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Key } from '../components/Key';
import { downloadCsv, leaderboardStore, removeEntry, resetEntries } from '../leaderboard/leaderboardStore';
import { entriesFor, withRanks, type BoardScope, type LeaderboardEntry } from '../leaderboard/ranking';
import { isModalOpen } from '../lib/modal';
import { useStore } from '../lib/store';
import { controller } from '../runtime';
import { settingsStore } from '../settings';
import { uiStore } from '../uiStore';

const SCOPES: { scope: BoardScope; label: string; key: string }[] = [
  { scope: 1, label: 'DAY 1', key: '1' },
  { scope: 2, label: 'DAY 2', key: '2' },
  { scope: 'all', label: 'OVERALL', key: '3' },
];

function scopeLabel(scope: BoardScope): string {
  return scope === 'all' ? 'overall' : `Day ${scope}`;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function LeaderboardScreen() {
  const { entries, storageError } = useStore(leaderboardStore);
  const { boardScope, boardManage } = useStore(uiStore);
  const { day } = useStore(settingsStore);
  const [pendingDelete, setPendingDelete] = useState<LeaderboardEntry | null>(null);
  const [pendingReset, setPendingReset] = useState(false);
  const rows = withRanks(entriesFor(entries, boardScope));
  const latestId = controller.state.get().result?.roundId;

  useEffect(() => {
    uiStore.set({ boardScope: day });
  }, [day]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (isModalOpen() || uiStore.get().panelOpen) return;
      if (event.target instanceof HTMLInputElement) return;
      const match = SCOPES.find((item) => item.key === event.key);
      if (match) uiStore.set({ boardScope: match.scope });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <section className="screen leaderboard">
      <header className="board-header">
        <h2 className="panel-heading">
          LEADER<span className="text-seven">BOARD</span>
        </h2>
        <nav className="board-tabs" aria-label="Leaderboard day">
          {SCOPES.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`tab ${boardScope === item.scope ? 'is-active' : ''}`}
              onClick={() => uiStore.set({ boardScope: item.scope })}
            >
              {item.label} <Key>{item.key}</Key>
            </button>
          ))}
        </nav>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => controller.closeLeaderboard()}>
          Back <Key>ESC</Key>
        </button>
      </header>

      {storageError && <p className="storage-error">{storageError}</p>}

      {boardManage && (
        <div className="board-tools">
          <span>Volunteer tools · {scopeLabel(boardScope)}</span>
          <button type="button" className="btn btn-small" onClick={() => downloadCsv(boardScope)}>
            Export CSV
          </button>
          <button type="button" className="btn btn-small btn-danger" onClick={() => setPendingReset(true)} disabled={rows.length === 0}>
            Reset {scopeLabel(boardScope)}
          </button>
          <button type="button" className="btn btn-small btn-ghost" onClick={() => uiStore.set({ boardManage: false })}>
            Done
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="board-empty">
          <span className="digit digit-six">6</span>
          <span className="digit digit-seven">7</span>
          <p>No scores yet. The throne is empty.</p>
        </div>
      ) : (
        <div className="board-scroll">
          <table className="board-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Score</th>
                <th>Day</th>
                <th>Time</th>
                {boardManage && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id} className={`rank-${Math.min(entry.rank, 4)} ${entry.id === latestId ? 'is-latest' : ''}`}>
                  <td className="cell-rank">{entry.rank}</td>
                  <td className="cell-name">{entry.name}</td>
                  <td className="cell-score">{entry.score}</td>
                  <td className="cell-day">D{entry.day}</td>
                  <td className="cell-time">{formatTime(entry.createdAt)}</td>
                  {boardManage && (
                    <td>
                      <button type="button" className="btn btn-small btn-danger" onClick={() => setPendingDelete(entry)}>
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Remove this score?"
          message={`${pendingDelete.name} — ${pendingDelete.score} points (Day ${pendingDelete.day}). This cannot be undone.`}
          confirmLabel="Remove"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            removeEntry(pendingDelete.id);
            setPendingDelete(null);
          }}
        />
      )}
      {pendingReset && (
        <ConfirmDialog
          title={`Reset ${scopeLabel(boardScope)} leaderboard?`}
          message={`This permanently deletes ${rows.length} score${rows.length === 1 ? '' : 's'}. Export a CSV first if you need a record.`}
          confirmLabel="Delete scores"
          requireText="RESET"
          onCancel={() => setPendingReset(false)}
          onConfirm={() => {
            resetEntries(boardScope);
            setPendingReset(false);
          }}
        />
      )}
    </section>
  );
}
