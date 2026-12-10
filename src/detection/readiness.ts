import { minimumVisibility } from './GestureDetector';
import type { PoseFrame } from './types';

export type ReadinessIssue = 'no-person' | 'hands-hidden' | 'too-far' | 'too-close' | 'off-center' | 'hold-still' | 'ok';

export interface ReadinessConfig {
  minVisibility: number;
  minShoulderWidth: number;
  maxShoulderWidth: number;
  maxCenterOffset: number;
  minShoulderHeight: number;
  holdMs: number;
  graceMs: number;
}

export const DEFAULT_READINESS_CONFIG: ReadinessConfig = {
  minVisibility: 0.5,
  minShoulderWidth: 0.09,
  maxShoulderWidth: 0.42,
  maxCenterOffset: 0.22,
  minShoulderHeight: 0.12,
  holdMs: 700,
  graceMs: 350,
};

export interface ReadinessStatus {
  ready: boolean;
  issue: ReadinessIssue;
  progress: number;
  checks: {
    personVisible: boolean;
    handsVisible: boolean;
    distanceOk: boolean;
    centered: boolean;
  };
}

export const NOT_READY: ReadinessStatus = {
  ready: false,
  issue: 'no-person',
  progress: 0,
  checks: { personVisible: false, handsVisible: false, distanceOk: false, centered: false },
};

export class ReadinessTracker {
  private config: ReadinessConfig;
  private goodSince: number | null = null;
  private lastGoodAt = Number.NEGATIVE_INFINITY;
  private lastStatus: ReadinessStatus = NOT_READY;

  constructor(config: Partial<ReadinessConfig> = {}) {
    this.config = { ...DEFAULT_READINESS_CONFIG, ...config };
  }

  updateConfig(partial: Partial<ReadinessConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  reset(): void {
    this.goodSince = null;
    this.lastGoodAt = Number.NEGATIVE_INFINITY;
    this.lastStatus = NOT_READY;
  }

  get status(): ReadinessStatus {
    return this.lastStatus;
  }

  update(frame: PoseFrame): ReadinessStatus {
    const evaluation = this.evaluate(frame);
    const allGood = evaluation.issue === 'ok';

    if (allGood) {
      this.lastGoodAt = frame.t;
      if (this.goodSince === null) this.goodSince = frame.t;
    } else if (frame.t - this.lastGoodAt > this.config.graceMs) {
      this.goodSince = null;
    }

    const wasReady = this.lastStatus.ready;
    const heldFor = this.goodSince === null ? 0 : frame.t - this.goodSince;
    const progress = Math.min(1, heldFor / this.config.holdMs);
    const ready = this.goodSince !== null && (progress >= 1 || wasReady);
    let issue: ReadinessIssue = evaluation.issue;
    if (ready) issue = 'ok';
    else if (allGood) issue = 'hold-still';

    this.lastStatus = { ready, issue, progress, checks: evaluation.checks };
    return this.lastStatus;
  }

  private evaluate(frame: PoseFrame): Pick<ReadinessStatus, 'issue' | 'checks'> {
    const body = frame.body;
    if (!body) return { issue: 'no-person', checks: NOT_READY.checks };

    const { minVisibility } = this.config;
    const shouldersVisible = Math.min(body.leftShoulder.visibility, body.rightShoulder.visibility) >= minVisibility;
    const handsVisible = minimumVisibility(body) >= minVisibility;
    const aspect = frame.aspect > 0 ? frame.aspect : 1;
    const shoulderWidth = Math.hypot(
      body.leftShoulder.x - body.rightShoulder.x,
      (body.leftShoulder.y - body.rightShoulder.y) / aspect,
    );
    const centerX = (body.leftShoulder.x + body.rightShoulder.x) / 2;
    const shoulderY = (body.leftShoulder.y + body.rightShoulder.y) / 2;
    const tooFar = shoulderWidth < this.config.minShoulderWidth;
    const tooClose = shoulderWidth > this.config.maxShoulderWidth || shoulderY < this.config.minShoulderHeight;
    const centered = Math.abs(centerX - 0.5) <= this.config.maxCenterOffset;

    const checks = {
      personVisible: shouldersVisible,
      handsVisible,
      distanceOk: shouldersVisible && !tooFar && !tooClose,
      centered: shouldersVisible && centered,
    };

    let issue: ReadinessIssue = 'ok';
    if (!shouldersVisible) issue = 'no-person';
    else if (tooFar) issue = 'too-far';
    else if (tooClose) issue = 'too-close';
    else if (!centered) issue = 'off-center';
    else if (!handsVisible) issue = 'hands-hidden';
    return { issue, checks };
  }
}

export const READINESS_MESSAGES: Record<ReadinessIssue, string> = {
  'no-person': 'Step into the frame',
  'hands-hidden': 'Show both hands, elbows bent',
  'too-far': 'Come a little closer',
  'too-close': 'Take a step back',
  'off-center': 'Move to the center',
  'hold-still': 'Hold it… calibrating',
  ok: 'Ready to go!',
};
