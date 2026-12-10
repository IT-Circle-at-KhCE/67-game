import { useEffect, useRef, useState } from 'react';
import { CameraView } from '../components/CameraView';
import { RoundTimer } from '../components/RoundTimer';
import type { GameState } from '../game/GameController';
import { controller } from '../runtime';

interface Floater {
  id: number;
  side: 'six' | 'seven';
  offset: number;
}

const MILESTONES: Record<number, string> = {
  10: 'WARMED UP',
  20: 'ON FIRE',
  30: 'WRISTS OF STEEL',
  40: 'UNSTOPPABLE',
  50: 'BRAINROT OVERLOAD',
  60: 'ALMOST 67…',
  67: 'SIX SEVEN!!!',
  80: 'BEYOND 67',
  100: 'TRIPLE DIGITS?!',
};

const RATE_WINDOW_MS = 2000;

function heatFor(score: number, ratePerSecond: number): number {
  const scoreHeat = score >= 67 ? 4 : score >= 45 ? 3 : score >= 25 ? 2 : score >= 10 ? 1 : 0;
  const rateHeat = ratePerSecond >= 5 ? 4 : ratePerSecond >= 4 ? 3 : ratePerSecond >= 3 ? 2 : ratePerSecond >= 2 ? 1 : 0;
  return Math.max(scoreHeat, rateHeat);
}

export function GameScreen({ game }: { game: GameState }) {
  const [countdown, setCountdown] = useState<string | null>(game.screen === 'countdown' ? '3' : null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [callout, setCallout] = useState<{ id: number; text: string } | null>(null);
  const [heat, setHeat] = useState(0);
  const repTimes = useRef<number[]>([]);
  const floaterId = useRef(0);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    const off = controller.events.on((event) => {
      if (event.type === 'countdown') setCountdown(String(event.remaining));
      if (event.type === 'go') {
        setCountdown('GO!');
        later(() => setCountdown(null), 650);
      }
      if (event.type === 'rep') {
        repTimes.current.push(event.rep.t);
        const id = ++floaterId.current;
        const side = event.rep.to === 'left-high' ? 'six' : 'seven';
        setFloaters((current) => [...current.slice(-7), { id, side, offset: Math.random() * 40 - 20 }]);
        later(() => setFloaters((current) => current.filter((floater) => floater.id !== id)), 750);
        const milestone = MILESTONES[event.score];
        if (milestone) {
          setCallout({ id, text: milestone });
          later(() => setCallout((current) => (current?.id === id ? null : current)), 1400);
        }
      }
    });

    const heatTimer = window.setInterval(() => {
      const now = performance.now();
      repTimes.current = repTimes.current.filter((time) => now - time <= RATE_WINDOW_MS);
      setHeat(heatFor(controller.state.get().score, repTimes.current.length / (RATE_WINDOW_MS / 1000)));
    }, 200);

    return () => {
      off();
      window.clearInterval(heatTimer);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const lit = game.lastRep ? (game.lastRep.to === 'left-high' ? 'six' : 'seven') : null;
  const trackingProblem = game.tracking !== 'ok';

  return (
    <section className={`screen game heat-${heat}`}>
      <div className="hud hud-score">
        <span className="hud-label">SCORE</span>
        <span key={game.score} className={`score-value digits-${String(game.score).length} ${game.score > 0 ? 'bump' : ''}`}>
          {game.score}
        </span>
        <span className={`combo ${game.combo >= 4 ? 'is-on' : ''}`}>COMBO ×{game.combo}</span>
        <span className="player-tag">{game.playerName || 'PLAYER'}</span>
      </div>

      <CameraView className="game-camera">
        <span key={`six-${lit === 'six' ? game.score : 'idle'}`} className={`hand-token token-six ${lit === 'six' ? 'is-lit' : ''}`}>
          6
        </span>
        <span key={`seven-${lit === 'seven' ? game.score : 'idle'}`} className={`hand-token token-seven ${lit === 'seven' ? 'is-lit' : ''}`}>
          7
        </span>
        {floaters.map((floater) => (
          <span key={floater.id} className={`floater floater-${floater.side}`} style={{ marginTop: floater.offset }}>
            +1
          </span>
        ))}
        {callout && (
          <div key={callout.id} className={`callout ${callout.text.startsWith('SIX') ? 'callout-67' : ''}`}>
            {callout.text}
          </div>
        )}
        {trackingProblem && game.screen === 'playing' && (
          <div className="tracking-lost" role="status">
            {game.tracking === 'waiting' ? 'STEP INTO THE FRAME' : "CAN'T SEE YOUR HANDS!"}
          </div>
        )}
      </CameraView>

      <RoundTimer />

      {countdown && (
        <div className="countdown-overlay" aria-live="assertive">
          <span key={countdown} className={`countdown-value ${countdown === 'GO!' ? 'is-go' : ''}`}>
            {countdown}
          </span>
          {countdown !== 'GO!' && <span className="countdown-hint">Palms up · get ready</span>}
        </div>
      )}
    </section>
  );
}
