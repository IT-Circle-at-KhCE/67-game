import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController, type GameEvent, type RoundSettings } from '../src/game/GameController';
import type { LeaderboardEntry } from '../src/leaderboard/ranking';
import type { PoseFrame } from '../src/detection/types';
import { bodyAt, type HandPose } from './helpers/simulate';

const FRAME_MS = 1000 / 30;

function setup(overrides: Partial<RoundSettings> = {}) {
  const entries: LeaderboardEntry[] = [];
  const submitEntry = vi.fn((entry: LeaderboardEntry) => {
    if (entries.some((existing) => existing.id === entry.id)) return false;
    entries.push(entry);
    return true;
  });
  const settings: RoundSettings = { durationSec: 5, countdownSec: 3, day: 1, testMode: false, ...overrides };
  const controller = new GameController({
    now: () => Date.now(),
    roundSettings: () => settings,
    submitEntry,
    entries: () => entries,
    nextPlayerNumber: () => entries.length + 1,
  });
  const events: GameEvent[] = [];
  controller.events.on((event) => events.push(event));

  const frame = (pose: HandPose | null): PoseFrame => ({
    t: Date.now(),
    aspect: 16 / 9,
    body: pose ? bodyAt(pose) : null,
  });

  const play = (durationMs: number, poseAt: (seconds: number) => HandPose | null) => {
    const start = Date.now();
    while (Date.now() - start < durationMs) {
      controller.ingest(frame(poseAt((Date.now() - start) / 1000)));
      vi.advanceTimersByTime(FRAME_MS);
    }
  };

  const flap = (frequency: number) => (seconds: number): HandPose => {
    const wave = 0.45 * Math.sin(2 * Math.PI * frequency * seconds);
    return { left: 0.6 + wave, right: 0.6 - wave };
  };

  return { controller, entries, submitEntry, events, play, flap, settings };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GameController', () => {
  it('only starts once the participant is ready, unless forced', () => {
    const { controller, play } = setup();
    controller.goPrep();
    expect(controller.startRound()).toBe(false);
    play(1200, () => ({ left: 0.4, right: 0.4 }));
    expect(controller.state.get().readiness.ready).toBe(true);
    expect(controller.startRound()).toBe(true);
    expect(controller.screen).toBe('countdown');
  });

  it('allows a forced start without readiness', () => {
    const { controller } = setup();
    controller.goPrep();
    expect(controller.startRound({ force: true })).toBe(true);
  });

  it('runs countdown, plays for the configured duration and ends exactly on time', () => {
    const { controller, events, play, flap } = setup({ durationSec: 5 });
    controller.goPrep();
    controller.startRound({ force: true });
    const { startAt, endAt } = controller.state.get();
    expect(endAt - startAt).toBe(5000);

    play(3000, flap(2));
    expect(events.filter((event) => event.type === 'countdown').map((event) => (event as { remaining: number }).remaining)).toEqual([3, 2, 1]);
    expect(controller.state.get().score).toBe(0);
    expect(controller.screen).toBe('playing');

    play(endAt - Date.now() - 40, flap(2));
    expect(controller.screen).toBe('playing');
    vi.advanceTimersByTime(endAt - Date.now() - 1);
    expect(controller.screen).toBe('playing');
    vi.advanceTimersByTime(1);
    expect(controller.screen).toBe('results');
    expect(Date.now()).toBeGreaterThanOrEqual(endAt);
  });

  it('ignores movement made during the countdown', () => {
    const { controller, play, flap } = setup();
    controller.goPrep();
    controller.startRound({ force: true });
    play(2900, flap(2));
    expect(controller.state.get().score).toBe(0);
  });

  it('scores alternating reversals during play and ignores anything after the buzzer', () => {
    const { controller, play, flap, entries } = setup({ durationSec: 5 });
    controller.goPrep();
    controller.startRound({ force: true });
    play(3000, () => ({ left: 0.6, right: 0.6 }));
    play(5000, flap(2));
    const score = controller.state.get().score;
    expect(score).toBeGreaterThanOrEqual(17);
    expect(score).toBeLessThanOrEqual(20);
    play(2000, flap(2));
    expect(controller.state.get().result?.score).toBe(score);
    expect(entries).toHaveLength(1);
  });

  it('submits a round to the leaderboard exactly once', () => {
    const { controller, play, flap, submitEntry } = setup({ durationSec: 2 });
    controller.goPrep();
    controller.startRound({ force: true });
    play(5500, flap(2));
    expect(controller.screen).toBe('results');
    vi.advanceTimersByTime(5000);
    expect(submitEntry).toHaveBeenCalledTimes(1);
  });

  it('never submits test-mode scores', () => {
    const { controller, play, flap, submitEntry } = setup({ durationSec: 2, testMode: true });
    controller.goPrep();
    controller.startRound({ force: true });
    play(5500, flap(2));
    const result = controller.state.get().result;
    expect(result?.testMode).toBe(true);
    expect(result?.saved).toBe(false);
    expect(result?.score).toBeGreaterThan(0);
    expect(submitEntry).not.toHaveBeenCalled();
  });

  it('does not save zero-point rounds', () => {
    const { controller, submitEntry } = setup({ durationSec: 2 });
    controller.goPrep();
    controller.startRound({ force: true });
    vi.advanceTimersByTime(6000);
    expect(controller.state.get().result?.score).toBe(0);
    expect(submitEntry).not.toHaveBeenCalled();
  });

  it('cancels a round back to preparation without saving', () => {
    const { controller, play, flap, submitEntry } = setup();
    controller.goPrep();
    controller.setPlayerName('Rita');
    controller.startRound({ force: true });
    play(4000, flap(2));
    controller.cancelRound();
    vi.advanceTimersByTime(10000);
    expect(controller.screen).toBe('prep');
    expect(controller.state.get().playerName).toBe('Rita');
    expect(submitEntry).not.toHaveBeenCalled();
  });

  it('reports tracking loss when frames stop arriving', () => {
    const { controller, play, flap, events } = setup({ durationSec: 10 });
    controller.goPrep();
    controller.startRound({ force: true });
    play(4000, flap(2));
    expect(controller.state.get().tracking).toBe('ok');
    vi.advanceTimersByTime(1000);
    expect(controller.state.get().tracking).toBe('lost');
    expect(events.some((event) => event.type === 'tracking' && event.status === 'lost')).toBe(true);
  });

  it('ranks the result and flags a new high score', () => {
    const { controller, play, flap, entries } = setup({ durationSec: 3 });
    entries.push({ id: 'a', name: 'Ace', score: 2, day: 1, createdAt: 1, durationSec: 3 });
    entries.push({ id: 'b', name: 'Bee', score: 999, day: 2, createdAt: 2, durationSec: 3 });
    controller.goPrep();
    controller.setPlayerName('  New   Kid  ');
    controller.startRound({ force: true });
    play(7000, flap(2));
    const result = controller.state.get().result!;
    expect(result.name).toBe('New Kid');
    expect(result.dayRank).toBe(1);
    expect(result.overallRank).toBe(2);
    expect(result.isDayBest).toBe(true);
    expect(result.isOverallBest).toBe(false);
  });

  it('gives anonymous players a numbered name and keeps it for a retry', () => {
    const { controller, play, flap } = setup({ durationSec: 2 });
    controller.goPrep();
    controller.startRound({ force: true });
    play(5500, flap(2));
    expect(controller.state.get().result?.name).toBe('Player 1');
    controller.retry();
    expect(controller.screen).toBe('countdown');
    expect(controller.state.get().playerName).toBe('Player 1');
    controller.nextPlayer();
    expect(controller.state.get().playerName).toBe('');
  });

  it('emergency reset returns home and stops all timers', () => {
    const { controller, events } = setup();
    controller.goPrep();
    controller.startRound({ force: true });
    controller.emergencyReset();
    const before = events.length;
    vi.advanceTimersByTime(30000);
    expect(controller.screen).toBe('home');
    expect(events.length).toBe(before);
  });
});

describe('GameController day handling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('files the score under the day that was active when the round started', () => {
    const { controller, play, flap, entries, settings } = setup({ durationSec: 2, day: 1 });
    controller.goPrep();
    controller.startRound({ force: true });
    settings.day = 2;
    play(5500, flap(2));
    expect(entries[0].day).toBe(1);
    expect(controller.state.get().result?.day).toBe(1);
  });
});
