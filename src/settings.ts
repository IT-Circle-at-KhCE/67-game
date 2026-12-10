import { DEFAULT_DETECTION_CONFIG, DEFAULT_SENSITIVITY, thresholdsForSensitivity, type DetectionConfig } from './detection/config';
import { Store } from './lib/store';

export type EventDay = 1 | 2;
export type ModelVariant = 'lite' | 'full';
export type Delegate = 'GPU' | 'CPU';
export type DelegatePreference = 'auto' | Delegate;

export interface Settings {
  durationSec: number;
  sensitivity: number;
  cameraId: string;
  day: EventDay;
  sound: boolean;
  debug: boolean;
  testMode: boolean;
  autoReturnSec: number;
  model: ModelVariant;
  delegate: DelegatePreference;
  numPoses: number;
  minPoseDetectionConfidence: number;
  minPosePresenceConfidence: number;
  minTrackingConfidence: number;
  cooldownMs: number;
  minVisibility: number;
  smoothingMinCutoff: number;
  smoothingBeta: number;
  triggerRatio: number;
  trackingLossResetMs: number;
  requireOppositeHands: boolean;
}

export const COUNTDOWN_SECONDS = 3;

export const DEFAULT_SETTINGS: Settings = {
  durationSec: 20,
  sensitivity: DEFAULT_SENSITIVITY,
  cameraId: '',
  day: 1,
  sound: true,
  debug: false,
  testMode: false,
  autoReturnSec: 45,
  model: 'lite',
  delegate: 'auto',
  numPoses: 1,
  minPoseDetectionConfidence: 0.5,
  minPosePresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
  cooldownMs: DEFAULT_DETECTION_CONFIG.cooldownMs,
  minVisibility: DEFAULT_DETECTION_CONFIG.minVisibility,
  smoothingMinCutoff: DEFAULT_DETECTION_CONFIG.smoothingMinCutoff,
  smoothingBeta: DEFAULT_DETECTION_CONFIG.smoothingBeta,
  triggerRatio: DEFAULT_DETECTION_CONFIG.triggerRatio,
  trackingLossResetMs: DEFAULT_DETECTION_CONFIG.trackingLossResetMs,
  requireOppositeHands: DEFAULT_DETECTION_CONFIG.requireOppositeHands,
};

const STORAGE_KEY = 'sixseven.settings.v1';
const SCHEMA_VERSION = 3;
const OPERATOR_CHOICES = ['durationSec', 'sensitivity', 'cameraId', 'day', 'sound', 'autoReturnSec'] as const satisfies readonly (keyof Settings)[];

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, testMode: false };
    const parsed = JSON.parse(raw) as Partial<Settings> & { schemaVersion?: number };
    const merged = { ...DEFAULT_SETTINGS };
    const keys: readonly (keyof Settings)[] =
      parsed.schemaVersion === SCHEMA_VERSION ? (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) : OPERATOR_CHOICES;
    for (const key of keys) {
      if (typeof parsed[key] === typeof DEFAULT_SETTINGS[key]) Object.assign(merged, { [key]: parsed[key] });
    }
    merged.day = merged.day === 2 ? 2 : 1;
    merged.testMode = false;
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export const settingsStore = new Store<Settings>(typeof localStorage === 'undefined' ? DEFAULT_SETTINGS : loadSettings());

function persistSettings(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settingsStore.get(), schemaVersion: SCHEMA_VERSION }));
  } catch {
    return;
  }
}

persistSettings();
settingsStore.subscribe(persistSettings);

export function detectionConfigFrom(settings: Settings): DetectionConfig {
  return {
    ...DEFAULT_DETECTION_CONFIG,
    ...thresholdsForSensitivity(settings.sensitivity),
    cooldownMs: settings.cooldownMs,
    minVisibility: settings.minVisibility,
    smoothingMinCutoff: settings.smoothingMinCutoff,
    smoothingBeta: settings.smoothingBeta,
    triggerRatio: settings.triggerRatio,
    trackingLossResetMs: settings.trackingLossResetMs,
    requireOppositeHands: settings.requireOppositeHands,
  };
}

export function resetAdvancedSettings(): void {
  const { day, cameraId, sound } = settingsStore.get();
  settingsStore.set({ ...DEFAULT_SETTINGS, day, cameraId, sound });
}
