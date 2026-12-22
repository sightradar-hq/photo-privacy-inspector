import http from "node:http";
import { readFileSync, existsSync, mkdtempSync, cpSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";

export const ROOT = new URL("../../", import.meta.url).pathname;
export const GEN = ROOT + "tests/fixtures/generated/";

const TYPES = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".tif": "image/tiff", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".gif": "image/gif", ".avif": "image/avif" };

/** Local fixture server. /cors/* sends Access-Control-Allow-Origin: *, /nocors/* does not. Logs every request. */
export function startServer() {
  const log = [];
  const server = http.createServer((req, res) => {
    let body = 0;
    req.on("data", (c) => (body += c.length));
    req.on("end", () => {
      log.push({ method: req.method, url: req.url, bodyBytes: body, origin: req.headers.origin || null });
      const u = new URL(req.url, "http://x");
      const st = u.pathname.match(/^\/status\/(\d+)\//);
      if (st) return res.writeHead(+st[1], { "access-control-allow-origin": "*" }).end();
      if (u.pathname.startsWith("/redirect/")) return res.writeHead(302, { location: `http://localhost:${server.address().port}/nocors/` + u.pathname.slice(10), "access-control-allow-origin": "*" }).end();
      const m = u.pathname.match(/^\/(cors|nocors|page|photos)\/(.+)$/);
      if (!m) return res.writeHead(404).end();
      const file = path.join(GEN, m[2] === "" ? "index.html" : m[2]);
      if (!file.startsWith(GEN) || !existsSync(file)) return res.writeHead(404).end();
      const headers = { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" };
      if (m[1] === "cors" || m[1] === "photos") headers["access-control-allow-origin"] = "*";
      res.writeHead(200, headers).end(readFileSync(file));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, log, base: `http://127.0.0.1:${server.address().port}` })));
}

/** Copy of the built extension, optionally with extra manifest keys (tests only). */
export function extensionCopy(extra = {}) {
  const src = process.env.PPI_EXT ?? ROOT + "dist/chrome/"; // PPI_EXT: test another build
  const dir = mkdtempSync(path.join(tmpdir(), "ppi-ext-"));
  cpSync(src, dir, { recursive: true });
  const m = JSON.parse(readFileSync(dir + "/manifest.json", "utf8"));
  writeFileSync(dir + "/manifest.json", JSON.stringify({ ...m, ...extra }, null, 2));
  return dir;
}

export async function launch(extDir, { netlog, extraArgs = [], env, contextOptions = {} } = {}) {
  const userDir = mkdtempSync(path.join(tmpdir(), "ppi-profile-"));
  const args = [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, "--disable-features=DnsOverHttps"];
  args.push(...extraArgs);
  if (netlog) args.push(`--log-net-log=${netlog}`, "--net-log-capture-mode=Default");
  const context = await chromium.launchPersistentContext(userDir, {
    channel: "chromium",
    headless: true,
    args,
    acceptDownloads: true,
    viewport: { width: 1280, height: 800 },
    ...(env ? { env: { ...process.env, ...env } } : {}),
    ...contextOptions,
  });
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent("serviceworker");
  const extId = new URL(sw.url()).host;
  return { context, sw, extId };
}

/** Same path as a right-click on an image and "Inspect photo privacy". */
export async function inspect(context, sw, srcUrl, { timeout = 120_000 } = {}) {
  const t0 = Date.now();
  const popup = context.waitForEvent("page", { predicate: (p) => p.url().includes("inspector.html"), timeout });
  await sw.evaluate((src) => self.__ppiTest.handleMenu({ menuItemId: "ppi-inspect-image", srcUrl: src, pageUrl: "" }, null), srcUrl);
  const page = await popup;
  await page.waitForFunction(() => window.__ppi && (window.__ppi.ready || window.__ppi.error || window.__ppi.asking), null, { timeout });
  const state = await page.evaluate(() => ({
    ready: window.__ppi.ready,
    error: window.__ppi.error,
    asking: !!window.__ppi.asking,
    faces: window.__ppi.faces.map((f) => f.box),
    detectMs: window.__ppi.detectMs,
    summary: window.__ppi.meta?.summary,
    format: window.__ppi.format,
    blocked: window.__ppi.blockedRequests || [],
    w: window.__ppi.bitmap?.width,
    h: window.__ppi.bitmap?.height,
  }));
  return { page, state, totalMs: Date.now() - t0 };
}

export async function saveVia(page, buttonId) {
  const dl = page.waitForEvent("download");
  await page.click("#" + buttonId);
  const d = await dl;
  const file = await d.path();
  await page.waitForFunction(() => /Saved|Could not/.test(document.getElementById("saveStatus").textContent));
  const status = await page.textContent("#saveStatus");
  return { name: d.suggestedFilename(), bytes: readFileSync(file), status };
}

export function iou(a, b) {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a.w * a.h + b.w * b.h - i);
}

export function percentile(arr, p) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}
