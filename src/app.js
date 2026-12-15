import { getLanguage, initLanguage, setLanguage, t } from "./lib/i18n.js";
import { dbGet, dbGetAll, dbPut, dbTransaction, getSetting, openDatabase, setSetting } from "./core/db.js";
import {
  PROJECT_VERSION,
  createDefaultProject,
  duplicateProject,
  exportProjectFile,
  importProjectFile,
  normalizeProject,
  remapProjectIds,
} from "./core/project.js";
import { ProjectStore } from "./core/store.js";
import { newId } from "./core/ids.js";
import { assetPath, downloadBlob } from "./core/util.js";
import { walk } from "./core/tree.js";
import * as projectsView from "./ui/projects.js";
import * as designerView from "./ui/designer.js";
import * as chainsView from "./ui/chains.js";
import * as previewView from "./ui/preview.js";
import * as exportView from "./ui/export.js";
import { confirmDialog, el } from "./ui/dom.js";

const VIEWS = {
  projects: projectsView,
  designer: designerView,
  chains: chainsView,
  preview: previewView,
  export: exportView,
};
const PROJECT_VIEWS = new Set(["designer", "chains", "preview", "export"]);

const state = {
  project: null,
  assets: new Map(),
  store: null,
  sources: null,
  cleanup: null,
  view: "projects",
  booted: false,
};

const appRoot = document.getElementById("app");
let shell = null;
let main = null;
let navBox = null;
let undoButton = null;
let redoButton = null;
let saveLabel = null;
let projectLabel = null;
let toastBox = null;

function toast(message, kind = "info") {
  if (!toastBox) return;
  const node = el("div", { class: `toast toast-${kind}` }, message);
  toastBox.append(node);
  setTimeout(() => node.remove(), 4500);
}

function parseView() {
  const raw = location.hash.replace(/^#\/?/, "");
  return VIEWS[raw] ? raw : "projects";
}

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem("easyw2in.theme"); } catch { /* ignore */ }
  const prefersLight = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches;
  const theme = saved === "light" || saved === "dark" ? saved : prefersLight ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  return theme;
}

function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("easyw2in.theme", next); } catch { /* ignore */ }
  renderShell();
  renderView();
}

function navigate(view) {
  const target = PROJECT_VIEWS.has(view) && !state.project ? "projects" : view;
  if (parseView() === target) renderView();
  else location.hash = `#/${target}`;
}

function renderHeader() {
  if (!shell) return;
  if (navBox) {
    navBox.replaceChildren();
    for (const id of ["projects", "designer", "chains", "preview", "export"]) {
      navBox.append(
        el("button", {
          type: "button",
          class: `nav-button${state.view === id ? " is-active" : ""}`,
          disabled: PROJECT_VIEWS.has(id) && !state.project,
          onclick: () => navigate(id),
        }, t(`nav.${id}`)),
      );
    }
  }
  if (projectLabel) {
    projectLabel.textContent = state.project ? state.project.name : "";
    projectLabel.hidden = !state.project;
  }
  if (undoButton) {
    undoButton.disabled = !state.store?.canUndo();
    undoButton.title = state.store?.canUndo() ? `${t("common.undo")}: ${state.store.undoLabel()}` : t("common.undo");
  }
  if (redoButton) {
    redoButton.disabled = !state.store?.canRedo();
    redoButton.title = state.store?.canRedo() ? `${t("common.redo")}: ${state.store.redoLabel()}` : t("common.redo");
  }
  if (saveLabel) {
    const value = state.store?.saveState || "saved";
    saveLabel.textContent = value === "pending" ? t("common.saving") : value === "error" ? t("common.saveError") : t("common.saved");
    saveLabel.className = `save-state state-${value}`;
  }
}

function renderShell() {
  shell = el("div", { class: "app-shell" });
  navBox = el("nav", { class: "main-nav" });
  undoButton = el("button", { type: "button", class: "icon-button", title: t("common.undo"), onclick: () => state.store?.undo() }, "↶");
  redoButton = el("button", { type: "button", class: "icon-button", title: t("common.redo"), onclick: () => state.store?.redo() }, "↷");
  saveLabel = el("span", { class: "save-state", text: t("common.saved") });
  projectLabel = el("span", { class: "project-label" });
  toastBox = el("div", { class: "toasts" });
  main = el("main", { class: "app-main" });

  const themeButton = el("button", {
    type: "button",
    class: "icon-button",
    title: t("common.theme"),
    "aria-label": t("common.theme"),
    onclick: toggleTheme,
  }, currentTheme() === "dark" ? "☀" : "☾");

  const languageSelect = el("select", {
    class: "language-select",
    "aria-label": t("common.language"),
    onchange: (event) => {
      setLanguage(event.target.value);
      renderShell();
      renderView();
    },
  },
    el("option", { value: "ja", selected: getLanguage() === "ja" }, "日本語"),
    el("option", { value: "en", selected: getLanguage() === "en" }, "English"),
  );

  shell.append(
    el("header", { class: "app-header" },
      el("div", { class: "brand-block" },
        el("div", { class: "brand", text: t("app.title") }),
      ),
      projectLabel,
      navBox,
      el("div", { class: "header-actions" }, undoButton, redoButton, saveLabel, themeButton, languageSelect),
    ),
    main,
    toastBox,
  );
  appRoot.replaceChildren(shell);
  renderHeader();
}

function renderView() {
  if (!main) return;
  if (state.cleanup) {
    try { state.cleanup(); } catch { /* a view must not break navigation */ }
    state.cleanup = null;
  }
  const view = parseView();
  state.view = view;
  main.replaceChildren();
  main.className = `app-main view-${view}`;
  renderHeader();
  const ctx = {
    app: api,
    store: state.store,
    project: state.project,
    assets: state.assets,
    language: getLanguage(),
    toast,
    navigate,
    runtimeSources: state.sources,
  };
  if (PROJECT_VIEWS.has(view) && !state.project) {
    navigate("projects");
    return;
  }
  state.cleanup = VIEWS[view].mount(main, ctx) || null;
}

const api = {
  currentProjectId() {
    return state.project?.id || null;
  },
  async listProjects() {
    const projects = await dbGetAll("projects");
    return projects.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  },
  async createProject(name) {
    const project = createDefaultProject(name);
    await saveProjectRecord(project, new Map());
    await openProjectRecord(project);
    navigate("designer");
    return project;
  },
  async openProject(id) {
    const record = await dbGet("projects", id);
    if (!record) throw new Error("project not found");
    await openProjectRecord(record);
    navigate("designer");
  },
  async renameProject(id, name) {
    const record = await dbGet("projects", id);
    if (!record) return;
    const oldName = record.name;
    record.name = name;
    if (record.export?.inputName === oldName) record.export.inputName = name;
    record.updatedAt = new Date().toISOString();
    await dbPut("projects", record);
    if (state.project?.id === id) {
      state.project.name = name;
      if (state.project.export?.inputName === oldName) state.project.export.inputName = name;
      renderHeader();
    }
  },
  async duplicateProject(id) {
    const record = await dbGet("projects", id);
    if (!record) return;
    const copy = duplicateProject(record, `${record.name}${t("projects.duplicateSuffix")}`);
    const assets = await loadAssetsForProject(id);
    const idMap = new Map();
    const nextAssets = new Map();
    const nextMeta = {};
    for (const [oldId, asset] of assets) {
      const assetId = newId("asset");
      idMap.set(oldId, assetId);
      const meta = { ...asset.meta, id: assetId };
      meta.path = assetPath(meta);
      nextMeta[assetId] = meta;
      nextAssets.set(assetId, { meta, data: asset.data });
    }
    copy.assets = nextMeta;
    if (copy.export?.iconAssetId) copy.export.iconAssetId = idMap.get(copy.export.iconAssetId) || null;
    walk(copy.designer.root, (node) => {
      if (node.props?.assetId && idMap.has(node.props.assetId)) node.props.assetId = idMap.get(node.props.assetId);
    });
    await saveProjectRecord(copy, nextAssets);
    return copy;
  },
  async deleteProject(id) {
    await dbTransaction(["projects", "assets"], "readwrite", (tx) => {
      tx.objectStore("projects").delete(id);
      const assetsStore = tx.objectStore("assets");
      const cursorRequest = assetsStore.openCursor();
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) return;
        if (cursor.value.projectId === id) cursor.delete();
        cursor.continue();
      };
    });
    if (state.project?.id === id) {
      state.project = null;
      state.assets = new Map();
      state.store = null;
      await setSetting("lastProjectId", null);
      navigate("projects");
    }
  },
  async exportProjectFile(id) {
    const record = await dbGet("projects", id);
    if (!record) throw new Error("project not found");
    const assets = await loadAssetsForProject(id);
    const bytes = exportProjectFile(record, assets);
    downloadBlob(new Blob([bytes], { type: "application/zip" }), `${record.name || "project"}.ew2in`);
  },
  async importProjectFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const imported = await importProjectFile(bytes);
    const existing = await dbGet("projects", imported.project.id);
    const replace = existing
      ? await confirmDialog({
          title: t("projects.importConflictTitle"),
          message: t("projects.importConflict", { name: existing.name }),
          confirmLabel: t("common.replace"),
          danger: true,
        })
      : false;
    const remapped = remapProjectIds(imported.project, imported.assets, { replaceProjectId: !replace });
    await saveProjectRecord(remapped.project, remapped.assets);
    await openProjectRecord(remapped.project);
    navigate("designer");
    toast(t("toast.imported"));
    return remapped.project;
  },
};

async function loadAssetsForProject(projectId) {
  const records = await dbGetAll("assets");
  const result = new Map();
  for (const record of records) {
    if (record.projectId !== projectId) continue;
    const data = new Uint8Array(await record.blob.arrayBuffer());
    result.set(record.id, { meta: record.meta || { id: record.id, name: record.name, mime: record.mime }, data });
  }
  return result;
}

async function saveProjectRecord(project, assets) {
  const referenced = new Set(Object.keys(project.assets || {}));
  for (const id of referenced) {
    if (!assets.has(id)) throw new Error(`asset is missing from the project: ${id}`);
  }
  const assetRecords = [];
  for (const [id, asset] of assets) {
    if (!referenced.has(id)) continue;
    assetRecords.push({
      id,
      projectId: project.id,
      name: asset.meta?.name || "asset.bin",
      mime: asset.meta?.mime || "application/octet-stream",
      meta: asset.meta,
      blob: new Blob([asset.data], { type: asset.meta?.mime || "application/octet-stream" }),
    });
  }
  await dbTransaction(["projects", "assets"], "readwrite", (tx) => {
    tx.objectStore("projects").put(project);
    const assetsStore = tx.objectStore("assets");
    for (const record of assetRecords) assetsStore.put(record);
    const cursorRequest = assetsStore.openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      const record = cursor.value;
      if (record.projectId === project.id && !referenced.has(record.id)) cursor.delete();
      cursor.continue();
    };
  });
}

async function openProjectRecord(record) {
  const assets = await loadAssetsForProject(record.id);
  const migrated = Number(record.formatVersion) < PROJECT_VERSION;
  const project = normalizeProject(record);
  state.project = project;
  state.assets = assets;
  state.store = new ProjectStore(project, assets, {
    onAutosave: async (nextProject, nextAssets) => {
      await saveProjectRecord(nextProject, nextAssets);
    },
  });
  state.store.subscribe((_, reason) => {
    if (reason === "save-state") renderHeader();
  });
  await setSetting("lastProjectId", project.id);
  renderHeader();
  if (migrated) toast(t("toast.projectMigrated"), "info");
}

async function loadRuntimeSources() {
  const paths = {
    chainRuntime: "src/runtime/chain-runtime.js",
    bindings: "src/runtime/component-bindings.js",
    mockSdk: "src/runtime/mock-w2in-sdk.js",
  };
  const entries = await Promise.all(Object.entries(paths).map(async ([key, path]) => {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error(`could not load ${path}`);
    return [key, await response.text()];
  }));
  return Object.fromEntries(entries);
}

function installShortcuts() {
  window.addEventListener("keydown", (event) => {
    if (!state.store) return;
    const tag = event.target?.tagName?.toLowerCase();
    const typing = ["input", "textarea", "select"].includes(tag) || event.target?.isContentEditable;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      state.store.saveNow().catch((error) => toast(t("toast.error", { message: error.message }), "error"));
      return;
    }
    if (typing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) state.store.redo();
      else state.store.undo();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault();
      state.store.redo();
    }
  });
  window.addEventListener("beforeunload", () => {
    if (state.store?.saveState === "pending") state.store.saveNow().catch(() => {});
  });
}

async function boot() {
  initLanguage();
  initTheme();
  try {
    await openDatabase();
  } catch (error) {
    appRoot.replaceChildren(el("div", { class: "fatal" }, el("h1", { text: t("app.title") }), el("p", { text: error.message })));
    return;
  }
  state.sources = await loadRuntimeSources();
  const lastId = await getSetting("lastProjectId", null);
  if (lastId) {
    const record = await dbGet("projects", lastId);
    if (record) await openProjectRecord(record);
  }
  renderShell();
  window.addEventListener("hashchange", renderView);
  installShortcuts();
  if (!location.hash) location.hash = "#/projects";
  else renderView();
  state.booted = true;
}

boot().catch((error) => {
  appRoot.replaceChildren(el("div", { class: "fatal" }, el("h1", { text: t("app.title") }), el("p", { text: error.message })));
});
