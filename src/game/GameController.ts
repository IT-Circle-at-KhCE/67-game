import { GestureDetector } from '../detection/GestureDetector';
import type { DetectionConfig } from '../detection/config';
import { NOT_READY, ReadinessTracker, type ReadinessStatus } from '../detection/readiness';
import type { DetectorSnapshot, PoseFrame, RepEvent, TrackingStatus } from '../detection/types';
import { bestScore, rankOfScore, sanitizeName, type LeaderboardEntry } from '../leaderboard/ranking';
import { Emitter, Store } from '../lib/store';
import type { EventDay } from '../settings';
import { performanceTitle, type PerformanceTitle } from './titles';

export type Screen = 'home' | 'prep' | 'countdown' | 'playing' | 'results' | 'leaderboard';

export interface RoundResult {
  roundId: string;
  name: string;
  score: number;
  day: EventDay;
  durationSec: number;
  testMode: boolean;
  saved: boolean;
  dayRank: number;
  overallRank: number;
  isDayBest: boolean;
  isOverallBest: boolean;
  title: PerformanceTitle;
}

export interface GameState {
  screen: Screen;
  returnScreen: Screen;
  playerName: string;
  roundId: string;
  testMode: boolean;
  durationSec: number;
  day: EventDay;
  score: number;
  combo: number;
  lastRep: RepEvent | null;
  countdownStartAt: number;
  startAt: number;
  endAt: number;
  tracking: TrackingStatus;
  readiness: ReadinessStatus;
  result: RoundResult | null;
}

export type GameEvent =
  | { type: 'countdown'; remaining: number }
  | { type: 'go' }
  | { type: 'rep'; rep: RepEvent; score: number; combo: number }
  | { type: 'tracking'; status: TrackingStatus }
  | { type: 'finished'; result: RoundResult }
  | { type: 'cancelled' };

export interface DebugFrame {
  frame: PoseFrame;
  snapshot: DetectorSnapshot;
  readiness: ReadinessStatus;
}

export interface RoundSettings {
  durationSec: number;
  countdownSec: number;
  day: EventDay;
  testMode: boolean;
}

export interface GameDependencies {
  now: () => number;
  roundSettings: () => RoundSettings;
  submitEntry: (entry: LeaderboardEntry) => boolean;
  entries: () => LeaderboardEntry[];
  nextPlayerNumber: (day: EventDay) => number;
  detection?: Partial<DetectionConfig>;
}

const COMBO_WINDOW_MS = 700;
const STALE_FRAME_MS = 700;
const WATCHDOG_INTERVAL_MS = 100;

let roundCounter = 0;
function createRoundId(now: number): string {
  roundCounter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}-${Math.round(now).toString(36)}-${roundCounter}-${random}`;
}

export class GameController {
  readonly state: Store<GameState>;
  readonly events = new Emitter<GameEvent>();
  readonly debug = new Emitter<DebugFrame>();
  readonly detector: GestureDetector;
  readonly readiness = new ReadinessTracker();

  private timers: ReturnType<typeof setTimeout>[] = [];
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lastFrameAt = Number.NEGATIVE_INFINITY;
  private finishedRounds = new Set<string>();

  constructor(private deps: GameDependencies) {
    this.detector = new GestureDetector(deps.detection);
    this.state = new Store<GameState>({
      screen: 'home',
      returnScreen: 'home',
      playerName: '',
      roundId: '',
      testMode: false,
      durationSec: 20,
      day: 1,
      score: 0,
      combo: 0,
      lastRep: null,
      countdownStartAt: 0,
      startAt: 0,
      endAt: 0,
      tracking: 'waiting',
      readiness: NOT_READY,
      result: null,
    });
  }

  get screen(): Screen {
    return this.state.get().screen;
  }

  get inRound(): boolean {
    const screen = this.screen;
    return screen === 'countdown' || screen === 'playing';
  }

  updateDetection(config: Partial<DetectionConfig>): void {
    this.detector.updateConfig(config);
    this.readiness.updateConfig({ minVisibility: config.minVisibility });
  }

  setPlayerName(name: string): void {
    this.state.set({ playerName: name.slice(0, 20) });
  }

  goHome(): void {
    this.stopRound();
    this.state.set({ screen: 'home', result: null });
  }

  goPrep(options: { clearName?: boolean } = {}): void {
    this.stopRound();
    this.readiness.reset();
    this.state.set((state) => ({
      screen: 'prep',
      result: null,
      readiness: NOT_READY,
      tracking: 'waiting',
      playerName: options.clearName ? '' : state.playerName,
    }));
  }

  nextPlayer(): void {
    this.goPrep({ clearName: true });
  }

  openLeaderboard(): void {
    if (this.inRound) return;
    const screen = this.screen;
    if (screen === 'leaderboard') return;
    this.state.set({ screen: 'leaderboard', returnScreen: screen });
  }

  closeLeaderboard(): void {
    if (this.screen !== 'leaderboard') return;
    const target = this.state.get().returnScreen;
    if (target === 'prep') this.goPrep();
    else this.state.set({ screen: target === 'results' && this.state.get().result ? 'results' : 'home' });
  }

  startRound(options: { force?: boolean } = {}): boolean {
    const state = this.state.get();
    const allowed = state.screen === 'prep' || state.screen === 'results';
    if (!allowed) return false;
    if (state.screen === 'prep' && !options.force && !state.readiness.ready) return false;
    this.beginCountdown();
    return true;
  }

  retry(): void {
    if (this.screen === 'results' || this.inRound) this.beginCountdown();
  }

  private beginCountdown(): void {
    this.stopRound();
    const settings = this.deps.roundSettings();
    const now = this.deps.now();
    const countdownMs = settings.countdownSec * 1000;
    const startAt = now + countdownMs;
    const endAt = startAt + settings.durationSec * 1000;
    this.detector.reset();

    this.state.set({
      screen: 'countdown',
      roundId: createRoundId(now),
      testMode: settings.testMode,
      durationSec: settings.durationSec,
      day: settings.day,
      score: 0,
      combo: 0,
      lastRep: null,
      countdownStartAt: now,
      startAt,
      endAt,
      result: null,
      tracking: now - this.lastFrameAt < STALE_FRAME_MS ? this.state.get().tracking : 'waiting',
    });

    for (let remaining = settings.countdownSec; remaining >= 1; remaining -= 1) {
      const delay = (settings.countdownSec - remaining) * 1000;
      this.timers.push(setTimeout(() => this.events.emit({ type: 'countdown', remaining }), delay));
    }
    this.timers.push(setTimeout(() => this.beginPlaying(), countdownMs));
    this.timers.push(setTimeout(() => this.finish(), countdownMs + settings.durationSec * 1000));
    this.watchdog = setInterval(this.checkClock, WATCHDOG_INTERVAL_MS);
  }

  cancelRound(): void {
    if (!this.inRound) return;
    this.goPrep();
    this.events.emit({ type: 'cancelled' });
  }

  emergencyReset(): void {
    this.stopRound();
    this.detector.reset();
    this.readiness.reset();
    this.state.set({
      screen: 'home',
      result: null,
      score: 0,
      combo: 0,
      lastRep: null,
      readiness: NOT_READY,
      tracking: 'waiting',
    });
  }

  ingest(frame: PoseFrame): void {
    this.lastFrameAt = frame.t;
    const screen = this.screen;
    if (screen === 'countdown' && frame.t >= this.state.get().startAt) this.beginPlaying();

    if (screen === 'prep') {
      this.publishReadiness(this.readiness.update(frame));
    }

    if (this.screen === 'playing' && frame.t >= this.state.get().endAt) {
      this.finish();
      return;
    }

    if (screen !== 'prep' && !this.inRound) return;

    const { snapshot, rep } = this.detector.process(frame);
    this.debug.emit({ frame, snapshot, readiness: this.readiness.status });

    if (!this.inRound) return;
    this.setTracking(snapshot.tracking);

    const { startAt, endAt } = this.state.get();
    if (rep && this.screen === 'playing' && rep.t >= startAt && rep.t < endAt) this.score(rep);
  }

  dispose(): void {
    this.stopRound();
  }

  private score(rep: RepEvent): void {
    const state = this.state.get();
    const combo = state.lastRep && rep.t - state.lastRep.t <= COMBO_WINDOW_MS ? state.combo + 1 : 1;
    const score = state.score + 1;
    this.state.set({ score, combo, lastRep: rep });
    this.events.emit({ type: 'rep', rep, score, combo });
  }

  private beginPlaying(): void {
    if (this.screen !== 'countdown') return;
    this.state.set({ screen: 'playing' });
    this.events.emit({ type: 'go' });
  }

  private checkClock = (): void => {
    const now = this.deps.now();
    const state = this.state.get();
    if (state.screen === 'countdown' && now >= state.startAt) this.beginPlaying();
    if (this.screen === 'playing' && now >= state.endAt) {
      this.finish();
      return;
    }
    if (this.inRound && now - this.lastFrameAt > STALE_FRAME_MS) this.setTracking(this.lastFrameAt > 0 ? 'lost' : 'waiting');
  };

  private setTracking(status: TrackingStatus): void {
    if (this.state.get().tracking === status) return;
    this.state.set({ tracking: status });
    this.events.emit({ type: 'tracking', status });
  }

  private finish(): void {
    const state = this.state.get();
    if (state.screen === 'countdown') this.beginPlaying();
    if (this.screen !== 'playing' || this.finishedRounds.has(state.roundId)) return;
    this.finishedRounds.add(state.roundId);
    this.stopRound();

    const day = state.day;
    const name = sanitizeName(state.playerName) || `Player ${this.deps.nextPlayerNumber(day)}`;
    const shouldSave = !state.testMode && state.score > 0;
    const saved =
      shouldSave &&
      this.deps.submitEntry({
        id: state.roundId,
        name,
        score: state.score,
        day,
        createdAt: Date.now(),
        durationSec: state.durationSec,
      });

    const entries = this.deps.entries();
    const result: RoundResult = {
      roundId: state.roundId,
      name,
      score: state.score,
      day,
      durationSec: state.durationSec,
      testMode: state.testMode,
      saved,
      dayRank: rankOfScore(entries, day, state.score),
      overallRank: rankOfScore(entries, 'all', state.score),
      isDayBest: state.score > 0 && state.score > bestScore(entries, day, state.roundId),
      isOverallBest: state.score > 0 && state.score > bestScore(entries, 'all', state.roundId),
      title: performanceTitle(state.score, state.durationSec),
    };
    this.state.set({ screen: 'results', result, playerName: name });
    this.events.emit({ type: 'finished', result });
  }

  private publishReadiness(next: ReadinessStatus): void {
    const current = this.state.get().readiness;
    const same =
      current.ready === next.ready &&
      current.issue === next.issue &&
      Math.round(current.progress * 20) === Math.round(next.progress * 20) &&
      current.checks.personVisible === next.checks.personVisible &&
      current.checks.handsVisible === next.checks.handsVisible &&
      current.checks.distanceOk === next.checks.distanceOk &&
      current.checks.centered === next.checks.centered;
    if (!same) this.state.set({ readiness: next });
  }

  private stopRound(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
    if (this.watchdog !== null) clearInterval(this.watchdog);
    this.watchdog = null;
  }
}
