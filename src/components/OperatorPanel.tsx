import { useEffect, useState, type ReactNode } from 'react';
import { SENSITIVITY_MAX, SENSITIVITY_MIN, thresholdsForSensitivity } from '../detection/config';
import { downloadCsv, leaderboardStore } from '../leaderboard/leaderboardStore';
import { registerModal } from '../lib/modal';
import { useStore } from '../lib/store';
import { controller, engine, restartEverything, retryCamera } from '../runtime';
import { resetAdvancedSettings, settingsStore, type Settings } from '../settings';
import { uiStore } from '../uiStore';
import { ConfirmDialog } from './ConfirmDialog';
import { Key } from './Key';
import { toggleFullscreen } from '../lib/fullscreen';

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="op-row">
      <div className="op-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="op-control">{children}</div>
    </div>
  );
}

function Toggle({ value, onChange, label }: { value: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={value} aria-label={label} className={`switch ${value ? 'is-on' : ''}`} onClick={() => onChange(!value)}>
      <span />
    </button>
  );
}

function NumberField<K extends keyof Settings>({ field, min, max, step }: { field: K; min: number; max: number; step: number }) {
  const value = useStore(settingsStore)[field] as number;
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const next = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(next)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, next));
    settingsStore.set({ [field]: clamped } as Partial<Settings>);
    setDraft(String(clamped));
  };
  return (
    <input
      type="number"
      className="op-number"
      value={draft}
      min={min}
      max={max}
      step={step}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
      }}
    />
  );
}

const SENSITIVITY_LABELS: Record<number, string> = { 1: 'Strict', 3: 'Firm', 5: 'Balanced', 7: 'Generous', 10: 'Very generous' };

export function OperatorPanel() {
  const settings = useStore(settingsStore);
  const engineState = useStore(engine.state);
  const game = useStore(controller.state);
  const { entries } = useStore(leaderboardStore);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const thresholds = thresholdsForSensitivity(settings.sensitivity);
  const close = () => uiStore.set({ panelOpen: false });
  const set = (patch: Partial<Settings>) => settingsStore.set(patch);
  const nearestLabel = SENSITIVITY_LABELS[settings.sensitivity];

  useEffect(() => registerModal(), []);
  useEffect(() => {
    void engine.refreshDevices();
  }, []);

  return (
    <div className="op-backdrop" onClick={close} role="presentation">
      <aside className="op-panel" onClick={(event) => event.stopPropagation()} aria-label="Operator settings">
        <header className="op-header">
          <h2>OPERATOR</h2>
          <button type="button" className="btn btn-small btn-ghost" onClick={close}>
            Close <Key>F2</Key>
          </button>
        </header>

        <div className="op-body">
          <section>
            <h3>Round</h3>
            <Row label="Event day" hint="New scores go to this day's board">
              <div className="segmented">
                {([1, 2] as const).map((day) => (
                  <button key={day} type="button" className={settings.day === day ? 'is-active' : ''} onClick={() => set({ day })}>
                    Day {day}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Round length" hint={game.screen === 'playing' ? 'Applies from the next round' : 'Seconds'}>
              <div className="segmented">
                {[15, 20, 30].map((seconds) => (
                  <button key={seconds} type="button" className={settings.durationSec === seconds ? 'is-active' : ''} onClick={() => set({ durationSec: seconds })}>
                    {seconds}s
                  </button>
                ))}
              </div>
              <NumberField field="durationSec" min={5} max={120} step={1} />
            </Row>
            <Row label="Auto-return" hint="Results → start screen after N seconds (0 = off)">
              <NumberField field="autoReturnSec" min={0} max={600} step={5} />
            </Row>
          </section>

          <section>
            <h3>Detection</h3>
            <Row label={`Sensitivity: ${settings.sensitivity}${nearestLabel ? ` · ${nearestLabel}` : ''}`} hint={`Swing needed ±${thresholds.reversalThreshold} shoulder widths`}>
              <input
                type="range"
                min={SENSITIVITY_MIN}
                max={SENSITIVITY_MAX}
                step={1}
                value={settings.sensitivity}
                onChange={(event) => set({ sensitivity: Number(event.target.value) })}
              />
            </Row>
            <Row label="Debug overlay" hint="Landmarks, wrist heights, FPS, events (D)">
              <Toggle label="Debug overlay" value={settings.debug} onChange={(debug) => set({ debug })} />
            </Row>
            <details className="op-advanced">
              <summary>Advanced tuning</summary>
              <Row label="Require both hands" hint="Reject single-hand waving">
                <Toggle label="Require both hands" value={settings.requireOppositeHands} onChange={(requireOppositeHands) => set({ requireOppositeHands })} />
              </Row>
              <Row label="Trigger point" hint="Where a swing scores, as a fraction of the swing threshold (lower = snappier)">
                <NumberField field="triggerRatio" min={0.1} max={1} step={0.05} />
              </Row>
              <Row label="Cooldown (ms)" hint="Minimum time between two points">
                <NumberField field="cooldownMs" min={0} max={400} step={5} />
              </Row>
              <Row label="Min landmark visibility" hint="Below this counts as tracking loss">
                <NumberField field="minVisibility" min={0.05} max={0.99} step={0.05} />
              </Row>
              <Row label="Smoothing min cutoff (Hz)" hint="Lower = smoother but laggier, 0 = off">
                <NumberField field="smoothingMinCutoff" min={0} max={20} step={0.5} />
              </Row>
              <Row label="Smoothing speed boost (β)" hint="Higher = less lag on fast moves">
                <NumberField field="smoothingBeta" min={0} max={10} step={0.1} />
              </Row>
              <Row label="Tracking-loss reset (ms)" hint="After this long, position re-arms">
                <NumberField field="trackingLossResetMs" min={100} max={3000} step={50} />
              </Row>
              <Row label="Pose model" hint="Full is more accurate, slower">
                <div className="segmented">
                  {(['lite', 'full'] as const).map((model) => (
                    <button key={model} type="button" className={settings.model === model ? 'is-active' : ''} onClick={() => set({ model })}>
                      {model}
                    </button>
                  ))}
                </div>
              </Row>
              <Row label="Processor" hint={`Active: ${engineState.activeDelegate ?? '—'}${engineState.delegateNote ? ` · ${engineState.delegateNote}` : ''}`}>
                <div className="segmented">
                  {(['auto', 'GPU', 'CPU'] as const).map((delegate) => (
                    <button key={delegate} type="button" className={settings.delegate === delegate ? 'is-active' : ''} onClick={() => set({ delegate })}>
                      {delegate}
                    </button>
                  ))}
                </div>
              </Row>
              <Row label="People tracked" hint="Closest person is the player · above 1 costs speed">
                <NumberField field="numPoses" min={1} max={4} step={1} />
              </Row>
              <Row label="Pose detection confidence">
                <NumberField field="minPoseDetectionConfidence" min={0.1} max={0.95} step={0.05} />
              </Row>
              <Row label="Pose presence confidence">
                <NumberField field="minPosePresenceConfidence" min={0.1} max={0.95} step={0.05} />
              </Row>
              <Row label="Tracking confidence">
                <NumberField field="minTrackingConfidence" min={0.1} max={0.95} step={0.05} />
              </Row>
              <button type="button" className="btn btn-small btn-ghost" onClick={resetAdvancedSettings}>
                Restore default tuning
              </button>
            </details>
          </section>

          <section>
            <h3>Camera</h3>
            <Row label="Camera" hint={`${engineState.camera}${engineState.resolution ? ` · ${engineState.resolution}` : ''} · camera ${engineState.cameraFps} fps · detect ${engineState.fps} fps · pose ${engineState.detectMs}ms`}>
              <select value={settings.cameraId || engineState.activeDeviceId} onChange={(event) => set({ cameraId: event.target.value })}>
                {engineState.devices.length === 0 && <option value="">No cameras found</option>}
                {engineState.devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => void retryCamera()}>
                Reconnect
              </button>
            </Row>
          </section>

          <section>
            <h3>Display & sound</h3>
            <Row label="Sound effects" hint="M">
              <Toggle label="Sound effects" value={settings.sound} onChange={(sound) => set({ sound })} />
            </Row>
            <Row label="Fullscreen" hint="F">
              <button type="button" className="btn btn-small" onClick={toggleFullscreen}>
                Toggle fullscreen
              </button>
            </Row>
            <Row label="Keyboard test mode" hint="No camera needed · scores never saved (T)">
              <Toggle label="Keyboard test mode" value={settings.testMode} onChange={(testMode) => set({ testMode })} />
            </Row>
          </section>

          <section>
            <h3>Leaderboard · {entries.length} scores</h3>
            <div className="op-buttons">
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  uiStore.set({ panelOpen: false, boardManage: true });
                  controller.openLeaderboard();
                }}
                disabled={controller.inRound}
              >
                Manage / remove entries
              </button>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => downloadCsv(1)}>
                CSV Day 1
              </button>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => downloadCsv(2)}>
                CSV Day 2
              </button>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => downloadCsv('all')}>
                CSV Overall
              </button>
            </div>
          </section>

          <section>
            <h3>Emergency</h3>
            <div className="op-buttons">
              <button type="button" className="btn btn-small" onClick={() => { controller.emergencyReset(); close(); }}>
                Restart game (keep camera)
              </button>
              <button type="button" className="btn btn-small btn-danger" onClick={() => setConfirmRestart(true)}>
                Reload camera + detector
              </button>
              <button type="button" className="btn btn-small btn-ghost" onClick={() => window.location.reload()}>
                Reload page
              </button>
            </div>
          </section>

          <section className="op-shortcuts">
            <h3>Shortcuts</h3>
            <dl>
              <dt><Key>ENTER</Key></dt><dd>Start / go / next player</dd>
              <dt><Key>SHIFT</Key>+<Key>ENTER</Key></dt><dd>Force start (skip calibration)</dd>
              <dt><Key>ESC</Key></dt><dd>Cancel round / back</dd>
              <dt><Key>R</Key></dt><dd>Restart round / try again</dd>
              <dt><Key>N</Key></dt><dd>Next participant</dd>
              <dt><Key>L</Key></dt><dd>Leaderboard</dd>
              <dt><Key>H</Key></dt><dd>Home screen</dd>
              <dt><Key>F</Key> <Key>M</Key> <Key>D</Key> <Key>T</Key></dt><dd>Fullscreen · mute · debug · test mode</dd>
              <dt><Key>F2</Key></dt><dd>This panel</dd>
              <dt><Key>←</Key> <Key>→</Key></dt><dd>Test mode: raise left / right hand</dd>
            </dl>
          </section>
        </div>
      </aside>
      {confirmRestart && (
        <ConfirmDialog
          title="Reload camera and detector?"
          message="The current round is cancelled and the pose model is reloaded. Takes a few seconds."
          confirmLabel="Reload"
          onCancel={() => setConfirmRestart(false)}
          onConfirm={() => {
            setConfirmRestart(false);
            close();
            void restartEverything();
          }}
        />
      )}
    </div>
  );
}
