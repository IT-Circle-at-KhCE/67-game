import { describe, expect, it } from 'vitest';
import { ReadinessTracker } from '../src/detection/readiness';
import type { PoseFrame } from '../src/detection/types';
import { performanceTitle } from '../src/game/titles';
import { bestScore, entriesFor, rankOfScore, sanitizeName, toCsv, withRanks, type LeaderboardEntry } from '../src/leaderboard/ranking';
import { bodyAt, type SimulationOptions } from './helpers/simulate';

function frames(count: number, options: SimulationOptions = {}, visible = true): PoseFrame[] {
  return Array.from({ length: count }, (_, index) => ({
    t: 1000 + index * 33,
    aspect: 16 / 9,
    body: visible ? bodyAt({ left: 0.4, right: 0.4 }, options) : null,
  }));
}

function finalStatus(input: PoseFrame[]) {
  const tracker = new ReadinessTracker();
  return input.map((frame) => tracker.update(frame)).at(-1)!;
}

describe('ReadinessTracker', () => {
  it('becomes ready after the participant holds a good position', () => {
    const tracker = new ReadinessTracker({ holdMs: 600 });
    const statuses = frames(30).map((frame) => tracker.update(frame));
    expect(statuses[3].ready).toBe(false);
    expect(statuses[3].issue).toBe('hold-still');
    expect(statuses.at(-1)!.ready).toBe(true);
    expect(statuses.at(-1)!.progress).toBe(1);
  });

  it.each([
    ['no-person', frames(30, {}, false)],
    ['too-far', frames(30, { shoulderWidth: 0.05 })],
    ['too-close', frames(30, { shoulderWidth: 0.5 })],
    ['off-center', frames(30, { centerX: 0.85 })],
    ['hands-hidden', frames(30, { visibility: 0.95 }).map((frame) => ({
      ...frame,
      body: { ...frame.body!, leftWrist: { ...frame.body!.leftWrist, visibility: 0.1 } },
    }))],
  ] as const)('reports %s', (issue, input) => {
    const status = finalStatus(input);
    expect(status.ready).toBe(false);
    expect(status.issue).toBe(issue);
  });

  it('tolerates a brief glitch once ready', () => {
    const tracker = new ReadinessTracker({ holdMs: 300, graceMs: 300 });
    const good = frames(20);
    good.forEach((frame) => tracker.update(frame));
    const glitch = tracker.update({ t: good.at(-1)!.t + 33, aspect: 16 / 9, body: null });
    expect(glitch.ready).toBe(true);
    const longGone = tracker.update({ t: good.at(-1)!.t + 1000, aspect: 16 / 9, body: null });
    expect(longGone.ready).toBe(false);
  });
});

const sample: LeaderboardEntry[] = [
  { id: '1', name: 'Asha', score: 40, day: 1, createdAt: 3, durationSec: 20 },
  { id: '2', name: 'Bikash', score: 55, day: 1, createdAt: 2, durationSec: 20 },
  { id: '3', name: 'Chandra', score: 40, day: 1, createdAt: 1, durationSec: 20 },
  { id: '4', name: 'Dipa', score: 70, day: 2, createdAt: 4, durationSec: 20 },
];

describe('leaderboard ranking', () => {
  it('sorts by score, then by who got there first', () => {
    expect(entriesFor(sample, 1).map((entry) => entry.name)).toEqual(['Bikash', 'Chandra', 'Asha']);
    expect(entriesFor(sample, 'all')[0].name).toBe('Dipa');
    expect(entriesFor(sample, 2)).toHaveLength(1);
  });

  it('uses shared ranks for ties', () => {
    expect(withRanks(entriesFor(sample, 1)).map((entry) => entry.rank)).toEqual([1, 2, 2]);
    expect(rankOfScore(sample, 1, 40)).toBe(2);
    expect(rankOfScore(sample, 'all', 40)).toBe(3);
    expect(rankOfScore(sample, 1, 100)).toBe(1);
  });

  it('finds best scores per scope', () => {
    expect(bestScore(sample, 1)).toBe(55);
    expect(bestScore(sample, 'all')).toBe(70);
    expect(bestScore(sample, 'all', '4')).toBe(55);
  });

  it('exports CSV with escaping and formula protection', () => {
    const csv = toCsv([...sample, { id: '5', name: '=HYPERLINK("x")', score: 1, day: 2, createdAt: 5, durationSec: 20 }], 'all');
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Rank,Name,Score,Day,Round length (s),Recorded at');
    expect(lines[1]).toMatch(/^1,Dipa,70,Day 2,20,/);
    expect(lines.at(-1)).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('sanitises names', () => {
    expect(sanitizeName('  Six\tSeven   Kid\n ')).toBe('Six Seven Kid');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(20);
  });
});

describe('performance titles', () => {
  it.each([
    [5, '67 Intern'],
    [25, 'Professional Brainrotter'],
    [45, 'Certified Six Sevener'],
    [60, 'Peak Brainrot'],
    [67, 'The 67 Final Boss'],
    [120, 'The 67 Final Boss'],
  ])('%i points in 20s is "%s"', (score, title) => {
    expect(performanceTitle(score, 20).title).toBe(title);
  });

  it('scales with round length', () => {
    expect(performanceTitle(30, 10).title).toBe('Peak Brainrot');
  });
});
