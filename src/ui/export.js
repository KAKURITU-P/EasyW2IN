import { permissionReason, t } from "../lib/i18n.js";
import { inferPermissions } from "../core/chain-model.js";
import { collectReferencedAssetFiles, dataUrlFor, generateExportFiles } from "../core/codegen.js";
import { sha256Hex } from "../core/crypto.js";
import { newId } from "../core/ids.js";
import { validateProject } from "../core/project.js";
import {
  KNOWN_PERMISSIONS,
  MAX_ICON_BYTES,
  MAX_ICON_DIMENSION,
  buildManifest,
  buildPackage,
  iconDimensions,
  inspectPackage,
} from "../core/w2in.js";
import {
  KeyError,
  createEncryptedBackup,
  fingerprintDisplay,
  generateKey,
  importSeed,
  listKeys,
  restoreEncryptedBackup,
  signManifest,
} from "../core/signing.js";
import { assetPath, formatBytes, sanitizeFilename } from "../core/util.js";
import {
  append,
  button,
  confirmDialog,
  el,
  labeled,
  modal,
  promptText,
  promptTextArea,
  selectInput,
  textInput,
} from "./dom.js";

export function mount(container, ctx) {
  const { store, project } = ctx;
  const sources = ctx.runtimeSources;
  let keyList = [];
  let keysLoaded = false;
  let building = false;
  let buildResult = null;

  const infoBox = el("div", { class: "form-grid" });
  const permissionBox = el("div", { class: "stack" });
  const signingBox = el("div", { class: "stack" });
  const summaryBox = el("div", { class: "stack" });
  const resultBox = el("div", { class: "stack" });

  container.append(
    el("section", { class: "view export-view" },
      el("header", { class: "view-head" },
        el("div", {},
          el("h1", { text: t("export.wizard") }),
          el("p", { class: "muted", text: t("export.previewNote") }),
        ),
      ),
      el("div", { class: "export-layout" },
        el("div", { class: "export-form" },
          section(t("export.title"), infoBox),
          section(t("export.permissions"), permissionBox),
          section(t("export.signing"), signingBox),
        ),
        el("aside", { class: "export-side" },
          section(t("export.result"), summaryBox),
          resultBox,
        ),
      ),
    ),
  );

  function section(title, body) {
    return el("section", { class: "inspector-section export-section" }, el("h2", { text: title }), body);
  }

  function updateExport(label, fn) {
    store.update(label, (next) => fn(next.export, next));
  }

  function allPermissionIds() {
    const permissions = project.export.permissions || { required: [], optional: [] };
    return new Set([...(permissions.required || []), ...(permissions.optional || [])].map((entry) => (typeof entry === "string" ? entry : entry.id)));
  }

  function ensureInferredPermissions() {
    const inferred = inferPermissions(project.chains);
    const present = allPermissionIds();
    const missing = inferred.filter((permission) => !present.has(permission.id));
    if (!missing.length) return;
    store.update("Add inferred permissions", (next) => {
      next.export.permissions = next.export.permissions || { required: [], optional: [] };
      next.export.permissions.required = next.export.permissions.required || [];
      for (const permission of missing) {
        next.export.permissions.required.push({ id: permission.id, reason: permissionReason(permission.id, permission.reason) });
      }
    });
  }

  function renderInfo() {
    const settings = project.export;
    infoBox.replaceChildren(
      labeled(t("export.inputName"), textInput(settings.inputName, (value) => updateExport("Input name", (next) => { next.inputName = value; }))),
      labeled(t("export.packageId"), textInput(settings.packageId, (value) => updateExport("Package id", (next) => { next.packageId = value.trim(); }), "dev.example.myinput")),
      labeled(t("export.version"), textInput(settings.version, (value) => updateExport("Version", (next) => { next.version = value.trim(); }), "0.1.0")),
      el("p", { class: "hint small", text: t("export.packageIdHint") }),
      labeled(t("export.developerName"), textInput(settings.developerName, (value) => updateExport("Developer", (next) => { next.developerName = value; }))),
      labeled(t("export.developerContact"), textInput(settings.developerContact, (value) => updateExport("Developer", (next) => { next.developerContact = value; }))),
      labeled(t("export.developerUrl"), textInput(settings.developerUrl, (value) => updateExport("Developer", (next) => { next.developerUrl = value; }))),
      labeled(t("export.publisherId"), textInput(settings.publisherId, (value) => updateExport("Publisher", (next) => { next.publisherId = value.trim(); }), "dev.example")),
      labeled(t("export.publisherName"), textInput(settings.publisherName, (value) => updateExport("Publisher", (next) => { next.publisherName = value; }))),
      labeled(t("export.description"), el("textarea", {
        rows: 3,
        maxlength: 280,
        onchange: (event) => updateExport("Description", (next) => { next.description = event.target.value; }),
      }, settings.description || "")),
      iconEditor(),
    );
  }

  function iconEditor() {
    const settings = project.export;
    const asset = settings.iconAssetId ? ctx.assets.get(settings.iconAssetId) : null;
    const input = el("input", {
      type: "file",
      accept: "image/png,image/jpeg",
      class: "sr-only",
      onchange: async (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) await importIcon(file);
      },
    });
    return el("div", { class: "icon-editor" },
      asset
        ? el("img", { class: "icon-preview", src: dataUrlFor(asset.meta?.mime || "application/octet-stream", asset.data), alt: "" })
        : el("div", { class: "icon-preview icon-empty", text: "PNG" }),
      el("div", { class: "stack-tight" },
        el("strong", { text: t("export.icon") }),
        el("span", { class: "muted small", text: t("export.iconHint") }),
        el("div", { class: "row-actions" },
          button(t("export.iconChoose"), () => input.click(), "secondary"),
          asset ? button(t("export.iconRemove"), () => removeIcon(), "danger") : null,
        ),
        input,
      ),
    );
  }

  async function importIcon(file) {
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      if (data.length > MAX_ICON_BYTES) throw new Error("icon is larger than 512 KiB");
      const dims = iconDimensions(data);
      if (dims.width > MAX_ICON_DIMENSION || dims.height > MAX_ICON_DIMENSION) throw new Error(`icon must be at most ${MAX_ICON_DIMENSION}×${MAX_ICON_DIMENSION}`);
      const mime = dims.kind === "png" ? "image/png" : "image/jpeg";
      const id = newId("asset");
      const meta = {
        id,
        name: file.name || `icon.${dims.kind === "png" ? "png" : "jpg"}`,
        mime,
        size: data.length,
        sha256: await sha256Hex(data),
      };
      meta.path = assetPath(meta);
      ctx.assets.set(id, { meta, data });
      updateExport("Set icon", (next, full) => {
        full.assets[id] = meta;
        next.iconAssetId = id;
      });
      renderInfo();
      renderSummary();
    } catch (error) {
      ctx.toast(t("toast.error", { message: error.message }), "error");
    }
  }

  function removeIcon() {
    const id = project.export.iconAssetId;
    if (!id) return;
    updateExport("Remove icon", (next, full) => {
      next.iconAssetId = null;
      delete full.assets[id];
    });
    ctx.assets.delete(id);
    renderInfo();
    renderSummary();
  }

  function normalizeEntry(entry) {
    return typeof entry === "string" ? { id: entry, reason: "" } : { id: entry.id, reason: entry.reason || "" };
  }

  function renderPermissions() {
    permissionBox.replaceChildren();
    const permissions = project.export.permissions || { required: [], optional: [] };
    const inferred = inferPermissions(project.chains);
    const present = allPermissionIds();

    const renderList = (kind) => {
      const list = permissions[kind] || [];
      if (!list.length) return el("p", { class: "muted small", text: t("common.none") });
      return el("div", { class: "permission-editor" }, ...list.map((raw, index) => {
        const entry = normalizeEntry(raw);
        return el("div", { class: "permission-row" },
          el("code", { class: "permission-id", text: entry.id }),
          selectInput(
            [{ value: "required", label: t("common.required") }, { value: "optional", label: t("common.optional") }],
            kind,
            (nextKind) => movePermission(kind, index, nextKind),
          ),
          textInput(entry.reason, (value) => updatePermission(kind, index, { reason: value }), t("export.permissionReason")),
          button("×", () => removePermission(kind, index), "icon-button danger"),
        );
      }));
    };

    permissionBox.append(
      el("h3", { text: t("common.required") }),
      renderList("required"),
      el("h3", { text: t("common.optional") }),
      renderList("optional"),
      el("div", { class: "inferred-box" },
        el("div", { class: "row-between" },
          el("strong", { text: t("export.inferred") }),
          inferred.length
            ? button(t("common.add"), () => {
                const missing = inferred.filter((permission) => !allPermissionIds().has(permission.id));
                if (!missing.length) return;
                store.update("Add inferred permissions", (next) => {
                  next.export.permissions.required = next.export.permissions.required || [];
                  for (const permission of missing) next.export.permissions.required.push({ id: permission.id, reason: permissionReason(permission.id, permission.reason) });
                });
              }, "secondary small-button")
            : null,
        ),
        inferred.length
          ? el("ul", { class: "permission-list" }, ...inferred.map((permission) =>
              el("li", {}, el("code", { text: permission.id }), el("span", { class: "muted", text: ` ${permissionReason(permission.id, permission.reason)}` }), present.has(permission.id) ? el("span", { class: "badge", text: "✓" }) : null),
            ))
          : el("p", { class: "muted small", text: t("chains.noPermissions") }),
      ),
      el("div", { class: "row-actions" },
        selectInput(
          KNOWN_PERMISSIONS.filter((id) => !allPermissionIds().has(id)).map((id) => ({ value: id, label: id })),
          "",
          (id) => { if (id) addPermission(id); },
        ),
      ),
    );
  }

  function addPermission(id) {
    store.update("Add permission", (next) => {
      next.export.permissions.required = next.export.permissions.required || [];
      if (!allPermissionIds().has(id)) next.export.permissions.required.push({ id, reason: "" });
    });
  }

  function updatePermission(kind, index, patch) {
    store.update("Edit permission", (next) => {
      const entry = normalizeEntry(next.export.permissions[kind][index]);
      next.export.permissions[kind][index] = { ...entry, ...patch };
    });
  }

  function movePermission(kind, index, nextKind) {
    if (kind === nextKind) return;
    store.update("Move permission", (next) => {
      const [entry] = next.export.permissions[kind].splice(index, 1);
      next.export.permissions[nextKind] = next.export.permissions[nextKind] || [];
      next.export.permissions[nextKind].push(entry);
    });
  }

  function removePermission(kind, index) {
    store.update("Remove permission", (next) => {
      next.export.permissions[kind].splice(index, 1);
    });
  }

  function currentKey() {
    const fingerprint = project.export.signing?.keyFingerprint;
    return fingerprint ? keyList.find((key) => key.fingerprint === fingerprint) || null : null;
  }

  function renderSigning() {
    signingBox.replaceChildren();
    const signing = project.export.signing;
    const key = currentKey();
    if (!keysLoaded) {
      signingBox.append(el("p", { class: "muted", text: t("common.loading") }));
      return;
    }

    const status = el("div", { class: "key-status" },
      el("div", {},
        el("div", { class: "field-label", text: t("export.keyStatus") }),
        signing.keyFingerprint
          ? el("code", { class: "fingerprint", text: fingerprintDisplay(signing.keyFingerprint) })
          : el("span", { class: "muted", text: t("common.none") }),
      ),
      key ? el("code", { class: "key-id", text: signing.keyId || key.keyId }) : null,
    );

    const actions = el("div", { class: "row-actions wrap" });
    append(actions, [
      button(t("export.generateKey"), generateSigningKey, "primary small-button"),
      button(t("export.importKey"), importSigningKey, "secondary small-button"),
      button(t("export.restoreKey"), restoreSigningKey, "secondary small-button"),
      keyList.length ? button(t("export.chooseKey"), chooseSigningKey, "secondary small-button") : null,
      key ? button(t("export.backupKey"), backupSigningKey, "secondary small-button") : null,
      signing.keyFingerprint ? button(t("export.clearKey"), clearSigningKey, "danger small-button") : null,
    ]);

    append(signingBox, [
      status,
      signing.keyFingerprint && !key
        ? el("p", { class: "error-note", text: t("export.keyMissing") })
        : !signing.keyFingerprint
          ? el("p", { class: "muted small", text: t("export.keyNone") })
          : null,
      key
        ? el("label", { class: "check-row" },
            el("input", {
              type: "checkbox",
              checked: !!signing.sign,
              onchange: (event) => updateExport("Signing", (next) => { next.signing.sign = event.target.checked; }),
            }),
            el("span", { text: t("export.sign") }),
          )
        : null,
      el("p", { class: "muted small", text: t("export.signHint") }),
      actions,
    ]);
    if (signing.keyFingerprint && !key) {
      signingBox.append(el("p", { class: "warning-note", text: t("export.neverReplace") || "EasyW2IN never silently replaces a missing key." }));
    }
  }

  async function setSigningKey(key, { confirmReplace = true } = {}) {
    const current = project.export.signing?.keyFingerprint;
    if (confirmReplace && current && current !== key.fingerprint) {
      const ok = await confirmDialog({ title: t("export.keyStatus"), message: t("export.confirmReplaceKey"), confirmLabel: t("common.apply"), danger: true });
      if (!ok) return;
    }
    updateExport("Use signing key", (next) => {
      next.signing.keyFingerprint = key.fingerprint;
      next.signing.keyId = key.keyId;
      next.signing.sign = true;
    });
    renderSigning();
    renderSummary();
  }

  async function generateSigningKey() {
    try {
      const existing = project.export.signing?.keyFingerprint;
      if (existing) {
        const ok = await confirmDialog({ title: t("export.generateKey"), message: t("export.confirmReplaceKey"), confirmLabel: t("common.create"), danger: true });
        if (!ok) return;
      }
      const key = await generateKey(project.export.packageId ? `easyw2in-${project.export.packageId}`.slice(0, 128) : "");
      keyList = await listKeys();
      await setSigningKey(key, { confirmReplace: false });
      ctx.toast(t("export.keyGenerated"));
    } catch (error) {
      ctx.toast(t("toast.error", { message: error.message }), "error");
    }
  }

  async function importSigningKey() {
    const seed = await promptTextArea({ title: t("export.importKey"), label: t("export.privateKeySeed"), placeholder: "Base64…" });
    if (!seed) return;
    try {
      const key = await importSeed(seed.trim());
      keyList = await listKeys();
      await setSigningKey(key);
      ctx.toast(t("export.keyRestored"));
    } catch (error) {
      ctx.toast(t("toast.error", { message: error.message }), "error");
    }
  }

  async function backupSigningKey() {
    const key = currentKey();
    if (!key) return;
    const password = await promptText({ title: t("export.backupKey"), label: t("export.backupPassword"), type: "password" });
    if (!password) return;
    try {
      const backup = await createEncryptedBackup(key.fingerprint, password);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = el("a", { href: url, download: `easyw2in-key-${key.fingerprint.slice(0, 8)}.json` });
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      ctx.toast(t("export.keyBackup"));
    } catch (error) {
      ctx.toast(t("toast.error", { message: error.message }), "error");
    }
  }

  async function restoreSigningKey() {
    const file = await pickFile(".json,application/json");
    if (!file) return;
    const password = await promptText({ title: t("export.restoreKey"), label: t("export.backupPassword"), type: "password" });
    if (!password) return;
    try {
      const text = await file.text();
      const key = await restoreEncryptedBackup(text, password);
      keyList = await listKeys();
      await setSigningKey(key);
      ctx.toast(t("export.keyRestored"));
    } catch (error) {
      ctx.toast(t("toast.error", { message: error.message }), "error");
    }
  }

  async function chooseSigningKey() {
    if (!keyList.length) return;
    const select = selectInput(keyList.map((key) => ({ value: key.fingerprint, label: `${key.keyId} · ${fingerprintDisplay(key.fingerprint).slice(0, 24)}…` })), project.export.signing?.keyFingerprint || keyList[0].fingerprint);
    const result = await modal({
      title: t("export.chooseKey"),
      body: labeled(t("common.fingerprint"), select),
      actions: [
        { label: t("common.cancel"), value: null, className: "secondary" },
        { label: t("export.useKey"), value: "__use__", className: "primary" },
      ],
    });
    if (result !== "__use__") return;
    const key = keyList.find((item) => item.fingerprint === select.value);
    if (key) await setSigningKey(key);
  }

  function clearSigningKey() {
    updateExport("Clear signing key", (next) => {
      next.signing.keyFingerprint = null;
      next.signing.keyId = null;
      next.signing.sign = false;
    });
    renderSigning();
    renderSummary();
  }

  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = el("input", { type: "file", accept, hidden: true });
      const finish = (file) => {
        input.remove();
        resolve(file);
      };
      input.addEventListener("change", () => finish(input.files?.[0] || null));
      input.addEventListener("cancel", () => finish(null));
      document.body.append(input);
      input.click();
    });
  }

  function renderSummary() {
    summaryBox.replaceChildren();
    const validation = validateProject(project);
    const inferred = inferPermissions(project.chains);
    const declared = allPermissionIds();
    const missing = inferred.filter((permission) => !declared.has(permission.id));
    const key = currentKey();
    append(summaryBox, [
      el("dl", { class: "summary-list" },
        el("dt", { text: t("export.inputName") }), el("dd", { text: project.export.inputName || "—" }),
        el("dt", { text: t("export.packageId") }), el("dd", {}, el("code", { text: project.export.packageId || "—" })),
        el("dt", { text: t("export.version") }), el("dd", { text: project.export.version || "—" }),
        el("dt", { text: t("export.permissions") }), el("dd", { text: String(declared.size) }),
        el("dt", { text: t("export.signature") }), el("dd", {
          text: project.export.signing?.sign && key
            ? `${t("export.signed")} · ${key.keyId}`
            : t("export.unsignedLabel"),
        }),
      ),
      validation.errors.length
        ? el("ul", { class: "error-list" }, ...validation.errors.map((message) => el("li", { text: message })))
        : el("p", { class: "ok-note", text: t("export.validationOk") }),
      missing.length
        ? el("p", { class: "warning-note", text: `${t("export.inferred")}: ${missing.map((permission) => permission.id).join(", ")}` })
        : null,
      el("div", { class: "row-actions" },
        el("button", {
          type: "button",
          class: "primary",
          disabled: building,
          onclick: () => build(),
        }, building ? t("export.building") : t("export.build")),
        el("button", {
          type: "button",
          class: "secondary",
          disabled: building,
          onclick: () => build({ forceUnsigned: true }),
        }, t("export.unsigned")),
      ),
    ]);
  }

  function collectFiles() {
    const files = generateExportFiles(project, {
      runtimeSource: sources.chainRuntime,
      bindingsSource: sources.bindings,
      assets: ctx.assets,
    });
    for (const [path, data] of collectReferencedAssetFiles(project, ctx.assets)) files.set(path, data);
    let iconPath = null;
    const iconId = project.export.iconAssetId;
    if (iconId) {
      const asset = ctx.assets.get(iconId);
      const meta = project.assets[iconId];
      if (!asset || !meta) throw new Error("icon asset is missing");
      iconPath = meta.path || assetPath(meta);
    }
    return { files, iconPath };
  }

  async function build({ forceUnsigned = false } = {}) {
    if (building) return;
    building = true;
    buildResult = null;
    renderSummary();
    resultBox.replaceChildren(el("p", { class: "muted", text: t("export.building") }));
    try {
      const validation = validateProject(project);
      if (validation.errors.length) throw new Error(validation.errors.join("; "));
      const signed = !forceUnsigned && !!project.export.signing?.sign;
      const key = currentKey();
      if (signed && !key) throw new KeyError("KEY_NOT_FOUND", t("export.keyMissing"));

      const { files, iconPath } = collectFiles();
      const manifest = buildManifest(project, files, { iconPath });
      const signer = signed
        ? (manifestBytes) => signManifest(key.fingerprint, manifestBytes, { keyId: project.export.signing.keyId || key.keyId })
        : null;
      const built = await buildPackage({ files, manifest, signer });
      const inspection = await inspectPackage(built.bytes);
      buildResult = {
        ok: true,
        bytes: built.bytes,
        manifest: built.manifest,
        signature: built.signature,
        inspection,
        signed,
        filename: `${sanitizeFilename(project.export.packageId, "input")}-${sanitizeFilename(project.export.version, "0.1.0")}.w2in`,
      };
    } catch (error) {
      buildResult = { ok: false, error: error.message, code: error.code || null };
    } finally {
      building = false;
      renderSummary();
      renderResult();
    }
  }

  function renderResult() {
    resultBox.replaceChildren();
    if (!buildResult) return;
    if (!buildResult.ok) {
      resultBox.append(
        el("div", { class: "result-card error" },
          el("h3", { text: t("export.failure") }),
          el("p", { text: buildResult.error }),
          buildResult.code ? el("code", { text: buildResult.code }) : null,
        ),
      );
      return;
    }
    const inspection = buildResult.inspection;
    const files = [...inspection.files.entries()].map(([name, data]) => ({ name, size: data.length }));
    resultBox.append(
      el("div", { class: "result-card ok" },
        el("h3", { text: t("export.success") }),
        el("p", { class: "muted", text: `${buildResult.manifest.id} ${buildResult.manifest.version}` }),
        el("div", { class: "row-actions" },
          button(t("export.download"), () => {
            const blob = new Blob([buildResult.bytes], { type: "application/zip" });
            const url = URL.createObjectURL(blob);
            const anchor = el("a", { href: url, download: buildResult.filename });
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
          }, "primary"),
        ),
      ),
      el("div", { class: "result-card" },
        el("h3", { text: t("export.checks") }),
        el("ul", { class: "check-results" }, ...inspection.checks.map((check) =>
          el("li", { class: `check-${check.status}` }, el("span", { class: "check-mark", text: check.status === "pass" ? "✓" : check.status === "warn" ? "!" : "×" }), el("span", { text: `${check.id}: ${check.message}` })),
        )),
      ),
      el("div", { class: "result-card" },
        el("h3", { text: t("export.files") }),
        el("p", { class: "muted", text: `${t("export.size")}: ${formatBytes(buildResult.bytes.length)} · ${t("export.signature")}: ${buildResult.signed ? t("export.signed") : t("export.unsignedLabel")}` }),
        el("ul", { class: "file-list" }, ...files.map((file) => el("li", {}, el("code", { text: file.name }), el("span", { class: "muted", text: ` ${formatBytes(file.size)}` })))),
      ),
    );
  }

  ensureInferredPermissions();
  renderInfo();
  renderPermissions();
  renderSigning();
  renderSummary();

  listKeys().then((keys) => {
    keyList = keys;
    keysLoaded = true;
    renderSigning();
    renderSummary();
  }).catch((error) => {
    keysLoaded = true;
    signingBox.append(el("p", { class: "error-note", text: error.message }));
  });

  const unsubscribe = store.subscribe((_, reason) => {
    if (reason === "save-state") return;
    if (reason === "undo" || reason === "redo" || reason === "reset") {
      renderInfo();
      renderPermissions();
      renderSigning();
      renderSummary();
    } else if (reason === "update") {
      renderPermissions();
      renderSigning();
      renderSummary();
    }
  });

  return () => unsubscribe();
}
