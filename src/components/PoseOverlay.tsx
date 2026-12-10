import { useEffect, useRef } from 'react';
import type { DebugFrame } from '../game/GameController';
import type { UpperBody } from '../detection/types';
import { coverRect } from '../lib/geometry';
import { controller, engine } from '../runtime';
import { settingsStore } from '../settings';

const HISTORY_MS = 4000;
const HUD_INTERVAL_MS = 100;
const SIX = '#ff5a1f';
const SEVEN = '#ffd23f';

interface Props {
  debug: boolean;
  skeleton: boolean;
}

interface HistoryPoint {
  t: number;
  diff: number;
  rep: boolean;
}

function drawBody(context: CanvasRenderingContext2D, body: UpperBody, map: (x: number, y: number) => [number, number], style: 'raw' | 'smooth') {
  const segments: [keyof UpperBody, keyof UpperBody, string][] = [
    ['leftShoulder', 'rightShoulder', '#fbf6ea'],
    ['leftShoulder', 'leftElbow', SIX],
    ['leftElbow', 'leftWrist', SIX],
    ['rightShoulder', 'rightElbow', SEVEN],
    ['rightElbow', 'rightWrist', SEVEN],
  ];
  context.lineCap = 'round';
  for (const [from, to, color] of segments) {
    const [x1, y1] = map(body[from].x, body[from].y);
    const [x2, y2] = map(body[to].x, body[to].y);
    context.strokeStyle = style === 'raw' ? 'rgba(255,255,255,0.35)' : color;
    context.lineWidth = style === 'raw' ? 2 : 7;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }
  if (style === 'raw') return;
  for (const [key, color] of [['leftWrist', SIX], ['rightWrist', SEVEN]] as const) {
    const [x, y] = map(body[key].x, body[key].y);
    context.fillStyle = color;
    context.strokeStyle = '#12101c';
    context.lineWidth = 4;
    context.beginPath();
    context.arc(x, y, 14, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
}

export function PoseOverlay({ debug, skeleton }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scopeRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLPreElement>(null);
  const history = useRef<HistoryPoint[]>([]);
  const repLog = useRef<string[]>([]);
  const lastHud = useRef(0);

  useEffect(() => {
    const offEvents = controller.events.on((event) => {
      if (event.type !== 'rep') return;
      const point = history.current.at(-1);
      if (point) point.rep = true;
      const seconds = ((event.rep.t - controller.state.get().startAt) / 1000).toFixed(2);
      repLog.current = [
        `+1 #${event.score} → ${event.rep.to}  L${event.rep.leftTravel.toFixed(2)} R${event.rep.rightTravel.toFixed(2)}  @${seconds}s`,
        ...repLog.current,
      ].slice(0, 6);
    });

    const offDebug = controller.debug.on((data: DebugFrame) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);

      const video = engine.video;
      const sourceAspect = video.videoWidth > 0 && !settingsStore.get().testMode ? video.videoWidth / video.videoHeight : data.frame.aspect;
      const rect = coverRect(width, height, sourceAspect);
      const map = (x: number, y: number): [number, number] => [rect.x + x * rect.width, rect.y + y * rect.height];

      if (debug && data.frame.body) drawBody(context, data.frame.body, map, 'raw');
      if (data.snapshot.smoothed && data.snapshot.tracking === 'ok') drawBody(context, data.snapshot.smoothed, map, 'smooth');

      if (!debug) return;
      history.current.push({ t: data.frame.t, diff: data.snapshot.tracking === 'ok' ? data.snapshot.diff : Number.NaN, rep: false });
      while (history.current.length && history.current[0].t < data.frame.t - HISTORY_MS) history.current.shift();
      drawScope(scopeRef.current, history.current, data.frame.t, controller.detector.getConfig().reversalThreshold);

      if (data.frame.t - lastHud.current < HUD_INTERVAL_MS || !hudRef.current) return;
      lastHud.current = data.frame.t;
      const { snapshot, readiness } = data;
      const engineState = engine.state.get();
      const config = controller.detector.getConfig();
      hudRef.current.textContent = [
        `detect ${engineState.fps} fps  camera ${engineState.cameraFps} fps  ${engineState.activeDelegate ?? '-'}  ${engineState.resolution}`,
        `pose ${engineState.detectMs}ms  camera→result ${engineState.latencyMs ?? '?'}ms`,
        `tracking ${snapshot.tracking}${snapshot.tracking === 'lost' ? ` (${Math.round(snapshot.lostForMs)}ms)` : ''}  conf ${snapshot.confidence.toFixed(2)}`,
        `state ${snapshot.state}  diff ${snapshot.diff >= 0 ? '+' : ''}${snapshot.diff.toFixed(2)}  T ±${config.reversalThreshold}`,
        `L ${snapshot.leftHeight.toFixed(2)}  R ${snapshot.rightHeight.toFixed(2)}  scale ${snapshot.scale.toFixed(3)}`,
        `count ${snapshot.count}  reject ${snapshot.lastRejection ?? '-'}  travel ≥${config.minHandTravel}`,
        `ready ${readiness.ready ? 'yes' : 'no'}  ${readiness.issue}  ${Math.round(readiness.progress * 100)}%`,
        '',
        ...repLog.current,
      ].join('\n');
    });

    return () => {
      offEvents();
      offDebug();
    };
  }, [debug]);

  useEffect(() => {
    if (skeleton || debug) return;
    const canvas = canvasRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  }, [skeleton, debug]);

  return (
    <>
      <canvas ref={canvasRef} className="pose-canvas mirrored" style={{ opacity: skeleton || debug ? 1 : 0 }} />
      {debug && (
        <div className="debug-hud">
          <pre ref={hudRef}>waiting for frames…</pre>
          <canvas ref={scopeRef} className="debug-scope" width={320} height={90} />
        </div>
      )}
    </>
  );
}

function drawScope(canvas: HTMLCanvasElement | null, points: HistoryPoint[], now: number, threshold: number) {
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return;
  const { width, height } = canvas;
  const range = 1.2;
  const toY = (value: number) => height / 2 - (value / range) * (height / 2);
  context.clearRect(0, 0, width, height);
  context.fillStyle = 'rgba(0,0,0,0.55)';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = 'rgba(255,255,255,0.25)';
  context.setLineDash([4, 4]);
  for (const level of [threshold, -threshold]) {
    context.beginPath();
    context.moveTo(0, toY(level));
    context.lineTo(width, toY(level));
    context.stroke();
  }
  context.setLineDash([]);
  context.strokeStyle = '#36f1cd';
  context.lineWidth = 2;
  context.beginPath();
  let drawing = false;
  for (const point of points) {
    const x = width - ((now - point.t) / HISTORY_MS) * width;
    if (Number.isNaN(point.diff)) {
      drawing = false;
      continue;
    }
    const y = toY(Math.max(-range, Math.min(range, point.diff)));
    if (drawing) context.lineTo(x, y);
    else context.moveTo(x, y);
    drawing = true;
  }
  context.stroke();
  context.fillStyle = SEVEN;
  for (const point of points) {
    if (!point.rep) continue;
    const x = width - ((now - point.t) / HISTORY_MS) * width;
    context.fillRect(x - 1, 0, 3, 8);
  }
}
