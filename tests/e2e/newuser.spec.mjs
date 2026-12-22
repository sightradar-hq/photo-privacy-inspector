// What a new user runs into: refused permissions, odd images, clicks at the wrong time, keyboard only.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import exifr from "exifr";
import { startServer, extensionCopy, launch, inspect, saveVia, ROOT, GEN } from "./helpers.mjs";

const SHOTS = ROOT + "evidence/shots/";
let srv, ext;
test.beforeAll(async () => {
  srv = await startServer();
  ext = await launch(extensionCopy(), { env: { TZ: "Asia/Kolkata" } });
});
test.afterAll(async () => {
  await ext?.context.close();
  srv?.server.close();
});
const open = (path) => inspect(ext.context, ext.sw, path.startsWith("/") ? srv.base + path : path, { timeout: 30_000 });
const notice = (page) => page.locator("#notice").innerText();

test("the date shown is the one in the file, whatever the computer's time zone", async () => {
  const { page, state } = await open("/cors/face-a-gps.jpg");
  expect(await page.evaluate(() => new Date().getTimezoneOffset())).toBe(-330);
  expect(state.summary.date).toBe("2026-07-14 18:30:05");
  await page.close();
});

test("the image address is not in the window's address, and a reload still works", async () => {
  const { page } = await open("/cors/face-a-gps.jpg");
  expect(page.url()).not.toContain("face-a-gps");
  await page.reload();
  await page.waitForFunction(() => window.__ppi?.ready || window.__ppi?.error);
  expect(await page.evaluate(() => window.__ppi.error)).toBeNull();
  await expect(page.locator("#gpsCoords")).toContainText("48.85837");
  await page.close();
});

test("a large embedded (data:) image opens in full", async () => {
  const bytes = readFileSync(GEN + "mosaic-12mp.jpg");
  const { page, state } = await open("data:image/jpeg;base64," + bytes.toString("base64"));
  expect(bytes.length).toBeGreaterThan(1_600_000);
  expect(state.error).toBeNull();
  expect([state.w, state.h]).toEqual([4000, 3000]);
  await page.close();
});

test("permission refused: nothing is read, and the user can be asked again", async () => {
  const { page, state } = await open("/nocors/face-a-gps.jpg");
  expect(state.asking).toBe(true);
  const before = srv.log.length;
  await page.evaluate(() => {
    let n = 0;
    chrome.permissions.request = async () => {
      window.asked = ++n;
      if (n === 2) throw new Error("closed");
      return false;
    };
  });
  await page.click("#allowSite");
  await expect(page.locator("#allowStatus")).toContainText("not given");
  await page.click("#allowSite");
  await page.click("#allowSite");
  expect(await page.evaluate(() => window.asked)).toBe(3);
  await expect(page.locator("#allowSite")).toBeVisible();
  await expect(page.locator("#stage")).toBeHidden();
  expect(srv.log.length).toBe(before);
  await page.screenshot({ path: SHOTS + "permission-refused.png" });
  await page.close();
});

for (const [name, path, text] of [
  ["blob image", "blob:https://example.test/1234", /exists only inside the page[\s\S]*toolbar button/],
  ["local file", "file:///home/me/photo.jpg", /file on your computer/],
  ["SVG", "/cors/logo.svg", /drawing \(SVG\), not a photo/],
  ["empty file", "/cors/empty.jpg", /empty file/],
  ["web page", "/cors/login.html", /web page instead of the image/],
  ["404", "/status/404/a.jpg", /no longer exists/],
  ["500", "/status/500/a.jpg", /refused to send/],
]) {
  test(`cannot be opened (${name}): says why and what to do`, async () => {
    const { page, state } = await open(path);
    expect(state.error).toBeTruthy();
    expect(await notice(page)).toMatch(text);
    await expect(page.locator("#actionsCard")).toBeHidden();
    await expect(page.locator("#stage")).toBeHidden();
    if (name === "SVG") await page.screenshot({ path: SHOTS + "error-svg.png" });
    await page.close();
  });
}

test("403 asks for the site permission, because the image may need a login", async () => {
  const { page, state } = await open("/status/403/a.jpg");
  expect(state.asking).toBe(true);
  await page.close();
});

test("a redirect to a second site that blocks extensions ends in a clear message", async () => {
  const e = await launch(extensionCopy({ host_permissions: ["http://127.0.0.1/*"] }));
  try {
    const { page, state } = await inspect(e.context, e.sw, `${srv.base}/redirect/face-a-gps.jpg`);
    expect(state.error).toContain("another address");
    expect(await notice(page)).not.toContain("Failed to fetch");
  } finally {
    await e.context.close();
  }
});

test("no blurred copy can be saved before faces are marked", async () => {
  const popup = ext.context.waitForEvent("page", { predicate: (p) => p.url().includes("inspector.html") });
  await ext.sw.evaluate((src) => self.__ppiTest.handleMenu({ menuItemId: "ppi-inspect-image", srcUrl: src }, null), `${srv.base}/cors/mosaic-12mp.jpg`);
  const page = await popup;
  await page.waitForFunction(() => window.__ppi?.detecting);
  expect(await page.locator("#saveBlur").isDisabled()).toBe(true);
  await expect(page.locator("#blurHelp")).toContainText("Looking for faces");
  await page.waitForFunction(() => window.__ppi.ready);
  expect(await page.locator("#saveBlur").isDisabled()).toBe(false);
  await page.click("#clearBoxes");
  expect(await page.locator("#saveBlur").isDisabled()).toBe(true);
  await expect(page.locator("#blurHelp")).toContainText("No faces are marked");
  await page.close();
});

test("a double click on save gives one file", async () => {
  const { page } = await open("/cors/group-gps.jpg");
  let n = 0;
  page.on("download", () => n++);
  await page.dblclick("#saveClean");
  await page.waitForTimeout(900);
  expect(n).toBe(1);
  await page.dblclick("#saveBlur");
  await page.waitForTimeout(1200);
  expect(n).toBe(2);
  expect(await page.evaluate(() => window.__ppi.saving)).toBe(false);
  await page.close();
});

test("boxes drawn by hand survive Detect again", async () => {
  const { page, state } = await open("/cors/group-gps.jpg");
  await page.focus("#view");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(state.faces.length + 1);
  await page.click("#redetect");
  await page.waitForFunction(() => !window.__ppi.detecting);
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(state.faces.length + 1);
  await page.close();
});

test("keyboard only: add, pick, move, resize and remove boxes, then save", async () => {
  const { page } = await open("/cors/sky.jpg");
  await page.focus("#view");
  const box = () => page.evaluate(() => window.__ppi.faces.at(-1)?.box);
  await page.keyboard.press("Enter");
  const a = await box();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Shift+ArrowRight");
  const b = await box();
  expect(b.x).toBeGreaterThan(a.x);
  expect(b.y).toBeLessThan(a.y);
  expect(b.w).toBeGreaterThan(a.w);
  await page.keyboard.press("Enter");
  await expect(page.locator("#live")).toHaveText("2 boxes marked");
  await page.keyboard.press("PageDown");
  await expect(page.locator("#live")).toHaveText("Box 1 of 2 selected");
  await page.keyboard.press("Delete");
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(1);
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement.id)).not.toBe("view");
  const saved = await saveVia(page, "saveBlur");
  expect(saved.status).toContain("1 face covered");
  await page.close();
});

test("the remove button of a box at the top edge can be clicked", async () => {
  const { page } = await open("/cors/sky.jpg");
  const bb = await page.locator("#view").boundingBox();
  await page.mouse.move(bb.x + 100, bb.y + 1);
  await page.mouse.down();
  await page.mouse.move(bb.x + 220, bb.y + 90, { steps: 4 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(1);
  await page.mouse.click(bb.x + 220, bb.y + 12);
  expect(await page.evaluate(() => window.__ppi.faces.length)).toBe(0);
  await page.close();
});

test("rotated PNG, damaged JPEG, GIF: the clean copy looks like the original and the note says how it was saved", async () => {
  for (const [name, status, note] of [
    ["face-b-rotated.png", "without re-compressing", "copied as is"],
    ["damaged.jpg", "re-saved by the browser", "copied as is"],
    ["animated.gif", "re-saved by the browser", "GIF file is saved as a PNG of its first frame"],
  ]) {
    const { page, state } = await open("/cors/" + name);
    expect(state.error, name).toBeNull();
    await expect(page.locator("#cleanNote")).toContainText(note);
    const saved = await saveVia(page, "saveClean");
    expect(saved.status, name).toContain(status);
    const dims = await page.evaluate(async (b64) => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      return [b.width, b.height];
    }, saved.bytes.toString("base64"));
    expect(dims, name).toEqual([state.w, state.h]);
    const left = Object.keys((await exifr.parse(saved.bytes, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, ihdr: false }).catch(() => null)) || {});
    expect(left.filter((k) => k !== "Orientation"), name).toEqual([]);
    if (name === "animated.gif") await expect(page.locator("#blurNote")).toContainText("animated");
    await page.close();
  }
});

for (const scheme of ["light", "dark"]) {
  test(`accessibility (axe), ${scheme} colours`, async () => {
    const e = await launch(extensionCopy(), { contextOptions: { colorScheme: scheme } });
    try {
      for (const p of ["/cors/face-a-gps.jpg", "/cors/sky.jpg", "/nocors/face-a-gps.jpg", "/cors/logo.svg"]) {
        const { page } = await inspect(e.context, e.sw, srv.base + p);
        await page.emulateMedia({ colorScheme: scheme });
        if (p.includes("face-a")) await page.screenshot({ path: `${SHOTS}${scheme}${p.replace(/\W+/g, "-")}.png` });
        const r = await new AxeBuilder({ page }).setLegacyMode(true).analyze();
        expect(r.violations.map((v) => `${p}: ${v.id} ${v.nodes.map((n) => n.target + " " + (n.any[0]?.message ?? "")).join("; ")}`)).toEqual([]);
        await page.close();
      }
    } finally {
      await e.context.close();
    }
  });
}
