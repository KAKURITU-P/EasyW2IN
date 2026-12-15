import { getLanguage, t } from "../lib/i18n.js";
import { inferPermissions } from "../core/chain-model.js";
import { generatePreviewHtml } from "../core/codegen.js";
import { randomToken } from "../core/ids.js";
import { clamp } from "../core/util.js";
import { el, labeled, numberInput, selectInput } from "./dom.js";

const COMMON_CAPABILITIES = [
  "input.keyboard",
  "input.pointer",
  "input.scroll",
  "input.text",
  "storage.private",
  "display.info",
  "feedback.haptic",
  "clipboard.write",
  "system.share",
  "text.unicode",
  "transport.legacy-tcp-v1",
];

const PRESETS = [
  { id: "portrait", width: 400, height: 460 },
  { id: "phone", width: 400, height: 867 },
  { id: "square", width: 480, height: 480 },
  { id: "landscape", width: 800, height: 450 },
];

export function mount(container, ctx) {
  const { project, store } = ctx;
  const sources = ctx.runtimeSources;
  const nonce = randomToken(16);
  const inferred = inferPermissions(project.chains).map((permission) => permission.id);
  const declared = Array.from(new Set([...inferred, ...(project.export?.permissions?.required || []).map((entry) => entry.id || entry)]));

  const state = {
    width: project.designer.viewport.width,
    height: project.designer.viewport.height,
    granted: new Set(declared),
    capabilities: new Set(COMMON_CAPABILITIES),
    transport: "connected",
  };

  const logEntries = [];
  let errorCount = 0;
  let frame = null;
  let frameLoaded = false;
  let frameHtml = "";
  let pendingConfig = null;
  let held = { keys: [], buttons: [] };
  let variables = {};

  const logList = el("div", { class: "log-list" });
  const heldBox = el("div", { class: "chip-list" });
  const variableBox = el("div", { class: "variable-list" });
  const errorBadge = el("span", { class: "badge danger", text: "0" });
  const stage = el("div", { class: "preview-stage" });
  const frameWrap = el("div", { class: "preview-frame-wrap" });
  const controls = el("div", { class: "panel-scroll" });
  const side = el("div", { class: "panel-scroll" });

  container.append(
    el("section", { class: "view preview-view" },
      el("div", { class: "workbench preview-workbench" },
        el("aside", { class: "panel panel-left" },
          el("div", { class: "panel-head" }, el("h2", { text: t("preview.title") })),
          controls,
        ),
        el("div", { class: "canvas-column" },
          el("div", { class: "canvas-toolbar" },
            el("span", { class: "muted small", text: t("preview.sandbox") }),
            el("span", { class: "spacer" }),
            el("span", { class: "muted small", text: t("preview.notCompliance") }),
          ),
          stage,
        ),
        el("aside", { class: "panel panel-right" },
          el("div", { class: "panel-head" }, el("h2", { text: t("preview.eventLog") }), errorBadge),
          side,
        ),
      ),
    ),
  );
  stage.append(frameWrap);

  function config() {
    return {
      permissions: { declared, granted: Array.from(state.granted) },
      capabilities: Array.from(state.capabilities),
      transport: state.transport,
      viewport: {
        widthCss: state.width,
        heightCss: state.height,
        devicePixelRatio: 2,
        densityDpi: 420,
        orientation: state.width > state.height ? "landscape" : "portrait",
        displayId: 0,
        insetsCss: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    };
  }

  function postConfig() {
    if (!frame?.contentWindow) return;
    const message = { __easyw2inHost: true, nonce, type: "config", config: config() };
    if (!frameLoaded) {
      pendingConfig = message;
      return;
    }
    try {
      frame.contentWindow.postMessage(message, "*");
    } catch {
      pendingConfig = message;
    }
  }

  function fitFrame() {
    if (!frame) return;
    const availableWidth = Math.max(160, stage.clientWidth - 32);
    const availableHeight = Math.max(160, stage.clientHeight - 32);
    const scale = clamp(Math.min(availableWidth / state.width, availableHeight / state.height), 0.25, 1);
    frame.style.width = `${state.width}px`;
    frame.style.height = `${state.height}px`;
    frame.style.transform = `scale(${scale})`;
    frameWrap.style.width = `${state.width * scale}px`;
    frameWrap.style.height = `${state.height * scale}px`;
  }

  function renderFrame() {
    frameWrap.replaceChildren();
    frameHtml = generatePreviewHtml(project, {
      runtimeSource: sources.chainRuntime,
      bindingsSource: sources.bindings,
      mockSdkSource: sources.mockSdk,
      assets: ctx.assets,
      nonce,
      config: config(),
    });
    frame = el("iframe", {
      class: "preview-frame",
      sandbox: "allow-scripts",
      title: "EasyW2IN Preview",
      src: "src/ui/preview-host.html",
    });
    frameLoaded = false;
    frame.addEventListener("load", () => {
      frameLoaded = true;
      try {
        frame.contentWindow.postMessage({ __easyw2inHost: true, nonce, type: "render", html: frameHtml }, "*");
      } catch { /* the host will show an empty frame */ }
      if (pendingConfig) {
        try { frame.contentWindow.postMessage(pendingConfig, "*"); } catch { /* ignore */ }
        pendingConfig = null;
      }
    });
    frameWrap.append(frame);
    fitFrame();
  }

  function addLog(kind, text, isError = false) {
    const entry = { kind, text: String(text), at: new Date() };
    logEntries.push(entry);
    while (logEntries.length > 500) logEntries.shift();
    if (isError) {
      errorCount += 1;
      errorBadge.textContent = String(errorCount);
    }
    const row = el("div", { class: `log-entry log-${kind}${isError ? " is-error" : ""}` },
      el("span", { class: "log-time", text: entry.at.toLocaleTimeString(getLanguage() === "ja" ? "ja-JP" : "en-US") }),
      el("span", { class: "log-text", text: entry.text }),
    );
    logList.append(row);
    while (logList.children.length > 500) logList.firstChild.remove();
    logList.scrollTop = logList.scrollHeight;
  }

  function renderHeld() {
    heldBox.replaceChildren(
      ...held.keys.map((key) => el("span", { class: "chip", text: `key ${key}` })),
      ...held.buttons.map((button) => el("span", { class: "chip", text: `button ${button}` })),
    );
    if (!held.keys.length && !held.buttons.length) heldBox.append(el("span", { class: "muted small", text: t("preview.noHeld") }));
  }

  function renderVariables() {
    variableBox.replaceChildren();
    const entries = Object.entries(variables);
    if (!entries.length) {
      variableBox.append(el("span", { class: "muted small", text: t("common.none") }));
      return;
    }
    for (const [key, value] of entries) {
      variableBox.append(el("div", { class: "variable-row" }, el("code", { text: key }), el("span", { text: JSON.stringify(value) })));
    }
  }

  const onWindowMessage = (event) => {
    if (!frame || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data.__easyw2inPreview !== true || data.nonce !== nonce) return;
    switch (data.type) {
      case "log":
        addLog("runtime", data.message, data.level === "error");
        break;
      case "ack":
        addLog(
          "sdk",
          `${data.method}(${(data.args || []).map((arg) => JSON.stringify(arg)).join(", ")}) → ${data.ack?.ok === false ? `ERROR ${data.ack.error?.code || ""}${data.ack.error?.detail ? `/${data.ack.error.detail}` : ""}` : "ok"}`,
          data.ack?.ok === false,
        );
        break;
      case "sdk-event": {
        const eventName = data.event;
        const payload = data.payload || {};
        let detail = summarize(payload);
        if (eventName === "ready" || eventName === "session") detail = "session ready";
        else if (eventName === "viewport") detail = `${payload.widthCss}×${payload.heightCss}`;
        else if (eventName === "permissions") detail = (payload.permissions || []).join(", ") || "none";
        else if (eventName === "capabilities") detail = `${(payload || []).length} capabilities`;
        else if (eventName === "transport") detail = payload.state || "";
        else if (eventName === "config") detail = payload.theme || "";
        addLog("event", `${eventName}${detail ? ` ${detail}` : ""}`);
        break;
      }
      case "held":
        held = { keys: data.keys || [], buttons: data.buttons || [] };
        renderHeld();
        break;
      case "variables":
        variables = data.values || {};
        renderVariables();
        break;
      case "event":
        addLog("chain", `event ${data.event}${data.sourceId ? ` from ${data.sourceId}` : ""} → ${data.runs?.length || 0} run(s)`);
        break;
      case "run-start":
        addLog("chain", `run ${data.runId} started`);
        break;
      case "run-end":
        addLog("chain", `run ${data.runId} ended (${data.reason}, ${data.steps} steps)`, data.reason !== "end");
        break;
      default:
        break;
    }
  };
  window.addEventListener("message", onWindowMessage);

  function renderControls() {
    const presetButtons = el("div", { class: "button-grid" },
      ...PRESETS.map((preset) =>
        el("button", {
          type: "button",
          class: "secondary small-button",
          onclick: () => {
            state.width = preset.width;
            state.height = preset.height;
            renderControls();
            fitFrame();
            postConfig();
          },
        }, t(`preview.preset.${preset.id}`)),
      ),
    );

    const permissionList = el("div", { class: "check-list" });
    if (!declared.length) {
      permissionList.append(el("p", { class: "muted small", text: t("chains.noPermissions") }));
    } else {
      for (const id of declared) {
        permissionList.append(
          el("label", { class: "check-row" },
            el("input", {
              type: "checkbox",
              checked: state.granted.has(id),
              onchange: (event) => {
                if (event.target.checked) state.granted.add(id);
                else state.granted.delete(id);
                postConfig();
              },
            }),
            el("code", { text: id }),
          ),
        );
      }
    }

    const capabilityList = el("div", { class: "check-list" });
    for (const id of COMMON_CAPABILITIES) {
      capabilityList.append(
        el("label", { class: "check-row" },
          el("input", {
            type: "checkbox",
            checked: state.capabilities.has(id),
            onchange: (event) => {
              if (event.target.checked) state.capabilities.add(id);
              else state.capabilities.delete(id);
              postConfig();
            },
          }),
          el("code", { text: id }),
        ),
      );
    }

    controls.replaceChildren(
      el("section", { class: "inspector-section" },
        el("h3", { text: t("preview.viewport") }),
        el("div", { class: "field-row" },
          labeled(t("preview.width"), numberInput(state.width, (value) => {
            state.width = clamp(value, 120, 2000);
            fitFrame();
            postConfig();
          }, { min: 120, max: 2000 })),
          labeled(t("preview.height"), numberInput(state.height, (value) => {
            state.height = clamp(value, 120, 2000);
            fitFrame();
            postConfig();
          }, { min: 120, max: 2000 })),
        ),
        presetButtons,
      ),
      el("section", { class: "inspector-section" },
        el("h3", { text: t("preview.permissions") }),
        permissionList,
        el("div", { class: "row-actions" },
          el("button", {
            type: "button",
            class: "secondary small-button",
            onclick: () => {
              state.granted.clear();
              renderControls();
              postConfig();
            },
          }, t("preview.revokeAll")),
          el("button", {
            type: "button",
            class: "secondary small-button",
            onclick: () => {
              state.granted = new Set(declared);
              renderControls();
              postConfig();
            },
          }, t("common.reset")),
        ),
      ),
      el("section", { class: "inspector-section" },
        el("details", { class: "disclosure" },
          el("summary", {}, t("preview.capabilities")),
          capabilityList,
        ),
      ),
      el("section", { class: "inspector-section" },
        el("h3", { text: t("preview.transport") }),
        selectInput(
          [
            { value: "connected", label: t("preview.connected") },
            { value: "disconnected", label: t("preview.disconnected") },
          ],
          state.transport,
          (value) => {
            state.transport = value;
            postConfig();
          },
        ),
      ),
      el("section", { class: "inspector-section" },
        el("div", { class: "row-actions" },
          el("button", { type: "button", class: "primary", onclick: () => renderFrame() }, t("preview.restart")),
          el("button", {
            type: "button",
            class: "secondary",
            onclick: () => {
              logEntries.length = 0;
              errorCount = 0;
              errorBadge.textContent = "0";
              logList.replaceChildren();
            },
          }, t("preview.clear")),
        ),
      ),
    );
  }

  side.append(
    el("section", { class: "inspector-section" }, el("h3", { text: t("preview.held") }), heldBox),
    el("section", { class: "inspector-section" }, el("h3", { text: t("preview.variables") }), variableBox),
    el("section", { class: "inspector-section log-section" }, el("h3", { text: t("preview.console") }), logList),
  );
  renderHeld();
  renderVariables();
  renderControls();
  renderFrame();

  const resizeObserver = new ResizeObserver(() => fitFrame());
  resizeObserver.observe(stage);

  const unsubscribe = store.subscribe((_, reason) => {
    if (reason === "save-state") return;
    renderFrame();
  });

  return () => {
    unsubscribe();
    resizeObserver.disconnect();
    window.removeEventListener("message", onWindowMessage);
    if (frame) {
      frame.srcdoc = "";
      frame.remove();
      frame = null;
    }
  };
}

function summarize(value) {
  try {
    const text = JSON.stringify(value);
    return text.length > 160 ? `${text.slice(0, 157)}…` : text;
  } catch {
    return "";
  }
}
