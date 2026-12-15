import { newId } from "./ids.js";
import { createRoot, NODE_TYPES } from "./layout.js";
import { validateChainGraph } from "./chain-model.js";
import { sha256Hex } from "./crypto.js";
import { readZip, writeZip } from "./zip.js";
import { assetPath, decoder, encoder, isPlainObject, isSafeRelativePath } from "./util.js";

export const PROJECT_FORMAT = "easyw2in-project";
export const PROJECT_VERSION = 1;
export const PROJECT_EXTENSION = "ew2in";

export function defaultExportSettings(name) {
  return {
    inputName: name || "My Input",
    packageId: "dev.example.myinput",
    version: "0.1.0",
    developerName: "",
    developerContact: "",
    developerUrl: "",
    publisherId: "",
    publisherName: "",
    description: "",
    iconAssetId: null,
    permissions: { required: [], optional: [] },
    signing: { keyFingerprint: null, keyId: null, sign: false },
  };
}

export function createDefaultProject(name = "My Input") {
  const now = new Date().toISOString();
  return {
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_VERSION,
    id: newId("prj"),
    name,
    createdAt: now,
    updatedAt: now,
    designer: {
      viewport: { width: 400, height: 460, aspect: "27:31" },
      root: createRoot(),
    },
    chains: { nodes: [], connections: [] },
    export: defaultExportSettings(name),
    assets: {},
  };
}

export function touchProject(project) {
  project.updatedAt = new Date().toISOString();
  return project;
}

export function normalizeProject(raw) {
  if (!isPlainObject(raw)) throw new Error("project.json must be an object");
  if (raw.format !== PROJECT_FORMAT) throw new Error(`unsupported project format: ${raw.format}`);
  if (!Number.isInteger(raw.formatVersion) || raw.formatVersion < 1) throw new Error("invalid formatVersion");
  if (raw.formatVersion > PROJECT_VERSION) {
    throw new Error(`This project was written by a newer EasyW2IN (format ${raw.formatVersion}).`);
  }
  const project = structuredClone(raw);
  project.format = PROJECT_FORMAT;
  project.formatVersion = PROJECT_VERSION;
  project.id = project.id || newId("prj");
  project.name = typeof project.name === "string" && project.name.trim() ? project.name : "Untitled Input";
  project.createdAt = project.createdAt || new Date().toISOString();
  project.updatedAt = project.updatedAt || project.createdAt;
  project.designer = project.designer || {};
  project.designer.viewport = {
    width: Number(project.designer.viewport?.width) || 400,
    height: Number(project.designer.viewport?.height) || 460,
    aspect: project.designer.viewport?.aspect || "27:31",
  };
  project.designer.root = project.designer.root || createRoot();
  project.chains = project.chains || { nodes: [], connections: [] };
  project.chains.nodes = Array.isArray(project.chains.nodes) ? project.chains.nodes : [];
  project.chains.connections = Array.isArray(project.chains.connections) ? project.chains.connections : [];
  project.export = { ...defaultExportSettings(project.name), ...(project.export || {}) };
  project.export.permissions = {
    required: Array.isArray(project.export.permissions?.required) ? project.export.permissions.required : [],
    optional: Array.isArray(project.export.permissions?.optional) ? project.export.permissions.optional : [],
  };
  project.export.signing = {
    keyFingerprint: project.export.signing?.keyFingerprint || null,
    keyId: project.export.signing?.keyId || null,
    sign: !!project.export.signing?.sign,
  };
  project.assets = isPlainObject(project.assets) ? project.assets : {};
  return project;
}

export function duplicateProject(project, name) {
  const copy = structuredClone(project);
  copy.id = newId("prj");
  copy.name = name || `${project.name} copy`;
  copy.createdAt = new Date().toISOString();
  copy.updatedAt = copy.createdAt;
  copy.export.inputName = copy.name;
  return copy;
}

export function validateProject(project) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(project)) return { errors: ["project is not an object"], warnings };
  if (project.format !== PROJECT_FORMAT) errors.push("invalid project format");
  if (project.formatVersion !== PROJECT_VERSION) errors.push("unsupported project format version");
  if (typeof project.name !== "string" || !project.name.trim() || project.name.length > 120) errors.push("invalid project name");
  const root = project.designer?.root;
  if (!root || !["vertical", "horizontal", "grid", "free"].includes(root.type)) {
    errors.push("designer root must be a container");
  } else {
    const ids = new Set();
    const walk = (node, depth) => {
      if (!node || typeof node.id !== "string") {
        errors.push("designer node without id");
        return;
      }
      if (ids.has(node.id)) errors.push(`duplicate designer node id: ${node.id}`);
      ids.add(node.id);
      if (!NODE_TYPES.includes(node.type)) warnings.push(`unknown designer node type: ${node.type}`);
      if (depth > 32) {
        errors.push("designer nesting is too deep");
        return;
      }
      if (Array.isArray(node.children)) node.children.forEach((child) => walk(child, depth + 1));
    };
    walk(root, 0);
    if (ids.size > 1000) errors.push("too many designer nodes");
  }
  const chainResult = validateChainGraph(project.chains, root);
  errors.push(...chainResult.errors);
  warnings.push(...chainResult.warnings);
  if ((project.chains?.nodes || []).length > 500) errors.push("too many chain nodes");
  if ((project.chains?.connections || []).length > 500) errors.push("too many chain connections");
  const pkg = project.export || {};
  if (!pkg.packageId || !/^[a-z][a-z0-9]*([._-][a-z0-9]+)*$/.test(pkg.packageId)) errors.push("invalid package id");
  if (!pkg.version || !/^\d+\.\d+\.\d+([+-][0-9A-Za-z.-]+)?$/.test(pkg.version)) errors.push("invalid package version");
  if (!pkg.inputName || pkg.inputName.length > 64) errors.push("input name must be 1..64 characters");
  if (pkg.description && Array.from(pkg.description).length > 280) errors.push("description is too long");
  const assetPaths = new Set();
  for (const [id, asset] of Object.entries(project.assets || {})) {
    if (!asset || asset.id !== id) errors.push(`asset metadata id mismatch: ${id}`);
    const path = asset.path || assetPath(asset);
    if (!isSafeRelativePath(path)) errors.push(`unsafe asset path: ${path}`);
    if (assetPaths.has(path)) errors.push(`duplicate asset path: ${path}`);
    assetPaths.add(path);
  }
  return { errors, warnings };
}

export function projectJson(project) {
  return encoder.encode(`${JSON.stringify(project, null, 2)}\n`);
}

/**
 * @param {object} project
 * @param {Map<string,{meta:object,data:Uint8Array}>} assets
 */
export function exportProjectFile(project, assets = new Map()) {
  const entries = [{ name: "project.json", data: projectJson(project) }];
  const readme = encoder.encode(
    `EasyW2IN project\n\nformat: ${PROJECT_FORMAT}\nformatVersion: ${PROJECT_VERSION}\nproject: ${project.name}\n\n` +
      `This ZIP contains project.json and the project's assets. It is not a .w2in package.\n`,
  );
  entries.push({ name: "README.txt", data: readme });
  for (const [id, meta] of Object.entries(project.assets || {})) {
    const asset = assets.get(id);
    if (!asset?.data) throw new Error(`asset is missing from the project: ${id}`);
    const path = meta.path || assetPath(meta);
    if (!isSafeRelativePath(path)) throw new Error(`unsafe asset path: ${path}`);
    entries.push({ name: path, data: asset.data });
  }
  return writeZip(entries);
}

/**
 * @param {Uint8Array} bytes
 * @returns {Promise<{project:object, assets:Map<string,{meta:object,data:Uint8Array}>, warnings:string[]}>}
 */
export async function importProjectFile(bytes) {
  const entries = await readZip(bytes, {
    maxEntries: 1024,
    maxEntryBytes: 16 * 1024 * 1024,
    maxTotalBytes: 64 * 1024 * 1024,
    maxPathLength: 180,
  });
  for (const entry of entries) {
    if (!isSafeRelativePath(entry.name)) throw new Error(`unsafe path in project ZIP: ${entry.name}`);
  }
  const files = new Map(entries.map((entry) => [entry.name, entry.data]));
  const projectEntry = files.get("project.json");
  if (!projectEntry) throw new Error("project.json not found in this ZIP");
  let raw;
  try {
    raw = JSON.parse(decoder.decode(projectEntry));
  } catch (error) {
    throw new Error(`project.json is not valid UTF-8 JSON: ${error.message}`);
  }
  const project = normalizeProject(raw);
  const warnings = [];
  const assets = new Map();
  for (const [id, meta] of Object.entries(project.assets)) {
    const path = meta.path || assetPath(meta);
    const data = files.get(path);
    if (!isSafeRelativePath(path)) throw new Error(`unsafe asset path: ${path}`);
    if (!data) {
      throw new Error(`asset is missing from the project ZIP: ${path}`);
    }
    if (meta.size != null && data.length !== meta.size) throw new Error(`asset size mismatch: ${path}`);
    if (meta.sha256 && (await sha256Hex(data)) !== meta.sha256) throw new Error(`asset hash mismatch: ${path}`);
    assets.set(id, { meta, data });
  }
  for (const name of files.keys()) {
    if (name !== "project.json" && name !== "README.txt" && !Object.values(project.assets).some((asset) => (asset.path || assetPath(asset)) === name)) {
      warnings.push(`unknown file kept out of the project: ${name}`);
    }
  }
  const validation = validateProject(project);
  if (validation.errors.length) throw new Error(`invalid project: ${validation.errors.join("; ")}`);
  return { project, assets, warnings: [...warnings, ...validation.warnings] };
}

export function projectSizeSummary(project, assets = new Map()) {
  let assetBytes = 0;
  for (const asset of assets.values()) assetBytes += asset.data?.length || 0;
  const projectBytes = encoder.encode(JSON.stringify(project)).length;
  return { projectBytes, assetCount: assets.size, assetBytes };
}
