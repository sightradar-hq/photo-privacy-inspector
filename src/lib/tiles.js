// Tiling and box merging for small faces in large photos.
//
// The bundled detector looks at a small square input, so faces that are only a
// few percent of a big photo get lost. We run it on the whole image and on
// overlapping tiles at a few scales, then merge the boxes. Pure functions:
// unit-tested in Node.

/**
 * @param {number} W image width
 * @param {number} H image height
 * @param {{ minTile?: number, maxTiles?: number }} [opts]
 * @returns {{ x: number, y: number, size: number, level: number }[]}
 */
export function planTiles(W, H, opts = {}) {
  const minTile = opts.minTile ?? 160;
  const maxTiles = opts.maxTiles ?? 160;
  const S = Math.min(W, H);
  const tiles = [{ x: 0, y: 0, size: Math.max(W, H), level: 0, full: true }];
  const divisors = [1.5, 2.5, 4, 6];
  for (let l = 0; l < divisors.length; l++) {
    const T = Math.round(S / divisors[l]);
    if (T < minTile) break;
    const stride = Math.max(1, Math.round(T * 0.6));
    const xs = positions(W, T, stride);
    const ys = positions(H, T, stride);
    if (tiles.length + xs.length * ys.length > maxTiles) break;
    for (const y of ys) for (const x of xs) tiles.push({ x, y, size: T, level: l + 1 });
  }
  return tiles;
}

function positions(len, T, stride) {
  if (T >= len) return [0];
  const out = [];
  for (let p = 0; p + T < len; p += stride) out.push(p);
  out.push(len - T);
  return [...new Set(out)];
}

/** Drop a tile box that touches an inner tile edge: it is a cut face, and a neighbouring tile holds it whole. */
export function touchesInnerEdge(box, tile, W, H, margin = 2) {
  if (tile.full) return false;
  const left = tile.x > 0 && box.x <= tile.x + margin;
  const top = tile.y > 0 && box.y <= tile.y + margin;
  const right = tile.x + tile.size < W && box.x + box.w >= tile.x + tile.size - margin;
  const bottom = tile.y + tile.size < H && box.y + box.h >= tile.y + tile.size - margin;
  return left || top || right || bottom;
}

export function iou(a, b) {
  const inter = intersection(a, b);
  return inter / (a.w * a.h + b.w * b.h - inter);
}

function intersection(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}

/**
 * Greedy merge: highest score first; a box that overlaps a kept one (IoU over
 * 0.3, or mostly inside it) is the same face. A face seen at two scales keeps
 * the union box, so the redaction covers both estimates.
 * @param {{ box: {x:number,y:number,w:number,h:number}, score: number }[]} faces
 */
export function mergeFaces(faces, { iouThreshold = 0.3, containThreshold = 0.6 } = {}) {
  const sorted = [...faces].sort((a, b) => b.score - a.score);
  const kept = [];
  for (const f of sorted) {
    let merged = false;
    for (const k of kept) {
      const inter = intersection(f.box, k.box);
      const smaller = Math.min(f.box.w * f.box.h, k.box.w * k.box.h);
      if (iou(f.box, k.box) > iouThreshold || (smaller > 0 && inter / smaller > containThreshold)) {
        // Union only when the two boxes are a similar size; a much larger box is
        // more likely a false hit around a real face than a better estimate.
        const ratio = (f.box.w * f.box.h) / (k.box.w * k.box.h);
        if (ratio > 0.5 && ratio < 2) {
          const x1 = Math.min(f.box.x, k.box.x);
          const y1 = Math.min(f.box.y, k.box.y);
          const x2 = Math.max(f.box.x + f.box.w, k.box.x + k.box.w);
          const y2 = Math.max(f.box.y + f.box.h, k.box.y + k.box.h);
          k.box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        }
        merged = true;
        break;
      }
    }
    if (!merged) kept.push({ ...f, box: { ...f.box } });
  }
  return kept.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}
