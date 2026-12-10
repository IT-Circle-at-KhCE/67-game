import { describe, expect, it } from 'vitest';
import { GestureDetector } from '../src/detection/GestureDetector';
import { DEFAULT_DETECTION_CONFIG, thresholdsForSensitivity } from '../src/detection/config';
import { antiPhase, run, simulate, type HandPose } from './helpers/simulate';

const expectedReversals = (frequencyHz: number, seconds: number) => Math.round(2 * frequencyHz * seconds) - 1;

describe('valid alternating movement', () => {
  it.each([
    { frequency: 1, seconds: 5 },
    { frequency: 2, seconds: 5 },
    { frequency: 3, seconds: 4 },
  ])('counts every reversal of a clean $frequency Hz 6-7 motion', ({ frequency, seconds }) => {
    const detector = new GestureDetector();
    const { count } = run(detector, simulate(seconds * 1000, antiPhase(0.45, frequency)));
    expect(Math.abs(count - expectedReversals(frequency, seconds))).toBeLessThanOrEqual(1);
  });

  it('keeps up with fast 4 Hz flapping at 30 fps with landmark noise', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, antiPhase(0.5, 4), { noise: 0.03, seed: 7 });
    const { count } = run(detector, frames);
    expect(Math.abs(count - expectedReversals(4, 5))).toBeLessThanOrEqual(2);
  });

  it('works for a small, distant participant once normalised by shoulder width', () => {
    const detector = new GestureDetector();
    const frames = simulate(4000, antiPhase(0.4, 2), { shoulderWidth: 0.09, noise: 0.03 });
    const { count } = run(detector, frames);
    expect(Math.abs(count - expectedReversals(2, 4))).toBeLessThanOrEqual(1);
  });

  it('alternates the direction of every scored reversal', () => {
    const detector = new GestureDetector();
    const { reps } = run(detector, simulate(3000, antiPhase(0.45, 2)));
    for (let index = 1; index < reps.length; index += 1) {
      expect(reps[index].to).not.toBe(reps[index - 1].to);
    }
    expect(reps.map((rep) => rep.count)).toEqual(reps.map((_, index) => index + 1));
  });

  it('does not depend on frame rate', () => {
    const at15 = run(new GestureDetector(), simulate(4000, antiPhase(0.45, 2), { fps: 15 })).count;
    const at60 = run(new GestureDetector(), simulate(4000, antiPhase(0.45, 2), { fps: 60 })).count;
    expect(Math.abs(at15 - at60)).toBeLessThanOrEqual(1);
  });
});

describe('initial position', () => {
  it('does not score the first detected hand position', () => {
    const detector = new GestureDetector();
    const { count, snapshots } = run(detector, simulate(2000, () => ({ left: 1, right: 0 })));
    expect(count).toBe(0);
    expect(snapshots.at(-1)?.state).toBe('left-high');
  });

  it('scores only the first real reversal after the starting pose', () => {
    const detector = new GestureDetector();
    const frames = simulate(2000, (s) => (s < 1 ? { left: 1, right: 0.1 } : { left: 0.1, right: 1 }));
    expect(run(detector, frames).count).toBe(1);
  });
});

describe('noise rejection', () => {
  it('ignores jitter while holding the hands still', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, () => ({ left: 0.6, right: 0.6 }), { noise: 0.08, seed: 3 });
    expect(run(detector, frames).count).toBe(0);
  });

  it('ignores jitter while one hand is held up', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, () => ({ left: 0.85, right: 0.5 }), { noise: 0.08, seed: 11 });
    expect(run(detector, frames).count).toBe(0);
  });

  it('ignores tiny hand shakes below the movement threshold', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, antiPhase(0.06, 5), { noise: 0.02 });
    expect(run(detector, frames).count).toBe(0);
  });

  it('scores a reversal only once even when the signal chatters around the threshold', () => {
    const detector = new GestureDetector();
    const threshold = DEFAULT_DETECTION_CONFIG.reversalThreshold;
    const sequence: HandPose[] = [
      { left: 1, right: 0.2 },
      { left: 1, right: 0.2 },
      { left: 0.2, right: 1 },
      { left: 0.6 - threshold / 2 - 0.01, right: 0.6 + threshold / 2 + 0.01 },
      { left: 0.6 - threshold / 2 + 0.02, right: 0.6 + threshold / 2 - 0.02 },
      { left: 0.6 - threshold / 2 - 0.01, right: 0.6 + threshold / 2 + 0.01 },
      { left: 0.6 - threshold / 2 + 0.02, right: 0.6 + threshold / 2 - 0.02 },
      { left: 0.2, right: 1 },
    ];
    const detector2 = new GestureDetector({ smoothingMinCutoff: 0 });
    const frames = simulate(sequence.length * 100 - 1, (s) => sequence[Math.min(sequence.length - 1, Math.floor(s * 10))]);
    expect(run(detector2, frames).count).toBe(1);
    expect(run(detector, frames).count).toBe(1);
  });

  it('enforces the cooldown between reversals', () => {
    const detector = new GestureDetector({ smoothingMinCutoff: 0, cooldownMs: 200 });
    const frames = simulate(2000, antiPhase(0.5, 6), { fps: 60 });
    const { reps } = run(detector, frames);
    for (let index = 1; index < reps.length; index += 1) {
      expect(reps[index].t - reps[index - 1].t).toBeGreaterThanOrEqual(200);
    }
  });
});

describe('incomplete movements', () => {
  it('does not score when a hand drops to neutral and comes back up', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, (s) => {
      const lift = 0.5 + 0.5 * Math.abs(Math.sin(2 * Math.PI * s));
      return { left: 0.4 + lift, right: 0.4 };
    });
    expect(run(detector, frames).count).toBe(0);
  });

  it('does not score half-swings that never cross to the other side', () => {
    const detector = new GestureDetector();
    const threshold = DEFAULT_DETECTION_CONFIG.reversalThreshold;
    const frames = simulate(5000, antiPhase(threshold * 0.45, 2));
    expect(run(detector, frames).count).toBe(0);
  });
});

describe('simultaneous movement', () => {
  it('does not score when both hands move up and down together', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, (s) => {
      const wave = 0.5 * Math.sin(2 * Math.PI * 2 * s);
      return { left: 0.6 + wave, right: 0.6 + wave };
    }, { noise: 0.03 });
    expect(run(detector, frames).count).toBe(0);
  });

  it('does not score when both hands move together with an offset', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, (s) => {
      const wave = 0.5 * Math.sin(2 * Math.PI * 2 * s);
      return { left: 0.9 + wave, right: 0.4 + wave };
    });
    expect(run(detector, frames).count).toBe(0);
  });

  it('does not score whole-body bobbing', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, (s) => ({ left: 0.8, right: 0.3, bodyOffsetY: 0.1 * Math.sin(2 * Math.PI * 2 * s) }));
    expect(run(detector, frames).count).toBe(0);
  });

  it('does not score a single hand waving while the other stays still', () => {
    const detector = new GestureDetector();
    const frames = simulate(5000, (s) => ({ left: 0.6 + 0.6 * Math.sin(2 * Math.PI * 2 * s), right: 0.6 }));
    expect(run(detector, frames).count).toBe(0);
  });

  it('can be configured to allow single-hand movement', () => {
    const detector = new GestureDetector({ requireOppositeHands: false });
    const frames = simulate(5000, (s) => ({ left: 0.6 + 0.6 * Math.sin(2 * Math.PI * 2 * s), right: 0.6 }));
    expect(run(detector, frames).count).toBeGreaterThan(15);
  });
});

describe('tracking loss', () => {
  it('reports lost tracking and never scores while the body is missing', () => {
    const detector = new GestureDetector();
    const motion = antiPhase(0.45, 2);
    const frames = simulate(4000, (s) => (s > 1.5 && s < 2.5 ? null : motion(s)));
    const { reps, snapshots } = run(detector, frames);
    const lostSnapshots = snapshots.filter((snapshot) => snapshot.tracking === 'lost');
    expect(lostSnapshots.length).toBeGreaterThan(20);
    expect(reps.some((rep) => rep.t > 2500 && rep.t < 3500)).toBe(false);
  });

  it('does not award a point for the position seen when tracking returns after a long loss', () => {
    const detector = new GestureDetector();
    const frames = simulate(3000, (s) => {
      if (s < 1) return { left: 1, right: 0.2 };
      if (s < 2) return null;
      return { left: 0.2, right: 1 };
    });
    expect(run(detector, frames).count).toBe(0);
  });

  it('keeps its state through a brief dropout so the rhythm is not broken', () => {
    const motion = antiPhase(0.45, 2);
    const clean = run(new GestureDetector(), simulate(4000, motion)).count;
    const glitchy = run(
      new GestureDetector(),
      simulate(4000, (s) => (s > 2.05 && s < 2.15 ? null : motion(s))),
    ).count;
    expect(Math.abs(clean - glitchy)).toBeLessThanOrEqual(1);
  });

  it('treats low-visibility landmarks as tracking loss', () => {
    const detector = new GestureDetector();
    const motion = antiPhase(0.45, 2);
    const frames = simulate(3000, (s) => ({ ...motion(s), visibility: 0.2 }));
    const { count, snapshots } = run(detector, frames);
    expect(count).toBe(0);
    expect(snapshots.at(-1)?.tracking).not.toBe('ok');
  });

  it('reports waiting before anyone has been seen', () => {
    const detector = new GestureDetector();
    const { snapshots } = run(detector, simulate(500, () => null));
    expect(snapshots.at(-1)?.tracking).toBe('waiting');
  });

  it('does not score when tracking jumps to a different person', () => {
    const detector = new GestureDetector({ smoothingMinCutoff: 0 });
    const first = simulate(1000, () => ({ left: 1, right: 0.2 }), { centerX: 0.3 });
    const second = simulate(1000, () => ({ left: 0.2, right: 1 }), { centerX: 0.75, startMs: 2000 + 1000 / 30 });
    expect(run(detector, [...first, ...second]).count).toBe(0);
  });
});

describe('configuration', () => {
  it('maps higher sensitivity to lower thresholds', () => {
    expect(thresholdsForSensitivity(10).reversalThreshold).toBeLessThan(thresholdsForSensitivity(1).reversalThreshold);
    expect(thresholdsForSensitivity(99)).toEqual(thresholdsForSensitivity(10));
  });

  it('counts smaller movements at higher sensitivity', () => {
    const frames = simulate(4000, antiPhase(0.13, 2));
    const low = run(new GestureDetector(thresholdsForSensitivity(1)), frames).count;
    const high = run(new GestureDetector(thresholdsForSensitivity(10)), frames).count;
    expect(low).toBe(0);
    expect(high).toBeGreaterThan(5);
  });

  it('resets the count and state', () => {
    const detector = new GestureDetector();
    run(detector, simulate(2000, antiPhase(0.45, 2)));
    detector.reset();
    const after = detector.process(simulate(0, () => ({ left: 0.6, right: 0.6 }), { startMs: 9000 })[0]);
    expect(after.snapshot.count).toBe(0);
    expect(after.snapshot.state).toBe('unknown');
  });
});

describe('responsiveness', () => {
  const meanDelayAfterCrossing = (amplitude: number, frequency: number) => {
    const frames = simulate(6000, antiPhase(amplitude, frequency), { noise: 0.03, seed: 9 });
    const { reps } = run(new GestureDetector(), frames);
    const halfPeriodMs = 500 / frequency;
    return reps.reduce((sum, rep) => sum + ((rep.t - 1000) % halfPeriodMs), 0) / reps.length;
  };

  it.each([
    [0.25, 2],
    [0.45, 2],
    [0.6, 4],
  ])('scores within 50 ms of the hands crossing (amplitude %f, %i Hz)', (amplitude, frequency) => {
    expect(meanDelayAfterCrossing(amplitude, frequency)).toBeLessThan(50);
  });

  it('scores as the hands cross, before the swing completes', () => {
    const detector = new GestureDetector({ smoothingMinCutoff: 0 });
    const threshold = DEFAULT_DETECTION_CONFIG.reversalThreshold;
    const crossing = threshold * 0.5;
    const sequence: HandPose[] = [
      { left: 1, right: 0.2 },
      { left: 0.6 - crossing / 2, right: 0.6 + crossing / 2 },
    ];
    const frames = simulate(199, (s) => sequence[Math.min(1, Math.floor(s * 10))]);
    expect(run(detector, frames).count).toBe(1);
  });

  it('re-arms without scoring when a swing turns back halfway', () => {
    const detector = new GestureDetector({ smoothingMinCutoff: 0 });
    const threshold = DEFAULT_DETECTION_CONFIG.reversalThreshold;
    const slightlyRight = { left: 0.6 - threshold * 0.25, right: 0.6 + threshold * 0.25 };
    const sequence: HandPose[] = [
      { left: 1, right: 0.2 },
      slightlyRight,
      { left: 1, right: 0.2 },
      { left: 0.2, right: 1 },
      { left: 1, right: 0.2 },
    ];
    const frames = simulate(sequence.length * 100 - 1, (s) => sequence[Math.min(sequence.length - 1, Math.floor(s * 10))]);
    const { reps } = run(detector, frames);
    expect(reps.map((rep) => rep.to)).toEqual(['right-high', 'right-high', 'left-high']);
  });
});
