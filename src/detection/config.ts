export interface DetectionConfig {
  reversalThreshold: number;
  triggerRatio: number;
  minHandTravel: number;
  requireOppositeHands: boolean;
  cooldownMs: number;
  minVisibility: number;
  smoothingMinCutoff: number;
  smoothingBeta: number;
  smoothingDerivativeCutoff: number;
  trackingLossResetMs: number;
  maxJumpScale: number;
}

export const SENSITIVITY_MIN = 1;
export const SENSITIVITY_MAX = 10;
export const DEFAULT_SENSITIVITY = 5;

const THRESHOLD_BY_SENSITIVITY = [0.34, 0.3, 0.26, 0.22, 0.19, 0.16, 0.14, 0.12, 0.1, 0.08];

export function thresholdsForSensitivity(sensitivity: number): Pick<DetectionConfig, 'reversalThreshold' | 'minHandTravel'> {
  const level = Math.round(Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, sensitivity)));
  const reversalThreshold = THRESHOLD_BY_SENSITIVITY[level - 1];
  return { reversalThreshold, minHandTravel: Number((reversalThreshold * 0.4).toFixed(3)) };
}

export const DEFAULT_DETECTION_CONFIG: DetectionConfig = {
  ...thresholdsForSensitivity(DEFAULT_SENSITIVITY),
  triggerRatio: 0.35,
  requireOppositeHands: true,
  cooldownMs: 55,
  minVisibility: 0.5,
  smoothingMinCutoff: 4,
  smoothingBeta: 4,
  smoothingDerivativeCutoff: 4,
  trackingLossResetMs: 400,
  maxJumpScale: 1.5,
};
