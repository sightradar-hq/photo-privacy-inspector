import { readMetadata, mapLink, formatCoords } from "./lib/metadata.js";
import { stripMetadataBytes, detectFormat, LOSSLESS_FORMATS } from "./vendor/face-kit/lossless.js";
import { createFaceKit } from "./lib/face-kit-adapter.js";
import { redact } from "./vendor/face-kit/redact.js";
import { BoxEditor, coverOf, coverStyle } from "./lib/editor.js";

const SITE = "https://sightradar.com";
const UTM = "utm_source=tool&utm_medium=chrome-extension";
const BATCH_TOOL_PATH = "/tools/blur-face";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mode = params.get("mode") || "image";

const state = {
  mode,
  ready: false,
  error: null,
  name: "photo",
  bytes: null, // Uint8Array of the original file
  mime: "",
  format: "unknown",
  bitmap: null,
  meta: null,
  faces: [],
  detecting: false,
  saving: false,
  animated: false,
  detectMs: null,
  lastSave: null,
};
// Read by the automated tests; holds no image data beyond what the page shows.
window.__ppi = state;

$("batchLink").href = `${SITE}${BATCH_TOOL_PATH}?${UTM}&utm_campaign=batch`;
$("apiLink").href = `${SITE}/?${UTM}&utm_campaign=api`;

const editor = new BoxEditor($("view"), {
  onChange: () => {
    state.faces = editor.boxes.map(({ x, y, w, h }) => ({ box: { x, y, w, h }, score: 1 }));
    renderChips();
    updateButtons();
    if (document.activeElement === $("view")) announce(`${countText()} marked`);
  },
  onSelect: (i) => announce(`Box ${i + 1} of ${editor.boxes.length} selected`),
});
const countText = () => (editor.boxes.length === 1 ? "1 box" : `${editor.boxes.length} boxes`);
const SENSITIVE = "For a sensitive photo use the black box or Pixelate, and check the copy before you share it.";
const announce = (text) => ($("live").textContent = text);
const redrawPreview = () =>
  editor.setPreview($("preview").checked ? coverStyle($("style").value, Number($("pad").value)) : null);
$("style").addEventListener("change", () => {
  savePrefs();
  redrawPreview();
});
$("pad").addEventListener("input", () => {
  savePrefs();
  redrawPreview();
});
$("preview").addEventListener("change", redrawPreview);
$("clearBoxes").addEventListener("click", () => editor.setBoxes([]));
$("redetect").addEventListener("click", () => runDetection());
$("saveClean").addEventListener("click", () => save(saveClean));
$("saveBlur").addEventListener("click", () => save(saveBlurred));

/** One save at a time: a double click must not download the file twice. */
async function save(fn) {
  if (state.saving) return;
  state.saving = true;
  updateButtons();
  try {
    await fn();
  } catch (err) {
    showSaveError(err);
  } finally {
    await new Promise((r) => setTimeout(r, 400)); // swallow the second half of a double click
    state.saving = false;
    updateButtons();
  }
}

/** Saving a "blurred" copy before faces are marked would give a photo with every face visible. */
function updateButtons() {
  const n = editor.boxes.length;
  $("saveClean").disabled = state.saving;
  $("saveBlur").disabled = state.saving || state.detecting || n === 0;
  $("redetect").disabled = state.detecting;
  $("clearBoxes").disabled = n === 0;
  $("blurHelp").textContent = state.detecting ? "Looking for faces first…" : n ? "" : "No faces are marked. Drag on the photo to mark what to cover.";
}
$("copyGps").addEventListener("click", async () => {
  const g = state.meta?.summary?.gps;
  if (!g) return;
  await navigator.clipboard.writeText(`${g.latitude}, ${g.longitude}`);
  $("copyGps").textContent = "Copied";
  setTimeout(() => ($("copyGps").textContent = "Copy"), 1500);
});

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem("ppi-prefs") || "{}");
    if (["blur", "pixelate", "box"].includes(p.style)) $("style").value = p.style;
    if (Number.isFinite(p.pad)) $("pad").value = String(p.pad);
  } catch {
    /* defaults */
  }
}
function savePrefs() {
  localStorage.setItem("ppi-prefs", JSON.stringify({ style: $("style").value, pad: Number($("pad").value) }));
}
loadPrefs();

// ------------------------------------------------------------------ loading

function showNotice(html, isError = false) {
  const n = $("notice");
  n.innerHTML = html;
  n.className = "notice" + (isError ? " error" : "");
  n.hidden = false;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function fileNameFrom(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "data:") return "image";
    const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() || "image");
    return last.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 80) || "image";
  } catch {
    return "image";
  }
}

class SiteError extends Error {
  constructor(status) {
    super(
      status === 404 || status === 410
        ? "The site says this image no longer exists (error " + status + "). Reload the page and try again."
        : "The site refused to send this image (error " + status + "). Use the toolbar button to cover faces in a screenshot instead.",
    );
    this.status = status;
  }
}

async function fetchBytes(url, withCookies = false) {
  // Without a site permission the request must be a plain CORS one (no cookies).
  // With the user's permission for that site, cookies go too, so images behind
  // a login on that site can be read.
  const res = await fetch(url, { credentials: withCookies ? "include" : "omit", cache: "force-cache", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new SiteError(res.status);
  const buf = await res.arrayBuffer();
  return { bytes: new Uint8Array(buf), mime: res.headers.get("content-type") || "" };
}

function originPattern(url) {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
}

const NO_DOWNLOAD = "The image could not be downloaded. You may be offline, or the site sends its images from another address. Use the toolbar button to cover faces in a screenshot instead.";

async function loadFromUrl(url) {
  $("source").textContent = url.startsWith("data:") ? "Embedded image (data URL)" : url;
  state.name = fileNameFrom(url);
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error("This image has no address the extension can read.");
  }
  if (u.protocol === "blob:") {
    throw new Error("This image exists only inside the page, so the extension cannot read its file. Go back to the page and click the toolbar button to cover faces in a screenshot instead.");
  }
  if (u.protocol === "file:") {
    throw new Error("This image is a file on your computer, which the browser does not let extensions read. The free tools at sightradar.com/tools can remove its metadata or blur faces, also without uploading it.");
  }
  if (u.protocol === "data:") return fetchBytes(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("The browser does not let extensions read this image.");
  const pattern = originPattern(url);
  const has = await chrome.permissions.contains({ origins: [pattern] });
  try {
    return await fetchBytes(url, has);
  } catch (err) {
    // A TypeError means the site does not share its images with extensions; 401 and 403
    // often mean the image needs the site's own cookies. Both need the site permission.
    const blocked = err instanceof TypeError || err.status === 401 || err.status === 403;
    if (!blocked) throw err;
    if (has || !navigator.onLine) throw err instanceof TypeError ? new Error(NO_DOWNLOAD) : err;
  }
  await askForSite(u.hostname, pattern);
  try {
    return await fetchBytes(url, true);
  } catch (err) {
    throw err instanceof TypeError ? new Error(NO_DOWNLOAD) : err;
  }
}

/** Resolves once the user allows this one site. A "no" keeps the question open, so they can change their mind. */
function askForSite(host, pattern) {
  return new Promise((resolve) => {
    $("loading").hidden = true;
    $("stage").hidden = true;
    showNotice(
      `<p><strong>${escapeHtml(host)}</strong> does not let extensions read its images directly.</p>
       <p class="small">To read this photo's file, allow the extension to download images from this one site.
       The browser will ask about reading and changing data on ${escapeHtml(host)}, because that is its only wording for this; the extension only downloads the images you open here, and sends nothing anywhere.
       You can remove the permission any time in the extension's details.</p>
       <div class="row"><button id="allowSite" class="btn primary" type="button">Allow reading images from ${escapeHtml(host)}</button></div>
       <p id="allowStatus" class="small" role="status"></p>
       <p class="small muted">Or close this window and click the extension's toolbar button on the page. It covers faces in a screenshot and needs no permission.</p>`,
    );
    state.asking = true;
    $("allowSite").addEventListener("click", async () => {
      let ok = false;
      try {
        ok = await chrome.permissions.request({ origins: [pattern] });
      } catch (err) {
        console.warn(err);
      }
      if (!ok) {
        $("allowStatus").textContent = "Permission not given, so nothing was read. Click the button to be asked again.";
        return;
      }
      state.asking = false;
      $("notice").hidden = true;
      $("stage").hidden = false;
      $("loading").hidden = false;
      resolve();
    });
  });
}

async function loadScreenshot(dataUrl) {
  $("source").textContent = "Screenshot of the visible part of the tab";
  state.name = "screenshot-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const blob = await (await fetch(dataUrl)).blob();
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: "image/png" };
}

/** What to open, handed over by the service worker. An image address is kept for this window only, so a reload works. */
async function takeJob() {
  const id = params.get("job") || "";
  const res = await chrome.runtime.sendMessage({ type: "take-job", id });
  if (res?.ok) {
    if (res.job.mode === "image") {
      try {
        sessionStorage.setItem("job-" + id, JSON.stringify(res.job));
      } catch {
        /* a large embedded image: a reload will ask to start again */
      }
    }
    return res.job;
  }
  const kept = sessionStorage.getItem("job-" + id);
  if (kept) return JSON.parse(kept);
  throw new Error(mode === "screenshot"
    ? "Screenshots are not kept, so this one is gone. Go back to the page and click the toolbar button again."
    : "Nothing to show here. Right-click an image on a web page and choose “Inspect photo privacy”.");
}

/** A short reason when the file is not a photo at all, else "". */
function notAPhoto(bytes, mime) {
  if (!bytes.length) return "The site sent an empty file.";
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 1000)).trimStart();
  if (/^(<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE svg[^>]*>|\s)*<svg[\s>]/i.test(start)) {
    return "This is a drawing (SVG), not a photo. It has no camera data or location, and faces cannot be found in it.";
  }
  if (/^text\/html/i.test(mime) || /^<(!doctype html|html)/i.test(start)) return "The site sent a web page instead of the image. The link may have expired: reload the page and try again.";
  return "This file is not a photo the extension knows, or it is damaged.";
}

/** Animated GIF, WebP, PNG or AVIF: anything re-saved by the browser keeps only the first frame. */
async function isAnimated(bytes, type) {
  if (!("ImageDecoder" in window) || !/gif|webp|png|avif/.test(type)) return false;
  let d;
  try {
    d = new ImageDecoder({ data: bytes, type });
    await d.tracks.ready;
    await d.completed;
    return d.tracks.selectedTrack.frameCount > 1;
  } catch {
    return false;
  } finally {
    d?.close();
  }
}

let kitPromise = null;
function getKit() {
  if (!kitPromise) {
    kitPromise = createFaceKit();
    kitPromise.catch(() => (kitPromise = null)); // "Detect again" starts fresh
  }
  return kitPromise;
}

const overlap = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0;
};

async function runDetection() {
  if (!state.bitmap || state.detecting) return;
  state.detecting = true;
  state.detectError = null;
  updateButtons();
  renderChips();
  try {
    const kit = await getKit();
    const t0 = performance.now();
    const faces = await kit.detect(state.bitmap);
    state.detectMs = Math.round(performance.now() - t0);
    state.blockedRequests = kit.lastRun?.blocked || [];
    // Boxes the user drew or moved stay, also when they did it while this was running.
    const mine = editor.boxes.filter((b) => b.manual);
    editor.setBoxes([...faces.map((f) => ({ ...f.box, keypoints: f.keypoints })).filter((f) => !mine.some((m) => overlap(m, f) > 0.5)), ...mine]);
  } catch (err) {
    state.detectError = String(err?.message || err);
    console.error(err);
  } finally {
    state.detecting = false;
    updateButtons();
    renderChips();
    announce(state.detectError ? "Finding faces failed" : `${countText()} found`);
  }
}

async function main() {
  // Start the detector while the image downloads.
  getKit().catch(() => {});
  const job = await takeJob();
  if (job.mode === "error") throw new Error(job.message || "Something went wrong.");
  const { bytes, mime } = mode === "screenshot" ? await loadScreenshot(job.dataUrl) : await loadFromUrl(job.src);
  state.bytes = bytes;
  state.format = detectFormat(bytes);
  state.mime = mime.split(";")[0] || formatMime(state.format);
  const blob = new Blob([bytes], { type: state.mime || "application/octet-stream" });
  state.meta = mode === "screenshot" ? { raw: {}, summary: { fieldCount: 0, orientation: 1 } } : await readMetadata(bytes);
  try {
    state.bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    if (state.format === "unknown") throw new Error(notAPhoto(bytes, mime));
    // HEIC and TIFF: Chrome cannot draw them, but their metadata can still be shown.
    state.metadataOnly = true;
    $("loading").hidden = true;
    $("stage").hidden = true;
    renderMeta();
    renderChips();
    showNotice(
      `<p><strong>This browser cannot display this ${escapeHtml(state.format === "unknown" ? "file" : state.format.toUpperCase())} file.</strong></p>
       <p class="small">Its metadata is shown on the right, but faces cannot be found or blurred, and a clean copy cannot be saved here.</p>`,
    );
    state.ready = true;
    return;
  }
  state.animated = await isAnimated(bytes, state.mime);
  editor.setImage(state.bitmap);
  redrawPreview();
  $("loading").hidden = true;
  $("editHint").hidden = false;
  $("actionsCard").hidden = false;
  if (mode === "screenshot") {
    document.body.classList.add("screenshot-mode");
    $("actionsCard").querySelector("h2").textContent = "Cover the faces";
    $("saveClean").hidden = true;
    $("cleanNote").hidden = true;
    $("saveBlur").textContent = "Blur faces and save PNG";
  } else {
    const lossless = LOSSLESS_FORMATS.has(state.format);
    $("cleanNote").textContent = "Removes EXIF, GPS, XMP and IPTC. " + (lossless
      ? "The picture itself is copied as is, not re-compressed."
      : `A ${state.format === "unknown" ? "file of this type" : state.format.toUpperCase() + " file"} is saved as a PNG${state.animated ? " of its first frame" : ""}.`);
    if (state.animated) $("blurNote").textContent = "This picture is animated. The covered copy is a still picture of its first frame, without metadata. " + SENSITIVE;
  }
  renderMeta();
  renderChips();
  await runDetection();
  state.ready = true;
}

function formatMime(f) {
  return { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", heic: "image/heic", bmp: "image/bmp", tiff: "image/tiff" }[f] || "";
}

// ------------------------------------------------------------------ rendering

function chip(risk, label, value) {
  const li = document.createElement("li");
  if (risk) li.className = "risk";
  li.innerHTML = `<span class="dot"></span><span><strong>${escapeHtml(label)}</strong>${value ? ": " + escapeHtml(value) : ""}</span>`;
  return li;
}

function renderChips() {
  const ul = $("chips");
  ul.textContent = "";
  const s = state.meta?.summary;
  if (!s) return;
  $("summaryCard").hidden = false;
  if (mode === "screenshot") {
    ul.append(chip(false, "Screenshot", "has no camera data or location"));
  } else {
    ul.append(s.gps ? chip(true, "Location", "GPS position found") : chip(false, "Location", "none in the file"));
    ul.append(s.camera ? chip(true, "Camera", s.camera) : chip(false, "Camera", "not recorded"));
    if (s.serial) ul.append(chip(true, "Serial number", s.serial));
    if (s.date) ul.append(chip(true, "Taken", s.date));
    if (s.software) ul.append(chip(true, "Software", s.software));
    if (s.owner) ul.append(chip(true, "Name or copyright", s.owner));
    if (s.description) ul.append(chip(true, "Description", s.description.slice(0, 80)));
  }
  if (state.metadataOnly) {
    ul.append(chip(false, "Faces", "not checked (the browser cannot display this file)"));
  } else if (state.detecting && !editor.boxes.length) {
    ul.append(chip(false, "Faces", "looking on your device…"));
  } else if (state.detectError && !editor.boxes.length) {
    ul.append(chip(true, "Faces", "could not be looked for. Mark them by hand, or click Detect again"));
  } else {
    const n = editor.boxes.length;
    const byHand = editor.boxes.some((b) => b.manual);
    ul.append(chip(n > 0, "Faces", byHand ? `${countText()} marked` : n ? `${n} found on your device` : "none found. Look over the photo to be sure"));
  }
}

const LABELS = [
  ["camera", "Camera"],
  ["lens", "Lens"],
  ["serial", "Serial number"],
  ["date", "Date taken"],
  ["software", "Software"],
  ["owner", "Name or copyright"],
  ["description", "Description"],
  ["keywords", "Keywords"],
];

function renderMeta() {
  if (mode === "screenshot") return;
  const s = state.meta.summary;
  if (s.gps) {
    $("gpsCard").hidden = false;
    $("gpsCoords").textContent = formatCoords(s.gps) + (s.gps.altitude != null ? `, ${s.gps.altitude} m` : "");
    $("mapLink").href = mapLink(s.gps);
  }
  const dl = $("metaList");
  dl.textContent = "";
  const add = (k, v) => {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    dl.append(dt, dd);
  };
  for (const [key, label] of LABELS) if (s[key]) add(label, s[key]);
  add("Size", (state.bitmap ? `${state.bitmap.width} × ${state.bitmap.height} px, ` : "") + formatBytes(state.bytes.length));
  add("Type", (state.format === "unknown" ? state.mime : state.format.toUpperCase()) || "unknown");
  const tbody = document.createElement("tbody");
  const raw = state.meta.raw;
  for (const [k, v] of Object.entries(raw)) {
    const tr = document.createElement("tr");
    const a = document.createElement("td");
    a.textContent = k;
    const b = document.createElement("td");
    b.textContent = v;
    tr.append(a, b);
    tbody.append(tr);
  }
  $("allFields").replaceChildren(tbody);
  $("fieldCount").textContent = String(Object.keys(raw).length);
  $("metaCard").hidden = false;
}

function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ------------------------------------------------------------------ saving

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const EXT = { jpeg: "jpg", png: "png", webp: "webp" };

/** Re-read the output and list anything still identifying. */
async function verifyClean(bytes) {
  const { summary, raw } = await readMetadata(bytes);
  const left = [];
  if (summary.gps) left.push("GPS");
  for (const k of ["camera", "lens", "serial", "date", "software", "owner", "description", "keywords"]) if (summary[k]) left.push(k);
  // Any other field counts too, except the picture's own size and PNG header values, and the rotation.
  const other = Object.keys(raw).filter((k) => !/^(Orientation|ImageWidth|ImageHeight|BitDepth|ColorType|Compression|Filter|Interlace)$/.test(k));
  return { left: left.length ? left : other };
}

async function encodeCanvas(canvas, type) {
  return canvas.convertToBlob(type === "image/jpeg" ? { type, quality: 0.92 } : type === "image/webp" ? { type, quality: 0.92 } : { type: "image/png" });
}

function setStatus(text, cls) {
  const el = $("saveStatus");
  el.textContent = text;
  el.className = "status " + (cls || "");
}

function showSaveError(err) {
  console.error(err);
  setStatus("Could not save: " + (err?.message || err), "err");
}

async function saveClean() {
  setStatus("Cleaning…");
  let out = null;
  let how = "";
  let ext = "png";
  if (LOSSLESS_FORMATS.has(state.format)) {
    try {
      out = stripMetadataBytes(state.bytes).bytes;
      ext = EXT[state.format];
      how = "copied without re-compressing";
    } catch (err) {
      console.warn("Damaged file, re-saving it instead:", err); // it displays, so re-encoding works
    }
  }
  if (out) {
    const check = await verifyClean(out);
    if (check.left.length) out = null; // fall back to re-encoding below
  }
  if (!out) {
    const c = new OffscreenCanvas(state.bitmap.width, state.bitmap.height);
    c.getContext("2d").drawImage(state.bitmap, 0, 0);
    const type = state.format === "jpeg" ? "image/jpeg" : "image/png";
    out = new Uint8Array(await (await encodeCanvas(c, type)).arrayBuffer());
    ext = type === "image/jpeg" ? "jpg" : "png";
    how = "re-saved by the browser";
  }
  const check = await verifyClean(out);
  if (check.left.length) throw new Error("metadata still present: " + check.left.join(", "));
  const filename = `${state.name}-no-metadata.${ext}`;
  download(new Blob([out], { type: formatMime(detectFormat(out)) }), filename);
  state.lastSave = { kind: "clean", filename, size: out.length, verified: true };
  setStatus(`Saved ${filename} (${how}). Checked: no EXIF, GPS, XMP or IPTC left.`, "ok");
}

async function saveBlurred() {
  setStatus("Covering faces…");
  const W = state.bitmap.width;
  const H = state.bitmap.height;
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext("2d");
  ctx.drawImage(state.bitmap, 0, 0);
  const boxes = editor.boxes;
  // Everything scales with the face, so the saved file looks like the preview at any size.
  redact(ctx, boxes.map((b) => coverOf(b)), { ...coverStyle($("style").value, Number($("pad").value)), unit: Math.max(1, 1 / editor.scale) });
  const type = mode === "screenshot" ? "image/png" : state.format === "jpeg" ? "image/jpeg" : state.format === "webp" ? "image/webp" : "image/png";
  const out = new Uint8Array(await (await encodeCanvas(c, type)).arrayBuffer());
  const check = await verifyClean(out);
  if (check.left.length) throw new Error("metadata still present: " + check.left.join(", "));
  const ext = { "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png" }[type];
  const filename = `${state.name}-faces-${$("style").value === "box" ? "boxed" : $("style").value === "pixelate" ? "pixelated" : "blurred"}.${ext}`;
  download(new Blob([out], { type }), filename);
  state.lastSave = {
    kind: "blur",
    filename,
    size: out.length,
    verified: true,
    // For the tests: nothing outside these areas may change.
    boxes: boxes.map((b) => {
      const g = 1.2 * Number($("pad").value) + 0.55; // the widest cover: a turned head in whole blocks
      return { x: Math.max(0, b.x - b.w * g), y: Math.max(0, b.y - b.h * g), w: b.w * (1 + 2 * g), h: b.h * (1 + 2 * g) };
    }),
  };
  const n = boxes.length;
  setStatus(`Saved ${filename} with ${n} ${n === 1 ? "face" : "faces"} covered and no metadata.`, "ok");
}

main().catch((err) => {
  state.error = String(err?.message || err);
  $("loading").hidden = true;
  $("stage").hidden = true;
  $("summaryCard").hidden = true;
  showNotice(`<p><strong>${mode === "image" ? "Could not open this image." : "No screenshot."}</strong></p><p class="small">${escapeHtml(state.error)}</p>`, true);
});
