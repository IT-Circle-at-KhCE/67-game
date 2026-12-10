import { useEffect } from 'react';
import { BRAND } from './brand';
import { OperatorPanel } from './components/OperatorPanel';
import { toggleFullscreen } from './lib/fullscreen';
import { isModalOpen } from './lib/modal';
import { useStore } from './lib/store';
import { bootRuntime, controller } from './runtime';
import { GameScreen } from './screens/GameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LeaderboardScreen } from './screens/LeaderboardScreen';
import { PrepScreen } from './screens/PrepScreen';
import { ResultsScreen } from './screens/ResultsScreen';
import { settingsStore } from './settings';
import { uiStore } from './uiStore';

let booted = false;

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function primaryAction(force: boolean): void {
  switch (controller.screen) {
    case 'home':
      controller.goPrep({ clearName: true });
      break;
    case 'prep':
      controller.startRound({ force });
      break;
    case 'results':
      controller.nextPlayer();
      break;
    case 'leaderboard':
      controller.closeLeaderboard();
      break;
    default:
      break;
  }
}

function handleShortcut(event: KeyboardEvent): void {
  if (event.key === 'F2') {
    event.preventDefault();
    uiStore.set((state) => ({ panelOpen: !state.panelOpen }));
    return;
  }
  const { panelOpen } = uiStore.get();
  if (panelOpen && event.key === 'Escape' && !isModalOpen()) {
    uiStore.set({ panelOpen: false });
    return;
  }
  if (isModalOpen() || panelOpen || event.ctrlKey || event.metaKey || event.altKey) return;

  const typing = isTypingTarget(event.target);
  const screen = controller.screen;

  if (event.key === 'Enter' || (event.key === ' ' && !typing)) {
    if (typing && !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    primaryAction(event.shiftKey);
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    if (typing && event.target instanceof HTMLElement) {
      event.target.blur();
      return;
    }
    if (controller.inRound) controller.cancelRound();
    else if (screen === 'leaderboard') controller.closeLeaderboard();
    else if (screen !== 'home') controller.goHome();
    return;
  }

  if (typing || event.repeat) return;
  const settings = settingsStore.get();

  switch (event.key.toLowerCase()) {
    case 'r':
      controller.retry();
      break;
    case 'n':
      if (!controller.inRound) controller.nextPlayer();
      break;
    case 'l':
      if (screen === 'leaderboard') controller.closeLeaderboard();
      else controller.openLeaderboard();
      break;
    case 'h':
      if (!controller.inRound) controller.goHome();
      break;
    case 'f':
      toggleFullscreen();
      break;
    case 'm':
      settingsStore.set({ sound: !settings.sound });
      break;
    case 'd':
      settingsStore.set({ debug: !settings.debug });
      break;
    case 't':
      if (!controller.inRound) settingsStore.set({ testMode: !settings.testMode });
      break;
    default:
      return;
  }
  event.preventDefault();
}

export function App() {
  const game = useStore(controller.state);
  const settings = useStore(settingsStore);
  const { panelOpen } = useStore(uiStore);

  useEffect(() => {
    if (!booted) {
      booted = true;
      void bootRuntime();
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (game.screen !== 'leaderboard') uiStore.set({ boardManage: false });
  }, [game.screen]);

  const inGame = game.screen === 'countdown' || game.screen === 'playing';

  return (
    <div className={`app screen-${game.screen}`}>
      <header className="top-bar">
        <div className="brand-mark">
          <span className="brand-badge">IT</span>
          <span>
            {BRAND.org} <i>·</i> {BRAND.event}
          </span>
        </div>
        <div className="top-status">
          {settings.testMode && <span className="chip chip-test">TEST MODE</span>}
          {!settings.sound && <span className="chip">MUTED</span>}
          <span className="chip chip-day">DAY {settings.day}</span>
          <button type="button" className="gear" aria-label="Operator settings (F2)" onClick={() => uiStore.set({ panelOpen: true })}>
            ⚙
          </button>
        </div>
      </header>

      <main className="stage">
        {game.screen === 'home' && <HomeScreen />}
        {game.screen === 'prep' && <PrepScreen game={game} />}
        {inGame && <GameScreen game={game} />}
        {game.screen === 'results' && game.result && <ResultsScreen result={game.result} autoReturnSec={settings.autoReturnSec} />}
        {game.screen === 'leaderboard' && <LeaderboardScreen />}
      </main>

      {panelOpen && <OperatorPanel />}
    </div>
  );
}
