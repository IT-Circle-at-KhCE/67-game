import { useEffect, useRef } from 'react';
import { controller } from '../runtime';

export function RoundTimer() {
  const valueRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    let lastText = '';
    const tick = () => {
      const { screen, startAt, endAt, durationSec } = controller.state.get();
      const now = performance.now();
      const remainingMs = screen === 'countdown' ? durationSec * 1000 : Math.max(0, endAt - now);
      const text = remainingMs >= 10000 ? Math.ceil(remainingMs / 1000).toString() : (Math.ceil(remainingMs / 100) / 10).toFixed(1);
      if (text !== lastText && valueRef.current) {
        valueRef.current.textContent = text;
        lastText = text;
      }
      if (barRef.current) barRef.current.style.transform = `scaleY(${endAt > startAt ? remainingMs / (endAt - startAt) : 1})`;
      rootRef.current?.classList.toggle('is-final', screen === 'playing' && remainingMs <= 5000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="round-timer" ref={rootRef}>
      <span className="hud-label">TIME</span>
      <span className="timer-value" ref={valueRef} />
      <div className="timer-track">
        <div className="timer-bar" ref={barRef} />
      </div>
    </div>
  );
}
