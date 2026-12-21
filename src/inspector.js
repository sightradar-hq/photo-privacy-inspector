import { readMetadata, mapLink, formatCoords } from "./lib/metadata.js";
import { stripMetadata, detectFormat, LOSSLESS_FORMATS } from "./lib/strip.js";
import { createFaceKit } from "./lib/face-kit-adapter.js";
import { redact, padBox } from "./lib/redact.js";
import { BoxEditor } from "./lib/editor.js";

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
  src: params.get("src") || "",
  name: "photo",
  bytes: null, // Uint8Array of the original file
  mime: "",
  format: "unknown",
  bitmap: null,
  meta: null,
  faces: [],
  detectMs: null,
  lastSave: null,
};
// Read by the automated tests; holds no image data beyond what the page shows.
window.__ppi = state;

$("batchLink").href = `${SITE}${BATCH_TOOL_PATH}?${UTM}&utm_campaign=batch`;
$("apiLink").href = `${SITE}/?${UTM}&utm_campaign=api`;

const editor = new BoxEditor($("view"), {
  onChange: () => {
    state.faces = editor.boxes.map((box) => ({ box, score: 1 }));
    renderChips();
  },
});
const redrawPreview = () =>
  editor.setPreview($("preview").checked ? { style: $("style").value, pad: Number($("pad").value) } : null);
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
$("saveClean").addEventListener("click", () => saveClean().catch(showSaveError));
$("saveBlur").addEventListener("click", () => saveBlurred().catch(showSaveError));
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

async function fetchBytes(url, withCookies = false) {
  // Without a site permission the request must be a plain CORS one (no cookies).
  // With the user's permission for that site, cookies go too, so images behind
  // a login on that site can be read.
  const res = await fetch(url, { credentials: withCookies ? "include" : "omit", cache: "force-cache", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error(`The site answered ${res.status}`);
  const buf = await res.arrayBuffer();
  return { bytes: new Uint8Array(buf), mime: res.headers.get("content-type") || "" };
}

function originPattern(url) {
  const u = new URL(url);
  return `${u.protocol}//${u.hostname}/*`;
}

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
    throw new Error(
      "This image only exists inside the page (a blob: address), so the extension cannot read its file. Use “Blur faces in a screenshot of this page” from the right-click menu instead.",
    );
  }
  const web = /^https?:$/.test(u.protocol);
  const pattern = web ? originPattern(url) : null;
  const has = web ? await chrome.permissions.contains({ origins: [pattern] }) : false;
  try {
    return await fetchBytes(url, has);
  } catch (err) {
    if (!web || has || !(err instanceof TypeError)) throw err;
    // The site does not share its images with extensions. Ask, once, for this site only.
    await askForSite(u.hostname, pattern);
    return fetchBytes(url, true);
  }
}

function askForSite(host, pattern) {
  return new Promise((resolve, reject) => {
    $("loading").hidden = true;
    showNotice(
      `<p><strong>${escapeHtml(host)}</strong> does not let extensions read its images directly.</p>
       <p class="small">To read this photo's file, allow the extension to download images from this one site.
       It downloads the image to your computer only; nothing is sent anywhere. You can remove the permission any time in the extension's details.</p>
       <div class="row"><button id="allowSite" class="btn primary" type="button">Allow reading images from ${escapeHtml(host)}</button></div>
       <p class="small muted">Or close this window and use “Blur faces in a screenshot of this page”, which needs no permission.</p>`,
    );
    $("allowSite").addEventListener("click", async () => {
      const ok = await chrome.permissions.request({ origins: [pattern] });
      if (!ok) {
        reject(new Error("Permission not given. The screenshot mode works without it."));
        return;
      }
      $("notice").hidden = true;
      $("loading").hidden = false;
      resolve();
    });
  });
}

async function loadScreenshot(id) {
  $("source").textContent = "Screenshot of the visible part of the tab";
  const res = await chrome.runtime.sendMessage({ type: "take-capture", id });
  if (!res?.ok) throw new Error("The screenshot expired. Click the toolbar button again.");
  state.name = "screenshot-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const blob = await (await fetch(res.dataUrl)).blob();
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: "image/png" };
}

let kitPromise = null;
function getKit() {
  if (!kitPromise) kitPromise = createFaceKit();
  return kitPromise;
}

async function runDetection() {
  if (!state.bitmap) return;
  $("redetect").disabled = true;
  try {
    const kit = await getKit();
    const t0 = performance.now();
    const faces = await kit.detect(state.bitmap);
    state.detectMs = Math.round(performance.now() - t0);
    state.faces = faces;
    state.blockedRequests = kit.lastRun?.blocked || [];
    editor.setBoxes(faces.map((f) => ({ ...f.box })));
  } catch (err) {
    state.detectError = String(err?.message || err);
    console.error(err);
  } finally {
    $("redetect").disabled = false;
    renderChips();
  }
}

async function main() {
  // Start the detector while the image downloads.
  getKit().catch(() => {});
  if (mode === "error") throw new Error(params.get("message") || "Something went wrong.");
  const { bytes, mime } = mode === "screenshot" ? await loadScreenshot(params.get("capture")) : await loadFromUrl(state.src);
  state.bytes = bytes;
  state.format = detectFormat(bytes);
  state.mime = mime.split(";")[0] || formatMime(state.format);
  const blob = new Blob([bytes], { type: state.mime || "application/octet-stream" });
  state.meta = mode === "screenshot" ? { raw: {}, summary: { fieldCount: 0, orientation: 1 } } : await readMetadata(bytes);
  try {
    state.bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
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
  } else if (state.detectError) {
    ul.append(chip(true, "Faces", "detection failed: " + state.detectError));
  } else if (state.detectMs == null) {
    ul.append(chip(false, "Faces", "looking on your device…"));
  } else {
    const n = editor.boxes.length;
    ul.append(chip(n > 0, "Faces", `${n} ${n === 1 ? "face" : "faces"}` + ` (found on your device in ${state.detectMs} ms)`));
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
  const otherFields = Object.keys(raw).filter((k) => k !== "Orientation" && !/^(ImageWidth|ImageHeight|BitDepth|ColorType|Compression|Filter|Interlace)$/.test(k));
  return { left, fieldCount: otherFields.length };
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
    const r = stripMetadata(state.bytes, { orientation: state.meta.summary.orientation });
    out = r.bytes;
    ext = EXT[r.format];
    how = "copied without re-compressing";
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
  setStatus("Blurring…");
  const W = state.bitmap.width;
  const H = state.bitmap.height;
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext("2d");
  ctx.drawImage(state.bitmap, 0, 0);
  const faces = editor.boxes.map((box) => ({ box }));
  redact(ctx, faces, { style: $("style").value, pad: Number($("pad").value) });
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
    boxes: faces.map((f) => padBox(f.box, Number($("pad").value), W, H)),
  };
  const n = faces.length;
  setStatus(`Saved ${filename} with ${n} ${n === 1 ? "face" : "faces"} covered and no metadata.`, "ok");
}

main().catch((err) => {
  state.error = String(err?.message || err);
  $("loading").hidden = true;
  showNotice(`<p><strong>Could not open this photo.</strong></p><p class="small">${escapeHtml(state.error)}</p>`, true);
});
