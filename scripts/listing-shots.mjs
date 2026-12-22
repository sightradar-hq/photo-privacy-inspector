// Store screenshots (1280x800) and promo tiles, made with the real extension
// on synthetic sample faces. Run after `npm run package` and the fixtures:
//   node scripts/listing-shots.mjs
import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { startServer, extensionCopy, launch, inspect, saveVia, ROOT, GEN } from "../tests/e2e/helpers.mjs";

const OUT = ROOT + "listing/images/";
mkdirSync(OUT, { recursive: true });

// Team page images: the four people of the synthetic group photo, cropped.
execFileSync("python3", ["-c", `
from PIL import Image
g=Image.open("${ROOT}tests/fixtures/group.webp").convert("RGB")
for i,(x,y) in enumerate([(0,0),(450,0),(0,450),(450,450)]):
    g.crop((x,y,x+450,y+450)).save("${GEN}t%d.jpg"%(i+1),quality=90)
`]);
copyFileSync(ROOT + "tests/listing/team.html", GEN + "team.html");
for (const f of ["twelve.jpg", "portrait-gps.jpg"]) copyFileSync(ROOT + "tests/listing/" + f, GEN + f);

const srv = await startServer();
const port = new URL(srv.base).port;
const host = "photos.northwind-studio.test";
const ext = await launch(extensionCopy({ host_permissions: ["<all_urls>"] }), {
  extraArgs: [`--host-resolver-rules=MAP ${host} 127.0.0.1:${port}`],
});
const base = `http://${host}`;
const shots = [];

// 1. Inspect a photo: metadata, GPS, faces
{
  const { page } = await inspect(ext.context, ext.sw, `${base}/photos/group-gps.jpg`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => document.getElementById("preview").click()); // boxes only, no blur yet
  await page.waitForTimeout(700); // past the short lock after a save
  await page.screenshot({ path: OUT + "1-inspect-exif-gps-faces.png" });
  shots.push("1-inspect-exif-gps-faces.png");
  // 2. Blur faces and save
  await page.evaluate(() => document.getElementById("preview").click());
  await page.evaluate(() => document.querySelector(".side").scrollTop = 0);
  await saveVia(page, "saveBlur");
  await page.evaluate(() => { const s = document.querySelector(".side"); s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(700); // past the short lock after a save
  await page.screenshot({ path: OUT + "2-blur-faces-and-save.png" });
  shots.push("2-blur-faces-and-save.png");
  await page.close();
}
// 3. Screenshot mode on a web page
{
  const tab = await ext.context.newPage();
  await tab.setViewportSize({ width: 1280, height: 800 });
  await tab.goto(`${base}/page/team.html`);
  await tab.waitForLoadState("networkidle");
  const popup = ext.context.waitForEvent("page", { predicate: (p) => p.url().includes("mode=screenshot") });
  await ext.sw.evaluate(async () => {
    const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await self.__ppiTest.startScreenshot(t);
  });
  const page = await popup;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => window.__ppi && window.__ppi.ready);
  await page.selectOption("#style", "pixelate");
  await page.waitForTimeout(700); // past the short lock after a save
  await page.screenshot({ path: OUT + "3-screenshot-mode-pixelate.png" });
  shots.push("3-screenshot-mode-pixelate.png");
  await page.close();
  await tab.close();
}
// 4. Many people, black boxes
{
  const { page } = await inspect(ext.context, ext.sw, `${base}/photos/twelve.jpg`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.selectOption("#style", "box");
  await page.waitForTimeout(700);
  await page.screenshot({ path: OUT + "4-many-faces-black-box.png" });
  shots.push("4-many-faces-black-box.png");
  await page.close();
}
// 5. Save without metadata: the picture stays as it is, so no covers in the view
{
  const { page } = await inspect(ext.context, ext.sw, `${base}/photos/portrait-gps.jpg`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.selectOption("#style", "blur");
  await page.evaluate(() => document.getElementById("preview").click());
  await saveVia(page, "saveClean");
  await page.evaluate(() => { const s = document.querySelector(".side"); s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(700); // past the short lock after a save
  await page.screenshot({ path: OUT + "5-save-without-metadata.png" });
  shots.push("5-save-without-metadata.png");
  await page.close();
}
await ext.context.close();
srv.server.close();

// Promo tiles: small 440x280 and marquee 1400x560.
const browser = await chromium.launch({ channel: "chromium" });
const dir = ROOT + "listing/promo-src/";
mkdirSync(dir, { recursive: true });
copyFileSync(ROOT + "tests/listing/promo.html", dir + "promo.html");
copyFileSync(ROOT + "assets/icon.svg", dir + "icon.svg");
copyFileSync(OUT + "1-inspect-exif-gps-faces.png", dir + "shot.png");
for (const [w, h, name] of [[440, 280, "promo-small-440x280.png"], [1400, 560, "promo-marquee-1400x560.png"]]) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.goto(`file://${dir}promo.html?w=${w}&h=${h}`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + name });
  shots.push(name);
}
await browser.close();
writeFileSync(OUT + "index.json", JSON.stringify(shots, null, 2));
console.log("listing images:", shots.join(", "));
