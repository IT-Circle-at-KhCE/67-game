import { sfx } from './audio/sfx';
import { GameController } from './game/GameController';
import { RoundSnapshot } from './game/RoundSnapshot';
import { addEntry, leaderboardStore, nextPlayerNumber } from './leaderboard/leaderboardStore';
import { KeyboardPoseSource } from './pose/KeyboardPoseSource';
import { PoseEngine, type ModelOptions } from './pose/PoseEngine';
import { COUNTDOWN_SECONDS, detectionConfigFrom, settingsStore, type Settings } from './settings';

export const engine = new PoseEngine();
export const keyboardSource = new KeyboardPoseSource();

export const controller = new GameController({
  now: () => performance.now(),
  roundSettings: () => {
    const settings = settingsStore.get();
    return {
      durationSec: settings.durationSec,
      countdownSec: COUNTDOWN_SECONDS,
      day: settings.day,
      testMode: settings.testMode,
    };
  },
  submitEntry: addEntry,
  entries: () => leaderboardStore.get().entries,
  nextPlayerNumber,
  detection: detectionConfigFrom(settingsStore.get()),
});

export const roundSnapshot = new RoundSnapshot(controller, engine.video);

function modelOptionsFrom(settings: Settings): ModelOptions {
  return {
    model: settings.model,
    delegate: settings.delegate,
    numPoses: settings.numPoses,
    minPoseDetectionConfidence: settings.minPoseDetectionConfidence,
    minPosePresenceConfidence: settings.minPosePresenceConfidence,
    minTrackingConfidence: settings.minTrackingConfidence,
  };
}

const MODEL_KEYS = [
  'model',
  'delegate',
  'numPoses',
  'minPoseDetectionConfidence',
  'minPosePresenceConfidence',
  'minTrackingConfidence',
] as const satisfies readonly (keyof Settings)[];

engine.frames.on((frame) => {
  if (!settingsStore.get().testMode) controller.ingest(frame);
});

keyboardSource.frames.on((frame) => {
  if (settingsStore.get().testMode) controller.ingest(frame);
});

function syncFrameSources(): void {
  const screen = controller.screen;
  const needsFrames = screen === 'prep' || screen === 'countdown' || screen === 'playing';
  const { testMode } = settingsStore.get();
  engine.setDetectionActive(needsFrames && !testMode);
  if (needsFrames && testMode) keyboardSource.start();
  else keyboardSource.stop();
}

controller.state.subscribe(syncFrameSources);

let previousSettings = settingsStore.get();
sfx.enabled = previousSettings.sound;

settingsStore.subscribe(() => {
  const settings = settingsStore.get();
  controller.updateDetection(detectionConfigFrom(settings));
  sfx.enabled = settings.sound;
  if (MODEL_KEYS.some((key) => settings[key] !== previousSettings[key])) {
    void engine.loadModel(modelOptionsFrom(settings));
  }
  if (settings.cameraId !== previousSettings.cameraId) void engine.startCamera(settings.cameraId);
  if (settings.testMode !== previousSettings.testMode) {
    if (controller.inRound) controller.cancelRound();
    else if (controller.screen === 'prep') controller.goPrep();
    syncFrameSources();
  }
  previousSettings = settings;
});

controller.events.on((event) => {
  switch (event.type) {
    case 'countdown':
      sfx.countdown(event.remaining);
      break;
    case 'go':
      sfx.go();
      break;
    case 'rep':
      if (event.score === 67 || event.score % 25 === 0) sfx.milestone();
      else sfx.rep(event.combo, event.rep.to === 'left-high');
      break;
    case 'tracking':
      if (event.status === 'lost') sfx.warning();
      break;
    case 'finished':
      if (event.result.isDayBest || event.result.isOverallBest) sfx.fanfare();
      else sfx.end();
      break;
    case 'cancelled':
      break;
  }
});

const unlockAudio = () => sfx.unlock();
window.addEventListener('keydown', unlockAudio, { capture: true });
window.addEventListener('pointerdown', unlockAudio, { capture: true });

export async function bootRuntime(): Promise<void> {
  const settings = settingsStore.get();
  await Promise.all([engine.loadModel(modelOptionsFrom(settings)), engine.startCamera(settings.cameraId)]);
}

export async function restartEverything(): Promise<void> {
  controller.emergencyReset();
  const settings = settingsStore.get();
  await engine.restart(modelOptionsFrom(settings), settings.cameraId);
}

export function retryCamera(): Promise<void> {
  return engine.startCamera(settingsStore.get().cameraId);
}
