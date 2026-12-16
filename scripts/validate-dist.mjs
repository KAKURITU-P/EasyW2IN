#!/usr/bin/env node
/*
 * Validates dist/ before a deploy: allowlist, required files, no local paths
 * or key material, and a CSP that matches between index.html and _headers.
 */
import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const errors = [];

const REQUIRED = ["index.html", "src/app.js", "styles/app.css", "vendor/noble-ed25519.js", "vendor/noble-ed25519.LICENSE.txt", "LICENSE", "NOTICE", "_headers"];
const allowed = (name) =>
  ["index.html", "LICENSE", "NOTICE", "_headers"].includes(name) ||
  ["src/", "styles/", "vendor/"].some((prefix) => name.startsWith(prefix));

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out.sort();
}

function directives(value) {
  const map = new Map();
  for (const part of String(value).split(";")) {
    const text = part.trim();
    if (!text) continue;
    const [name, ...rest] = text.split(/\s+/);
    map.set(name.toLowerCase(), rest.join(" "));
  }
  return map;
}

async function main() {
  if (!existsSync(dist)) {
    console.error("dist/ does not exist; run the build first");
    process.exit(1);
  }
  const files = await walk(dist);
  const names = files.map((file) => path.relative(dist, file).replaceAll("\\", "/"));

  for (const name of names) if (!allowed(name)) errors.push(`not in the allowlist: ${name}`);
  for (const name of REQUIRED) if (!names.includes(name)) errors.push(`missing: ${name}`);

  for (const file of files) {
    const size = (await stat(file)).size;
    if (size > 5 * 1024 * 1024) errors.push(`file is unexpectedly large: ${path.relative(dist, file)}`);
    const data = await readFile(file);
    if (data.includes(0)) continue; // binary (there should be none, but do not decode it)
    const text = data.toString("utf8");
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) errors.push(`private key marker: ${path.relative(dist, file)}`);
    if (/\b[A-Za-z]:[\\/][A-Za-z0-9_.-]+[\\/]/.test(text)) errors.push(`absolute local path: ${path.relative(dist, file)}`);
  }

  const headers = await readFile(path.join(dist, "_headers"), "utf8");
  for (const name of ["Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"]) {
    if (!new RegExp(`^\\s*${name}:`, "m").test(headers)) errors.push(`_headers is missing ${name}`);
  }
  const headerCsp = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1] || "";
  if (!headerCsp.includes("frame-ancestors 'none'")) errors.push("_headers CSP must set frame-ancestors 'none'");

  const index = await readFile(path.join(dist, "index.html"), "utf8");
  const metaCsp = index.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1] || "";
  if (!metaCsp) errors.push("index.html has no CSP meta tag");
  else {
    const header = directives(headerCsp);
    header.delete("frame-ancestors");
    const meta = directives(metaCsp);
    const keys = new Set([...header.keys(), ...meta.keys()]);
    for (const key of keys) {
      if ((header.get(key) || "") !== (meta.get(key) || "")) errors.push(`CSP differs for ${key}: header="${header.get(key) || ""}" meta="${meta.get(key) || ""}"`);
    }
  }

  for (const match of index.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const target = match[1];
    if (/^(#|https?:|data:|blob:|mailto:)/.test(target)) continue;
    const clean = target.split(/[?#]/)[0];
    if (!existsSync(path.join(dist, clean))) errors.push(`index.html references a missing file: ${target}`);
  }

  if (!(await readFile(path.join(dist, "LICENSE"), "utf8")).includes("Apache License")) errors.push("LICENSE does not look like Apache-2.0");
  if ((await stat(path.join(dist, "NOTICE"))).size === 0) errors.push("NOTICE is empty");

  if (errors.length) {
    for (const error of errors) console.error("error: " + error);
    process.exit(1);
  }
  console.log(`dist validation: OK (${names.length} files)`);
  for (const name of names) console.log("  " + name);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
