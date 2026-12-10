import type { GestureDetector } from '../../src/detection/GestureDetector';
import type { DetectorSnapshot, PoseFrame, RepEvent, UpperBody } from '../../src/detection/types';

export interface SimulationOptions {
  fps?: number;
  aspect?: number;
  shoulderWidth?: number;
  shoulderY?: number;
  centerX?: number;
  noise?: number;
  seed?: number;
  visibility?: number;
  startMs?: number;
}

export interface HandPose {
  left: number;
  right: number;
  bodyOffsetY?: number;
  visibility?: number;
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function bodyAt(pose: HandPose, options: SimulationOptions = {}, jitter: () => number = () => 0): UpperBody {
  const aspect = options.aspect ?? 16 / 9;
  const shoulderWidth = options.shoulderWidth ?? 0.2;
  const centerX = options.centerX ?? 0.5;
  const shoulderY = (options.shoulderY ?? 0.45) + (pose.bodyOffsetY ?? 0);
  const scale = shoulderWidth * aspect;
  const visibility = pose.visibility ?? options.visibility ?? 0.95;
  const noise = options.noise ?? 0;
  const wobble = () => (jitter() * 2 - 1) * noise * scale;
  const point = (x: number, y: number) => ({ x: x + wobble() / aspect, y: y + wobble(), visibility });
  const leftX = centerX + shoulderWidth / 2;
  const rightX = centerX - shoulderWidth / 2;
  return {
    leftShoulder: point(leftX, shoulderY),
    rightShoulder: point(rightX, shoulderY),
    leftElbow: point(leftX + 0.02, shoulderY + 0.6 * scale),
    rightElbow: point(rightX - 0.02, shoulderY + 0.6 * scale),
    leftWrist: point(leftX + 0.04, shoulderY - pose.left * scale),
    rightWrist: point(rightX - 0.04, shoulderY - pose.right * scale),
  };
}

export function simulate(
  durationMs: number,
  poseAt: (seconds: number) => HandPose | null,
  options: SimulationOptions = {},
): PoseFrame[] {
  const fps = options.fps ?? 30;
  const aspect = options.aspect ?? 16 / 9;
  const start = options.startMs ?? 1000;
  const random = seededRandom(options.seed ?? 67);
  const frames: PoseFrame[] = [];
  const frameCount = Math.floor((durationMs / 1000) * fps);
  for (let index = 0; index <= frameCount; index += 1) {
    const elapsed = (index * 1000) / fps;
    const pose = poseAt(elapsed / 1000);
    frames.push({ t: start + elapsed, aspect, body: pose ? bodyAt(pose, options, random) : null });
  }
  return frames;
}

export function antiPhase(amplitude: number, frequencyHz: number, center = 0.6) {
  return (seconds: number): HandPose => {
    const wave = amplitude * Math.sin(2 * Math.PI * frequencyHz * seconds);
    return { left: center + wave, right: center - wave };
  };
}

export function run(detector: GestureDetector, frames: PoseFrame[]) {
  const reps: RepEvent[] = [];
  const snapshots: DetectorSnapshot[] = [];
  for (const frame of frames) {
    const result = detector.process(frame);
    snapshots.push(result.snapshot);
    if (result.rep) reps.push(result.rep);
  }
  return { reps, snapshots, count: reps.length };
}
