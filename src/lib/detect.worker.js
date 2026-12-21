// Face detection worker. Runs MediaPipe Tasks Vision (Apache-2.0) with the
// BlazeFace short-range model, both bundled in the extension. Nothing is
// fetched from the network: the WASM and the model load from the extension's
// own files.
import { blockedRequests } from "./net-guard.js"; // must stay the first import
import { FilesetResolver, FaceDetector } from "../vendor/mediapipe/vision_bundle.mjs";
import { planTiles, touchesInnerEdge, mergeFaces } from "./tiles.js";

const ROOT = new URL("../", import.meta.url).href; // chrome-extension://<id>/
let detectorPromise = null;

function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(ROOT + "vendor/mediapipe/wasm", true);
      return FaceDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: ROOT + "models/blaze_face_short_range.tflite",
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.5,
        minSuppressionThreshold: 0.3,
        canvas: new OffscreenCanvas(1, 1),
      });
    })();
    detectorPromise.catch(() => {
      detectorPromise = null;
    });
  }
  return detectorPromise;
}

const TILE_INPUT = 384; // tiles are scaled to at most this before detection

async function detect(bitmap, opts = {}) {
  const detector = await getDetector();
  const W = bitmap.width;
  const H = bitmap.height;
  const tiles = opts.tiles === false ? [{ x: 0, y: 0, size: Math.max(W, H), level: 0, full: true }] : planTiles(W, H);
  const minScoreTile = opts.minScoreTile ?? 0.6;
  const minScoreFull = opts.minScoreFull ?? 0.5;
  const raw = [];
  const canvas = new OffscreenCanvas(TILE_INPUT, TILE_INPUT);
  const ctx = canvas.getContext("2d", { willReadFrequently: false });

  for (const t of tiles) {
    let sw, sh, scale;
    if (t.full) {
      sw = W;
      sh = H;
      scale = Math.min(1, 640 / Math.max(W, H));
    } else {
      sw = t.size;
      sh = t.size;
      scale = Math.min(1, TILE_INPUT / t.size);
    }
    const cw = Math.max(1, Math.round(sw * scale));
    const ch = Math.max(1, Math.round(sh * scale));
    canvas.width = cw;
    canvas.height = ch;
    ctx.drawImage(bitmap, t.x, t.y, sw, sh, 0, 0, cw, ch);
    const res = detector.detect(canvas);
    for (const d of res.detections || []) {
      const score = d.categories?.[0]?.score ?? 0;
      if (score < (t.full ? minScoreFull : minScoreTile)) continue;
      const bb = d.boundingBox;
      if (!bb) continue;
      const box = {
        x: t.x + bb.originX / scale,
        y: t.y + bb.originY / scale,
        w: bb.width / scale,
        h: bb.height / scale,
      };
      // Clamp to the image.
      box.x = Math.max(0, box.x);
      box.y = Math.max(0, box.y);
      box.w = Math.min(W - box.x, box.w);
      box.h = Math.min(H - box.y, box.h);
      if (box.w < 4 || box.h < 4) continue;
      if (touchesInnerEdge(box, t, W, H)) continue;
      // A face bigger than half a tile is found whole at a coarser level; a big
      // box here is usually part of a close-up face (an eye and a cheek).
      if (!t.full && Math.max(box.w, box.h) > 0.5 * t.size) continue;
      const keypoints = (d.keypoints || []).map((k) => [t.x + (k.x * cw) / scale, t.y + (k.y * ch) / scale]);
      raw.push({ box, score, keypoints });
    }
  }
  const minFacePx = opts.minFacePx ?? 12;
  return { faces: mergeFaces(raw).filter((f) => Math.min(f.box.w, f.box.h) >= minFacePx), tiles: tiles.length };
}

self.onmessage = async (e) => {
  const { id, type, bitmap, opts } = e.data || {};
  try {
    if (type === "warmup") {
      await getDetector();
      self.postMessage({ id, ok: true });
      return;
    }
    if (type === "detect") {
      const t0 = performance.now();
      const { faces, tiles } = await detect(bitmap, opts);
      bitmap.close?.();
      self.postMessage({ id, ok: true, faces, tiles, ms: Math.round(performance.now() - t0), blocked: blockedRequests() });
      return;
    }
    throw new Error("Unknown message " + type);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
