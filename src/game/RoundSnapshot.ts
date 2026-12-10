import { Store } from '../lib/store';
import type { DebugFrame, GameController } from './GameController';

const TARGET_MS = 10000;
const WINDOW_MS = 1500;
const MAX_WIDTH = 960;
const JPEG_QUALITY = 0.85;

export interface SnapshotState {
  roundId: string;
  url: string | null;
  atSec: number;
}

export class RoundSnapshot {
  readonly state = new Store<SnapshotState>({ roundId: '', url: null, atSec: 0 });
  private canvas = document.createElement('canvas');
  private roundId = '';
  private bestSpread = -1;
  private capturedAtMs = 0;

  constructor(
    private controller: GameController,
    private video: HTMLVideoElement,
  ) {
    controller.events.on((event) => {
      if (event.type === 'go') this.beginRound();
      else if (event.type === 'finished') this.finishRound(event.result.roundId);
      else if (event.type === 'cancelled') this.clear();
    });
    controller.debug.on(this.consider);
    controller.state.subscribe(() => {
      const { screen } = controller.state.get();
      if (screen === 'home' || screen === 'prep' || screen === 'countdown') this.clear();
    });
  }

  private beginRound(): void {
    this.clear();
    this.roundId = this.controller.state.get().roundId;
  }

  private consider = ({ frame, snapshot }: DebugFrame): void => {
    const { screen, roundId, startAt, durationSec } = this.controller.state.get();
    if (screen !== 'playing' || roundId !== this.roundId) return;
    const elapsed = frame.t - startAt;
    const target = Math.min(TARGET_MS, (durationSec * 1000) / 2);
    if (elapsed < target) return;
    if (elapsed > target + WINDOW_MS) {
      if (this.bestSpread < 0) this.capture(elapsed, 0);
      return;
    }
    if (snapshot.tracking !== 'ok') return;
    const spread = Math.abs(snapshot.diff);
    if (spread > this.bestSpread) this.capture(elapsed, spread);
  };

  private capture(elapsedMs: number, spread: number): void {
    const { videoWidth, videoHeight } = this.video;
    if (videoWidth === 0 || videoHeight === 0) return;
    const width = Math.min(MAX_WIDTH, videoWidth);
    const height = Math.round((width * videoHeight) / videoWidth);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const context = this.canvas.getContext('2d');
    if (!context) return;
    context.setTransform(-1, 0, 0, 1, width, 0);
    context.drawImage(this.video, 0, 0, width, height);
    this.bestSpread = spread;
    this.capturedAtMs = elapsedMs;
  }

  private finishRound(roundId: string): void {
    if (roundId !== this.roundId) return;
    if (this.bestSpread < 0) {
      const { startAt, endAt } = this.controller.state.get();
      this.capture(endAt - startAt, 0);
    }
    if (this.bestSpread < 0) return;
    const atSec = Math.round(this.capturedAtMs / 100) / 10;
    this.canvas.toBlob(
      (blob) => {
        if (!blob || this.roundId !== roundId) return;
        this.revoke();
        this.state.set({ roundId, url: URL.createObjectURL(blob), atSec });
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  }

  private clear(): void {
    this.roundId = '';
    this.bestSpread = -1;
    this.capturedAtMs = 0;
    if (this.state.get().url === null) return;
    this.revoke();
    this.state.set({ roundId: '', url: null, atSec: 0 });
  }

  private revoke(): void {
    const { url } = this.state.get();
    if (url) URL.revokeObjectURL(url);
  }
}
