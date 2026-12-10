import { useEffect, useRef } from 'react';
import { CameraView } from '../components/CameraView';
import { Key } from '../components/Key';
import { READINESS_MESSAGES } from '../detection/readiness';
import type { GameState } from '../game/GameController';
import { controller } from '../runtime';
import { settingsStore } from '../settings';
import { useStore } from '../lib/store';

export function PrepScreen({ game }: { game: GameState }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { testMode, durationSec } = useStore(settingsStore);
  const { readiness } = game;
  const tone = readiness.ready ? 'ready' : readiness.issue === 'hold-still' ? 'almost' : 'blocked';

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const checks: [string, boolean][] = [
    ['Body in frame', readiness.checks.personVisible],
    ['Good distance', readiness.checks.distanceOk],
    ['Centered', readiness.checks.centered],
    ['Both hands visible', readiness.checks.handsVisible],
  ];

  return (
    <section className="screen prep">
      <CameraView className={`prep-camera tone-${tone}`}>
        <svg className="position-guide" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect x="44" y="8" width="72" height="80" rx="3" className="guide-zone" />
          <circle cx="80" cy="27" r="9" className="guide-outline" />
          <path d="M58 54 Q60 41 80 39 Q100 41 102 54" className="guide-outline" />
          <path d="M60 52 L54 68 L42 64 M100 52 L106 68 L118 64" className="guide-outline guide-arms" />
        </svg>
        <div className={`prep-callout tone-${tone}`}>{READINESS_MESSAGES[readiness.issue]}</div>
      </CameraView>

      <aside className="prep-panel">
        <h2 className="panel-heading">
          GET IN <span className="text-six">POSI</span>
          <span className="text-seven">TION</span>
        </h2>
        <label className="field name-field">
          <span>Nickname (optional)</span>
          <input
            ref={inputRef}
            value={game.playerName}
            onChange={(event) => controller.setPlayerName(event.target.value)}
            placeholder="e.g. Wrist Wizard"
            maxLength={20}
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <ul className="checklist">
          {checks.map(([label, ok]) => (
            <li key={label} className={ok ? 'ok' : ''}>
              <span className="check-mark" aria-hidden="true">
                {ok ? '✓' : '·'}
              </span>
              {label}
            </li>
          ))}
        </ul>

        <div className={`calibration tone-${tone}`}>
          <div className="calibration-bar" style={{ transform: `scaleX(${readiness.ready ? 1 : readiness.progress})` }} />
          <span>{readiness.ready ? 'CALIBRATED' : 'CALIBRATING'}</span>
        </div>

        <button
          type="button"
          className="btn btn-hero btn-block"
          disabled={!readiness.ready}
          onClick={() => controller.startRound()}
        >
          {readiness.ready ? `GO — ${durationSec}s` : 'WAITING…'} <Key>ENTER</Key>
        </button>
        <p className="operator-hint">
          {testMode ? 'Test mode: scores are not saved. ' : ''}
          Operator: <Key>SHIFT</Key>+<Key>ENTER</Key> force start · <Key>ESC</Key> back
        </p>
      </aside>
    </section>
  );
}
