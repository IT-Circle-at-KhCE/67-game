import { DEFAULT_DETECTION_CONFIG, type DetectionConfig } from './config';
import { OneEuroFilter } from './oneEuroFilter';
import {
  UPPER_BODY_KEYS,
  type DetectorResult,
  type DetectorSnapshot,
  type HandState,
  type LandmarkPoint,
  type PoseFrame,
  type RejectionReason,
  type RepEvent,
  type UpperBody,
  type UpperBodyKey,
} from './types';

const SCALE_EASING = 0.15;
const MIN_SCALE = 1e-3;
const JUMP_WINDOW_MS = 250;

type AxisFilters = Record<UpperBodyKey, { x: OneEuroFilter; y: OneEuroFilter }>;

export function minimumVisibility(body: UpperBody): number {
  let minimum = 1;
  for (const key of UPPER_BODY_KEYS) minimum = Math.min(minimum, body[key].visibility);
  return minimum;
}

function distance(a: LandmarkPoint, b: LandmarkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class GestureDetector {
  private config: DetectionConfig;
  private filters: AxisFilters;
  private state: HandState = 'unknown';
  private armed = false;
  private count = 0;
  private scale = 0;
  private lostSince: number | null = null;
  private everTracked = false;
  private lastTransitionAt = Number.NEGATIVE_INFINITY;
  private lastTrackedAt = Number.NEGATIVE_INFINITY;
  private lastRawMidpoint: { x: number; y: number } | null = null;
  private highHandPeak = 0;
  private lowHandTrough = 0;
  private lastRejection: RejectionReason = null;
  private lastSnapshot: DetectorSnapshot;

  constructor(config: Partial<DetectionConfig> = {}) {
    this.config = { ...DEFAULT_DETECTION_CONFIG, ...config };
    this.filters = this.createFilters();
    this.lastSnapshot = this.emptySnapshot(0);
  }

  getConfig(): DetectionConfig {
    return { ...this.config };
  }

  updateConfig(partial: Partial<DetectionConfig>): void {
    this.config = { ...this.config, ...partial };
    for (const key of UPPER_BODY_KEYS) {
      for (const filter of [this.filters[key].x, this.filters[key].y]) {
        filter.minCutoff = this.config.smoothingMinCutoff;
        filter.beta = this.config.smoothingBeta;
        filter.derivativeCutoff = this.config.smoothingDerivativeCutoff;
      }
    }
  }

  reset(): void {
    this.state = 'unknown';
    this.count = 0;
    this.lastTransitionAt = Number.NEGATIVE_INFINITY;
    this.lastRejection = null;
    this.resetFilters();
  }

  get snapshot(): DetectorSnapshot {
    return this.lastSnapshot;
  }

  process(frame: PoseFrame): DetectorResult {
    const body = frame.body;
    if (!body || minimumVisibility(body) < this.config.minVisibility) {
      return { snapshot: this.handleLoss(frame.t, body), rep: null };
    }

    const aspect = frame.aspect > 0 ? frame.aspect : 1;
    const raw = this.toAspectSpace(body, aspect);
    const rawScale = distance(raw.leftShoulder, raw.rightShoulder);
    if (rawScale < MIN_SCALE) {
      return { snapshot: this.handleLoss(frame.t, body), rep: null };
    }

    this.detectIdentityJump(raw, frame.t);
    this.lostSince = null;
    this.everTracked = true;
    this.lastTrackedAt = frame.t;

    const smoothed = this.smooth(raw, frame.t);
    const smoothedScale = Math.max(distance(smoothed.leftShoulder, smoothed.rightShoulder), MIN_SCALE);
    this.scale = this.scale > 0 ? this.scale + SCALE_EASING * (smoothedScale - this.scale) : smoothedScale;

    const shoulderMidY = (smoothed.leftShoulder.y + smoothed.rightShoulder.y) / 2;
    const leftHeight = (shoulderMidY - smoothed.leftWrist.y) / this.scale;
    const rightHeight = (shoulderMidY - smoothed.rightWrist.y) / this.scale;
    const diff = leftHeight - rightHeight;

    const rep = this.advanceStateMachine(frame.t, leftHeight, rightHeight, diff);

    this.lastSnapshot = {
      t: frame.t,
      tracking: 'ok',
      lostForMs: 0,
      state: this.state,
      diff,
      leftHeight,
      rightHeight,
      scale: this.scale,
      confidence: minimumVisibility(body),
      count: this.count,
      smoothed: this.fromAspectSpace(smoothed, aspect),
      lastRejection: this.lastRejection,
    };
    return { snapshot: this.lastSnapshot, rep };
  }

  private advanceStateMachine(t: number, leftHeight: number, rightHeight: number, diff: number): RepEvent | null {
    const armThreshold = this.config.reversalThreshold;
    const triggerThreshold = armThreshold * this.config.triggerRatio;

    if (this.state === 'unknown') {
      if (diff > armThreshold) this.enterState('left-high', t, leftHeight, rightHeight, true);
      else if (diff < -armThreshold) this.enterState('right-high', t, rightHeight, leftHeight, true);
      return null;
    }

    const leftIsHigh = this.state === 'left-high';
    const highHand = leftIsHigh ? leftHeight : rightHeight;
    const lowHand = leftIsHigh ? rightHeight : leftHeight;
    const towardHigh = leftIsHigh ? diff : -diff;
    this.highHandPeak = Math.max(this.highHandPeak, highHand);
    this.lowHandTrough = Math.min(this.lowHandTrough, lowHand);

    if (!this.armed) {
      if (towardHigh > armThreshold) {
        this.armed = true;
      } else if (towardHigh < -armThreshold) {
        this.enterState(leftIsHigh ? 'right-high' : 'left-high', t, lowHand, highHand, true);
      }
      return null;
    }

    if (towardHigh >= -triggerThreshold) return null;

    if (t - this.lastTransitionAt < this.config.cooldownMs) {
      this.lastRejection = 'cooldown';
      return null;
    }

    const fallingTravel = this.highHandPeak - highHand;
    const risingTravel = lowHand - this.lowHandTrough;
    const next: Exclude<HandState, 'unknown'> = leftIsHigh ? 'right-high' : 'left-high';
    const rejection: RejectionReason =
      this.config.requireOppositeHands &&
      (fallingTravel < this.config.minHandTravel || risingTravel < this.config.minHandTravel)
        ? 'one-hand-only'
        : null;

    this.enterState(next, t, lowHand, highHand, -towardHigh > armThreshold);
    this.lastRejection = rejection;
    if (rejection) return null;

    this.count += 1;
    return {
      t,
      count: this.count,
      to: next,
      leftTravel: leftIsHigh ? fallingTravel : risingTravel,
      rightTravel: leftIsHigh ? risingTravel : fallingTravel,
    };
  }

  private enterState(state: Exclude<HandState, 'unknown'>, t: number, highHand: number, lowHand: number, armed: boolean): void {
    this.state = state;
    this.armed = armed;
    this.lastTransitionAt = t;
    this.highHandPeak = highHand;
    this.lowHandTrough = lowHand;
  }

  private handleLoss(t: number, body: UpperBody | null): DetectorSnapshot {
    if (this.lostSince === null) this.lostSince = t;
    const lostForMs = t - this.lostSince;
    if (lostForMs >= this.config.trackingLossResetMs && this.state !== 'unknown') {
      this.state = 'unknown';
      this.resetFilters();
    }
    this.lastSnapshot = {
      ...this.lastSnapshot,
      t,
      tracking: this.everTracked ? 'lost' : 'waiting',
      lostForMs,
      state: this.state,
      confidence: body ? minimumVisibility(body) : 0,
      count: this.count,
    };
    return this.lastSnapshot;
  }

  private detectIdentityJump(raw: UpperBody, t: number): void {
    const midpoint = {
      x: (raw.leftShoulder.x + raw.rightShoulder.x) / 2,
      y: (raw.leftShoulder.y + raw.rightShoulder.y) / 2,
    };
    const previous = this.lastRawMidpoint;
    this.lastRawMidpoint = midpoint;
    if (!previous || this.scale <= 0 || t - this.lastTrackedAt > JUMP_WINDOW_MS) return;
    const jump = Math.hypot(midpoint.x - previous.x, midpoint.y - previous.y);
    if (jump > this.config.maxJumpScale * this.scale) {
      this.state = 'unknown';
      this.resetFilters();
      this.lastRawMidpoint = midpoint;
    }
  }

  private smooth(raw: UpperBody, t: number): UpperBody {
    const result = {} as UpperBody;
    for (const key of UPPER_BODY_KEYS) {
      result[key] = {
        x: this.filters[key].x.filter(raw[key].x, t),
        y: this.filters[key].y.filter(raw[key].y, t),
        visibility: raw[key].visibility,
      };
    }
    return result;
  }

  private toAspectSpace(body: UpperBody, aspect: number): UpperBody {
    const result = {} as UpperBody;
    for (const key of UPPER_BODY_KEYS) result[key] = { ...body[key], x: body[key].x * aspect };
    return result;
  }

  private fromAspectSpace(body: UpperBody, aspect: number): UpperBody {
    const result = {} as UpperBody;
    for (const key of UPPER_BODY_KEYS) result[key] = { ...body[key], x: body[key].x / aspect };
    return result;
  }

  private createFilters(): AxisFilters {
    const filters = {} as AxisFilters;
    for (const key of UPPER_BODY_KEYS) {
      filters[key] = {
        x: new OneEuroFilter(this.config.smoothingMinCutoff, this.config.smoothingBeta, this.config.smoothingDerivativeCutoff),
        y: new OneEuroFilter(this.config.smoothingMinCutoff, this.config.smoothingBeta, this.config.smoothingDerivativeCutoff),
      };
    }
    return filters;
  }

  private resetFilters(): void {
    for (const key of UPPER_BODY_KEYS) {
      this.filters[key].x.reset();
      this.filters[key].y.reset();
    }
    this.scale = 0;
    this.lastRawMidpoint = null;
  }

  private emptySnapshot(t: number): DetectorSnapshot {
    return {
      t,
      tracking: 'waiting',
      lostForMs: 0,
      state: 'unknown',
      diff: 0,
      leftHeight: 0,
      rightHeight: 0,
      scale: 0,
      confidence: 0,
      count: 0,
      smoothed: null,
      lastRejection: null,
    };
  }
}
