import { getLanguage, permissionReason, t } from "../lib/i18n.js";
import {
  EVENT_PAYLOAD_FIELDS,
  EVENT_TYPES,
  KEY_NAMES,
  NODE_CATEGORIES,
  NODE_DEFS,
  PORT_LABELS,
  chainToMermaid,
  createChainNode,
  getGroupOptions,
  inferPermissions,
  nodeSubtitle,
  nodeTitle,
  validateChainGraph,
  valueRef,
} from "../core/chain-model.js";
import { collectComponentOptions } from "../core/layout.js";
import { componentSupportsEvent, eventsForComponent } from "../core/component-events.js";
import { findNode } from "../core/tree.js";
import { newId } from "../core/ids.js";
import { clamp } from "../core/util.js";
import {
  button,
  copyText,
  el,
  labeled,
  numberInput,
  selectInput,
  textInput,
} from "./dom.js";

const NODE_WIDTH = 200;
const HEADER_H = 36;
const PORT_TOP = 48;
const PORT_SPACING = 22;

function nodeHeight(node) {
  const def = NODE_DEFS[node.type];
  const count = Math.max(def?.inputs.length || 0, def?.outputs.length || 0, 1);
  return Math.max(84, PORT_TOP + (count - 1) * PORT_SPACING + 24);
}

function portY(index) {
  return PORT_TOP + index * PORT_SPACING;
}

function portPosition(node, port, direction) {
  const def = NODE_DEFS[node.type];
  const list = direction === "out" ? def?.outputs || [] : def?.inputs || [];
  const index = Math.max(0, list.indexOf(port));
  return { x: node.x + (direction === "out" ? NODE_WIDTH : 0), y: node.y + portY(index) };
}

function edgePath(from, to) {
  const dx = Math.max(50, Math.abs(to.x - from.x) / 2);
  return `M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}`;
}

function svgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null) continue;
    node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child == null) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function mount(container, ctx) {
  const { store, project } = ctx;
  let selectedId = null;
  let selectedEdgeId = null;
  const view = { x: 60, y: 60, scale: 1 };
  let connecting = null;
  let panning = null;
  let dragging = null;
  let clipboard = null;
  let validation = null;

  const palette = el("div", { class: "panel-scroll" });
  const inspector = el("div", { class: "panel-scroll inspector" });
  const canvasHost = el("div", { class: "chain-canvas-host" });
  const zoomLabel = el("span", { class: "muted small", text: "100%" });
  const countLabel = el("span", { class: "muted small" });
  const svg = svgEl("svg", { class: "chain-svg" });

  const unsubscribe = store.subscribe((_, reason) => {
    if (reason === "save-state") return;
    validation = null;
    renderCanvas();
    renderInspector();
  });

  container.append(
    el("section", { class: "view chains-view" },
      el("div", { class: "workbench" },
        el("aside", { class: "panel panel-left" },
          el("div", { class: "panel-head" }, el("h2", { text: t("chains.title") })),
          palette,
        ),
        el("div", { class: "canvas-column" },
          el("div", { class: "canvas-toolbar" },
            countLabel,
            el("span", { class: "spacer" }),
            zoomLabel,
          ),
          canvasHost,
        ),
        el("aside", { class: "panel panel-right" },
          el("div", { class: "panel-head" }, el("h2", { text: t("chains.inspector") })),
          inspector,
        ),
      ),
    ),
  );
  canvasHost.append(svg);

  function selectedNode() {
    return project.chains.nodes.find((node) => node.id === selectedId) || null;
  }

  function addNode(type) {
    const rect = canvasHost.getBoundingClientRect();
    const x = (rect.width / 2 - view.x) / view.scale - NODE_WIDTH / 2 + Math.random() * 20;
    const y = (rect.height / 2 - view.y) / view.scale - 40 + Math.random() * 20;
    const node = createChainNode(type, Math.round(x), Math.round(y));
    selectedId = node.id;
    selectedEdgeId = null;
    store.update(`Add ${type}`, (next) => {
      next.chains.nodes.push(node);
    });
  }

  function deleteSelection() {
    if (selectedEdgeId) {
      const id = selectedEdgeId;
      selectedEdgeId = null;
      store.update("Delete connection", (next) => {
        next.chains.connections = next.chains.connections.filter((edge) => edge.id !== id);
      });
      return;
    }
    if (!selectedId) return;
    const id = selectedId;
    selectedId = null;
    store.update("Delete node", (next) => {
      next.chains.nodes = next.chains.nodes.filter((node) => node.id !== id);
      next.chains.connections = next.chains.connections.filter((edge) => edge.from.node !== id && edge.to.node !== id);
    });
  }

  function pasteNode() {
    if (!clipboard) return;
    const node = createChainNode(clipboard.type, clipboard.x + 28, clipboard.y + 28);
    node.params = structuredClone(clipboard.params);
    selectedId = node.id;
    store.update("Paste node", (next) => {
      next.chains.nodes.push(node);
    });
  }

  function renderPalette() {
    palette.replaceChildren();
    for (const category of NODE_CATEGORIES) {
      const group = el("div", { class: "palette-section" }, el("h3", { text: category[getLanguage()] || category.en }));
      const list = el("div", { class: "palette-list" });
      for (const [type, def] of Object.entries(NODE_DEFS)) {
        if (def.category !== category.id) continue;
        list.append(
          el("button", { type: "button", class: `palette-item chain-palette-item category-${category.id}`, onclick: () => addNode(type) },
            el("span", { class: "palette-icon", text: categoryGlyph(category.id) }),
            el("span", { text: def.title[getLanguage()] || def.title.en }),
          ),
        );
      }
      group.append(list);
      palette.append(group);
    }
  }

  function renderCanvas() {
    const width = Math.max(320, canvasHost.clientWidth || 800);
    const height = Math.max(240, canvasHost.clientHeight || 600);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren();

    const defs = svgEl("defs", {},
      svgEl("pattern", { id: "chain-grid", width: 24, height: 24, patternUnits: "userSpaceOnUse" },
        svgEl("path", { class: "chain-grid-line", d: "M 24 0 L 0 0 0 24", fill: "none" }),
      ),
    );
    svg.append(defs);
    svg.append(svgEl("rect", { class: "chain-bg", width, height, fill: "url(#chain-grid)" }));

    const world = svgEl("g", { class: "chain-world", transform: `translate(${view.x},${view.y}) scale(${view.scale})` });

    const edgeLayer = svgEl("g", { class: "edge-layer" });
    for (const edge of project.chains.connections) {
      const fromNode = project.chains.nodes.find((node) => node.id === edge.from.node);
      const toNode = project.chains.nodes.find((node) => node.id === edge.to.node);
      if (!fromNode || !toNode) continue;
      const from = portPosition(fromNode, edge.from.port, "out");
      const to = portPosition(toNode, edge.to.port, "in");
      edgeLayer.append(
        svgEl("g", { class: `chain-edge${selectedEdgeId === edge.id ? " is-selected" : ""}`, "data-edge-id": edge.id },
          svgEl("path", { class: "edge-hit", d: edgePath(from, to) }),
          svgEl("path", { class: "edge-line", d: edgePath(from, to) }),
        ),
      );
    }
    world.append(edgeLayer);

    const nodeLayer = svgEl("g", { class: "node-layer" });
    for (const node of project.chains.nodes) {
      nodeLayer.append(renderNode(node));
    }
    world.append(nodeLayer);

    if (connecting) {
      const from = portPosition(connecting.node, connecting.port, "out");
      world.append(svgEl("path", { class: "temp-edge", d: edgePath(from, { x: connecting.x, y: connecting.y }) }));
    }

    svg.append(world);
    if (project.chains.nodes.length === 0) {
      svg.append(svgEl("text", { class: "chain-empty", x: width / 2, y: height / 2, "text-anchor": "middle" }, t("chains.paletteHint")));
    }
    zoomLabel.textContent = `${Math.round(view.scale * 100)}%`;
    countLabel.textContent = t("chains.nodeCount", { nodes: project.chains.nodes.length, edges: project.chains.connections.length });
  }

  function renderNode(node) {
    const def = NODE_DEFS[node.type];
    const height = nodeHeight(node);
    const group = svgEl("g", {
      class: `chain-node category-${def?.category || "action"}${selectedId === node.id ? " is-selected" : ""}`,
      "data-node-id": node.id,
      transform: `translate(${node.x},${node.y})`,
    });
    group.append(svgEl("rect", { class: "node-box", width: NODE_WIDTH, height, rx: 6 }));
    group.append(svgEl("path", {
      class: "node-header",
      d: `M 0 6 Q 0 0 6 0 H ${NODE_WIDTH - 6} Q ${NODE_WIDTH} 0 ${NODE_WIDTH} 6 V ${HEADER_H} H 0 Z`,
    }));
    group.append(svgEl("text", { class: "node-title", x: 12, y: 23 }, nodeTitle(node, getLanguage())));
    const subtitle = nodeSubtitle(node);
    if (subtitle) group.append(svgEl("text", { class: "node-subtitle", x: 12, y: 35 }, subtitle));

    (def?.inputs || []).forEach((port, index) => {
      const y = portY(index);
      group.append(svgEl("circle", { class: "port-visual", cx: 0, cy: y, r: 4 }));
      group.append(svgEl("circle", {
        class: "port-hit",
        cx: 0, cy: y, r: 10,
        role: "button", tabindex: "0",
        "aria-label": `input ${port}`,
        "data-node": node.id, "data-port": port, "data-direction": "in",
      }));
      group.append(svgEl("text", { class: "port-label", x: 10, y: y + 4 }, PORT_LABELS[port]?.[getLanguage()] || port));
    });
    (def?.outputs || []).forEach((port, index) => {
      const y = portY(index);
      group.append(svgEl("circle", { class: "port-visual", cx: NODE_WIDTH, cy: y, r: 4 }));
      group.append(svgEl("circle", {
        class: "port-hit",
        cx: NODE_WIDTH, cy: y, r: 10,
        role: "button", tabindex: "0",
        "aria-label": `output ${port}`,
        "data-node": node.id, "data-port": port, "data-direction": "out",
      }));
      group.append(svgEl("text", { class: "port-label port-label-out", x: NODE_WIDTH - 10, y: y + 4 }, PORT_LABELS[port]?.[getLanguage()] || port));
    });
    return group;
  }

  function renderInspector() {
    inspector.replaceChildren();
    const node = selectedNode();
    if (!node) {
      inspector.append(el("p", { class: "empty-note", text: t("chains.noSelection") }));
      renderSummary();
      return;
    }
    const def = NODE_DEFS[node.type];
    inspector.append(
      el("div", { class: "inspector-head" },
        el("span", { class: `type-pill category-${def.category}`, text: def.title[getLanguage()] || def.title.en }),
        el("code", { class: "node-id", text: node.id }),
      ),
      el("div", { class: "row-actions" },
        button(t("chains.duplicateNode"), () => {
          clipboard = structuredClone(node);
          pasteNode();
        }, "secondary"),
        button(t("chains.deleteNode"), deleteSelection, "danger"),
      ),
    );
    for (const field of def.fields) {
      if (field.showIf) {
        const current = node.params?.[field.showIf.field];
        if (current !== field.showIf.equals) continue;
      }
      inspector.append(labeled(fieldLabel(field), fieldEditor(field, node)));
    }
    if (node.type === "event" && node.params?.sourceId) {
      const sourceNode = findNode(project.designer.root, node.params.sourceId);
      if (sourceNode && !componentSupportsEvent(sourceNode.type, node.params.event)) {
        inspector.append(el("p", { class: "warning-note", text: t("chains.eventUnsupported") }));
      }
    }
    renderSummary();
  }

  function renderSummary() {
    const permissions = inferPermissions(project.chains);
    const result = validation || validateChainGraph(project.chains, project.designer.root);
    const summary = el("section", { class: "inspector-section" },
      el("h3", { text: t("chains.permissions") }),
      permissions.length
        ? el("ul", { class: "permission-list" }, ...permissions.map((permission) =>
            el("li", {}, el("code", { text: permission.id }), el("span", { class: "muted", text: ` ${permissionReason(permission.id, permission.reason)}` })),
          ))
        : el("p", { class: "muted small", text: t("chains.noPermissions") }),
      el("h3", { text: t("chains.validate") }),
      el("div", { class: "validation-box" },
        result.errors.length
          ? el("ul", { class: "error-list" }, ...result.errors.map((message) => el("li", { text: message })))
          : el("p", { class: "ok-note", text: t("chains.valid") }),
        result.warnings.length
          ? el("ul", { class: "warning-list" }, ...result.warnings.map((message) => el("li", { text: message })))
          : null,
      ),
      el("div", { class: "row-actions" },
        button(t("chains.validate"), () => {
          validation = validateChainGraph(project.chains, project.designer.root);
          renderInspector();
        }, "secondary"),
        button(t("chains.mermaid"), async () => {
          try {
            await copyText(chainToMermaid(project.chains));
            ctx.toast(t("chains.mermaidCopied"));
          } catch (error) {
            ctx.toast(t("toast.error", { message: error.message }), "error");
          }
        }, "secondary"),
      ),
    );
    inspector.append(summary);
  }

  function fieldLabel(field) {
    const map = {
      event: "chains.eventType",
      sourceId: "chains.source",
      interval: "chains.interval",
      code: "chains.key",
      text: "chains.text",
      dx: "X",
      dy: "Y",
      button: "chains.button",
      down: "chains.down",
      ms: "chains.ms",
      name: "chains.varName",
      value: "chains.value",
      hold: "chains.hold",
      left: "chains.left",
      op: "chains.operator",
      right: "chains.right",
      count: "chains.count",
      message: "chains.message",
      group: "chains.callGroup",
    };
    return field.label || t(map[field.key] || "common.value");
  }

  function fieldEditor(field, node) {
    const value = node.params?.[field.key];
    const set = (next) => store.update("Edit node", (state) => {
      const target = state.chains.nodes.find((item) => item.id === node.id);
      if (target) target.params[field.key] = next;
    });
    switch (field.type) {
      case "event": {
        const sourceNode = node.params?.sourceId ? findNode(project.designer.root, node.params.sourceId) : null;
        const supported = sourceNode ? eventsForComponent(sourceNode.type) : Object.keys(EVENT_TYPES);
        const ids = [...supported];
        if (value && !ids.includes(value)) ids.unshift(value);
        return selectInput(
          ids.map((id) => ({
            value: id,
            label: `${EVENT_TYPES[id]?.[getLanguage()] || EVENT_TYPES[id]?.en || id}${supported.includes(id) ? "" : " ⚠"}`,
          })),
          value,
          set,
        );
      }
      case "component": {
        const options = [{ value: "", label: t("chains.allSources") }, ...collectComponentOptions(project.designer.root).map((item) => ({ value: item.id, label: `${item.name} (${item.type})` }))];
        return selectInput(options, value || "", set);
      }
      case "key":
        return selectInput(KEY_NAMES, value, set);
      case "text":
        return textInput(value, set);
      case "number":
        return numberInput(value, set, { min: 0, max: 3600000 });
      case "value":
        return valueEditor(value || valueRef(), set, { asText: field.key === "text" });
      case "select":
        return selectInput(
          (field.options || []).map((item) => (typeof item === "string"
            ? item
            : { value: item.value, label: item.labelKey ? t(item.labelKey) : item.label })),
          value,
          set,
        );
      case "boolean":
        return el("input", { type: "checkbox", checked: !!value, onchange: (event) => set(event.target.checked) });
      case "variableName":
        return textInput(value, set, "var1");
      case "group": {
        const groups = getGroupOptions(project.chains);
        if (!groups.length) return el("p", { class: "muted small", text: t("chains.noGroups") });
        return selectInput(groups, value || groups[0], set);
      }
      default:
        return textInput(value, set);
    }
  }

  function valueEditor(inputRef, set, { asText = false } = {}) {
    const ref = typeof inputRef === "object" && inputRef !== null ? inputRef : { mode: "literal", value: inputRef };
    const mode = ref.mode || "literal";
    const wrap = el("div", { class: "value-editor" });
    wrap.append(
      selectInput(
        [
          { value: "literal", label: t("chains.mode.literal") },
          { value: "event", label: t("chains.mode.event") },
          { value: "variable", label: t("chains.mode.variable") },
        ],
        mode,
        (nextMode) => {
          if (nextMode === "event") set(valueRef("event", ref.path || EVENT_PAYLOAD_FIELDS[0]));
          else if (nextMode === "variable") set(valueRef("variable", ref.name || "var1"));
          else set(valueRef("literal", typeof ref.value === "number" ? ref.value : ""));
        },
      ),
    );
    if (mode === "literal") {
      wrap.append(textInput(String(ref.value ?? ""), (text) => {
        const number = Number(text);
        set(valueRef("literal", !asText && text.trim() !== "" && Number.isFinite(number) ? number : text));
      }));
    } else if (mode === "event") {
      wrap.append(selectInput(EVENT_PAYLOAD_FIELDS, ref.path || EVENT_PAYLOAD_FIELDS[0], (path) => set(valueRef("event", path))));
    } else {
      wrap.append(textInput(ref.name || "var1", (name) => set(valueRef("variable", name)), "var1"));
    }
    return wrap;
  }

  function applyView() {
    const world = svg.querySelector(".chain-world");
    if (world) world.setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.scale})`);
    zoomLabel.textContent = `${Math.round(view.scale * 100)}%`;
  }

  function toWorld(clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    return { x: (clientX - rect.left - view.x) / view.scale, y: (clientY - rect.top - view.y) / view.scale };
  }

  svg.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (target.closest?.(".port-hit")) return;
    const nodeGroup = target.closest?.("[data-node-id]");
    if (nodeGroup) {
      const id = nodeGroup.getAttribute("data-node-id");
      selectedId = id;
      selectedEdgeId = null;
      svg.querySelectorAll(".chain-node").forEach((group) => {
        group.classList.toggle("is-selected", group.getAttribute("data-node-id") === id);
      });
      renderInspector();
      const node = project.chains.nodes.find((item) => item.id === id);
      if (!node) return;
      event.preventDefault();
      dragging = {
        id,
        element: nodeGroup,
        startX: event.clientX,
        startY: event.clientY,
        originX: node.x,
        originY: node.y,
        x: node.x,
        y: node.y,
        moved: false,
      };
      return;
    }
    const edge = target.closest?.("[data-edge-id]");
    if (edge) {
      selectedEdgeId = edge.getAttribute("data-edge-id");
      selectedId = null;
      renderCanvas();
      renderInspector();
      return;
    }
    panning = { startX: event.clientX, startY: event.clientY, originX: view.x, originY: view.y };
    svg.setPointerCapture?.(event.pointerId);
  });

  svg.addEventListener("pointerdown", (event) => {
    const hit = event.target.closest?.(".port-hit");
    if (!hit || hit.getAttribute("data-direction") !== "out") return;
    event.preventDefault();
    event.stopPropagation();
    const nodeId = hit.getAttribute("data-node");
    const port = hit.getAttribute("data-port");
    const node = project.chains.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const world = toWorld(event.clientX, event.clientY);
    connecting = { node, port, x: world.x, y: world.y };
    renderCanvas();
  });

  window.addEventListener("pointermove", (event) => {
    if (panning) {
      view.x = panning.originX + (event.clientX - panning.startX);
      view.y = panning.originY + (event.clientY - panning.startY);
      applyView();
    } else if (dragging) {
      const dx = (event.clientX - dragging.startX) / view.scale;
      const dy = (event.clientY - dragging.startY) / view.scale;
      if (Math.abs(dx) + Math.abs(dy) > 2) dragging.moved = true;
      dragging.x = Math.round(dragging.originX + dx);
      dragging.y = Math.round(dragging.originY + dy);
      dragging.element.setAttribute("transform", `translate(${dragging.x},${dragging.y})`);
    } else if (connecting) {
      const world = toWorld(event.clientX, event.clientY);
      connecting.x = world.x;
      connecting.y = world.y;
      const temp = svg.querySelector(".temp-edge");
      if (temp) {
        const from = portPosition(connecting.node, connecting.port, "out");
        temp.setAttribute("d", edgePath(from, { x: connecting.x, y: connecting.y }));
      }
    }
  });

  window.addEventListener("pointerup", (event) => {
    if (panning) {
      panning = null;
    } else if (dragging) {
      const finished = dragging;
      dragging = null;
      if (finished.moved) {
        store.update("Move node", (next) => {
          const node = next.chains.nodes.find((item) => item.id === finished.id);
          if (node) { node.x = finished.x; node.y = finished.y; }
        });
      }
    } else if (connecting) {
      const current = connecting;
      connecting = null;
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const target = under?.closest?.(".port-hit");
      if (target && target.getAttribute("data-direction") === "in") {
        const toNode = target.getAttribute("data-node");
        const toPort = target.getAttribute("data-port");
        if (toNode !== current.node.id) {
          const taken = project.chains.connections.some((edge) => edge.to.node === toNode && edge.to.port === toPort);
          const outgoing = project.chains.connections.some((edge) => edge.from.node === current.node.id && edge.from.port === current.port);
          if (taken || outgoing) {
            ctx.toast(t("chains.connectHint"), "error");
          } else {
            store.update("Connect nodes", (next) => {
              next.chains.connections.push({
                id: newId("e"),
                from: { node: current.node.id, port: current.port },
                to: { node: toNode, port: toPort },
              });
            });
          }
        }
      }
      renderCanvas();
    }
  });

  svg.addEventListener("wheel", (event) => {
    event.preventDefault();
    const rect = svg.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const worldX = (mx - view.x) / view.scale;
    const worldY = (my - view.y) / view.scale;
    const factor = event.deltaY < 0 ? 1.1 : 0.9;
    view.scale = clamp(view.scale * factor, 0.25, 2.5);
    view.x = mx - worldX * view.scale;
    view.y = my - worldY * view.scale;
    applyView();
  }, { passive: false });

  const onKeyDown = (event) => {
    const tag = event.target?.tagName?.toLowerCase();
    if (["input", "textarea", "select"].includes(tag) || event.target?.isContentEditable) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelection();
    } else if (event.key === "Escape") {
      connecting = null;
      selectedId = null;
      selectedEdgeId = null;
      renderCanvas();
      renderInspector();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c" && selectedNode()) {
      clipboard = structuredClone(selectedNode());
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
      event.preventDefault();
      pasteNode();
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d" && selectedNode()) {
      event.preventDefault();
      clipboard = structuredClone(selectedNode());
      pasteNode();
    }
  };
  window.addEventListener("keydown", onKeyDown);

  const resizeObserver = new ResizeObserver(() => renderCanvas());
  resizeObserver.observe(canvasHost);

  renderPalette();
  renderCanvas();
  renderInspector();

  return () => {
    unsubscribe();
    resizeObserver.disconnect();
    window.removeEventListener("keydown", onKeyDown);
  };
}

function categoryGlyph(category) {
  return { event: "⚡", action: "▶", flow: "◆", variable: "𝑥", group: "⇄" }[category] || "•";
}
