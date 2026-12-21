// Draw redactions over face boxes. Same shape as face-kit's redact():
//   redact(ctx, faces, { style: "blur" | "pixelate" | "box", pad })
// `ctx` already holds the full-resolution image; boxes are in image pixels.
//
// Blur is pixelate-then-blur, so the original detail is gone, not just soft:
// a plain Gaussian blur can sometimes be partly reversed.

export const STYLES = ["blur", "pixelate", "box"];

export function padBox(box, pad, W, H) {
  const px = box.w * pad;
  const py = box.h * pad;
  const x = Math.max(0, Math.floor(box.x - px));
  const y = Math.max(0, Math.floor(box.y - py));
  const x2 = Math.min(W, Math.ceil(box.x + box.w + px));
  const y2 = Math.min(H, Math.ceil(box.y + box.h + py));
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
}

/**
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} ctx
 * @param {{ box: {x:number,y:number,w:number,h:number} }[]} faces
 * @param {{ style?: string, pad?: number, blocks?: number }} [opts]
 */
export function redact(ctx, faces, opts = {}) {
  const style = STYLES.includes(opts.style) ? opts.style : "blur";
  const pad = opts.pad ?? 0.2;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  for (const f of faces) {
    const r = padBox(f.box, pad, W, H);
    if (r.w < 1 || r.h < 1) continue;
    if (style === "box") {
      ctx.save();
      ctx.fillStyle = "#000";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      continue;
    }
    // Pixelate: shrink the region to a few blocks, then scale back up without smoothing.
    const blocks = Math.max(4, Math.min(opts.blocks ?? (style === "blur" ? 6 : 10), Math.floor(Math.max(r.w, r.h))));
    const bw = Math.max(1, Math.round((blocks * r.w) / Math.max(r.w, r.h)));
    const bh = Math.max(1, Math.round((blocks * r.h) / Math.max(r.w, r.h)));
    const small = new OffscreenCanvas(bw, bh);
    const sctx = small.getContext("2d");
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(ctx.canvas, r.x, r.y, r.w, r.h, 0, 0, bw, bh);
    if (style === "pixelate") {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, bw, bh, r.x, r.y, r.w, r.h);
      ctx.restore();
      continue;
    }
    // Blur: draw the pixelated region smooth-scaled, then blur it inside a clip.
    const radius = Math.max(4, Math.round(Math.max(r.w, r.h) / 8));
    const big = new OffscreenCanvas(Math.ceil(r.w), Math.ceil(r.h));
    const bctx = big.getContext("2d");
    bctx.imageSmoothingEnabled = true;
    bctx.drawImage(small, 0, 0, bw, bh, 0, 0, big.width, big.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    // Fill first with the flat average so no original pixel shows at the edge of the blur.
    ctx.drawImage(small, 0, 0, bw, bh, r.x, r.y, r.w, r.h);
    ctx.filter = `blur(${radius}px)`;
    // Draw a little larger than the region so the blur has no light edge.
    ctx.drawImage(big, r.x - radius, r.y - radius, r.w + 2 * radius, r.h + 2 * radius);
    ctx.restore();
  }
}
