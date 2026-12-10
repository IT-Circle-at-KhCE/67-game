(() => {
  'use strict';

  const isLocal = (input) => {
    try {
      const raw = typeof input === 'string' || input instanceof URL ? input : input.url;
      const url = new URL(raw, self.location.href);
      return url.origin === self.location.origin || url.protocol === 'blob:' || url.protocol === 'data:';
    } catch {
      return false;
    }
  };

  const nativeFetch = self.fetch.bind(self);
  self.fetch = (input, init) =>
    isLocal(input) ? nativeFetch(input, init) : Promise.reject(new TypeError('Offline mode: only local requests are allowed'));

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function open(method, url, ...rest) {
    if (!isLocal(url)) throw new TypeError('Offline mode: only local requests are allowed');
    return nativeOpen.call(this, method, url, ...rest);
  };

  let vision = null;
  let fileset = null;
  let landmarker = null;

  const post = (message) => self.postMessage(message);

  const loadVision = (base) => {
    if (vision) return vision;
    self.exports = {};
    importScripts(`${base}mediapipe/vision_bundle_classic.js`);
    vision = self.exports;
    return vision;
  };

  const build = (base, modelPath, delegate, options) =>
    vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelPath, delegate },
      runningMode: 'VIDEO',
      numPoses: options.numPoses,
      minPoseDetectionConfidence: options.minPoseDetectionConfidence,
      minPosePresenceConfidence: options.minPosePresenceConfidence,
      minTrackingConfidence: options.minTrackingConfidence,
      outputSegmentationMasks: false,
    });

  const init = async ({ base, modelPath, delegate, options }) => {
    loadVision(base);
    fileset ??= await vision.FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
    landmarker?.close();
    landmarker = null;
    let active = 'CPU';
    if (delegate === 'GPU') {
      try {
        landmarker = await build(base, modelPath, 'GPU', options);
        active = 'GPU';
      } catch (error) {
        post({ type: 'warning', message: `GPU unavailable, using CPU: ${error?.message ?? error}` });
      }
    }
    landmarker ??= await build(base, modelPath, 'CPU', options);
    post({ type: 'ready', delegate: active });
  };

  const toPlain = (poses) =>
    poses.map((pose) =>
      pose.map((point) => ({ x: point.x, y: point.y, z: point.z, visibility: point.visibility, presence: point.presence })),
    );

  const detect = ({ bitmap, timestamp }) => {
    if (!landmarker) {
      bitmap.close();
      post({ type: 'result', timestamp, poses: [], ms: 0 });
      return;
    }
    const started = performance.now();
    try {
      const result = landmarker.detectForVideo(bitmap, timestamp);
      post({ type: 'result', timestamp, poses: toPlain(result.landmarks), ms: performance.now() - started });
    } catch (error) {
      post({ type: 'frame-error', timestamp, message: String(error?.message ?? error) });
    } finally {
      bitmap.close();
    }
  };

  self.onmessage = async (event) => {
    const message = event.data;
    try {
      if (message.type === 'init') await init(message);
      else if (message.type === 'frame') detect(message);
      else if (message.type === 'options' && landmarker) await landmarker.setOptions(message.options);
    } catch (error) {
      post({ type: 'error', message: String(error?.message ?? error) });
    }
  };
})();
