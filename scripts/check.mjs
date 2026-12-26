import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function collect(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (extname(entry.name) === ".js" || extname(entry.name) === ".mjs") out.push(full);
  }
  return out;
}

const files = collect(root);
let failed = false;

for (const file of files) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
  } catch {
    failed = true;
  }
}

if (failed) {
  console.error("Syntax check failed.");
  process.exit(1);
}

console.log(`Syntax OK: ${files.length} files.`);
