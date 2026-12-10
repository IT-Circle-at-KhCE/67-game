import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { LandmarkPoint, UpperBody } from '../detection/types';

export const POSE_INDEX = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
} as const satisfies Record<keyof UpperBody, number>;

const FRAME_MARGIN = 0.02;

function insideFrame(landmark: NormalizedLandmark): boolean {
  return (
    landmark.x >= -FRAME_MARGIN &&
    landmark.x <= 1 + FRAME_MARGIN &&
    landmark.y >= -FRAME_MARGIN &&
    landmark.y <= 1 + FRAME_MARGIN
  );
}

function toPoint(landmark: NormalizedLandmark, visibilityAvailable: boolean): LandmarkPoint {
  const reported = visibilityAvailable ? landmark.visibility : (landmark.presence ?? 1);
  const visibility = Number.isFinite(reported) && insideFrame(landmark) ? reported : 0;
  return { x: landmark.x, y: landmark.y, visibility };
}

export function toUpperBody(landmarks: NormalizedLandmark[]): UpperBody | null {
  if (landmarks.length <= POSE_INDEX.rightWrist) return null;
  const visibilityAvailable = landmarks.some((landmark) => (landmark.visibility ?? 0) > 0);
  const body = {} as UpperBody;
  for (const [key, index] of Object.entries(POSE_INDEX) as [keyof UpperBody, number][]) {
    body[key] = toPoint(landmarks[index], visibilityAvailable);
  }
  return body;
}

export function pickPrimaryBody(poses: NormalizedLandmark[][], aspect: number): UpperBody | null {
  let best: UpperBody | null = null;
  let bestScore = -Infinity;
  for (const landmarks of poses) {
    const body = toUpperBody(landmarks);
    if (!body) continue;
    const width = Math.hypot((body.leftShoulder.x - body.rightShoulder.x) * aspect, body.leftShoulder.y - body.rightShoulder.y);
    const centerOffset = Math.abs((body.leftShoulder.x + body.rightShoulder.x) / 2 - 0.5);
    const score = width - centerOffset * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = body;
    }
  }
  return best;
}
