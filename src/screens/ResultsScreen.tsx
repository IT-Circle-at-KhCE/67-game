import { useEffect, useState } from 'react';
import { Confetti } from '../components/Confetti';
import { CountUp } from '../components/CountUp';
import { Key } from '../components/Key';
import type { RoundResult } from '../game/GameController';
import { controller } from '../runtime';

export function ResultsScreen({ result, autoReturnSec }: { result: RoundResult; autoReturnSec: number }) {
  const [secondsLeft, setSecondsLeft] = useState(autoReturnSec);
  const celebrate = result.isDayBest || result.isOverallBest;

  useEffect(() => {
    setSecondsLeft(autoReturnSec);
    if (autoReturnSec <= 0) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const left = Math.max(0, autoReturnSec - Math.floor((performance.now() - started) / 1000));
      setSecondsLeft(left);
      if (left === 0) controller.goHome();
    }, 250);
    return () => window.clearInterval(timer);
  }, [result.roundId, autoReturnSec]);

  return (
    <section className={`screen results ${celebrate ? 'is-record' : ''}`}>
      {celebrate && <Confetti />}
      <div className="results-main">
        <p className="results-name">{result.name}</p>
        <span className="hud-label">FINAL SCORE</span>
        <div className="final-score">
          <CountUp value={result.score} />
        </div>

        {celebrate && (
          <div className="record-banner">
            {result.isOverallBest ? 'NEW ALL-TIME HIGH SCORE!' : `NEW DAY ${result.day} HIGH SCORE!`}
          </div>
        )}

        <div className={`title-badge tier-${result.title.tier}`}>
          <span className="title-name">{result.title.title}</span>
          <span className="title-quip">{result.score === 0 ? "We didn't catch any 6-7s. Palms up and try again!" : result.title.quip}</span>
        </div>

        <div className="rank-line">
          {result.testMode ? (
            <span className="rank-chip is-test">TEST MODE · NOT SAVED</span>
          ) : result.saved ? (
            <>
              <span className="rank-chip">
                <b>#{result.dayRank}</b> DAY {result.day}
              </span>
              <span className="rank-chip">
                <b>#{result.overallRank}</b> ALL-TIME
              </span>
            </>
          ) : (
            <span className="rank-chip is-test">NOT RANKED</span>
          )}
        </div>
      </div>

      <div className="results-actions">
        <button type="button" className="btn btn-hero" onClick={() => controller.nextPlayer()}>
          NEXT PLAYER <Key>ENTER</Key>
        </button>
        <button type="button" className="btn" onClick={() => controller.retry()}>
          TRY AGAIN <Key>R</Key>
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => controller.openLeaderboard()}>
          Leaderboard <Key>L</Key>
        </button>
      </div>
      {autoReturnSec > 0 && <p className="auto-return">Back to the start screen in {secondsLeft}s</p>}
    </section>
  );
}
