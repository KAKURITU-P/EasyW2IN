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

const REQUIRED = ["index.html", "src/app.js", "styles/app.css", "vendor/noble-ed25519.js", "vendor/noble-ed25519.LICENSE.txt", "assets/ogp.png", "assets/favicon.svg", "LICENSE", "NOTICE", "_headers"];
const allowed = (name) =>
  ["index.html", "LICENSE", "NOTICE", "_headers"].includes(name) ||
  ["src/", "styles/", "vendor/", "assets/"].some((prefix) => name.startsWith(prefix));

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

/** Parse a Cloudflare _headers file: path line at column 0, indented header lines. */
function headerBlocks(text) {
  const blocks = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) { current = null; continue; }
    if (!/^\s/.test(raw)) {
      current = { pattern: raw.trim(), lines: [] };
      blocks.push(current);
    } else if (current) {
      current.lines.push(raw.trim());
    }
  }
  return blocks;
}

function matchesPath(pattern, urlPath) {
  if (pattern === urlPath) return true;
  if (!pattern.includes("*")) return false;
  const regex = new RegExp("^" + pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
  return regex.test(urlPath);
}

/** Same intent as Cloudflare: every matching block applies, "! Name" removes. */
function resolveHeaders(blocks, urlPath) {
  const map = new Map();
  for (const block of blocks) {
    if (!matchesPath(block.pattern, urlPath)) continue;
    for (const line of block.lines) {
      const remove = line.match(/^!\s*(\S+)\s*$/);
      if (remove) { map.delete(remove[1].toLowerCase()); continue; }
      const index = line.indexOf(":");
      if (index < 0) continue;
      const name = line.slice(0, index).trim();
      map.set(name.toLowerCase(), { name, value: line.slice(index + 1).trim() });
    }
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
  const blocks = headerBlocks(headers);
  const resolve = (urlPath) => resolveHeaders(blocks, urlPath);
  const globalHeaders = resolve("/");
  for (const name of ["content-security-policy", "x-content-type-options", "referrer-policy", "permissions-policy"]) {
    if (!globalHeaders.has(name)) errors.push(`_headers is missing ${name} for /`);
  }
  const headerCsp = globalHeaders.get("content-security-policy")?.value || "";
  if (!headerCsp.includes("frame-ancestors 'none'")) errors.push("global CSP must set frame-ancestors 'none'");
  if (globalHeaders.get("x-frame-options")?.value !== "DENY") errors.push("global X-Frame-Options must be DENY");
  if (!headerCsp.includes("script-src 'self'")) errors.push("global CSP must keep script-src 'self'");

  for (const previewPath of ["/src/ui/preview-host.html", "/src/ui/preview-host"]) {
    const previewHeaders = resolve(previewPath);
    const csp = previewHeaders.get("content-security-policy")?.value || "";
    if (previewHeaders.has("x-frame-options")) errors.push(`${previewPath}: X-Frame-Options is not removed`);
    if (!csp.includes("frame-ancestors 'self'")) errors.push(`${previewPath}: frame-ancestors 'self' is required`);
    if (!csp.includes("script-src 'unsafe-inline'")) errors.push(`${previewPath}: inline scripts are required`);
    if (csp.includes("script-src 'self'") || csp.includes("frame-ancestors 'none'")) errors.push(`${previewPath}: the global CSP was not replaced`);
    if (csp === headerCsp) errors.push(`${previewPath}: CSP equals the global CSP`);
  }

  const previewHost = await readFile(path.join(dist, "src/ui/preview-host.html"), "utf8");
  const previewMeta = previewHost.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)?.[1] || "";
  const previewHeader = directives(resolve("/src/ui/preview-host.html").get("content-security-policy")?.value || "");
  previewHeader.delete("frame-ancestors");
  const previewMetaMap = directives(previewMeta);
  for (const [key, value] of previewHeader) {
    if ((previewMetaMap.get(key) || "") !== value) errors.push(`preview-host CSP differs for ${key}: header="${value}" meta="${previewMetaMap.get(key) || ""}"`);
  }
  if (/allow-same-origin/.test(previewHost)) errors.push("preview-host must not use allow-same-origin");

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

  const publicUrl = "https://easyw2in.kakuritux99a.f5.si/";
  const canonical = index.match(/rel="canonical" href="([^"]+)"/)?.[1] || "";
  const ogUrl = index.match(/property="og:url" content="([^"]+)"/)?.[1] || "";
  const ogImage = index.match(/property="og:image" content="([^"]+)"/)?.[1] || "";
  if (canonical !== publicUrl) errors.push(`canonical URL is not ${publicUrl}`);
  if (ogUrl !== publicUrl) errors.push(`og:url is not ${publicUrl}`);
  if (ogImage !== publicUrl + "assets/ogp.png") errors.push("og:image must point to the public OGP image");
  if (index.match(/property="og:image:width" content="(\d+)"/)?.[1] !== "1200") errors.push("og:image:width must be 1200");
  if (index.match(/property="og:image:height" content="(\d+)"/)?.[1] !== "630") errors.push("og:image:height must be 630");
  for (const required of ["og:title", "og:description", "og:type", "og:site_name", "twitter:card", "twitter:title", "twitter:image"]) {
    if (!index.includes(`"${required}"`)) errors.push(`index.html is missing ${required}`);
  }
  if (!index.includes('rel="icon" href="assets/favicon.svg"')) errors.push("index.html is missing the favicon");

  const png = await readFile(path.join(dist, "assets/ogp.png"));
  if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") errors.push("assets/ogp.png is not a PNG");
  else {
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    if (width !== 1200 || height !== 630) errors.push(`assets/ogp.png is ${width}x${height}, expected 1200x630`);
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
