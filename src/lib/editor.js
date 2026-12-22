// Canvas box editor: shows the photo, the face boxes and a live preview of the
// redaction. Boxes are kept in image pixels; the canvas is a scaled view.
import { redact } from "../vendor/face-kit/redact.js";

const HANDLE = 8; // px on screen
const MIN_BOX = 6; // px in the image

/**
 * What redact() needs for a box, scaled by k. A face found by the detector gets a soft oval that follows its
 * eyes and mouth; an area drawn by hand is covered to its corners.
 */
export function coverOf(b, k = 1) {
  const box = { x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k };
  return b.keypoints ? { box, keypoints: b.keypoints.map(([x, y]) => [x * k, y * k]) } : box;
}

/** How to draw a style. Pixel blocks always use face-kit's "strong", the larger blocks: smaller ones hide less. */
export function coverStyle(style, pad) {
  return style === "pixelate" ? { style, pad, strength: "strong" } : { style, pad };
}

/** The same box after a move or a resize: eyes, nose and mouth move and stretch with it. */
function reshaped(from, x, y, w, h) {
  const keypoints = from.keypoints?.map(([px, py]) => [x + ((px - from.x) / (from.w || 1)) * w, y + ((py - from.y) / (from.h || 1)) * h]);
  return { x, y, w, h, manual: true, ...(keypoints ? { keypoints } : {}) };
}

export class BoxEditor {
  constructor(canvas, { onChange, onSelect } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onChange = onChange || (() => {});
    this.onSelect = onSelect || (() => {});
    this.boxes = [];
    this.selected = -1;
    this.preview = null;
    this.image = null;
    this.drag = null;
    this.previewCache = null;
    canvas.tabIndex = 0;
    canvas.addEventListener("pointerdown", (e) => this.down(e));
    canvas.addEventListener("pointermove", (e) => this.move(e));
    canvas.addEventListener("pointerup", (e) => this.up(e));
    canvas.addEventListener("pointercancel", (e) => this.up(e));
    canvas.addEventListener("keydown", (e) => {
      if (this.key(e)) e.preventDefault();
    });
    window.addEventListener("resize", () => this.layout());
  }

  setImage(bitmap) {
    this.image = bitmap;
    this.layout();
  }

  layout() {
    if (!this.image) return;
    const wrap = this.canvas.parentElement;
    const maxW = Math.max(200, wrap.clientWidth - 2);
    const maxH = Math.max(240, window.innerHeight - 170);
    const s = Math.min(1, maxW / this.image.width, maxH / this.image.height);
    this.scale = s;
    const dpr = window.devicePixelRatio || 1;
    const cssW = Math.round(this.image.width * s);
    const cssH = Math.round(this.image.height * s);
    this.canvas.style.width = cssW + "px";
    this.canvas.style.height = cssH + "px";
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.dpr = dpr;
    // A scaled copy of the photo to draw previews from quickly.
    const base = new OffscreenCanvas(this.canvas.width, this.canvas.height);
    base.getContext("2d").drawImage(this.image, 0, 0, base.width, base.height);
    this.base = base;
    this.draw();
  }

  setBoxes(boxes) {
    this.boxes = boxes.map((b) => ({ ...b }));
    this.selected = -1;
    this.changed();
  }

  setPreview(p) {
    this.preview = p;
    this.draw();
  }

  /** Everything the mouse can do, from the keyboard. Returns true when the key was used. */
  key(e) {
    if (!this.image || e.ctrlKey || e.metaKey || e.altKey) return false;
    const W = this.image.width;
    const H = this.image.height;
    const b = this.boxes[this.selected];
    if (e.key === "Enter") {
      const s = Math.max(MIN_BOX, Math.round(Math.min(W, H) / 6));
      this.boxes.push({ x: (W - s) / 2, y: (H - s) / 2, w: s, h: s, manual: true });
      this.selected = this.boxes.length - 1;
    } else if ((e.key === "PageDown" || e.key === "PageUp") && this.boxes.length) {
      const n = this.boxes.length;
      this.selected = e.key === "PageDown" ? (this.selected + 1) % n : (this.selected - 1 + n) % n;
      this.draw();
      this.onSelect(this.selected);
      return true;
    } else if ((e.key === "Delete" || e.key === "Backspace") && b) {
      this.boxes.splice(this.selected, 1);
      this.selected = Math.min(this.selected, this.boxes.length - 1);
    } else if (/^Arrow/.test(e.key) && b) {
      const step = Math.max(1, Math.round(8 / this.scale));
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      if (e.shiftKey) {
        this.boxes[this.selected] = reshaped(b, b.x, b.y, Math.max(MIN_BOX, Math.min(b.w + dx, W - b.x)), Math.max(MIN_BOX, Math.min(b.h + dy, H - b.y)));
      } else {
        this.boxes[this.selected] = reshaped(b, Math.max(0, Math.min(b.x + dx, W - b.w)), Math.max(0, Math.min(b.y + dy, H - b.h)), b.w, b.h);
      }
    } else {
      return false;
    }
    this.changed();
    return true;
  }

  /** Centre of a box's remove button, in image px: above the corner, or inside it at the photo's top or right edge. */
  removeAt(b) {
    const r = 9 / this.scale;
    const gap = 2 / this.scale;
    return {
      r,
      x: Math.min(b.x + b.w, this.image.width - r),
      y: b.y - r - gap < r ? b.y + r + gap : b.y - r - gap,
    };
  }

  remove(i) {
    this.boxes.splice(i, 1);
    this.selected = -1;
    this.changed();
  }

  changed() {
    this.draw();
    this.onChange(this.boxes);
  }

  // image px -> canvas px
  k() {
    return this.scale * this.dpr;
  }

  draw() {
    if (!this.base) return;
    const { ctx } = this;
    const k = this.k();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.base, 0, 0);
    if (this.preview && this.boxes.length) {
      redact(
        ctx,
        this.boxes.filter((b) => b.w > 0 && b.h > 0).map((b) => coverOf(b, k)),
        { ...this.preview, unit: this.dpr },
      );
    }
    this.boxes.forEach((b, i) => {
      const x = b.x * k;
      const y = b.y * k;
      const w = b.w * k;
      const h = b.h * k;
      const sel = i === this.selected;
      ctx.lineWidth = (sel ? 3 : 2) * this.dpr;
      ctx.strokeStyle = sel ? "#ffb020" : "#28a0ff";
      ctx.strokeRect(x, y, w, h);
      const hs = HANDLE * this.dpr;
      ctx.fillStyle = ctx.strokeStyle;
      for (const [cx, cy] of [
        [x, y],
        [x + w, y],
        [x, y + h],
        [x + w, y + h],
      ])
        ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
      // Remove button
      const at = this.removeAt(b);
      const r = at.r * k;
      const bx = at.x * k;
      ctx.beginPath();
      ctx.arc(bx, at.y * k, r, 0, Math.PI * 2);
      ctx.fillStyle = "#d92d20";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 * this.dpr;
      const d = r * 0.45;
      const cy2 = at.y * k;
      ctx.beginPath();
      ctx.moveTo(bx - d, cy2 - d);
      ctx.lineTo(bx + d, cy2 + d);
      ctx.moveTo(bx + d, cy2 - d);
      ctx.lineTo(bx - d, cy2 + d);
      ctx.stroke();
    });
  }

  point(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / this.scale, y: (e.clientY - rect.top) / this.scale };
  }

  hit(p) {
    const tol = HANDLE / this.scale;
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      // remove button
      const at = this.removeAt(b);
      if (Math.hypot(p.x - at.x, p.y - at.y) <= at.r + 2 / this.scale) return { i, part: "remove" };
      const corners = { nw: [b.x, b.y], ne: [b.x + b.w, b.y], sw: [b.x, b.y + b.h], se: [b.x + b.w, b.y + b.h] };
      for (const [name, [x, y]] of Object.entries(corners)) if (Math.abs(p.x - x) <= tol && Math.abs(p.y - y) <= tol) return { i, part: name };
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return { i, part: "move" };
    }
    return null;
  }

  down(e) {
    if (!this.image || e.button) return;
    this.canvas.focus();
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.point(e);
    const h = this.hit(p);
    if (h?.part === "remove") {
      this.remove(h.i);
      return;
    }
    if (h) {
      this.selected = h.i;
      this.drag = { part: h.part, start: p, orig: { ...this.boxes[h.i] } };
    } else {
      this.boxes.push({ x: p.x, y: p.y, w: 0, h: 0, manual: true });
      this.selected = this.boxes.length - 1;
      this.drag = { part: "se", start: p, orig: { x: p.x, y: p.y, w: 0, h: 0 }, creating: true };
    }
    this.draw();
  }

  move(e) {
    if (!this.drag) {
      const h = this.image && this.hit(this.point(e));
      this.canvas.style.cursor = !h ? "crosshair" : h.part === "move" ? "move" : h.part === "remove" ? "pointer" : h.part === "nw" || h.part === "se" ? "nwse-resize" : "nesw-resize";
      return;
    }
    const p = this.point(e);
    const { part, start, orig } = this.drag;
    const dx = p.x - start.x;
    const dy = p.y - start.y;
    let { x, y, w, h } = orig;
    if (part === "move") {
      x += dx;
      y += dy;
    } else {
      let x1 = x, y1 = y, x2 = x + w, y2 = y + h;
      if (part.includes("w")) x1 += dx;
      if (part.includes("e")) x2 += dx;
      if (part.includes("n")) y1 += dy;
      if (part.includes("s")) y2 += dy;
      x = Math.min(x1, x2);
      y = Math.min(y1, y2);
      w = Math.abs(x2 - x1);
      h = Math.abs(y2 - y1);
    }
    const W = this.image.width;
    const H = this.image.height;
    x = Math.max(0, Math.min(x, W - 1));
    y = Math.max(0, Math.min(y, H - 1));
    w = Math.min(w, W - x);
    h = Math.min(h, H - y);
    this.boxes[this.selected] = reshaped(orig, x, y, w, h);
    // At most one redraw per frame: a crowd takes longer to draw than the mouse takes to move.
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      this.draw();
    });
  }

  up() {
    if (!this.drag) return;
    const b = this.boxes[this.selected];
    if (this.drag.creating && (!b || b.w < MIN_BOX || b.h < MIN_BOX)) {
      this.boxes.splice(this.selected, 1);
      this.selected = -1;
    }
    this.drag = null;
    this.changed();
  }
}
