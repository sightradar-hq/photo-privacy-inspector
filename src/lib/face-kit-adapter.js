// Thin adapter with the same shape as @sightradar/face-kit's detect():
//   const kit = await createFaceKit(); await kit.detect(bitmap) => Face[]
//   Face = { box: { x, y, w, h }, score, keypoints }
// When face-kit is published, swap this file's internals for it; callers stay
// the same. Detection runs in a dedicated module worker so the page stays
// responsive.

export async function createFaceKit() {
  const worker = new Worker(new URL("./detect.worker.js", import.meta.url), { type: "module" });
  let seq = 0;
  const pending = new Map();
  worker.onmessage = (e) => {
    const { id } = e.data;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (e.data.ok) p.resolve(e.data);
    else p.reject(new Error(e.data.error));
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || "Face detection worker failed"));
    pending.clear();
  };
  const call = (msg, transfer = []) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      worker.postMessage({ ...msg, id }, transfer);
    });

  await call({ type: "warmup" });

  return {
    /** @param {ImageBitmap} bitmap  a copy is transferred to the worker */
    async detect(bitmap, opts = {}) {
      const copy = await createImageBitmap(bitmap);
      const res = await call({ type: "detect", bitmap: copy, opts }, [copy]);
      this.lastRun = { ms: res.ms, tiles: res.tiles, blocked: res.blocked || [] };
      return res.faces;
    },
    lastRun: null,
    dispose() {
      worker.terminate();
    },
  };
}
