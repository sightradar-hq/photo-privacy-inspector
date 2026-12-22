// Face detection worker. Runs face-kit (MIT, github.com/sightradar-hq/face-kit):
// YuNet on overlapping tiles plus BlazeFace full-range, merged. The WASM
// runtimes and the models are bundled in the extension; nothing is fetched
// from the network.
import { blockedRequests as guardBlocked } from "./net-guard.js"; // must stay the first import
import { createFaceKit, blockedRequests as kitBlocked } from "../vendor/face-kit/face-kit.js";

const ROOT = new URL("../", import.meta.url).href; // chrome-extension://<id>/
let kitPromise = null;

function getKit() {
  if (!kitPromise) {
    kitPromise = createFaceKit({
      assetsBase: ROOT + "vendor/face-kit/",
      features: ["detect"],
      backend: "wasm",
      networkGuard: "strict",
    });
    kitPromise.catch(() => {
      kitPromise = null;
    });
  }
  return kitPromise;
}

self.onmessage = async (e) => {
  const { id, type, bitmap, opts } = e.data || {};
  try {
    if (type === "warmup") {
      await getKit();
      self.postMessage({ id, ok: true });
      return;
    }
    if (type === "detect") {
      const kit = await getKit();
      const t0 = performance.now();
      // 0.5 instead of face-kit's 0.6: here a missed face is worse than a spot too many, and boxes can be removed.
      const faces = await kit.detect(bitmap, { minFacePx: 20, tiles: "auto", minScore: 0.5, ...opts });
      bitmap.close?.();
      const blocked = [...new Set([...guardBlocked(), ...kitBlocked()])];
      self.postMessage({ id, ok: true, faces: faces.map(({ box, score, keypoints }) => ({ box, score, keypoints })), ms: Math.round(performance.now() - t0), blocked });
      return;
    }
    throw new Error("Unknown message " + type);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
