export interface LandmarkPoint {
  x: number;
  y: number;
  visibility: number;
}

export interface UpperBody {
  leftShoulder: LandmarkPoint;
  rightShoulder: LandmarkPoint;
  leftElbow: LandmarkPoint;
  rightElbow: LandmarkPoint;
  leftWrist: LandmarkPoint;
  rightWrist: LandmarkPoint;
}

export const UPPER_BODY_KEYS = [
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
] as const satisfies readonly (keyof UpperBody)[];

export type UpperBodyKey = (typeof UPPER_BODY_KEYS)[number];

export interface PoseFrame {
  t: number;
  aspect: number;
  body: UpperBody | null;
}

export type HandState = 'unknown' | 'left-high' | 'right-high';

export type TrackingStatus = 'waiting' | 'ok' | 'lost';

export type RejectionReason = 'cooldown' | 'one-hand-only' | null;

export interface RepEvent {
  t: number;
  count: number;
  to: Exclude<HandState, 'unknown'>;
  leftTravel: number;
  rightTravel: number;
}

export interface DetectorSnapshot {
  t: number;
  tracking: TrackingStatus;
  lostForMs: number;
  state: HandState;
  diff: number;
  leftHeight: number;
  rightHeight: number;
  scale: number;
  confidence: number;
  count: number;
  smoothed: UpperBody | null;
  lastRejection: RejectionReason;
}

export interface DetectorResult {
  snapshot: DetectorSnapshot;
  rep: RepEvent | null;
}
