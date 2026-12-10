import type { EventDay } from '../settings';

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  day: EventDay;
  createdAt: number;
  durationSec: number;
}

export type BoardScope = EventDay | 'all';

export function entriesFor(entries: LeaderboardEntry[], scope: BoardScope): LeaderboardEntry[] {
  return entries
    .filter((entry) => scope === 'all' || entry.day === scope)
    .sort((a, b) => b.score - a.score || a.createdAt - b.createdAt);
}

export function rankOfScore(entries: LeaderboardEntry[], scope: BoardScope, score: number): number {
  let better = 0;
  for (const entry of entries) {
    if ((scope === 'all' || entry.day === scope) && entry.score > score) better += 1;
  }
  return better + 1;
}

export function bestScore(entries: LeaderboardEntry[], scope: BoardScope, excludeId?: string): number {
  let best = 0;
  for (const entry of entries) {
    if (entry.id === excludeId) continue;
    if (scope === 'all' || entry.day === scope) best = Math.max(best, entry.score);
  }
  return best;
}

export function withRanks(sorted: LeaderboardEntry[]): (LeaderboardEntry & { rank: number })[] {
  let previousScore = Number.NaN;
  let previousRank = 0;
  return sorted.map((entry, index) => {
    const rank = entry.score === previousScore ? previousRank : index + 1;
    previousScore = entry.score;
    previousRank = rank;
    return { ...entry, rank };
  });
}

function csvCell(value: string | number): string {
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export function toCsv(entries: LeaderboardEntry[], scope: BoardScope): string {
  const header = ['Rank', 'Name', 'Score', 'Day', 'Round length (s)', 'Recorded at'];
  const rows = withRanks(entriesFor(entries, scope)).map((entry) => [
    entry.rank,
    entry.name,
    entry.score,
    `Day ${entry.day}`,
    entry.durationSec,
    new Date(entry.createdAt).toISOString(),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function sanitizeName(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
}
