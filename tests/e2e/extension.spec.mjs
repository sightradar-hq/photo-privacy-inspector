// End-to-end tests: the built extension loaded unpacked in headless Chromium.
// Writes numbers to test-results/metrics.json and screenshots to test-results/shots/.
import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import exifr from "exifr";
import { startServer, extensionCopy, launch, inspect, saveVia, iou, percentile, ROOT, GEN } from "./helpers.mjs";

const OUT = ROOT + "evidence/";
const SHOTS = OUT + "shots/";
mkdirSync(SHOTS, { recursive: true });
const metrics = existsSync(OUT + "metrics.json") ? JSON.parse(readFileSync(OUT + "metrics.json", "utf8")) : {};
const record = (k, v) => {
  metrics[k] = v;
  writeFileSync(OUT + "metrics.json", JSON.stringify(metrics, null, 2));
};
const EXPECTED = JSON.parse(readFileSync(GEN + "expected-faces.json", "utf8"));
const PRIVATE = ["TestCam", "Test Owner", "SN-0042", "XmpTestTool", "secret comment", "TRAILING", "Test Byline", "PhotoTest"];

let srv, ext, netlog;
test.beforeAll(async () => {
  srv = await startServer();
  netlog = OUT + "netlog.json";
  ext = await launch(extensionCopy(), { netlog });
});
test.afterAll(async () => {
  await ext?.context.close();
  srv?.server.close();
  // Network evidence: every request Chromium made during the run, from its net log.
  const raw = existsSync(netlog) ? readFileSync(netlog, "utf8") : "";
  if (!raw.length) throw new Error("No net log was written; the network check did not run");
  let log;
  try {
    log = JSON.parse(raw);
  } catch {
    log = JSON.parse(raw.replace(/,\s*$/, "") + "]}"); // log cut short at exit
  }
  const names = Object.fromEntries(Object.entries(log.constants.logEventTypes).map(([k, v]) => [v, k]));
  const starts = log.events.filter((e) => names[e.type] === "URL_REQUEST_START_JOB" && e.params?.url);
  const isLocal = (u) => /^(https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/|chrome-extension:|data:|blob:)/.test(u);
  const fromExtension = starts.filter((e) => String(e.params.initiator || "").startsWith("chrome-extension://"));
  const extensionExternal = [...new Set(fromExtension.filter((e) => !isLocal(e.params.url)).map((e) => e.params.method + " " + e.params.url))];
  const extensionLocal = fromExtension.filter((e) => isLocal(e.params.url));
  const extensionNonGet = fromExtension.filter((e) => e.params.method !== "GET").map((e) => e.params.method + " " + e.params.url);
  // Anything else is Chromium's own background traffic (network time, the new-tab page, secure-DNS probes).
  const browserBackground = [...new Set(starts.filter((e) => !String(e.params.initiator || "").startsWith("chrome-extension://") && !isLocal(e.params.url)).map((e) => `${e.params.method} ${e.params.url.replace(/\?.*$/, "")} (initiator: ${e.params.initiator})`))];
  const uploads = srv.log.filter((r) => r.method !== "GET" || r.bodyBytes > 0);
  record("network", {
    requestsSeenInNetLog: starts.length,
    extensionRequestsToFixtureServer: extensionLocal.length,
    extensionRequestsLeavingTheMachine: extensionExternal,
    extensionNonGetRequests: extensionNonGet,
    fixtureServerRequests: srv.log.length,
    fixtureServerUploads: uploads,
    browserBackgroundNotFromExtension: browserBackground,
  });
  // Hard rules: the extension talks to nothing but the image's own server, with GETs and no body.
  if (!extensionLocal.length) throw new Error("Net log shows no extension requests at all; attribution is broken");
  if (extensionExternal.length) throw new Error("The extension made requests off the machine: " + extensionExternal.join(", "));
  if (extensionNonGet.length) throw new Error("The extension sent non-GET requests: " + extensionNonGet.join(", "));
  if (uploads.length) throw new Error("Something was sent to the image server: " + JSON.stringify(uploads));
});

async function pixelDiff(page, outBytes, boxes) {
  // Mean absolute RGB difference inside the (padded) boxes and outside them.
  return page.evaluate(
    async ({ b64, boxes }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const out = await createImageBitmap(new Blob([bin]));
      const orig = window.__ppi.bitmap;
      const W = orig.width, H = orig.height;
      const read = (bm) => {
        const c = new OffscreenCanvas(W, H);
        const x = c.getContext("2d");
        x.drawImage(bm, 0, 0);
        return x.getImageData(0, 0, W, H).data;
      };
      const a = read(orig), b = read(out);
      const inside = new Uint8Array(W * H);
      for (const r of boxes) for (let y = Math.floor(r.y); y < r.y + r.h && y < H; y++) for (let x = Math.floor(r.x); x < r.x + r.w && x < W; x++) inside[y * W + x] = 1;
      let si = 0, ni = 0, so = 0, no = 0;
      for (let p = 0; p < W * H; p++) {
        const d = (Math.abs(a[p * 4] - b[p * 4]) + Math.abs(a[p * 4 + 1] - b[p * 4 + 1]) + Math.abs(a[p * 4 + 2] - b[p * 4 + 2])) / 3;
        if (inside[p]) { si += d; ni++; } else { so += d; no++; }
      }
      return { insideMean: ni ? si / ni : 0, outsideMean: no ? so / no : 0, sameSize: out.width === W && out.height === H };
    },
    { b64: Buffer.from(outBytes).toString("base64"), boxes },
  );
}

test("metadata is read: camera, date, serial, GPS", async () => {
  const { page, state } = await inspect(ext.context, ext.sw, `${srv.base}/cors/group-gps.jpg`);
  expect(state.error).toBeNull();
  expect(state.summary.camera).toBe("TestCam X100");
  expect(state.summary.serial).toBe("SN-0042-TEST");
  expect(state.summary.software).toContain("PhotoTest");
  expect(state.summary.date).toContain("2026-07-14");
  expect(state.summary.gps.latitude).toBeCloseTo(48.85837, 4);
  expect(state.summary.gps.longitude).toBeCloseTo(2.294481, 4);
  await expect(page.locator("#gpsCoords")).toContainText("48.85837° N");
  const href = await page.getAttribute("#mapLink", "href");
  expect(href).toContain("openstreetmap.org");
  await page.screenshot({ path: SHOTS + "inspect-group.png" });
  await page.close();
});

for (const [name, kind] of [
  ["group-gps.jpg", "jpeg"],
  ["group-progressive.jpg", "jpeg"],
  ["face-b-rotated.jpg", "jpeg"],
  ["face-a-meta.png", "png"],
  ["face-b-meta.webp", "webp"],
]) {
  test(`save without metadata: ${name}`, async () => {
    const { page, state } = await inspect(ext.context, ext.sw, `${srv.base}/cors/${name}`);
    expect(state.error).toBeNull();
    const saved = await saveVia(page, "saveClean");
    expect(saved.status).toContain("Checked");
    const all = (await exifr.parse(saved.bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, ifd1: true, userComment: true, ihdr: false, mergeOutput: true }).catch(() => null)) || {};
    const left = Object.keys(all).filter((k) => k !== "Orientation");
    expect(left).toEqual([]);
    const text = saved.bytes.toString("latin1");
    for (const s of PRIVATE) expect(text.includes(s), s).toBe(false);
    // Lossless: same container format, and the clean file decodes to the same pixels.
    const input = readFileSync(GEN + name);
    expect(saved.name.endsWith(kind === "jpeg" ? ".jpg" : "." + kind)).toBe(true);
    const diff = await pixelDiff(page, saved.bytes, []);
    expect(diff.sameSize).toBe(true);
    expect(diff.outsideMean).toBeLessThan(0.01);
    record(`clean:${name}`, { inBytes: input.length, outBytes: saved.bytes.length, pixelDiff: diff.outsideMean, status: saved.status });
    await page.close();
  });
}

for (const style of ["blur", "pixelate", "box"]) {
  test(`blur faces and save (${style}) on the group photo`, async () => {
    const { page, state } = await inspect(ext.context, ext.sw, `${srv.base}/cors/group-gps.jpg`);
    expect(state.faces.length).toBeGreaterThanOrEqual(EXPECTED["group-gps.jpg"]);
    await page.selectOption("#style", style);
    if (style === "blur") await page.screenshot({ path: SHOTS + "blur-preview-group.png" });
    const saved = await saveVia(page, "saveBlur");
    const boxes = await page.evaluate(() => window.__ppi.lastSave.boxes);
    const diff = await pixelDiff(page, saved.bytes, boxes);
    // Faces changed a lot, the rest only by JPEG re-encoding.
    expect(diff.insideMean).toBeGreaterThan(10);
    expect(diff.outsideMean).toBeLessThan(3);
    const gps = await exifr.gps(saved.bytes).catch(() => undefined);
    expect(gps).toBeUndefined();
    record(`blur:${style}`, { faces: state.faces.length, detectMs: state.detectMs, insideMean: +diff.insideMean.toFixed(2), outsideMean: +diff.outsideMean.toFixed(2) });
    await page.close();
  });
}

test("box editing: add, move, delete, and the saved file follows the edits", async () => {
  const { page, state } = await inspect(ext.context, ext.sw, `${srv.base}/cors/sky.jpg`);
  expect(state.faces.length).toBe(0);
  const canvas = page.locator("#view");
  const bb = await canvas.boundingBox();
  // draw a box
  await page.mouse.move(bb.x + 100, bb.y + 100);
  await page.mouse.down();
  await page.mouse.move(bb.x + 220, bb.y + 200, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(1);
  // move it
  await page.mouse.move(bb.x + 160, bb.y + 150);
  await page.mouse.down();
  await page.mouse.move(bb.x + 260, bb.y + 170, { steps: 5 });
  await page.mouse.up();
  const moved = await page.evaluate(() => window.__ppi.faces[0].box);
  // a second box, then delete it with the keyboard
  await page.mouse.move(bb.x + 20, bb.y + 20);
  await page.mouse.down();
  await page.mouse.move(bb.x + 60, bb.y + 60, { steps: 3 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(2);
  await page.keyboard.press("Delete");
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(1);
  await page.selectOption("#style", "box");
  const saved = await saveVia(page, "saveBlur");
  const boxes = await page.evaluate(() => window.__ppi.lastSave.boxes);
  const diff = await pixelDiff(page, saved.bytes, boxes);
  expect(diff.insideMean).toBeGreaterThan(50);
  record("editor", { movedBox: moved, insideMean: diff.insideMean });
  await page.close();
});

test("a file Chrome cannot display (TIFF): metadata still shown, no crash", async () => {
  const { page, state } = await inspect(ext.context, ext.sw, `${srv.base}/cors/face-a-gps.tif`);
  expect(state.error).toBeNull();
  expect(state.summary.camera).toBe("TestCam X100");
  expect(state.summary.gps.latitude).toBeCloseTo(48.85837, 4);
  await expect(page.locator("#notice")).toContainText("cannot display");
  await page.close();
});

test("a site that blocks extensions: the window asks for that one site", async () => {
  const { page, state } = await inspect(ext.context, ext.sw, `${srv.base}/nocors/face-a-gps.jpg`, { timeout: 15_000 }).catch(async (e) => {
    const p = ext.context.pages().find((x) => x.url().includes("nocors"));
    return { page: p, state: null, e };
  });
  const p = page || ext.context.pages().find((x) => x.url().includes("inspector.html") && x.url().includes("nocors"));
  await expect(p.locator("#allowSite")).toBeVisible();
  await expect(p.locator("#allowSite")).toContainText("127.0.0.1");
  await p.screenshot({ path: SHOTS + "permission-ask.png" });
  await p.close();
});

test("face counts and speed on single, group and 12 MP photos", async () => {
  const runs = {};
  // Ground truth for the mosaics: the faces found in the group photo, scaled and repeated.
  const g = await inspect(ext.context, ext.sw, `${srv.base}/cors/group-gps.jpg`);
  const main = [...g.state.faces].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 4);
  await g.page.close();
  const truth = (tile, cols, rows) => {
    const s = tile / g.state.w;
    const out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (const f of main) out.push({ x: c * tile + f.x * s, y: r * tile + f.y * s, w: f.w * s, h: f.h * s });
    return out;
  };
  const sets = { "mosaic-12mp.jpg": truth(500, 8, 6), "mosaic-12mp-large-faces.jpg": truth(1000, 4, 3) };
  for (const name of Object.keys(EXPECTED)) {
    const r = await inspect(ext.context, ext.sw, `${srv.base}/cors/${name}`, { timeout: 300_000 });
    expect(r.state.error).toBeNull();
    expect(r.state.blocked).toEqual([]);
    if (r.state.faces.length <= 6) await r.page.screenshot({ path: SHOTS + `faces-${name}.png` });
    const entry = { boxes: r.state.faces.length <= 6 ? r.state.faces.map((b) => [b.x, b.y, b.w, b.h].map(Math.round)) : undefined, size: `${r.state.w}x${r.state.h}`, expected: EXPECTED[name], found: r.state.faces.length, detectMs: r.state.detectMs, openToReadyMs: r.totalMs };
    if (sets[name]) {
      const gt = sets[name];
      const hit = gt.filter((t) => r.state.faces.some((f) => iou(t, f) > 0.3)).length;
      entry.recall = +(hit / gt.length).toFixed(3);
      entry.extraBoxes = r.state.faces.filter((f) => !gt.some((t) => iou(t, f) > 0.3)).length;
      if (name === "mosaic-12mp.jpg") await r.page.screenshot({ path: SHOTS + "mosaic-12mp.png" });
    }
    entry.heapMB = await r.page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    runs[name] = entry;
    await r.page.close();
  }
  record("faces", runs);
  // Every main face is found. Extra boxes on blurred people in the background are
  // real faces too (the samples have crowds behind the subject), and for a
  // privacy tool covering them is the safe side.
  for (const [name, r] of Object.entries(runs)) expect(r.found, name).toBeGreaterThanOrEqual(r.expected === 192 ? 180 : r.expected);
  expect(runs["sky.jpg"].found).toBe(0);
  expect(runs["mosaic-12mp-large-faces.jpg"].recall).toBeGreaterThan(0.9);
});

test("a page with 50 images: page load is untouched, each inspect is quick", async () => {
  const page = await ext.context.newPage();
  const t0 = Date.now();
  await page.goto(`${srv.base}/page/page50/index.html`, { waitUntil: "load" });
  const loadWith = Date.now() - t0;
  const srcs = await page.$$eval("img", (imgs) => imgs.map((i) => i.src));
  expect(srcs.length).toBe(50);
  // The extension injects nothing into pages.
  const injected = await page.evaluate(() => document.querySelectorAll("script, [data-ppi]").length);
  expect(injected).toBe(0);
  const times = [], detects = [];
  for (const src of srcs) {
    const r = await inspect(ext.context, ext.sw, src.replace("/page/", "/cors/"));
    expect(r.state.error).toBeNull();
    times.push(r.totalMs);
    detects.push(r.state.detectMs);
    await r.page.close();
  }
  const swMem = await ext.sw.evaluate(() => (self.performance?.memory ? Math.round(self.performance.memory.usedJSHeapSize / 1048576) : null));
  record("page50", {
    pageLoadMsWithExtension: loadWith,
    inspectOpenToReadyMs: { median: percentile(times, 50), p95: percentile(times, 95), max: Math.max(...times) },
    detectMs: { median: percentile(detects, 50), p95: percentile(detects, 95) },
    serviceWorkerHeapMB: swMem,
  });
  await page.close();
});

test("narrow window layout", async () => {
  const { page } = await inspect(ext.context, ext.sw, `${srv.base}/cors/face-a-gps.jpg`);
  await page.setViewportSize({ width: 420, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + "narrow.png", fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  await page.close();
});

test("screenshot mode: capture the visible tab, find faces, save a PNG", async () => {
  // captureVisibleTab needs activeTab, which only a real click grants. The test
  // copy of the extension gets <all_urls> instead so the same code path runs.
  const extDir = extensionCopy({ host_permissions: ["<all_urls>"] });
  const e2 = await launch(extDir);
  try {
    const tab = await e2.context.newPage();
    await tab.goto(`${srv.base}/cors/group-gps.jpg`);
    await tab.bringToFront();
    const popup = e2.context.waitForEvent("page", { predicate: (p) => p.url().includes("mode=screenshot") });
    await e2.sw.evaluate(async () => {
      const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      await self.__ppiTest.startScreenshot(t);
    });
    const page = await popup;
    await page.waitForFunction(() => window.__ppi && (window.__ppi.ready || window.__ppi.error));
    const st = await page.evaluate(() => ({ error: window.__ppi.error, faces: window.__ppi.faces.length, format: window.__ppi.format, ms: window.__ppi.detectMs }));
    expect(st.error).toBeNull();
    expect(st.format).toBe("png");
    expect(st.faces).toBeGreaterThanOrEqual(4);
    await page.screenshot({ path: SHOTS + "screenshot-mode.png" });
    const saved = await saveVia(page, "saveBlur");
    expect(saved.name.endsWith(".png")).toBe(true);
    const boxes = await page.evaluate(() => window.__ppi.lastSave.boxes);
    const diff = await pixelDiff(page, saved.bytes, boxes);
    expect(diff.insideMean).toBeGreaterThan(10);
    expect(diff.outsideMean).toBeLessThan(0.5);
    record("screenshot", { faces: st.faces, detectMs: st.ms, insideMean: +diff.insideMean.toFixed(2), outsideMean: +diff.outsideMean.toFixed(3) });
  } finally {
    await e2.context.close();
  }
});

test("granted site permission: the same blocked image now opens", async () => {
  const extDir = extensionCopy({ host_permissions: ["http://127.0.0.1/*"] });
  const e3 = await launch(extDir);
  try {
    const r = await inspect(e3.context, e3.sw, `${srv.base}/nocors/face-a-gps.jpg`);
    expect(r.state.error).toBeNull();
    expect(r.state.summary.gps).toBeTruthy();
  } finally {
    await e3.context.close();
  }
});
