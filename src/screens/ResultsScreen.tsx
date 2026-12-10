import { Confetti } from '../components/Confetti';
import { CountUp } from '../components/CountUp';
import { Key } from '../components/Key';
import type { RoundResult } from '../game/GameController';
import { useStore } from '../lib/store';
import { controller, roundSnapshot } from '../runtime';

export function ResultsScreen({ result }: { result: RoundResult }) {
  const snapshot = useStore(roundSnapshot.state);
  const photo = snapshot.roundId === result.roundId ? snapshot.url : null;
  const celebrate = result.isDayBest || result.isOverallBest;

  return (
    <section className={`screen results ${celebrate ? 'is-record' : ''} ${photo ? 'has-photo' : ''}`}>
      {celebrate && <Confetti />}
      <div className="results-body">
        {photo && (
          <figure className="snapshot">
            <img src={photo} alt={`${result.name} mid 6-7`} />
            <figcaption>
              <span className="text-six">6</span>
              <span className="text-seven">7</span> CAUGHT AT {snapshot.atSec.toFixed(1)}s
            </figcaption>
          </figure>
        )}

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
    </section>
  );
}
