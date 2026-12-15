import { newId } from "./ids.js";
import { createRoot, isContainer, NODE_TYPES, safeColor } from "./layout.js";
import {
  COMPARISON_OPERATORS,
  EVENT_PAYLOAD_FIELDS,
  EVENT_TYPES,
  KEY_NAMES,
  NODE_DEFS,
  defaultParamsFor,
  validateChainGraph,
} from "./chain-model.js";
import { KNOWN_PERMISSIONS } from "./w2in.js";
import { sha256Hex } from "./crypto.js";
import { readZip, writeZip } from "./zip.js";
import { assetPath, decoder, encoder, isPlainObject, isSafeRelativePath, sanitizeFilename } from "./util.js";

export const PROJECT_FORMAT = "easyw2in-project";
export const PROJECT_VERSION = 2;
export const PROJECT_EXTENSION = "ew2in";

const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
const VARIABLE_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
const SEMVER_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const PACKAGE_ID_RE = /^[a-z][a-z0-9]*([._-][a-z0-9]+)*$/;
const MIME_RE = /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/;
const DIMENSION_MODES = new Set(["fill", "fixed", "percent", "content"]);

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
  const sourceVersion = raw.formatVersion;
  const project = structuredClone(raw);
  project.format = PROJECT_FORMAT;
  project.formatVersion = PROJECT_VERSION;
  project.id = project.id === undefined || project.id === null ? newId("prj") : project.id;
  project.name = project.name === undefined || project.name === null ? "Untitled Input" : project.name;
  project.createdAt = project.createdAt || new Date().toISOString();
  project.updatedAt = project.updatedAt || project.createdAt;
  project.designer = isPlainObject(project.designer) ? project.designer : {};
  const viewport = isPlainObject(project.designer.viewport) ? project.designer.viewport : {};
  project.designer.viewport = {
    width: viewport.width ?? 400,
    height: viewport.height ?? 460,
    aspect: viewport.aspect ?? "27:31",
  };
  project.designer.root = project.designer.root ?? createRoot();
  project.chains = isPlainObject(project.chains) ? project.chains : {};
  project.chains.nodes = project.chains.nodes ?? [];
  project.chains.connections = project.chains.connections ?? [];
  if (Array.isArray(project.chains.nodes)) {
    if (sourceVersion < 2) {
      // Version 1 key.up / pointer-button-up released every owner of the key.
      // Keep that behavior for existing projects; new nodes default to "self".
      for (const node of project.chains.nodes) {
        if (!isPlainObject(node) || !isPlainObject(node.params)) continue;
        if (node.type === "key.up" && node.params.scope === undefined) node.params.scope = "key";
        if (node.type === "pointer.button" && node.params.down === false && node.params.scope === undefined) node.params.scope = "key";
      }
    }
    for (const node of project.chains.nodes) {
      if (!isPlainObject(node) || typeof node.type !== "string") continue;
      node.params = isPlainObject(node.params) ? node.params : {};
      const defaults = defaultParamsFor(node.type);
      for (const [key, value] of Object.entries(defaults)) {
        if (node.params[key] === undefined) node.params[key] = value;
      }
    }
  }
  project.export = { ...defaultExportSettings(typeof project.name === "string" ? project.name : "My Input"), ...(isPlainObject(project.export) ? project.export : {}) };
  const permissions = isPlainObject(project.export.permissions) ? project.export.permissions : {};
  project.export.permissions = {
    required: permissions.required ?? [],
    optional: permissions.optional ?? [],
  };
  const signing = isPlainObject(project.export.signing) ? project.export.signing : {};
  project.export.signing = {
    keyFingerprint: signing.keyFingerprint ?? null,
    keyId: signing.keyId ?? null,
    sign: signing.sign ?? false,
  };
  project.assets = project.assets ?? {};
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

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function inRange(value, min, max) {
  return finite(value) && value >= min && value <= max;
}

function validValueRef(ref) {
  if (ref === null || ["string", "number", "boolean"].includes(typeof ref)) return true;
  if (!isPlainObject(ref)) return false;
  if (ref.mode === "literal") return ref.value === null || ["string", "number", "boolean"].includes(typeof ref.value);
  if (ref.mode === "event") return typeof ref.path === "string" && EVENT_PAYLOAD_FIELDS.includes(ref.path);
  if (ref.mode === "variable") return typeof ref.name === "string" && VARIABLE_RE.test(ref.name);
  return false;
}

function validateDimension(dim, label, errors) {
  if (dim === undefined) return;
  if (!isPlainObject(dim)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (!DIMENSION_MODES.has(dim.mode)) errors.push(`${label} has an invalid mode`);
  if (!finite(dim.value) || dim.value < 0 || dim.value > 100000) errors.push(`${label} has an invalid value`);
  if (dim.mode === "percent" && finite(dim.value) && dim.value > 100) errors.push(`${label} percent must be 0..100`);
}

function validateNodeStyle(node, errors) {
  const style = node.style;
  if (style === undefined) return;
  if (!isPlainObject(style)) {
    errors.push(`${node.id}: style must be an object`);
    return;
  }
  validateDimension(style.width, `${node.id}: width`, errors);
  validateDimension(style.height, `${node.id}: height`, errors);
  for (const key of ["padding", "gap", "radius", "fontSize"]) {
    if (style[key] !== undefined && !inRange(style[key], 0, 100000)) errors.push(`${node.id}: invalid ${key}`);
  }
  for (const key of ["background", "color"]) {
    if (style[key] !== undefined && safeColor(style[key], null) === null) errors.push(`${node.id}: invalid ${key}`);
  }
  if (style.align !== undefined && !["stretch", "flex-start", "center", "flex-end", "start", "end"].includes(style.align)) {
    errors.push(`${node.id}: invalid align`);
  }
  if (style.justify !== undefined && !["flex-start", "center", "flex-end", "space-between", "space-around"].includes(style.justify)) {
    errors.push(`${node.id}: invalid justify`);
  }
  if (style.columns !== undefined && !inRange(style.columns, 1, 12)) errors.push(`${node.id}: invalid columns`);
}

function validateNodeProps(node, project, errors) {
  const props = isPlainObject(node.props) ? node.props : {};
  if (node.props !== undefined && !isPlainObject(node.props)) errors.push(`${node.id}: props must be an object`);
  switch (node.type) {
    case "button":
      if (props.label !== undefined && (typeof props.label !== "string" || props.label.length > 200)) errors.push(`${node.id}: invalid button label`);
      break;
    case "label":
      if (props.text !== undefined && (typeof props.text !== "string" || props.text.length > 2000)) errors.push(`${node.id}: invalid label text`);
      if (props.align !== undefined && !["left", "center", "right"].includes(props.align)) errors.push(`${node.id}: invalid label align`);
      break;
    case "slider": {
      const min = props.min ?? 0;
      const max = props.max ?? 100;
      if (!finite(min) || !finite(max) || max <= min) errors.push(`${node.id}: slider max must be greater than min`);
      if (!finite(props.step ?? 1) || (props.step ?? 1) <= 0) errors.push(`${node.id}: slider step must be positive`);
      if (!finite(props.value ?? 50) || (props.value ?? 50) < min || (props.value ?? 50) > max) errors.push(`${node.id}: slider value is out of range`);
      break;
    }
    case "switch":
      if (props.label !== undefined && (typeof props.label !== "string" || props.label.length > 200)) errors.push(`${node.id}: invalid switch label`);
      if (props.checked !== undefined && typeof props.checked !== "boolean") errors.push(`${node.id}: switch checked must be boolean`);
      break;
    case "text-input":
      if (props.placeholder !== undefined && (typeof props.placeholder !== "string" || props.placeholder.length > 200)) errors.push(`${node.id}: invalid placeholder`);
      if (props.maxLength !== undefined && !inRange(props.maxLength, 1, 512)) errors.push(`${node.id}: invalid maxLength`);
      break;
    case "progress":
      if (!finite(props.max ?? 100) || (props.max ?? 100) <= 0) errors.push(`${node.id}: progress max must be positive`);
      if (!finite(props.value ?? 0) || (props.value ?? 0) < 0 || (props.value ?? 0) > (props.max ?? 100)) errors.push(`${node.id}: progress value is out of range`);
      break;
    case "image":
      if (props.assetId !== undefined && props.assetId !== null) {
        if (typeof props.assetId !== "string" || !project.assets?.[props.assetId]) errors.push(`${node.id}: image asset does not exist`);
      }
      if (props.fit !== undefined && !["contain", "cover", "fill"].includes(props.fit)) errors.push(`${node.id}: invalid image fit`);
      if (props.alt !== undefined && (typeof props.alt !== "string" || props.alt.length > 200)) errors.push(`${node.id}: invalid image alt`);
      break;
    case "touchpad":
      if (props.hint !== undefined && (typeof props.hint !== "string" || props.hint.length > 200)) errors.push(`${node.id}: invalid touchpad hint`);
      break;
    default:
      break;
  }
}

function validateDesigner(root, project, strict, errors, warnings) {
  if (!root || !isContainer(root.type)) {
    errors.push("designer root must be a container");
    return;
  }
  const ids = new Set();
  let count = 0;
  const walk = (node, depth) => {
    count += 1;
    if (!isPlainObject(node)) {
      errors.push("designer node must be an object");
      return;
    }
    if (typeof node.id !== "string" || !ID_RE.test(node.id)) {
      errors.push(`invalid designer node id: ${String(node.id)}`);
      return;
    }
    if (ids.has(node.id)) errors.push(`duplicate designer node id: ${node.id}`);
    ids.add(node.id);
    if (!NODE_TYPES.includes(node.type)) {
      if (strict) errors.push(`unknown designer node type: ${node.type}`);
      else warnings.push(`unknown designer node type: ${node.type}`);
      return;
    }
    if (depth > 32) {
      errors.push("designer nesting is too deep");
      return;
    }
    validateNodeStyle(node, errors);
    validateNodeProps(node, project, errors);
    if (node.layout !== undefined) {
      if (!isPlainObject(node.layout) || !finite(node.layout.x) || !finite(node.layout.y)) errors.push(`${node.id}: invalid layout coordinates`);
    }
    if (isContainer(node.type)) {
      if (!Array.isArray(node.children)) errors.push(`${node.id}: container children must be an array`);
      else node.children.forEach((child) => walk(child, depth + 1));
    } else if (Array.isArray(node.children) && node.children.length > 0) {
      errors.push(`${node.id}: a component cannot have children`);
    }
  };
  walk(root, 0);
  if (count > 1000) errors.push("too many designer nodes");
}

function validateChainParams(node, errors) {
  const params = isPlainObject(node.params) ? node.params : {};
  if (!isPlainObject(node.params)) errors.push(`${node.id}: params must be an object`);
  if (!finite(node.x) || !finite(node.y)) errors.push(`${node.id}: invalid canvas coordinates`);
  const valueKeys = [];
  switch (node.type) {
    case "event":
      if (!EVENT_TYPES[params.event]) errors.push(`${node.id}: unknown event ${params.event}`);
      if (params.sourceId !== undefined && typeof params.sourceId !== "string") errors.push(`${node.id}: invalid event source`);
      if (params.direction !== undefined && !["", "up", "down", "left", "right"].includes(params.direction)) errors.push(`${node.id}: invalid event direction`);
      if (params.event === "timer" && !inRange(params.interval, 50, 3600000)) errors.push(`${node.id}: timer interval must be 50..3600000`);
      break;
    case "key.down":
    case "key.up":
    case "key.tap":
      if (typeof params.code !== "string" && !Number.isInteger(params.code)) errors.push(`${node.id}: invalid key code`);
      else if (typeof params.code === "string" && !KEY_NAMES.includes(params.code)) errors.push(`${node.id}: unknown key ${params.code}`);
      else if (typeof params.code === "number" && !inRange(params.code, 0, 127)) errors.push(`${node.id}: key code must be 0..127`);
      if (node.type === "key.down" && !["session", "source", "run"].includes(params.hold)) errors.push(`${node.id}: invalid hold mode`);
      if (node.type === "key.up" && !["self", "key"].includes(params.scope)) errors.push(`${node.id}: invalid release scope`);
      break;
    case "text.send":
      valueKeys.push("text");
      break;
    case "pointer.move":
      valueKeys.push("dx", "dy");
      break;
    case "pointer.button":
      if (!["left", "right"].includes(params.button)) errors.push(`${node.id}: invalid pointer button`);
      if (typeof params.down !== "boolean") errors.push(`${node.id}: pointer down must be boolean`);
      if (params.down && !["session", "source", "run"].includes(params.hold)) errors.push(`${node.id}: invalid hold mode`);
      if (!params.down && !["self", "key"].includes(params.scope)) errors.push(`${node.id}: invalid release scope`);
      break;
    case "pointer.click":
      if (!["left", "right"].includes(params.button)) errors.push(`${node.id}: invalid pointer button`);
      break;
    case "wheel":
      valueKeys.push("dx", "dy");
      break;
    case "wait":
      valueKeys.push("ms");
      break;
    case "setVar":
      if (typeof params.name !== "string" || !VARIABLE_RE.test(params.name)) errors.push(`${node.id}: invalid variable name`);
      valueKeys.push("value");
      break;
    case "if":
      if (!COMPARISON_OPERATORS.includes(params.op)) errors.push(`${node.id}: invalid comparison operator`);
      valueKeys.push("left", "right");
      break;
    case "repeat":
      valueKeys.push("count");
      break;
    case "log":
      if (typeof params.message !== "string" || params.message.length > 1000) errors.push(`${node.id}: invalid log message`);
      break;
    case "group.start":
      if (typeof params.name !== "string" || !params.name.trim() || params.name.length > 64) errors.push(`${node.id}: invalid group name`);
      break;
    case "call":
      if (typeof params.group !== "string" || !params.group.trim() || params.group.length > 64) errors.push(`${node.id}: invalid group name`);
      break;
    default:
      break;
  }
  for (const key of valueKeys) {
    if (!validValueRef(params[key])) errors.push(`${node.id}: invalid value for ${key}`);
  }
}

export function validateProject(project, { strict = false } = {}) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(project)) return { errors: ["project is not an object"], warnings };
  if (project.format !== PROJECT_FORMAT) errors.push("invalid project format");
  if (project.formatVersion !== PROJECT_VERSION) errors.push("unsupported project format version");
  if (typeof project.id !== "string" || !ID_RE.test(project.id)) errors.push("invalid project id");
  if (typeof project.name !== "string" || !project.name.trim() || project.name.length > 120) errors.push("invalid project name");
  if (typeof project.createdAt !== "string" || Number.isNaN(Date.parse(project.createdAt))) errors.push("invalid createdAt");
  if (typeof project.updatedAt !== "string" || Number.isNaN(Date.parse(project.updatedAt))) errors.push("invalid updatedAt");

  const viewport = project.designer?.viewport;
  if (!isPlainObject(viewport)) errors.push("designer viewport is missing");
  else {
    if (!inRange(viewport.width, 120, 4000)) errors.push("viewport width must be 120..4000");
    if (!inRange(viewport.height, 120, 4000)) errors.push("viewport height must be 120..4000");
    if (typeof viewport.aspect !== "string" || !/^[0-9]+(\.[0-9]+)?:[0-9]+(\.[0-9]+)?$/.test(viewport.aspect)) errors.push("invalid viewport aspect");
  }
  validateDesigner(project.designer?.root, project, strict, errors, warnings);

  if (!isPlainObject(project.chains)) errors.push("chains is missing");
  if (!Array.isArray(project.chains?.nodes)) errors.push("chain nodes must be an array");
  if (!Array.isArray(project.chains?.connections)) errors.push("chain connections must be an array");
  if (Array.isArray(project.chains?.nodes) && Array.isArray(project.chains?.connections)) {
    const chainResult = validateChainGraph(project.chains, project.designer?.root);
    errors.push(...chainResult.errors);
    warnings.push(...chainResult.warnings);
    for (const node of project.chains.nodes) {
      if (isPlainObject(node) && NODE_DEFS[node.type]) validateChainParams(node, errors);
    }
    if (project.chains.nodes.length > 500) errors.push("too many chain nodes");
    if (project.chains.connections.length > 500) errors.push("too many chain connections");
  }

  const pkg = isPlainObject(project.export) ? project.export : {};
  if (!isPlainObject(project.export)) errors.push("export settings are missing");
  if (typeof pkg.inputName !== "string" || pkg.inputName.length < 1 || pkg.inputName.length > 64) errors.push("input name must be 1..64 characters");
  if (typeof pkg.packageId !== "string" || pkg.packageId.length < 3 || pkg.packageId.length > 64 || !PACKAGE_ID_RE.test(pkg.packageId)) errors.push("invalid package id");
  if (typeof pkg.version !== "string" || !SEMVER_RE.test(pkg.version)) errors.push("invalid package version");
  if (pkg.description !== undefined && (typeof pkg.description !== "string" || Array.from(pkg.description).length > 280)) errors.push("description is too long");
  for (const [key, max] of [["developerName", 64], ["developerContact", 160], ["developerUrl", 200], ["publisherName", 64]]) {
    if (pkg[key] !== undefined && (typeof pkg[key] !== "string" || pkg[key].length > max)) errors.push(`invalid ${key}`);
  }
  if (pkg.publisherId && (typeof pkg.publisherId !== "string" || !PACKAGE_ID_RE.test(pkg.publisherId) || pkg.publisherId.length > 64)) errors.push("invalid publisher id");

  for (const kind of ["required", "optional"]) {
    const list = pkg.permissions?.[kind];
    if (!Array.isArray(list)) {
      errors.push(`permissions.${kind} must be an array`);
      continue;
    }
    for (const entry of list) {
      const id = typeof entry === "string" ? entry : entry?.id;
      const reason = typeof entry === "string" ? "" : entry?.reason ?? "";
      if (!KNOWN_PERMISSIONS.includes(id)) errors.push(`unknown permission: ${id}`);
      if (typeof reason !== "string" || Array.from(reason).length > 280) errors.push(`invalid permission reason: ${id}`);
    }
  }
  const permissionIds = [...(pkg.permissions?.required || []), ...(pkg.permissions?.optional || [])].map((entry) => (typeof entry === "string" ? entry : entry?.id));
  if (permissionIds.length > 16) errors.push("too many permissions");
  if (new Set(permissionIds).size !== permissionIds.length) errors.push("duplicate permission");

  if (pkg.iconAssetId !== null && pkg.iconAssetId !== undefined) {
    if (typeof pkg.iconAssetId !== "string" || !project.assets?.[pkg.iconAssetId]) errors.push("icon asset does not exist");
  }
  const fingerprint = pkg.signing?.keyFingerprint;
  if (fingerprint !== null && fingerprint !== undefined && (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(fingerprint))) errors.push("invalid signing key fingerprint");
  if (pkg.signing?.keyId !== null && pkg.signing?.keyId !== undefined && (typeof pkg.signing.keyId !== "string" || pkg.signing.keyId.length > 128)) errors.push("invalid signing key id");
  if (typeof pkg.signing?.sign !== "boolean") errors.push("signing flag must be boolean");

  const assetPaths = new Set();
  if (!isPlainObject(project.assets)) {
    errors.push("assets must be an object");
  } else {
    for (const [id, asset] of Object.entries(project.assets)) {
      if (!isPlainObject(asset)) {
        errors.push(`asset metadata must be an object: ${id}`);
        continue;
      }
      if (!ID_RE.test(id) || asset.id !== id) errors.push(`asset metadata id mismatch: ${id}`);
      if (typeof asset.name !== "string" || !asset.name || asset.name.length > 120 || sanitizeFilename(asset.name, "") !== asset.name) errors.push(`invalid asset name: ${id}`);
      if (typeof asset.mime !== "string" || !MIME_RE.test(asset.mime)) errors.push(`invalid asset MIME type: ${id}`);
      if (!Number.isInteger(asset.size) || asset.size < 0 || asset.size > 16 * 1024 * 1024) errors.push(`invalid asset size: ${id}`);
      if (asset.sha256 !== undefined && asset.sha256 !== null && (typeof asset.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(asset.sha256))) errors.push(`invalid asset hash: ${id}`);
      const path = asset.path || assetPath(asset);
      if (!isSafeRelativePath(path)) errors.push(`unsafe asset path: ${path}`);
      if (path !== assetPath(asset)) errors.push(`asset path is not canonical: ${path}`);
      if (assetPaths.has(path)) errors.push(`duplicate asset path: ${path}`);
      assetPaths.add(path);
    }
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

/**
 * Give an imported project fresh project/asset IDs. Asset references in the
 * Designer tree and in the Export settings are remapped too.
 */
export function remapProjectIds(project, assets = new Map(), { replaceProjectId = true } = {}) {
  const copy = structuredClone(project);
  if (replaceProjectId) copy.id = newId("prj");
  const idMap = new Map();
  const nextAssets = new Map();
  const nextMeta = {};
  for (const [oldId, meta] of Object.entries(copy.assets || {})) {
    const asset = assets.get(oldId);
    if (!asset?.data) throw new Error(`asset is missing from the project: ${oldId}`);
    const id = newId("asset");
    idMap.set(oldId, id);
    const next = { ...meta, id };
    next.path = assetPath(next);
    nextMeta[id] = next;
    nextAssets.set(id, { meta: next, data: asset.data });
  }
  copy.assets = nextMeta;
  if (copy.export?.iconAssetId) copy.export.iconAssetId = idMap.get(copy.export.iconAssetId) || null;
  const walk = (node) => {
    if (!node) return;
    if (node.props?.assetId && idMap.has(node.props.assetId)) node.props.assetId = idMap.get(node.props.assetId);
    (node.children || []).forEach(walk);
  };
  walk(copy.designer?.root);
  return { project: copy, assets: nextAssets };
}

export function projectJson(project) {
  return encoder.encode(`${JSON.stringify(project, null, 2)}\n`);
}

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
    maxArchiveBytes: 64 * 1024 * 1024,
  });
  const files = new Map(entries.map((entry) => [entry.name, entry.data]));
  const projectEntry = files.get("project.json");
  if (!projectEntry) throw new Error("project.json not found in this ZIP");
  if (projectEntry.length > 4 * 1024 * 1024) throw new Error("project.json is too large");
  let raw;
  try {
    raw = JSON.parse(decoder.decode(projectEntry));
  } catch (error) {
    throw new Error(`project.json is not valid UTF-8 JSON: ${error.message}`);
  }
  const project = normalizeProject(raw);
  const warnings = [];
  const assets = new Map();
  const validation = validateProject(project, { strict: true });
  if (validation.errors.length) throw new Error(`invalid project: ${validation.errors.join("; ")}`);
  if (!isPlainObject(project.assets)) throw new Error("assets must be an object");
  for (const [id, meta] of Object.entries(project.assets)) {
    const path = meta?.path || assetPath(meta || {});
    const data = files.get(path);
    if (!isSafeRelativePath(path)) throw new Error(`unsafe asset path: ${path}`);
    if (!data) throw new Error(`asset is missing from the project ZIP: ${path}`);
    if (meta.size != null && data.length !== meta.size) throw new Error(`asset size mismatch: ${path}`);
    if (meta.sha256 && (await sha256Hex(data)) !== meta.sha256) throw new Error(`asset hash mismatch: ${path}`);
    assets.set(id, { meta, data });
  }
  for (const name of files.keys()) {
    if (name !== "project.json" && name !== "README.txt" && !Object.values(project.assets).some((asset) => (asset.path || assetPath(asset)) === name)) {
      warnings.push(`unknown file kept out of the project: ${name}`);
    }
  }
  return { project, assets, warnings: [...warnings, ...validation.warnings] };
}
