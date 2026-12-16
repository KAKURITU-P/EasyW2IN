#!/usr/bin/env node
/*
 * Builds the deployable static site into dist/.
 *
 * Allowlist only: the repository root is never copied wholesale. The script
 * runs on Node (Cloudflare Workers Builds) and on Deno (local development).
 */
import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

// Files and directories that make up the public app.
const ALLOW = [
  "index.html",
  "src",
  "styles",
  "vendor",
  "assets",
  "LICENSE",
  "NOTICE",
];
const HEADERS_SOURCE = path.join(root, "scripts", "_headers");

async function main() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  for (const entry of ALLOW) {
    const from = path.join(root, entry);
    if (!existsSync(from)) throw new Error(`missing required entry: ${entry}`);
    await cp(from, path.join(dist, entry), { recursive: true });
  }
  await cp(HEADERS_SOURCE, path.join(dist, "_headers"));

  // A short manifest of what was produced, useful in build logs.
  const files = await walk(dist);
  const bytes = (await Promise.all(files.map(async (file) => (await stat(file)).size))).reduce((a, b) => a + b, 0);
  console.log(`dist: ${files.length} files, ${bytes} bytes`);
  for (const file of files) console.log("  " + path.relative(dist, file).replaceAll("\\", "/"));

  // Fail loudly if a forbidden file slipped in.
  const forbidden = files
    .map((file) => path.relative(dist, file).replaceAll("\\", "/"))
    .filter((name) => /(^|\/)(\.git|tests?|docs?|verification|tools|scripts|keys?)(\/|$)/i.test(name) || /\.(w2in|ew2in|pem|seed|key|env|log|map)$/i.test(name));
  if (forbidden.length) throw new Error(`forbidden files in dist: ${forbidden.join(", ")}`);
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out.sort();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
