// Unit tests for the lossless metadata stripper and the tile merger.
// Needs tests/fixtures/generated (python3 tests/fixtures/make_fixtures.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import exifr from "exifr";
import { stripMetadataBytes as stripMetadata, detectFormat, webpMetadata } from "../../src/vendor/face-kit/lossless.js";

const G = new URL("../fixtures/generated/", import.meta.url);
const load = (n) => new Uint8Array(readFileSync(new URL(n, G)));
const ALL = { tiff: true, exif: true, gps: true, xmp: true, iptc: true, ifd1: true, interop: true, makerNote: true, userComment: true, ihdr: false, icc: false, jfif: false, mergeOutput: true };

async function leftovers(bytes) {
  if (detectFormat(bytes) === "webp") {
    const m = webpMetadata(bytes);
    const keys = [];
    if (m.xmp) keys.push("XMP");
    if (m.exif) keys.push(...Object.keys((await exifr.parse(Buffer.from(m.exif), ALL).catch(() => null)) || {}).filter((k) => k !== "Orientation"));
    return keys;
  }
  const out = (await exifr.parse(Buffer.from(bytes), ALL).catch(() => null)) || {};
  return Object.keys(out).filter((k) => k !== "Orientation");
}

function jpegScan(bytes) {
  // bytes from the first SOS to EOI: the compressed picture itself
  for (let i = 2; i < bytes.length - 1; ) {
    if (bytes[i] !== 0xff) throw new Error("bad");
    const m = bytes[i + 1];
    if (m === 0xda) {
      const end = Buffer.from(bytes).indexOf(Buffer.from([0xff, 0xd9]), i);
      return Buffer.from(bytes.subarray(i, end + 2));
    }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
}

for (const name of ["group-gps.jpg", "face-a-gps.jpg", "face-b-rotated.jpg", "group-progressive.jpg", "face-a-meta.png", "face-b-meta.webp", "mosaic-12mp.jpg"]) {
  test(`strip ${name}: metadata gone, picture unchanged`, async () => {
    const input = load(name);
    const before = await leftovers(input);
    assert.ok(before.length > 0 || name.endsWith(".png"), "fixture should have metadata");
    const orientation = (await exifr.orientation(Buffer.from(input)).catch(() => 1)) || 1;
    const r = stripMetadata(input, { orientation });
    assert.ok(r, "handled losslessly");
    assert.equal(detectFormat(r.bytes), detectFormat(input));
    const after = await leftovers(r.bytes);
    assert.deepEqual(after, [], "no metadata left: " + after.join(","));
    assert.equal(await exifr.gps(Buffer.from(r.bytes)).catch(() => undefined), undefined);
    const text = Buffer.from(r.bytes).toString("latin1");
    for (const s of ["TestCam", "Test Owner", "SN-0042", "XmpTestTool", "secret comment", "TRAILING", "Test Byline", "PhotoTest"]) {
      assert.ok(!text.includes(s), `"${s}" still in the file`);
    }
    if (r.format === "jpeg") {
      assert.ok(jpegScan(input).equals(jpegScan(r.bytes)), "compressed picture data identical");
      const o2 = (await exifr.orientation(Buffer.from(r.bytes)).catch(() => 1)) || 1;
      assert.equal(o2, orientation, "orientation kept so the photo stays upright");
    }
    if (r.format === "png") {
      const idat = (b) => Buffer.from(b).toString("latin1").split("IDAT").length;
      assert.equal(idat(r.bytes), idat(input));
    }
  });
}

test("non-lossless formats return null (re-encoded by the browser instead)", () => {
  assert.equal(stripMetadata(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0])), null);
});


test("pixel blocks always use the larger, stronger size; the other styles keep their default", async () => {
  const { coverStyle } = await import("../../src/lib/editor.js");
  assert.deepEqual(coverStyle("pixelate", 0.2), { style: "pixelate", pad: 0.2, strength: "strong" });
  assert.deepEqual(coverStyle("blur", 0.2), { style: "blur", pad: 0.2 });
  assert.deepEqual(coverStyle("box", 0), { style: "box", pad: 0 });
  // Nobody may call redact() with a style that did not go through coverStyle.
  const src = readFileSync(new URL("../../src/inspector.js", import.meta.url), "utf8");
  assert.equal(src.match(/style: \$\("style"\)\.value/g).length, 1, "only the saved preference reads the style directly");
});
