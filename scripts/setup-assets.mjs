import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSource = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmTarget = join(root, 'public', 'mediapipe', 'wasm');
const bundleSource = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'vision_bundle.cjs');
const bundleTarget = join(root, 'public', 'mediapipe', 'vision_bundle_classic.js');
const modelTarget = join(root, 'public', 'models');

const models = {
  'pose_landmarker_lite.task':
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  'pose_landmarker_full.task':
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
};

function copyWasm() {
  if (!existsSync(wasmSource)) {
    console.error('[assets] @mediapipe/tasks-vision is not installed; run npm install first.');
    process.exit(1);
  }
  mkdirSync(wasmTarget, { recursive: true });
  for (const file of readdirSync(wasmSource).filter((name) => !name.includes('module'))) {
    copyFileSync(join(wasmSource, file), join(wasmTarget, file));
  }
  const bundle = readFileSync(bundleSource, 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
  writeFileSync(bundleTarget, bundle);
  console.log(`[assets] MediaPipe WASM and worker bundle copied to ${join(root, 'public', 'mediapipe')}`);
}

async function downloadModels() {
  mkdirSync(modelTarget, { recursive: true });
  let failed = false;
  for (const [file, url] of Object.entries(models)) {
    const target = join(modelTarget, file);
    if (existsSync(target) && statSync(target).size > 1_000_000) {
      console.log(`[assets] ${file} already present`);
      continue;
    }
    try {
      console.log(`[assets] downloading ${file} ...`);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      writeFileSync(target, Buffer.from(await response.arrayBuffer()));
      console.log(`[assets] saved ${file} (${(statSync(target).size / 1e6).toFixed(1)} MB)`);
    } catch (error) {
      failed = true;
      console.error(`[assets] could not download ${file}: ${error.message}`);
    }
  }
  if (failed) {
    console.error('[assets] Some models are missing. Connect to the internet and run: npm run setup-assets');
  }
}

copyWasm();
await downloadModels();
