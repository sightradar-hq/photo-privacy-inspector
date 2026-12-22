// Copies the third-party runtime files into src/vendor so the extension ships
// them inside the package (Manifest V3 allows no remote code).
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const nm = new URL("../node_modules/", import.meta.url);
const out = new URL("../src/vendor/", import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(new URL("exifr/", out), { recursive: true });

// face-kit (MIT, sightradar-hq/face-kit): detection only, WASM only.
const fkDir = new URL("face-kit/", out);
execFileSync(process.execPath, [new URL("sightradar-face-kit/bin/face-kit-assets.mjs", nm).pathname, fkDir.pathname, "--no-embed", "--no-landmarks", "--no-webgpu"], { stdio: "inherit" });
// The extension runs face-kit inside its own worker, so the prebuilt worker and the camera element are not needed.
for (const f of ["face-kit.worker.js", "face-capture.js", "README.txt"]) rmSync(new URL(f, fkDir), { force: true });
// The metadata functions and the face cover on their own (no models), for the inspector page and the unit tests.
for (const f of ["lossless.js", "redact.js"]) cpSync(new URL("sightradar-face-kit/dist/standalone/" + f, nm), new URL(f, fkDir));
// Patch face-kit.js (it bundles MediaPipe Tasks Vision 1.5.0):
// 1. MediaPipe's usage logger posts metrics to a Google endpoint every 60 s.
//    face-kit's network guard already blocks it in a worker; the address is
//    also replaced with an inert one, so it can never be reached.
// 2. The default WASM location is a Google CDN; the extension always passes its own path.
const bundle = new URL("face-kit.js", fkDir);
let code = readFileSync(bundle, "utf8");
const LOG_URL = "https://odml.pa.googleapis.com/v1/log";
const CDN = "https://www.gstatic.com/mediapipe/tasks-";
for (const s of [LOG_URL, CDN]) if (!code.includes(s)) throw new Error("face-kit bundle changed, re-check the patch: " + s);
code = code.split(LOG_URL).join("data:,logging-disabled-by-photo-privacy-inspector").split(CDN).join("/vendor/face-kit/disabled-cdn-");
code = code.replace(/\n\/\/# sourceMappingURL=.*$/m, "\n");
if (/https?:\/\/[a-z0-9.-]*(googleapis|gstatic)\.com/.test(code)) throw new Error("A Google network address is still in the bundle");
writeFileSync(bundle, code);

const ex = new URL("exifr/", nm);
cpSync(new URL("dist/full.esm.mjs", ex), new URL("exifr/full.esm.mjs", out));
cpSync(new URL("LICENSE", ex), new URL("exifr/LICENSE", out));

console.log("vendor files copied");
