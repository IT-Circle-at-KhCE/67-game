import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { PoseFrame } from '../detection/types';
import { Emitter, Store } from '../lib/store';
import type { Delegate, DelegatePreference, ModelVariant } from '../settings';
import { pickPrimaryBody } from './landmarks';

export type CameraStatus = 'idle' | 'starting' | 'live' | 'denied' | 'no-camera' | 'busy' | 'disconnected' | 'insecure' | 'error';
export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ModelOptions {
  model: ModelVariant;
  delegate: DelegatePreference;
  numPoses: number;
  minPoseDetectionConfidence: number;
  minPosePresenceConfidence: number;
  minTrackingConfidence: number;
}

export interface CameraDevice {
  deviceId: string;
  label: string;
}

export interface EngineState {
  camera: CameraStatus;
  cameraMessage: string | null;
  model: ModelStatus;
  modelMessage: string | null;
  activeDelegate: Delegate | null;
  delegateNote: string | null;
  devices: CameraDevice[];
  activeDeviceId: string;
  resolution: string;
  fps: number;
  cameraFps: number;
  detectMs: number;
  latencyMs: number | null;
}

const BASE = import.meta.env.BASE_URL;
const WORKER_URL = `${BASE}pose-worker.js`;
const FRAME_WIDTH = 640;
const WORKER_STALL_MS = 4000;
const MODEL_PATHS: Record<ModelVariant, string> = {
  lite: `${BASE}models/pose_landmarker_lite.task`,
  full: `${BASE}models/pose_landmarker_full.task`,
};
const RECONNECT_DELAY_MS = 2500;
const MAX_CONSECUTIVE_ERRORS = 15;

interface FrameMetadata {
  presentedFrames?: number;
  captureTime?: number;
}

interface InFlightFrame {
  timestamp: number;
  captureTime?: number;
  aspect: number;
  presentedFrames: number | null;
}

type WorkerMessage =
  | { type: 'ready'; delegate: Delegate }
  | { type: 'result'; timestamp: number; poses: NormalizedLandmark[][]; ms: number }
  | { type: 'frame-error'; timestamp: number; message: string }
  | { type: 'warning'; message: string }
  | { type: 'error'; message: string };

function workerOptions(options: ModelOptions) {
  return {
    numPoses: options.numPoses,
    minPoseDetectionConfidence: options.minPoseDetectionConfidence,
    minPosePresenceConfidence: options.minPosePresenceConfidence,
    minTrackingConfidence: options.minTrackingConfidence,
  };
}

function resolveDelegate(preference: DelegatePreference): { delegate: Delegate; note: string | null } {
  if (preference !== 'auto') return { delegate: preference, note: null };
  try {
    const fast = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    const probe = fast ?? document.createElement('canvas').getContext('webgl2');
    if (!probe) return { delegate: 'CPU', note: 'WebGL2 unavailable, using CPU' };
    const info = probe.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER));
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    if (!fast || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer)) {
      return { delegate: 'CPU', note: 'Software graphics detected, using CPU' };
    }
    return { delegate: 'GPU', note: null };
  } catch {
    return { delegate: 'CPU', note: 'GPU check failed, using CPU' };
  }
}

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata: FrameMetadata) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

function describeCameraError(error: unknown): { status: CameraStatus; message: string } {
  const name = error instanceof DOMException ? error.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return { status: 'denied', message: 'Camera permission was denied. Allow camera access for this site in the browser, then press Retry.' };
    case 'NotFoundError':
    case 'OverconstrainedError':
      return { status: 'no-camera', message: 'No camera found. Plug in a webcam — the game reconnects automatically.' };
    case 'NotReadableError':
    case 'AbortError':
      return { status: 'busy', message: 'The camera is busy. Close other apps using it (Zoom, Meet, OBS), then press Retry.' };
    default:
      return { status: 'error', message: error instanceof Error ? error.message : 'The camera could not be started.' };
  }
}

export class PoseEngine {
  readonly video: VideoWithFrameCallback;
  readonly state = new Store<EngineState>({
    camera: 'idle',
    cameraMessage: null,
    model: 'idle',
    modelMessage: null,
    activeDelegate: null,
    delegateNote: null,
    devices: [],
    activeDeviceId: '',
    resolution: '',
    fps: 0,
    cameraFps: 0,
    detectMs: 0,
    latencyMs: null,
  });
  readonly frames = new Emitter<PoseFrame>();

  private worker: Worker | null = null;
  private workerReady = false;
  private resolveWorkerReady: (() => void) | null = null;
  private inFlight: InFlightFrame | null = null;
  private inFlightSince = 0;
  private lastCaptureTime: number | undefined;
  private modelOptions: ModelOptions | null = null;
  private stream: MediaStream | null = null;
  private requestedDeviceId = '';
  private cameraAttempt = 0;
  private reconnectTimer: number | null = null;
  private frameHandle: number | null = null;
  private loopUsesVideoCallback = false;
  private detectionActive = false;
  private lastTimestamp = 0;
  private consecutiveErrors = 0;
  private fpsWindowStart = 0;
  private fpsFrames = 0;
  private detectTotalMs = 0;
  private latencyTotalMs = 0;
  private latencySamples = 0;
  private presentedAtWindowStart: number | null = null;
  private lastPresentedFrames: number | null = null;
  private parking: HTMLDivElement;

  constructor() {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    this.video.className = 'camera-video';
    this.parking = document.createElement('div');
    this.parking.className = 'camera-parking';
    this.parking.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.parking);
    this.parking.appendChild(this.video);
    navigator.mediaDevices?.addEventListener?.('devicechange', this.handleDeviceChange);
  }

  attach(container: HTMLElement): () => void {
    container.appendChild(this.video);
    void this.video.play().catch(() => undefined);
    return () => {
      if (this.video.parentElement === container) {
        this.parking.appendChild(this.video);
        void this.video.play().catch(() => undefined);
      }
    };
  }

  setDetectionActive(active: boolean): void {
    this.detectionActive = active;
    if (active) this.ensureLoop();
  }

  async loadModel(options: ModelOptions): Promise<void> {
    const previous = this.modelOptions;
    this.modelOptions = options;
    const rebuild = !this.worker || !previous || previous.model !== options.model || previous.delegate !== options.delegate;
    if (!rebuild && this.worker) {
      this.worker.postMessage({ type: 'options', options: workerOptions(options) });
      return;
    }
    await this.startWorker(options, resolveDelegate(options.delegate));
  }

  async startCamera(deviceId: string = this.requestedDeviceId): Promise<void> {
    this.requestedDeviceId = deviceId;
    this.clearReconnect();
    const attempt = ++this.cameraAttempt;

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.state.set({
        camera: 'insecure',
        cameraMessage: 'Camera access needs a secure page. Open the game at http://localhost, not an IP address.',
      });
      return;
    }

    this.stopStream();
    this.state.set({ camera: 'starting', cameraMessage: null });

    const constraints = (id: string): MediaStreamConstraints => ({
      audio: false,
      video: {
        ...(id ? { deviceId: { exact: id } } : {}),
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
    });

    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints(deviceId));
      } catch (error) {
        const name = error instanceof DOMException ? error.name : '';
        if (!deviceId || (name !== 'OverconstrainedError' && name !== 'NotFoundError')) throw error;
        stream = await navigator.mediaDevices.getUserMedia(constraints(''));
      }
    } catch (error) {
      if (attempt !== this.cameraAttempt) return;
      const { status, message } = describeCameraError(error);
      this.state.set({ camera: status, cameraMessage: message });
      if (status === 'no-camera' || status === 'busy' || status === 'error') this.scheduleReconnect();
      return;
    }

    if (attempt !== this.cameraAttempt) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    track?.addEventListener('ended', this.handleTrackEnded);
    this.video.srcObject = stream;
    await this.video.play().catch(() => undefined);
    const trackSettings = track?.getSettings() ?? {};
    this.state.set({
      camera: 'live',
      cameraMessage: null,
      activeDeviceId: trackSettings.deviceId ?? deviceId,
      resolution: `${trackSettings.width ?? this.video.videoWidth}×${trackSettings.height ?? this.video.videoHeight}`,
    });
    await this.refreshDevices();
    this.ensureLoop();
  }

  async refreshDevices(): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices
        .filter((device) => device.kind === 'videoinput')
        .map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Camera ${index + 1}` }));
      this.state.set({ devices: cameras });
    } catch {
      return;
    }
  }

  async restart(options: ModelOptions, deviceId: string): Promise<void> {
    this.stopLoop();
    this.stopWorker();
    this.modelOptions = null;
    await Promise.all([this.loadModel(options), this.startCamera(deviceId)]);
  }

  private startWorker(options: ModelOptions, choice: { delegate: Delegate; note: string | null }): Promise<void> {
    this.stopWorker();
    this.state.set({ model: 'loading', modelMessage: null, delegateNote: choice.note });
    const worker = new Worker(WORKER_URL);
    this.worker = worker;
    return new Promise<void>((resolve) => {
      this.resolveWorkerReady = resolve;
      worker.onmessage = (event: MessageEvent<WorkerMessage>) => this.handleWorkerMessage(worker, event.data);
      worker.onerror = (event) => {
        if (worker !== this.worker) return;
        event.preventDefault();
        this.failModel(event.message || 'The pose worker crashed');
      };
      worker.postMessage({
        type: 'init',
        base: BASE,
        modelPath: MODEL_PATHS[options.model],
        delegate: choice.delegate,
        options: workerOptions(options),
      });
    });
  }

  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    this.workerReady = false;
    this.inFlight = null;
    this.resolveWorkerReady?.();
    this.resolveWorkerReady = null;
  }

  private failModel(message: string): void {
    this.workerReady = false;
    this.state.set({ model: 'error', modelMessage: `Pose model failed to load: ${message}` });
    this.resolveWorkerReady?.();
    this.resolveWorkerReady = null;
  }

  private handleWorkerMessage(worker: Worker, message: WorkerMessage): void {
    if (worker !== this.worker) return;
    switch (message.type) {
      case 'ready':
        this.workerReady = true;
        this.lastTimestamp = 0;
        this.consecutiveErrors = 0;
        this.state.set({ model: 'ready', modelMessage: null, activeDelegate: message.delegate });
        this.resolveWorkerReady?.();
        this.resolveWorkerReady = null;
        this.ensureLoop();
        break;
      case 'result':
        this.completeFrame(message.timestamp, message.poses, message.ms);
        break;
      case 'frame-error':
        if (this.inFlight?.timestamp === message.timestamp) this.inFlight = null;
        this.consecutiveErrors += 1;
        if (this.consecutiveErrors === MAX_CONSECUTIVE_ERRORS) this.switchToCpu(`Pose detection keeps failing: ${message.message}`);
        break;
      case 'warning':
        console.warn(message.message);
        if (this.state.get().delegateNote === null) this.state.set({ delegateNote: 'GPU unavailable, using CPU' });
        break;
      case 'error':
        if (this.workerReady) console.warn(message.message);
        else this.failModel(message.message);
        break;
    }
  }

  private switchToCpu(reason: string): void {
    if (!this.modelOptions) return;
    console.warn(`${reason}; restarting the pose detector on CPU`);
    void this.startWorker(this.modelOptions, { delegate: 'CPU', note: 'Detector restarted on CPU' });
  }

  private ensureLoop(): void {
    if (this.frameHandle !== null) return;
    this.scheduleFrame();
  }

  private scheduleFrame(): void {
    if (typeof this.video.requestVideoFrameCallback === 'function' && this.stream) {
      this.loopUsesVideoCallback = true;
      this.frameHandle = this.video.requestVideoFrameCallback(this.handleFrame);
    } else {
      this.loopUsesVideoCallback = false;
      this.frameHandle = requestAnimationFrame(this.handleFrame);
    }
  }

  private stopLoop(): void {
    if (this.frameHandle === null) return;
    if (this.loopUsesVideoCallback) this.video.cancelVideoFrameCallback?.(this.frameHandle);
    else cancelAnimationFrame(this.frameHandle);
    this.frameHandle = null;
  }

  private handleFrame = (_now?: number, metadata?: FrameMetadata): void => {
    this.frameHandle = null;
    if (metadata?.presentedFrames !== undefined) this.lastPresentedFrames = metadata.presentedFrames;
    this.lastCaptureTime = metadata?.captureTime;
    if (this.detectionActive) this.detect();
    if (this.detectionActive || this.stream) this.scheduleFrame();
  };

  private detect(): void {
    const video = this.video;
    if (!this.worker || !this.workerReady || !this.stream || video.readyState < 2 || video.videoWidth === 0) return;
    if (this.inFlight) {
      if (performance.now() - this.inFlightSince > WORKER_STALL_MS) this.switchToCpu('Pose detector stalled');
      return;
    }
    let timestamp = performance.now();
    if (timestamp <= this.lastTimestamp) timestamp = this.lastTimestamp + 1;
    this.lastTimestamp = timestamp;
    const aspect = video.videoWidth / video.videoHeight;
    const frame: InFlightFrame = { timestamp, captureTime: this.lastCaptureTime, aspect, presentedFrames: this.lastPresentedFrames };
    this.inFlight = frame;
    this.inFlightSince = timestamp;
    const width = Math.min(FRAME_WIDTH, video.videoWidth);
    createImageBitmap(video, { resizeWidth: width, resizeHeight: Math.round(width / aspect), resizeQuality: 'low' })
      .then((bitmap) => {
        if (this.inFlight !== frame || !this.worker) {
          bitmap.close();
          return;
        }
        this.worker.postMessage({ type: 'frame', bitmap, timestamp }, [bitmap]);
      })
      .catch(() => {
        if (this.inFlight === frame) this.inFlight = null;
      });
  }

  private completeFrame(timestamp: number, poses: NormalizedLandmark[][], ms: number): void {
    const frame = this.inFlight;
    if (!frame || frame.timestamp !== timestamp) return;
    this.inFlight = null;
    this.consecutiveErrors = 0;
    this.frames.emit({ t: frame.timestamp, aspect: frame.aspect, body: pickPrimaryBody(poses, frame.aspect) });
    this.trackFps(performance.now(), ms, frame.captureTime);
    if (this.detectionActive && this.lastPresentedFrames !== frame.presentedFrames) this.detect();
  }

  private trackFps(now: number, detectMs: number, captureTime?: number): void {
    this.fpsFrames += 1;
    this.detectTotalMs += detectMs;
    if (captureTime !== undefined && captureTime > 0 && captureTime <= now) {
      this.latencyTotalMs += now - captureTime;
      this.latencySamples += 1;
    }
    const elapsed = now - this.fpsWindowStart;
    if (elapsed >= 1000) {
      const presented = this.lastPresentedFrames;
      const cameraFrames = presented !== null && this.presentedAtWindowStart !== null ? presented - this.presentedAtWindowStart : 0;
      this.state.set({
        fps: Math.round((this.fpsFrames * 1000) / elapsed),
        cameraFps: Math.round((cameraFrames * 1000) / elapsed),
        detectMs: Math.round(this.detectTotalMs / this.fpsFrames),
        latencyMs: this.latencySamples > 0 ? Math.round(this.latencyTotalMs / this.latencySamples) : null,
      });
      this.fpsFrames = 0;
      this.fpsWindowStart = now;
      this.detectTotalMs = 0;
      this.latencyTotalMs = 0;
      this.latencySamples = 0;
      this.presentedAtWindowStart = presented;
    }
  }

  private stopStream(): void {
    if (!this.stream) return;
    this.stopLoop();
    for (const track of this.stream.getTracks()) {
      track.removeEventListener('ended', this.handleTrackEnded);
      track.stop();
    }
    this.stream = null;
    this.video.srcObject = null;
  }

  private handleTrackEnded = (): void => {
    this.stopStream();
    this.state.set({ camera: 'disconnected', cameraMessage: 'Camera disconnected. Reconnect it — the game will pick it up automatically.' });
    this.scheduleReconnect();
  };

  private handleDeviceChange = (): void => {
    void this.refreshDevices();
    const { camera } = this.state.get();
    if (camera === 'disconnected' || camera === 'no-camera' || camera === 'busy' || camera === 'error') {
      this.clearReconnect();
      this.reconnectTimer = window.setTimeout(() => void this.startCamera(), 800);
    }
  };

  private scheduleReconnect(): void {
    this.clearReconnect();
    this.reconnectTimer = window.setTimeout(() => void this.startCamera(), RECONNECT_DELAY_MS);
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }
}
