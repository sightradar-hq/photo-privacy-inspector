import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 600_000,
  reporter: [["list"], ["json", { outputFile: "evidence/report.json" }]],
});
