/**
 * W2IN 0.1 package build/inspect, independent of the W2IN runtime.
 *
 * Reference: W2IN spec-v1.0-rc2 (59d2e15), spec/03-package-format.md and
 * schemas/manifest.schema.json. This module does not import or modify the W2IN
 * reference implementation.
 */

import { base64Encode, sha256Hex } from "./crypto.js";
import { readZip, writeZip } from "./zip.js";
import { decoder, encoder, isPlainObject, isSafeRelativePath, stableStringify } from "./util.js";
import { verifyAsync } from "../lib/ed25519.js";

export const MAX_PACKAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
export const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
export const MAX_ENTRIES = 512;
export const MAX_MANIFEST_BYTES = 64 * 1024;
export const MAX_PERMISSIONS = 16;
export const MAX_PATH_LENGTH = 180;
export const MAX_ICON_BYTES = 512 * 1024;
export const MAX_ICON_DIMENSION = 1024;

export const KNOWN_PERMISSIONS = [
  "input.keyboard",
  "input.pointer",
  "input.scroll",
  "input.text",
  "storage.private",
  "display.info",
  "storage.document",
  "feedback.haptic",
  "clipboard.write",
  "system.share",
  "input.display-touch",
  "session.disconnect",
];

const ID_RE = /^[a-z][a-z0-9]*([._-][a-z0-9]+)*$/;
const VERSION_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-((?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const SPEC_RE = /^0\.1(\.\d+)?$/;
const HASH_RE = /^[0-9a-f]{64}$/;

export function isSafePath(path) {
  return isSafeRelativePath(path, MAX_PATH_LENGTH);
}

function decodedLength(value) {
  return Array.from(String(value)).length;
}

export function iconDimensions(data) {
  if (data.length >= 24 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { width: view.getUint32(16, false), height: view.getUint32(20, false), kind: "png" };
  }
  if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
    let index = 2;
    while (index + 9 < data.length) {
      if (data[index] !== 0xff) { index += 1; continue; }
      const marker = data[index + 1];
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        const height = (data[index + 5] << 8) | data[index + 6];
        const width = (data[index + 7] << 8) | data[index + 8];
        return { width, height, kind: "jpeg" };
      }
      const length = (data[index + 2] << 8) | data[index + 3];
      if (length < 2) break;
      index += 2 + length;
    }
    throw new Error("invalid JPEG icon");
  }
  throw new Error("icon must be PNG or JPEG");
}

function permissionIds(manifest) {
  const permissions = manifest.permissions;
  if (permissions == null) return { required: [], optional: [], all: [] };
  if (Array.isArray(permissions)) {
    return { required: permissions.slice(), optional: [], all: permissions.slice() };
  }
  if (!isPlainObject(permissions)) throw new Error("permissions must be an array or object");
  const required = Array.isArray(permissions.required) ? permissions.required : [];
  const optional = Array.isArray(permissions.optional) ? permissions.optional : [];
  const ids = (list) => list.map((entry) => (typeof entry === "string" ? entry : entry?.id));
  return { required: ids(required), optional: ids(optional), all: [...ids(required), ...ids(optional)] };
}

export function validateManifest(manifest, files, { requireIntegrity = false } = {}) {
  const errors = [];
  const fail = (message) => errors.push(message);
  if (!isPlainObject(manifest)) return ["manifest.json must be an object"];

  if (typeof manifest.specVersion !== "string" || !SPEC_RE.test(manifest.specVersion)) fail("invalid specVersion");
  if (typeof manifest.id !== "string" || manifest.id.length < 3 || manifest.id.length > 64 || !ID_RE.test(manifest.id)) fail("invalid package id");
  if (typeof manifest.name !== "string" || manifest.name.length < 1 || manifest.name.length > 64 || /\p{Cc}/u.test(manifest.name)) fail("invalid package name");
  if (typeof manifest.version !== "string" || !VERSION_RE.test(manifest.version)) fail("invalid package version");
  if (typeof manifest.entry !== "string" || !isSafePath(manifest.entry) || !manifest.entry.endsWith(".html")) fail("invalid entry");
  else {
    if (manifest.entry === "manifest.json" || manifest.entry.startsWith("META-INF/") || manifest.entry.startsWith(".w2in/") || manifest.entry.startsWith("__w2in/")) fail("entry uses a reserved path");
    if (!files.has(manifest.entry)) fail(`entry is missing from the package: ${manifest.entry}`);
  }
  if (manifest.description != null && (typeof manifest.description !== "string" || decodedLength(manifest.description) > 280)) fail("description must be at most 280 characters");
  if (manifest.icon != null) {
    if (typeof manifest.icon !== "string" || !isSafePath(manifest.icon)) fail("invalid icon path");
    else if (manifest.icon === "manifest.json" || manifest.icon.startsWith("META-INF/") || manifest.icon.startsWith(".w2in/") || manifest.icon.startsWith("__w2in/")) fail("icon uses a reserved path");
    else if (!/\.(png|jpe?g)$/i.test(manifest.icon)) fail("icon must be PNG or JPEG");
    else if (!files.has(manifest.icon)) fail(`icon is missing from the package: ${manifest.icon}`);
    else {
      const data = files.get(manifest.icon);
      if (data.length > MAX_ICON_BYTES) fail("icon is too large");
      try {
        const dims = iconDimensions(data);
        if (dims.width < 1 || dims.height < 1 || dims.width > MAX_ICON_DIMENSION || dims.height > MAX_ICON_DIMENSION) fail("icon dimensions are out of range");
      } catch (error) {
        fail(error.message);
      }
    }
  }
  if (manifest.publisher != null) {
    if (!isPlainObject(manifest.publisher)) fail("publisher must be an object");
    else if (manifest.publisher.id != null && (typeof manifest.publisher.id !== "string" || !ID_RE.test(manifest.publisher.id) || manifest.publisher.id.length > 64)) fail("invalid publisher id");
    else if (manifest.publisher.name != null && (typeof manifest.publisher.name !== "string" || manifest.publisher.name.length > 64)) fail("invalid publisher name");
  }
  if (manifest.developer != null) {
    if (!isPlainObject(manifest.developer)) fail("developer must be an object");
    else {
      for (const [key, max] of [["name", 64], ["contact", 160], ["url", 200]]) {
        if (manifest.developer[key] != null && (typeof manifest.developer[key] !== "string" || manifest.developer[key].length > max)) fail(`invalid developer ${key}`);
      }
    }
  }
  try {
    const ids = permissionIds(manifest);
    if (ids.all.length > MAX_PERMISSIONS) fail("too many permissions");
    for (const id of ids.all) {
      if (!KNOWN_PERMISSIONS.includes(id)) fail(`unknown permission: ${id}`);
    }
    if (new Set(ids.all).size !== ids.all.length) fail("duplicate permission");
    const raw = Array.isArray(manifest.permissions) ? manifest.permissions : [...(manifest.permissions?.required || []), ...(manifest.permissions?.optional || [])];
    for (const entry of raw) {
      if (isPlainObject(entry) && entry.reason != null && (typeof entry.reason !== "string" || decodedLength(entry.reason) > 280)) fail("invalid permission reason");
    }
  } catch (error) {
    fail(error.message);
  }
  if (!isPlainObject(manifest.protocol)) fail("protocol is required");
  else {
    const { min, max } = manifest.protocol;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || !(min <= 1 && 1 <= max)) fail("protocol must include version 1");
  }
  if (manifest.integrity != null) {
    if (!isPlainObject(manifest.integrity) || manifest.integrity.algorithm !== "sha256" || !isPlainObject(manifest.integrity.files)) {
      fail("invalid integrity block");
    } else {
      const hashes = manifest.integrity.files;
      const expected = new Set(files.keys());
      const actual = new Set(Object.keys(hashes));
      if (expected.size !== actual.size || [...expected].some((path) => !actual.has(path))) fail("integrity must list every packaged file exactly once");
      for (const [path, hash] of Object.entries(hashes)) {
        if (!isSafePath(path)) fail(`invalid integrity path: ${path}`);
        if (typeof hash !== "string" || !HASH_RE.test(hash)) fail(`invalid integrity hash: ${path}`);
      }
      if (manifest.entry && !(manifest.entry in hashes)) fail("integrity must include the entry");
    }
  } else if (requireIntegrity) {
    fail("integrity is required for signing");
  }
  return errors;
}

export function normalizePermissions(permissions) {
  if (!permissions) return null;
  const toEntry = (entry) => {
    if (typeof entry === "string") return { id: entry, reason: "" };
    return { id: entry.id, reason: entry.reason || "" };
  };
  const required = (permissions.required || []).map(toEntry).filter((entry) => entry.id);
  const optional = (permissions.optional || []).map(toEntry).filter((entry) => entry.id);
  if (required.length === 0 && optional.length === 0) return null;
  const out = {};
  if (required.length) out.required = required;
  if (optional.length) out.optional = optional;
  return out;
}

export function buildManifest(project, files, overrides = {}) {
  const settings = { ...(project.export || {}), ...overrides };
  const manifest = {
    specVersion: "0.1",
    id: settings.packageId,
    name: settings.inputName || project.name,
    version: settings.version || "0.1.0",
    entry: "content/index.html",
    protocol: { min: 1, max: 1 },
  };
  if (settings.description) manifest.description = settings.description;
  if (settings.publisherId || settings.publisherName) {
    manifest.publisher = {};
    if (settings.publisherId) manifest.publisher.id = settings.publisherId;
    if (settings.publisherName) manifest.publisher.name = settings.publisherName;
  }
  if (settings.developerName || settings.developerContact || settings.developerUrl) {
    manifest.developer = {};
    if (settings.developerName) manifest.developer.name = settings.developerName;
    if (settings.developerContact) manifest.developer.contact = settings.developerContact;
    if (settings.developerUrl) manifest.developer.url = settings.developerUrl;
  }
  const permissions = normalizePermissions(settings.permissions);
  if (permissions) manifest.permissions = permissions;
  if (settings.iconPath && files.has(settings.iconPath)) manifest.icon = settings.iconPath;
  return manifest;
}

async function buildIntegrity(files) {
  const hashes = {};
  const paths = [...files.keys()].sort();
  for (const path of paths) hashes[path] = await sha256Hex(files.get(path));
  return { algorithm: "sha256", files: hashes };
}

/**
 * @param {{files:Map<string,Uint8Array>, manifest:object, signer?:Function}} options
 */
export async function buildPackage({ files, manifest, signer = null }) {
  if (!(files instanceof Map) || files.size === 0) throw new Error("package has no files");
  let total = 0;
  for (const [path, data] of files) {
    if (!isSafePath(path)) throw new Error(`unsafe package path: ${path}`);
    if (path === "manifest.json" || path.startsWith("META-INF/") || path.startsWith(".w2in/") || path.startsWith("__w2in/")) throw new Error(`reserved package path: ${path}`);
    if (!(data instanceof Uint8Array)) throw new Error(`package file is not bytes: ${path}`);
    if (data.length > MAX_ENTRY_BYTES) throw new Error(`package entry is too large: ${path}`);
    total += data.length;
  }
  if (files.size > MAX_ENTRIES - 8) throw new Error("too many package entries");
  if (total > MAX_TOTAL_BYTES) throw new Error("package contents are too large");

  const nextManifest = structuredClone(manifest);
  nextManifest.integrity = await buildIntegrity(files);
  const manifestBytes = encoder.encode(stableStringify(nextManifest));
  if (manifestBytes.length > MAX_MANIFEST_BYTES) throw new Error("manifest.json is too large");

  const errors = validateManifest(nextManifest, files, { requireIntegrity: true });
  if (errors.length) throw new Error(errors.join("; "));

  const entries = [{ name: "manifest.json", data: manifestBytes }];
  for (const [name, data] of files) entries.push({ name, data });

  let signatureInfo = { present: false, verified: false, keyId: null, publicKey: null };
  if (signer) {
    const signed = await signer(manifestBytes);
    if (!signed || !(signed.signature instanceof Uint8Array) || signed.signature.length !== 64) throw new Error("invalid Ed25519 signature");
    if (!(signed.publicKey instanceof Uint8Array) || signed.publicKey.length !== 32) throw new Error("invalid Ed25519 public key");
    if (!signed.keyId || String(signed.keyId).length > 128) throw new Error("invalid signature keyId");
    const publisher = {
      algorithm: "ed25519",
      keyId: String(signed.keyId),
      publicKey: base64Encode(signed.publicKey),
    };
    entries.push({ name: "META-INF/publisher.sig", data: signed.signature });
    entries.push({ name: "META-INF/publisher.json", data: encoder.encode(stableStringify(publisher)) });
    signatureInfo = { present: true, verified: true, keyId: publisher.keyId, publicKey: signed.publicKey };
  }

  const bytes = writeZip(entries);
  if (bytes.length > MAX_PACKAGE_BYTES) throw new Error(`package is too large: ${bytes.length} bytes`);

  const inspection = await inspectPackage(bytes);
  if (!inspection.ok) {
    throw new Error(`package self-check failed: ${inspection.checks.filter((check) => check.status === "fail").map((check) => check.message).join("; ")}`);
  }
  if (signer && !inspection.signature.verified) throw new Error("package self-check: signature does not verify");
  if (!signer && inspection.signature.present) throw new Error("package self-check: unexpected signature");

  return { bytes, manifest: nextManifest, manifestBytes, signature: { ...signatureInfo, verified: inspection.signature.verified, fingerprint: inspection.signature.fingerprint } };
}

function check(list, id, status, message) {
  list.push({ id, status, message });
}

/**
 * Read and verify a .w2in package independently of the runtime.
 */
export async function inspectPackage(bytes) {
  const checks = [];
  let entries;
  try {
    entries = await readZip(bytes, {
      maxEntries: MAX_ENTRIES,
      maxEntryBytes: MAX_ENTRY_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      maxPathLength: MAX_PATH_LENGTH,
    });
  } catch (error) {
    check(checks, "zip.read", "fail", error.message);
    return { ok: false, checks, manifest: null, files: new Map(), meta: new Map(), signature: { present: false, verified: false }, error: error.message };
  }
  check(checks, "zip.read", "pass", `ZIP read: ${entries.length} entries`);

  const files = new Map();
  const meta = new Map();
  let manifestRaw = null;
  for (const entry of entries) {
    if (!isSafePath(entry.name)) {
      check(checks, "zip.path", "fail", `unsafe path: ${entry.name}`);
      continue;
    }
    if (entry.name === "manifest.json") {
      if (manifestRaw) check(checks, "zip.duplicate", "fail", "duplicate manifest.json");
      manifestRaw = entry.data;
    } else if (entry.name.startsWith("META-INF/")) {
      meta.set(entry.name, entry.data);
    } else {
      if (entry.name.startsWith(".w2in/") || entry.name.startsWith("__w2in/")) {
        check(checks, "zip.reserved", "fail", `reserved directory in package: ${entry.name}`);
      }
      files.set(entry.name, entry.data);
    }
  }
  if (!manifestRaw) {
    check(checks, "manifest.present", "fail", "manifest.json is missing");
    return { ok: false, checks, manifest: null, files, meta, signature: { present: false, verified: false } };
  }
  check(checks, "manifest.present", "pass", "manifest.json found at the root");
  if (manifestRaw.length > MAX_MANIFEST_BYTES) check(checks, "manifest.size", "fail", "manifest.json is too large");
  else check(checks, "manifest.size", "pass", `manifest.json: ${manifestRaw.length} bytes`);

  let manifest;
  try {
    manifest = JSON.parse(decoder.decode(manifestRaw));
  } catch (error) {
    check(checks, "manifest.json", "fail", `manifest.json is not valid UTF-8 JSON: ${error.message}`);
    return { ok: false, checks, manifest: null, files, meta, signature: { present: false, verified: false } };
  }
  check(checks, "manifest.json", "pass", "manifest.json is valid JSON");

  const errors = validateManifest(manifest, files);
  if (errors.length) for (const message of errors) check(checks, "manifest.field", "fail", message);
  else check(checks, "manifest.field", "pass", "manifest fields are valid");

  const hashes = manifest.integrity?.files || {};
  if (manifest.integrity) {
    let mismatch = 0;
    for (const [path, data] of files) {
      if (hashes[path] !== await sha256Hex(data)) mismatch += 1;
    }
    if (mismatch) check(checks, "integrity.verify", "fail", `${mismatch} file hash mismatch(es)`);
    else check(checks, "integrity.verify", "pass", `integrity verified for ${files.size} files`);
  } else {
    check(checks, "integrity.verify", "warn", "package has no integrity block");
  }

  const signature = { present: false, verified: false, keyId: null, fingerprint: null, publicKey: null };
  const publisherRaw = meta.get("META-INF/publisher.json");
  const signatureRaw = meta.get("META-INF/publisher.sig");
  if (publisherRaw || signatureRaw) {
    if (!publisherRaw || !signatureRaw) {
      check(checks, "signature.pair", "fail", "publisher.json and publisher.sig must both be present");
    } else {
      signature.present = true;
      try {
        const publisher = JSON.parse(decoder.decode(publisherRaw));
        if (publisher.algorithm !== "ed25519") throw new Error("signature algorithm must be ed25519");
        if (typeof publisher.keyId !== "string" || publisher.keyId.length < 1 || publisher.keyId.length > 128) throw new Error("invalid signature keyId");
        signature.keyId = publisher.keyId;
        const publicKey = Uint8Array.from(atob(String(publisher.publicKey || "")), (char) => char.charCodeAt(0));
        if (publicKey.length !== 32) throw new Error("signature public key must be 32 bytes");
        signature.publicKey = publicKey;
        signature.fingerprint = await sha256Hex(publicKey);
        const valid = signatureRaw.length === 64 && await verifyAsync(signatureRaw, manifestRaw, publicKey);
        if (!valid) throw new Error("signature verification failed");
        signature.verified = true;
        check(checks, "signature.verify", "pass", `Ed25519 signature verified (keyId ${publisher.keyId})`);
      } catch (error) {
        check(checks, "signature.verify", "fail", error.message);
      }
    }
  } else {
    check(checks, "signature.verify", "warn", "package is unsigned");
  }

  if (manifest.icon && files.has(manifest.icon)) {
    try {
      const dims = iconDimensions(files.get(manifest.icon));
      check(checks, "icon.dimensions", "pass", `icon ${dims.width}x${dims.height} ${dims.kind}`);
    } catch (error) {
      check(checks, "icon.dimensions", "fail", error.message);
    }
  }

  if (bytes.length > MAX_PACKAGE_BYTES) check(checks, "package.size", "fail", "package exceeds 8 MiB");
  else check(checks, "package.size", "pass", `package size: ${bytes.length} bytes`);

  return {
    ok: checks.every((entry) => entry.status !== "fail"),
    checks,
    manifest,
    files,
    meta,
    signature,
  };
}

export function packageSummary(inspection) {
  if (!inspection?.manifest) return "";
  const manifest = inspection.manifest;
  return `${manifest.id} ${manifest.version} (${manifest.name})`;
}
