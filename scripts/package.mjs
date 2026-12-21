// Builds dist/photo-privacy-inspector-chrome-<v>.zip and -edge-<v>.zip.
// Uses the system `zip` so there is no extra dependency.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, cpSync, readFileSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url).pathname;
const manifest = JSON.parse(readFileSync(root + "src/manifest.json", "utf8"));
const v = manifest.version;
if (!existsSync(root + "src/vendor/mediapipe/vision_bundle.mjs")) throw new Error("Run npm run vendor first");
mkdirSync(root + "dist", { recursive: true });

for (const target of ["chrome", "edge"]) {
  const stage = root + `dist/${target}/`;
  rmSync(stage, { recursive: true, force: true });
  cpSync(root + "src/", stage, { recursive: true });
  // Both stores take the same Manifest V3 package. Edge shows the same name.
  writeFileSync(stage + "manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  cpSync(root + "LICENSE", stage + "LICENSE");
  cpSync(root + "THIRD_PARTY_NOTICES.md", stage + "THIRD_PARTY_NOTICES.md");
  const zip = root + `dist/photo-privacy-inspector-${target}-${v}.zip`;
  rmSync(zip, { force: true });
  execFileSync("zip", ["-r", "-X", "-q", zip, "."], { cwd: stage });
  console.log("built", zip);
}
