// Copies the third-party runtime files into src/vendor so the extension ships
// them inside the package (Manifest V3 allows no remote code).
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const nm = new URL("../node_modules/", import.meta.url);
const out = new URL("../src/vendor/", import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("mediapipe/wasm/", out), { recursive: true });
mkdirSync(new URL("exifr/", out), { recursive: true });

const mp = new URL("@mediapipe/tasks-vision/", nm);
cpSync(new URL("vision_bundle.mjs", mp), new URL("mediapipe/vision_bundle.mjs", out));
cpSync(new URL("LICENSE", mp), new URL("mediapipe/LICENSE", out));
cpSync(new URL("NOTICE", mp), new URL("mediapipe/NOTICE", out));
// Only the ES-module build of the WASM is used (it runs in a module worker).
for (const f of ["vision_wasm_module_internal.js", "vision_wasm_module_internal.wasm"]) {
  cpSync(new URL("wasm/" + f, mp), new URL("mediapipe/wasm/" + f, out));
}
// Patch the bundle:
// 1. MediaPipe's usage logger posts metrics to a Google endpoint every 60 s.
//    Point it at an address that can never load, so the logger fails once and
//    stops. (src/lib/net-guard.js blocks it too, as a second lock.)
// 2. The default WASM location is a Google CDN; the extension always passes
//    its own path, and the CDN address is removed so it can never be used.
// 3. Strip the source-map comment: the map is not shipped.
const bundle = new URL("mediapipe/vision_bundle.mjs", out);
let code = readFileSync(bundle, "utf8");
const LOG_URL = "https://odml.pa.googleapis.com/v1/log";
const CDN = "https://www.gstatic.com/mediapipe/tasks-";
for (const s of [LOG_URL, CDN]) if (!code.includes(s)) throw new Error("MediaPipe bundle changed, re-check the patch: " + s);
code = code.split(LOG_URL).join("data:,logging-disabled-by-photo-privacy-inspector").split(CDN).join("/vendor/mediapipe/disabled-cdn-");
code = code.replace(/\n\/\/# sourceMappingURL=.*$/m, "\n");
if (/https?:\/\/[a-z0-9.-]*(googleapis|gstatic)\.com/.test(code)) throw new Error("A Google network address is still in the bundle");
writeFileSync(bundle, code);

const ex = new URL("exifr/", nm);
cpSync(new URL("dist/full.esm.mjs", ex), new URL("exifr/full.esm.mjs", out));
cpSync(new URL("LICENSE", ex), new URL("exifr/LICENSE", out));

const model = readFileSync(new URL("../src/models/blaze_face_short_range.tflite", import.meta.url));
const sha = createHash("sha256").update(model).digest("hex");
if (sha !== "b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f") throw new Error("Model checksum changed: " + sha);
console.log("vendor files copied; model sha256 ok");
