// Real right-clicks on the browser's own menu and real permission dialogs, on a virtual screen:
//   xvfb-run -s "-screen 0 1400x1000x24" node tests/native/native.mjs
// Needs xvfb, xdotool, openbox and ImageMagick. Prints one line per case and writes screenshots to evidence/native/.
import http from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { chromium } from "@playwright/test";
import { ROOT, GEN, extensionCopy } from "../e2e/helpers.mjs";

const OUT = ROOT + `evidence/native${process.env.OUT ?? ""}/`;
mkdirSync(OUT, { recursive: true });
const sh = (cmd, ...a) => execFileSync(cmd, a.map(String), { encoding: "utf8" });
const x = (...a) => sh("xdotool", ...a);
const shot = (n) => sh("import", "-window", "root", OUT + n + ".png");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const img = readFileSync(GEN + "face-a-gps.jpg"), small = readFileSync(GEN + "page50/img00.jpg");
const S = "width:150px;height:150px;object-fit:cover;display:block";
const css = "body{margin:0;display:grid;grid-template-columns:repeat(6,160px);gap:10px;padding:10px}div.c{width:150px;height:150px;position:relative}";
const cell = (id, html) => `<div class=c id=${id}>${html}</div>`;
const PAGE = `<!doctype html><title>Images</title><style>${css}</style>
${cell("plain", `<img style="${S}" src="/cors/a.jpg">`)}
${cell("lazy", `<img style="${S}" loading=lazy src="/cors/lazy.jpg">`)}
${cell("srcset", `<picture><source srcset="/cors/big.jpg 2x, /cors/set.jpg 1x"><img style="${S}" src="/cors/fallback.jpg"></picture>`)}
${cell("linked", `<a href="/x"><img style="${S}" src="/cors/linked.jpg"></a>`)}
${cell("data", `<img style="${S}" src="data:image/jpeg;base64,${small.toString("base64")}">`)}
${cell("blob", `<img style="${S}" id=b>`)}
${cell("nocors", `<img style="${S}" src="http://cdn.other.test/nocors/n.jpg">`)}
${cell("corp", `<img style="${S}" src="/corp/c.jpg">`)}
${cell("iframe", `<iframe style="border:0;width:150px;height:150px" srcdoc='<body style=margin:0><img style="width:150px" src="http://shop.site.test/cors/frame.jpg">'></iframe>`)}
${cell("background", `<div style="${S};background:url(/cors/bg.jpg) center/cover"></div>`)}
${cell("overlay", `<img style="${S}" src="/cors/o.jpg"><div style="position:absolute;inset:0"></div>`)}
<script>fetch("/cors/blob.jpg").then(r=>r.blob()).then(b=>document.getElementById("b").src=URL.createObjectURL(b))</script>`;
const STRICT = `<!doctype html><title>Strict</title><img width=300 src="/cors/strict.jpg">`;
const server = http.createServer((q, r) => {
  if (q.url === "/") return r.writeHead(200, { "content-type": "text/html" }).end(PAGE);
  if (q.url === "/strict") return r.writeHead(200, { "content-type": "text/html", "content-security-policy": "default-src 'none'; img-src 'self'; sandbox", "cross-origin-embedder-policy": "require-corp", "cross-origin-opener-policy": "same-origin" }).end(STRICT);
  const h = { "content-type": "image/jpeg" };
  if (q.url.startsWith("/cors/")) h["access-control-allow-origin"] = "*";
  if (q.url.startsWith("/corp/")) h["cross-origin-resource-policy"] = "same-origin";
  if (!/^\/(cors|nocors|corp)\//.test(q.url)) return r.writeHead(404).end();
  r.writeHead(200, h).end(img);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const wm = spawn("openbox", [], { stdio: "ignore" });
await wait(300);
const profile = mkdtempSync(tmpdir() + "/ppi-native-"), ext = extensionCopy();
const start = async () => {
  const c = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: false, viewport: null, acceptDownloads: true, ...(process.env.BROWSER_PATH ? { channel: undefined, executablePath: process.env.BROWSER_PATH } : {}),
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--host-resolver-rules=MAP *.test 127.0.0.1:${port}`, "--window-size=1380,980", "--window-position=0,0"],
  });
  return c;
};
let ctx = await start();
console.log("browser", ctx.browser()?.version() ?? "", process.env.BROWSER_PATH ?? "chromium");
const results = [];
const inspectorOf = async (known, ms = 4000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(50)) {
    const p = ctx.pages().find((p) => p.url().includes("inspector.html") && !known.has(p));
    if (p) return p;
  }
  return null;
};
const stateOf = async (p) => {
  await p.waitForFunction(() => window.__ppi && (window.__ppi.ready || window.__ppi.error || window.__ppi.asking), null, { timeout: 15000 });
  return p.evaluate(() => ({ error: window.__ppi.error, asking: !!window.__ppi.asking, gps: !!window.__ppi.meta?.summary?.gps, faces: window.__ppi.faces.length, source: document.getElementById("source").textContent.slice(0, 60) }));
};
/** Right-click at a page point, then walk up the native menu: the last item is the browser's own Inspect, above it is ours. */
async function rightClick(page, px, py, name, ups = 2) {
  await page.bringToFront();
  const o = await page.evaluate(() => ({ x: window.screenX, y: window.screenY + window.outerHeight - window.innerHeight }));
  x("mousemove", Math.round(o.x + px), Math.round(o.y + py), "click", 3);
  await wait(350);
  for (let i = 0; i < ups + Number(process.env.EXTRA_UPS ?? 0); i++) x("key", "Up"); // Edge has two more items of its own: EXTRA_UPS=2
  await wait(120);
  shot("menu-" + name);
  const known = new Set(ctx.pages());
  x("key", "Return");
  return inspectorOf(known);
}
const log = (name, r) => { results.push([name, r]); console.log(name.padEnd(22), JSON.stringify(r)); };

let page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto("http://shop.site.test/");
await wait(500);
for (const id of ["plain", "lazy", "srcset", "linked", "data", "blob", "corp", "iframe", "background", "overlay", "nocors"]) {
  const b = await page.locator("#" + id).boundingBox();
  // A page menu also has "View page source" below our item.
  const p = await rightClick(page, b.x + 70, b.y + 70, id, id === "background" ? 3 : 2);
  if (!p) { log(id, "no inspector window"); x("key", "Escape"); continue; }
  log(id, await stateOf(p));
  if (id === "nocors") {
    // The browser's own permission dialog: refuse first, then allow.
    await p.bringToFront();
    await p.click("#allowSite");
    await wait(700);
    shot("permission-dialog");
    x("key", "Escape");
    await wait(500);
    log("nocors: refused", { text: await p.locator("#allowStatus").innerText(), stillThere: await p.locator("#allowSite").isVisible() });
    await p.click("#allowSite");
    await wait(700);
    x("key", "Tab"); await wait(100); shot("permission-dialog-focus"); x("key", "Return");
    await wait(800);
    log("nocors: after dialog", await p.evaluate(() => ({ asking: window.__ppi.asking, status: document.getElementById("allowStatus")?.textContent, gps: !!window.__ppi.meta?.summary?.gps })));
    shot("after-permission");
  }
  await p.close();
}
await page.goto("http://shop.site.test/strict");
let p = await rightClick(page, 100, 100, "strict");
log("strict CSP page", p ? await stateOf(p) : "no inspector window");
await p?.close();
// Service worker asleep, then used again
const cdp = await ctx.newCDPSession(page);
await cdp.send("ServiceWorker.enable");
await cdp.send("ServiceWorker.stopAllWorkers");
await wait(500);
p = await rightClick(page, 100, 100, "sleep");
log("worker was asleep", p ? await stateOf(p) : "no inspector window");
await p?.close();
// Screenshot mode with the real activeTab grant from the page menu
await page.goto("http://shop.site.test/");
p = await rightClick(page, 1200, 600, "screenshot", 3);
log("page screenshot", p ? await stateOf(p) : "no inspector window");
await p?.close();
// Restart the browser: the menus and the given permission must still be there
await ctx.close();
ctx = await start();
page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto("http://shop.site.test/");
await wait(500);
const b = await page.locator("#nocors").boundingBox();
p = await rightClick(page, b.x + 70, b.y + 70, "restart");
log("after restart", p ? await stateOf(p) : "no inspector window");
await ctx.close();
wm.kill();
server.close();
