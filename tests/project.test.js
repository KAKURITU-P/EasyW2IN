import {
  createDefaultProject,
  exportProjectFile,
  importProjectFile,
  normalizeProject,
  remapProjectIds,
  validateProject,
} from "../src/core/project.js";
import { assetPath, encoder } from "../src/core/util.js";
import { sha256Hex } from "../src/core/crypto.js";
import { writeZip } from "../src/core/zip.js";
import { createNode } from "../src/core/layout.js";
import { insertChild } from "../src/core/tree.js";
import { createChainNode } from "../src/core/chain-model.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}
function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}

Deno.test("project file roundtrip keeps assets", async () => {
  const project = createDefaultProject("Roundtrip");
  const data = encoder.encode("fake png bytes");
  const meta = { id: "asset_1", name: "icon.png", mime: "image/png", size: data.length, sha256: await sha256Hex(data) };
  meta.path = assetPath(meta);
  project.assets[meta.id] = meta;
  project.export.iconAssetId = meta.id;
  const assets = new Map([[meta.id, { meta, data }]]);

  const bytes = exportProjectFile(project, assets);
  const imported = await importProjectFile(bytes);
  equal(imported.project.name, "Roundtrip", "name");
  equal(imported.project.assets.asset_1.name, "icon.png", "asset metadata");
  equal(Array.from(imported.assets.get("asset_1").data).join(","), Array.from(data).join(","), "asset bytes");
});

Deno.test("project export fails closed on a missing asset", () => {
  const project = createDefaultProject("Missing asset");
  project.assets.asset_1 = { id: "asset_1", name: "icon.png", mime: "image/png", size: 3, path: "assets/asset_1-icon.png" };
  let failed = false;
  try { exportProjectFile(project, new Map()); } catch { failed = true; }
  equal(failed, true, "missing asset must fail");
});

Deno.test("project import fails closed on a missing asset", async () => {
  const project = createDefaultProject("Missing asset");
  project.assets.asset_1 = { id: "asset_1", name: "icon.png", mime: "image/png", size: 3, path: "assets/asset_1-icon.png" };
  const bytes = writeZip([{ name: "project.json", data: encoder.encode(JSON.stringify(project)) }]);
  let failed = false;
  try { await importProjectFile(bytes); } catch { failed = true; }
  equal(failed, true, "missing asset must fail");
});

Deno.test("project validation reports broken chain connections", () => {
  const project = createDefaultProject("Broken chain");
  project.chains.nodes = [{ id: "c1", type: "event", x: 0, y: 0, params: { event: "tap" } }];
  project.chains.connections = [{ id: "e1", from: { node: "c1", port: "out" }, to: { node: "missing", port: "in" } }];
  const result = validateProject(project);
  assert(result.errors.length > 0, "expected errors");
});

Deno.test("remapping an imported project gives fresh project and asset IDs", async () => {
  const project = createDefaultProject("Remap");
  const data = encoder.encode("image bytes");
  const meta = { id: "asset_old", name: "pic.png", mime: "image/png", size: data.length, sha256: await sha256Hex(data) };
  meta.path = assetPath(meta);
  project.assets[meta.id] = meta;
  project.export.iconAssetId = meta.id;
  const image = createNode("image", "Picture");
  image.props.assetId = meta.id;
  insertChild(project.designer.root, image);
  const assets = new Map([[meta.id, { meta, data }]]);

  const remapped = remapProjectIds(project, assets);
  assert(remapped.project.id !== project.id, "project id changed");
  const newAssetId = Object.keys(remapped.project.assets)[0];
  assert(newAssetId !== meta.id, "asset id changed");
  equal(remapped.project.export.iconAssetId, newAssetId, "icon reference remapped");
  equal(remapped.project.designer.root.children[0].props.assetId, newAssetId, "image reference remapped");
  equal(remapped.project.assets[newAssetId].path, assetPath(remapped.project.assets[newAssetId]), "canonical path");
});

Deno.test("strict validation rejects bad types, node params and asset references", async () => {
  const base = createDefaultProject("Strict");
  equal(validateProject(base, { strict: true }).errors.length, 0, "default project is valid");

  const badViewport = createDefaultProject("Viewport");
  badViewport.designer.viewport.width = "wide";
  assert(validateProject(badViewport, { strict: true }).errors.some((message) => message.includes("viewport width")), "viewport width");

  const unknown = createDefaultProject("Unknown");
  unknown.designer.root.children.push({ id: "n_unknown", type: "hologram", name: "H", props: {}, style: {} });
  assert(validateProject(unknown, { strict: true }).errors.some((message) => message.includes("unknown designer node type")), "strict unknown type");
  assert(validateProject(unknown).warnings.some((message) => message.includes("unknown designer node type")), "lenient warning");

  const badChain = createDefaultProject("Chain");
  const node = createChainNode("key.down", 0, 0);
  node.params.code = "NOT_A_KEY";
  node.params.hold = "forever";
  badChain.chains.nodes = [node];
  const chainErrors = validateProject(badChain, { strict: true }).errors.join("; ");
  assert(chainErrors.includes("unknown key"), "key code");
  assert(chainErrors.includes("hold mode"), "hold mode");

  const badImage = createDefaultProject("Image");
  const image = createNode("image", "Image");
  image.props.assetId = "asset_missing";
  insertChild(badImage.designer.root, image);
  assert(validateProject(badImage, { strict: true }).errors.some((message) => message.includes("image asset does not exist")), "asset reference");

  const badPermission = createDefaultProject("Permission");
  badPermission.export.permissions.required = [{ id: "not.a.permission", reason: "" }];
  assert(validateProject(badPermission, { strict: true }).errors.some((message) => message.includes("unknown permission")), "permission");

  const invalidZip = writeZip([{ name: "project.json", data: encoder.encode(JSON.stringify(badViewport)) }]);
  let message = "";
  try { await importProjectFile(invalidZip); } catch (error) { message = error.message; }
  assert(message.includes("viewport width"), "import rejects invalid viewport");
});

Deno.test("format 1 projects keep the old all-owner release; new nodes default to self", () => {
  const legacy = createDefaultProject("Legacy");
  legacy.formatVersion = 1;
  const up = createChainNode("key.up", 0, 0);
  delete up.params.scope;
  const bup = createChainNode("pointer.button", 0, 0);
  bup.params.down = false;
  delete bup.params.scope;
  legacy.chains.nodes = [up, bup];
  const migrated = normalizeProject(legacy);
  equal(migrated.chains.nodes[0].params.scope, "key", "legacy key.up keeps all-owner release");
  equal(migrated.chains.nodes[1].params.scope, "key", "legacy button up keeps all-owner release");
  equal(migrated.formatVersion, 2, "project is upgraded");

  const current = createDefaultProject("Current");
  const fresh = createChainNode("key.up", 0, 0);
  delete fresh.params.scope;
  current.chains.nodes = [fresh];
  equal(normalizeProject(current).chains.nodes[0].params.scope, "self", "new key.up defaults to self");
});
