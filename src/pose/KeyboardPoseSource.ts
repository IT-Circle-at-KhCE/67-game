import type { PoseFrame, UpperBody } from '../detection/types';
import { Emitter } from '../lib/store';

const FRAME_INTERVAL_MS = 1000 / 60;
const RESPONSE_TIME_MS = 35;
const HIGH = 1.0;
const LOW = 0.15;
const ASPECT = 16 / 9;
const SHOULDER_WIDTH = 0.18;
const SHOULDER_Y = 0.5;

export const TEST_MODE_KEYS = {
  leftUp: ['ArrowLeft', 'KeyA'],
  rightUp: ['ArrowRight', 'KeyS'],
  bothUp: ['ArrowUp'],
  bothDown: ['ArrowDown'],
} as const;

export class KeyboardPoseSource {
  readonly frames = new Emitter<PoseFrame>();
  private timer: number | null = null;
  private targetLeft = 0.55;
  private targetRight = 0.55;
  private left = 0.55;
  private right = 0.55;
  private lastTick = 0;

  get active(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) return;
    this.lastTick = performance.now();
    window.addEventListener('keydown', this.handleKey);
    this.timer = window.setInterval(this.tick, FRAME_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer === null) return;
    window.clearInterval(this.timer);
    window.removeEventListener('keydown', this.handleKey);
    this.timer = null;
  }

  private handleKey = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    const code = event.code as string;
    const matches = (keys: readonly string[]) => keys.includes(code);
    if (matches(TEST_MODE_KEYS.leftUp)) this.setTargets(HIGH, LOW);
    else if (matches(TEST_MODE_KEYS.rightUp)) this.setTargets(LOW, HIGH);
    else if (matches(TEST_MODE_KEYS.bothUp)) this.setTargets(HIGH, HIGH);
    else if (matches(TEST_MODE_KEYS.bothDown)) this.setTargets(LOW, LOW);
    else return;
    event.preventDefault();
  };

  private setTargets(left: number, right: number): void {
    this.targetLeft = left;
    this.targetRight = right;
  }

  private tick = (): void => {
    const now = performance.now();
    const dt = now - this.lastTick;
    this.lastTick = now;
    const blend = 1 - Math.exp(-dt / RESPONSE_TIME_MS);
    this.left += (this.targetLeft - this.left) * blend;
    this.right += (this.targetRight - this.right) * blend;
    this.frames.emit({ t: now, aspect: ASPECT, body: this.buildBody() });
  };

  private buildBody(): UpperBody {
    const scale = SHOULDER_WIDTH * ASPECT;
    const leftX = 0.5 + SHOULDER_WIDTH / 2;
    const rightX = 0.5 - SHOULDER_WIDTH / 2;
    const point = (x: number, y: number) => ({ x, y, visibility: 0.99 });
    return {
      leftShoulder: point(leftX, SHOULDER_Y),
      rightShoulder: point(rightX, SHOULDER_Y),
      leftElbow: point(leftX + 0.03, SHOULDER_Y + 0.55 * scale),
      rightElbow: point(rightX - 0.03, SHOULDER_Y + 0.55 * scale),
      leftWrist: point(leftX + 0.05, SHOULDER_Y + 0.2 * scale - this.left * scale * 0.6),
      rightWrist: point(rightX - 0.05, SHOULDER_Y + 0.2 * scale - this.right * scale * 0.6),
    };
  }
}
