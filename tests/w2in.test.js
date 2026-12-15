import { buildManifest, buildPackage, inspectPackage } from "../src/core/w2in.js";
import { createDefaultProject } from "../src/core/project.js";
import { readZip, writeZip } from "../src/core/zip.js";
import { encoder } from "../src/core/util.js";
import { getPublicKeyAsync, signAsync } from "../src/lib/ed25519.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}
function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}

function sampleProject() {
  const project = createDefaultProject("Package test");
  project.export.packageId = "dev.example.testinput";
  project.export.inputName = "Test Input";
  project.export.version = "0.1.0";
  project.export.developerName = "Test Developer";
  project.export.permissions = {
    required: [{ id: "input.keyboard", reason: "Send keys." }],
    optional: [],
  };
  return project;
}

function sampleFiles() {
  return new Map([
    ["content/index.html", encoder.encode("<!doctype html><html><body><script src=\"/__w2in/sdk.js\"></script></body></html>")],
    ["content/app.js", encoder.encode("console.log('hello');")],
  ]);
}

Deno.test("W2IN package builds and validates unsigned", async () => {
  const project = sampleProject();
  const files = sampleFiles();
  const manifest = buildManifest(project, files);
  const built = await buildPackage({ files, manifest });
  const inspection = await inspectPackage(built.bytes);
  assert(inspection.ok, inspection.checks.filter((check) => check.status === "fail").map((check) => check.message).join("; "));
  equal(inspection.signature.present, false, "unsigned");
  equal(inspection.manifest.id, "dev.example.testinput", "id");
  equal(inspection.manifest.integrity.algorithm, "sha256", "integrity");
});

Deno.test("W2IN package signs the manifest bytes", async () => {
  const seed = new Uint8Array(32).fill(7);
  const publicKey = await getPublicKeyAsync(seed);
  const signer = async (manifestBytes) => ({
    signature: await signAsync(manifestBytes, seed),
    publicKey,
    keyId: "test-key",
  });
  const project = sampleProject();
  const files = sampleFiles();
  const manifest = buildManifest(project, files);
  const built = await buildPackage({ files, manifest, signer });
  const inspection = await inspectPackage(built.bytes);
  assert(inspection.ok, inspection.checks.filter((check) => check.status === "fail").map((check) => check.message).join("; "));
  equal(inspection.signature.verified, true, "signature verified");
  equal(inspection.signature.keyId, "test-key", "key id");
});

Deno.test("W2IN package rejects a signature by another key", async () => {
  const seed = new Uint8Array(32).fill(9);
  const otherPublic = await getPublicKeyAsync(new Uint8Array(32).fill(10));
  const signer = async (manifestBytes) => ({
    signature: await signAsync(manifestBytes, seed),
    publicKey: otherPublic,
    keyId: "mismatch",
  });
  const files = sampleFiles();
  const manifest = buildManifest(sampleProject(), files);
  let failed = false;
  try { await buildPackage({ files, manifest, signer }); } catch { failed = true; }
  equal(failed, true, "self-check must reject");
});

Deno.test("W2IN integrity detects modified content", async () => {
  const files = sampleFiles();
  const manifest = buildManifest(sampleProject(), files);
  const built = await buildPackage({ files, manifest });
  const entries = await readZip(built.bytes);
  const modified = entries.map((entry) => entry.name === "content/app.js"
    ? { ...entry, data: encoder.encode("console.log('tampered');") }
    : entry);
  const inspection = await inspectPackage(writeZip(modified));
  equal(inspection.ok, false, "tampered package must fail");
  assert(inspection.checks.some((check) => check.id === "integrity.verify" && check.status === "fail"), "integrity check failed");
});

Deno.test("W2IN rejects unsafe ZIP paths", async () => {
  const payload = writeZip([
    { name: "manifest.json", data: encoder.encode("{}") },
    { name: "../escape.html", data: encoder.encode("x") },
  ]);
  const inspection = await inspectPackage(payload);
  equal(inspection.ok, false, "unsafe path rejected");
  assert(
    inspection.checks.some((check) => check.id === "zip.read" && check.status === "fail" && check.message.includes("unsafe ZIP path")),
    "ZIP reader rejects the unsafe path",
  );
});

Deno.test("W2IN rejects an invalid package id", async () => {
  const project = sampleProject();
  project.export.packageId = "Bad ID";
  const files = sampleFiles();
  const manifest = buildManifest(project, files);
  let failed = false;
  try { await buildPackage({ files, manifest }); } catch { failed = true; }
  equal(failed, true, "invalid id must fail");
});

Deno.test("W2IN rejects an entry outside the package", async () => {
  const files = new Map([["content/app.js", encoder.encode("x")]]);
  const manifest = buildManifest(sampleProject(), files);
  let failed = false;
  try { await buildPackage({ files, manifest }); } catch { failed = true; }
  equal(failed, true, "missing entry must fail");
});
