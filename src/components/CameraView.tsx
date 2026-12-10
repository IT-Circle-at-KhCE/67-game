import { useEffect, useRef, type ReactNode } from 'react';
import { useStore } from '../lib/store';
import { engine, retryCamera } from '../runtime';
import { settingsStore } from '../settings';
import { PoseOverlay } from './PoseOverlay';

interface Props {
  className?: string;
  children?: ReactNode;
}

export function CameraView({ className = '', children }: Props) {
  const feedRef = useRef<HTMLDivElement>(null);
  const engineState = useStore(engine.state);
  const { debug, testMode } = useStore(settingsStore);

  useEffect(() => {
    if (!feedRef.current) return;
    return engine.attach(feedRef.current);
  }, []);

  const cameraProblem = !testMode && engineState.camera !== 'live' && engineState.camera !== 'starting' && engineState.camera !== 'idle';
  const modelProblem = !testMode && engineState.model === 'error';
  const warmingUp = !testMode && !cameraProblem && !modelProblem && (engineState.model !== 'ready' || engineState.camera !== 'live');

  return (
    <div className={`camera ${className}`}>
      <div className={`camera-feed mirrored ${testMode ? 'is-test' : ''}`} ref={feedRef} />
      <PoseOverlay debug={debug} skeleton={testMode} />
      {testMode && <div className="test-mode-badge">TEST MODE · keyboard ← → simulate hands</div>}
      {children}
      {warmingUp && (
        <div className="camera-notice">
          <div className="spinner" aria-hidden="true">
            <span>6</span>
            <span>7</span>
          </div>
          <p>{engineState.model !== 'ready' ? 'Warming up the 6-7 detector…' : 'Starting camera…'}</p>
        </div>
      )}
      {(cameraProblem || modelProblem) && (
        <div className="camera-notice is-error" role="alert">
          <strong>{modelProblem ? 'DETECTOR OFFLINE' : 'CAMERA PROBLEM'}</strong>
          <p>{modelProblem ? engineState.modelMessage : engineState.cameraMessage}</p>
          <div className="notice-actions">
            {cameraProblem && (
              <button type="button" className="btn btn-small" onClick={() => void retryCamera()}>
                Retry camera
              </button>
            )}
            <button type="button" className="btn btn-small btn-ghost" onClick={() => settingsStore.set({ testMode: true })}>
              Use keyboard test mode
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
