import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
// Vendor tests require separately supplied projects.
for (const file of readdirSync("tests").sort()) {
  if (!file.endsWith(".mjs") || file === "vendor.mjs") continue;
  console.log("Running", file);
  const result = spawnSync(process.execPath, ["tests/" + file], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}
