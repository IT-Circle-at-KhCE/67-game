import { BRAND } from '../brand';
import { GestureDemo } from '../components/GestureDemo';
import { Key } from '../components/Key';
import { leaderboardStore } from '../leaderboard/leaderboardStore';
import { entriesFor } from '../leaderboard/ranking';
import { useStore } from '../lib/store';
import { controller } from '../runtime';
import { settingsStore } from '../settings';

export function HomeScreen() {
  const { entries } = useStore(leaderboardStore);
  const { day, durationSec } = useStore(settingsStore);
  const todayBest = entriesFor(entries, day)[0];
  const allTimeBest = entriesFor(entries, 'all')[0];

  return (
    <section className="screen home">
      <div className="home-title">
        <h1 className="mega-title" aria-label={`67 ${BRAND.title}`}>
          <span className="mega-digits">
            <span className="digit digit-six">6</span>
            <span className="digit digit-seven">7</span>
          </span>
          <span className="mega-word">{BRAND.title}</span>
        </h1>
        <p className="tagline">
          How many 6-7s can you pull off in <strong>{durationSec}&nbsp;seconds?</strong>
        </p>
        <div className="home-actions">
          <button type="button" className="btn btn-hero" onClick={() => controller.goPrep({ clearName: true })}>
            START <Key>ENTER</Key>
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => controller.openLeaderboard()}>
            Leaderboard <Key>L</Key>
          </button>
        </div>
      </div>

      <aside className="home-side">
        <div className="demo-frame">
          <GestureDemo />
        </div>
        <ol className="how-to">
          <li>
            <span>
              <b>Palms up</b>, elbows bent, like you're weighing two things.
            </span>
          </li>
          <li>
            <span>
              <b>Alternate</b>: one hand up while the other goes down.
            </span>
          </li>
          <li>
            <span>
              Every switch is <b>+1</b>. Go as fast as you can!
            </span>
          </li>
        </ol>
        <div className="best-scores">
          <div className="best">
            <span className="hud-label">DAY {day} BEST</span>
            <span className="best-score">{todayBest?.score ?? '—'}</span>
            <span className="best-name">{todayBest?.name ?? 'Be the first!'}</span>
          </div>
          <div className="best">
            <span className="hud-label">ALL-TIME</span>
            <span className="best-score">{allTimeBest?.score ?? '—'}</span>
            <span className="best-name">{allTimeBest?.name ?? 'Nobody yet'}</span>
          </div>
        </div>
      </aside>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <span key={copy}>
              {BRAND.ticker.map((item) => (
                <span key={item} className="ticker-item">
                  {item} <i>✦</i>
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
