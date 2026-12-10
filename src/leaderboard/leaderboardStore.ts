import { Store } from '../lib/store';
import type { EventDay } from '../settings';
import { toCsv, type BoardScope, type LeaderboardEntry } from './ranking';

const STORAGE_KEY = 'sixseven.leaderboard.v1';

interface LeaderboardState {
  entries: LeaderboardEntry[];
  storageError: string | null;
}

function isEntry(value: unknown): value is LeaderboardEntry {
  const entry = value as LeaderboardEntry;
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof entry.id === 'string' &&
    typeof entry.name === 'string' &&
    typeof entry.score === 'number' &&
    (entry.day === 1 || entry.day === 2) &&
    typeof entry.createdAt === 'number'
  );
}

function loadEntries(): { entries: LeaderboardEntry[]; storageError: string | null } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { entries: [], storageError: null };
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : [];
    return {
      entries: list.filter(isEntry).map((entry) => ({ ...entry, durationSec: entry.durationSec ?? 20 })),
      storageError: null,
    };
  } catch {
    if (raw) {
      try {
        localStorage.setItem(`${STORAGE_KEY}.corrupt.${Date.now()}`, raw);
      } catch {
        return { entries: [], storageError: 'Saved leaderboard was unreadable and could not be backed up.' };
      }
    }
    return { entries: [], storageError: 'Saved leaderboard was unreadable; a backup copy was kept in browser storage.' };
  }
}

export const leaderboardStore = new Store<LeaderboardState>(
  typeof localStorage === 'undefined' ? { entries: [], storageError: null } : loadEntries(),
);

function persist(entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    leaderboardStore.set({ entries, storageError: null });
  } catch {
    leaderboardStore.set({ entries, storageError: 'Could not save to browser storage — export a CSV now as a backup.' });
  }
}

export function addEntry(entry: LeaderboardEntry): boolean {
  const { entries } = leaderboardStore.get();
  if (entries.some((existing) => existing.id === entry.id)) return false;
  persist([...entries, entry]);
  return true;
}

export function removeEntry(id: string): void {
  persist(leaderboardStore.get().entries.filter((entry) => entry.id !== id));
}

export function resetEntries(scope: BoardScope): void {
  persist(scope === 'all' ? [] : leaderboardStore.get().entries.filter((entry) => entry.day !== scope));
}

export function downloadCsv(scope: BoardScope): void {
  const csv = toCsv(leaderboardStore.get().entries, scope);
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  link.href = url;
  link.download = `67-leaderboard-${scope === 'all' ? 'overall' : `day${scope}`}-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function nextPlayerNumber(day: EventDay): number {
  return leaderboardStore.get().entries.filter((entry) => entry.day === day).length + 1;
}
