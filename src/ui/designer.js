import { t, getLanguage } from "../lib/i18n.js";
import {
  CONTAINER_TYPES,
  PALETTE_COMPONENT_TYPES,
  TYPE_LABELS,
  createNode,
  isContainer,
  renderTree,
} from "../core/layout.js";
import { DESIGNER_CANVAS_CSS } from "../core/input-css.js";
import { dataUrlFor } from "../core/codegen.js";
import { duplicateNode, findNode, findParent, insertChild, removeNode } from "../core/tree.js";
import { eventsForComponent } from "../core/component-events.js";
import { clamp } from "../core/util.js";
import { requestFocus, takeFocus } from "./navigation.js";
import { maybeShowComponentGuide, openComponentGuide } from "./guide.js";
import {
  button,
  colorInput,
  el,
  labeled,
  numberInput,
  selectInput,
  textInput,
} from "./dom.js";

const MODES = ["fill", "fixed", "percent", "content"];

export function mount(container, ctx) {
  const { store, project } = ctx;
  let selectedId = project.designer.root.id;
  let drag = null;

  const unsubscribe = store.subscribe((_, reason) => {
    if (reason === "save-state") return;
    renderAll();
  });

  const palette = el("div", { class: "panel-scroll" });
  const tree = el("div", { class: "tree" });
  const inspector = el("div", { class: "panel-scroll inspector" });
  const stage = el("div", { class: "designer-stage" });
  const host = el("div", { class: "designer-canvas-host" });
  const shadow = host.attachShadow({ mode: "open" });
  const toolbar = el("div", { class: "canvas-toolbar" });

  stage.append(host);

  container.append(
    el("section", { class: "view designer-view" },
      el("div", { class: "workbench" },
        el("aside", { class: "panel panel-left" },
          el("div", { class: "panel-head" }, el("h2", { text: t("designer.title") })),
          palette,
          el("div", { class: "panel-head" }, el("h2", { text: t("designer.tree") })),
          tree,
        ),
        el("div", { class: "canvas-column" }, toolbar, stage),
        el("aside", { class: "panel panel-right" },
          el("div", { class: "panel-head" }, el("h2", { text: t("designer.inspector") })),
          inspector,
        ),
      ),
    ),
  );

  function selectedNode() {
    return findNode(project.designer.root, selectedId) || project.designer.root;
  }

  function targetContainer() {
    const node = selectedNode();
    if (isContainer(node.type)) return node;
    return findParent(project.designer.root, node.id) || project.designer.root;
  }

  function updateNode(label, fn) {
    store.update(label, (next) => {
      const node = findNode(next.designer.root, selectedId);
      if (node) fn(node, next);
    });
  }

  function addNode(type) {
    const parent = targetContainer();
    if (!isContainer(parent.type)) {
      ctx.toast(t("toast.containerOnly"), "error");
      return;
    }
    const lang = getLanguage();
    const node = createNode(type, TYPE_LABELS[type][lang] || TYPE_LABELS[type].en);
    if (parent.type === "free") {
      node.layout = { x: 16 + (parent.children.length % 8) * 10, y: 16 + (parent.children.length % 8) * 10 };
    }
    selectedId = node.id;
    store.update(`Add ${type}`, (next) => {
      const target = findNode(next.designer.root, parent.id);
      insertChild(target, node);
    });
    maybeShowComponentGuide(type);
  }

  function deleteSelected() {
    if (selectedId === project.designer.root.id) return;
    const id = selectedId;
    const parent = findParent(project.designer.root, id);
    selectedId = parent?.id || project.designer.root.id;
    store.update("Delete node", (next) => {
      removeNode(next.designer.root, id);
    });
  }

  function duplicateSelected() {
    if (selectedId === project.designer.root.id) return;
    const node = selectedNode();
    const parent = findParent(project.designer.root, selectedId);
    if (!parent) return;
    const copy = duplicateNode(node);
    const index = parent.children.findIndex((child) => child.id === node.id) + 1;
    selectedId = copy.id;
    store.update("Duplicate node", (next) => {
      const nextParent = findNode(next.designer.root, parent.id);
      insertChild(nextParent, copy, index);
    });
  }

  function moveSelected(delta) {
    const parent = findParent(project.designer.root, selectedId);
    if (!parent) return;
    const index = parent.children.findIndex((child) => child.id === selectedId);
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= parent.children.length) return;
    store.update("Reorder node", (next) => {
      const nextParent = findNode(next.designer.root, parent.id);
      const [item] = nextParent.children.splice(index, 1);
      nextParent.children.splice(nextIndex, 0, item);
    });
  }

  function renderPalette() {
    palette.replaceChildren();
    const section = (title, types) => {
      const grid = el("div", { class: "palette-grid" });
      for (const type of types) {
        grid.append(
          el("button", {
            type: "button",
            class: "palette-item",
            onclick: () => addNode(type),
          },
            el("span", { class: "palette-icon", text: paletteGlyph(type) }),
            el("span", { text: TYPE_LABELS[type][getLanguage()] || TYPE_LABELS[type].en }),
          ),
        );
      }
      palette.append(el("div", { class: "palette-section" }, el("h3", { text: title }), grid));
    };
    section(t("designer.addContainer"), CONTAINER_TYPES);
    section(t("designer.addComponent"), PALETTE_COMPONENT_TYPES);
  }

  function renderTreePanel() {
    tree.replaceChildren();
    const row = (node, depth) => {
      const item = el("button", {
        type: "button",
        class: `tree-row${node.id === selectedId ? " is-selected" : ""}`,
        style: { paddingLeft: `${8 + depth * 14}px` },
        onclick: () => {
          selectedId = node.id;
          renderAll();
        },
      },
        el("span", { class: `tree-glyph type-${node.type}`, text: paletteGlyph(node.type) }),
        el("span", { class: "tree-name", text: node.name || node.type }),
        el("span", { class: "tree-type", text: TYPE_LABELS[node.type]?.[getLanguage()] || node.type }),
      );
      const wrap = el("div", {}, item);
      for (const child of node.children || []) wrap.append(row(child, depth + 1));
      return wrap;
    };
    tree.append(row(project.designer.root, 0));
  }

  function renderCanvas() {
    const viewport = project.designer.viewport;
    const logicalWidth = Math.max(120, Number(viewport.width) || 400);
    const logicalHeight = Math.max(120, Number(viewport.height) || 460);
    const availWidth = Math.max(120, stage.clientWidth - 32);
    const availHeight = Math.max(120, stage.clientHeight - 32);
    const scale = clamp(Math.min(availWidth / logicalWidth, availHeight / logicalHeight), 0.1, 2);

    const frame = renderTree(project.designer.root, {
      mode: "designer",
      assetResolver: (assetId) => {
        const asset = ctx.assets.get(assetId);
        return asset?.data ? dataUrlFor(asset.meta?.mime || "application/octet-stream", asset.data) : "";
      },
    });

    shadow.innerHTML = `<style>${DESIGNER_CANVAS_CSS}
      .designer-canvas-frame { width:${logicalWidth}px; height:${logicalHeight}px; transform: scale(${scale}); transform-origin: top left; background:#0b1120; }
      .designer-scale-wrap { width:${logicalWidth * scale}px; height:${logicalHeight * scale}px; }
      .designer-canvas-frame [data-node-id] { pointer-events: auto; }
    </style><div class="designer-scale-wrap"><div class="designer-canvas-frame">${frame}</div></div>`;

    shadow.querySelectorAll("[data-node-id]").forEach((node) => {
      node.classList.toggle("is-selected", node.getAttribute("data-node-id") === selectedId);
    });
    toolbar.replaceChildren(
      el("span", { class: "muted small", text: `${logicalWidth}×${logicalHeight} · ${Math.round(scale * 100)}%` }),
      el("span", { class: "spacer" }),
    );
  }

  function renderInspector() {
    inspector.replaceChildren();
    const node = selectedNode();
    const parent = findParent(project.designer.root, node.id);
    inspector.append(
      el("div", { class: "inspector-head" },
        el("span", { class: `type-pill type-${node.type}`, text: TYPE_LABELS[node.type]?.[getLanguage()] || node.type }),
        el("button", {
          type: "button",
          class: "icon-button",
          title: t("guide.open"),
          "aria-label": t("guide.open"),
          onclick: () => openComponentGuide(node.type, { force: true }),
        }, "?"),
        el("code", { class: "node-id", text: node.id }),
      ),
      labeled(t("common.name"), textInput(node.name, (value) => updateNode("Rename node", (target) => { target.name = value; }))),
    );
    if (node.type === "progress") inspector.append(el("p", { class: "warning-note", text: t("designer.progressLimited") }));
    if (node.type === "joystick") inspector.append(el("p", { class: "warning-note", text: t("designer.joystickExperimental") }));

    const actions = el("div", { class: "row-actions" },
      button(t("designer.duplicateNode"), duplicateSelected, "secondary"),
      button(t("designer.moveUp"), () => moveSelected(-1), "secondary"),
      button(t("designer.moveDown"), () => moveSelected(1), "secondary"),
      node.id === project.designer.root.id ? null : button(t("designer.deleteNode"), deleteSelected, "danger"),
    );
    inspector.append(actions);

    if (eventsForComponent(node.type).length) {
      const eventNodes = project.chains.nodes.filter((item) => item.type === "event" && item.params?.sourceId === node.id);
      inspector.append(
        el("section", { class: "inspector-section" },
          el("h3", { text: t("designer.chainUsage") }),
          el("p", { class: "muted small", text: eventNodes.length ? t("designer.chainCount", { count: eventNodes.length }) : t("designer.chainNone") }),
          button(t("designer.openChains"), () => {
            requestFocus({ view: "chains", sourceId: node.id });
            location.hash = "#/chains";
          }, "secondary small-button"),
        ),
      );
    }

    if (parent?.type === "free") {
      const section = el("section", { class: "inspector-section" }, el("h3", { text: t("designer.layout") }));
      section.append(
        el("div", { class: "field-row" },
          labeled(t("designer.x"), numberInput(node.layout?.x || 0, (value) => updateNode("Move node", (target) => { target.layout = target.layout || {}; target.layout.x = value; }))),
          labeled(t("designer.y"), numberInput(node.layout?.y || 0, (value) => updateNode("Move node", (target) => { target.layout = target.layout || {}; target.layout.y = value; }))),
        ),
      );
      inspector.append(section);
    }

    const sizeSection = el("section", { class: "inspector-section" }, el("h3", { text: t("common.size") }));
    sizeSection.append(dimensionEditor("width", node.style.width), dimensionEditor("height", node.style.height));
    inspector.append(sizeSection);

    const styleSection = el("section", { class: "inspector-section" }, el("h3", { text: t("designer.appearance") }));
    styleSection.append(
      el("div", { class: "field-row" },
        labeled(t("designer.padding"), numberInput(node.style.padding, (value) => updateNode("Padding", (target) => { target.style.padding = value; }), { min: 0, max: 200 })),
        labeled(t("designer.gap"), numberInput(node.style.gap, (value) => updateNode("Gap", (target) => { target.style.gap = value; }), { min: 0, max: 200 })),
      ),
      el("div", { class: "field-row" },
        labeled(t("designer.radius"), numberInput(node.style.radius, (value) => updateNode("Radius", (target) => { target.style.radius = value; }), { min: 0, max: 400 })),
        labeled(t("designer.fontSize"), numberInput(node.style.fontSize, (value) => updateNode("Font size", (target) => { target.style.fontSize = value; }), { min: 6, max: 96 })),
      ),
      el("div", { class: "field-row" },
        labeled(t("designer.background"), colorInput(node.style.background, (value) => updateNode("Background", (target) => { target.style.background = value; }))),
        labeled(t("designer.color"), colorInput(node.style.color, (value) => updateNode("Text color", (target) => { target.style.color = value; }))),
      ),
    );
    if (node.type === "grid") {
      styleSection.append(labeled(t("designer.columns"), numberInput(node.style.columns, (value) => updateNode("Columns", (target) => { target.style.columns = value; }), { min: 1, max: 12 })));
    }
    if (["vertical", "horizontal", "grid"].includes(node.type)) {
      styleSection.append(
        el("div", { class: "field-row" },
          labeled(t("designer.align"),
            selectInput(
              [
                { value: "stretch", label: t("designer.alignOption.stretch") },
                { value: "flex-start", label: t("designer.alignOption.start") },
                { value: "center", label: t("designer.alignOption.center") },
                { value: "flex-end", label: t("designer.alignOption.end") },
              ],
              node.style.align,
              (value) => updateNode("Align", (target) => { target.style.align = value; }),
            )),
          labeled(t("designer.justify"),
            selectInput(
              [
                { value: "flex-start", label: t("designer.justifyOption.start") },
                { value: "center", label: t("designer.justifyOption.center") },
                { value: "flex-end", label: t("designer.justifyOption.end") },
                { value: "space-between", label: t("designer.justifyOption.between") },
                { value: "space-around", label: t("designer.justifyOption.around") },
              ],
              node.style.justify,
              (value) => updateNode("Justify", (target) => { target.style.justify = value; }),
            )),
        ),
      );
    }
    inspector.append(styleSection);

    if (node.id === project.designer.root.id) {
      const viewport = project.designer.viewport;
      inspector.append(
        el("section", { class: "inspector-section" },
          el("h3", { text: t("designer.viewport") }),
          el("div", { class: "field-row" },
            labeled(t("designer.width"), numberInput(viewport.width, (value) => store.update("Viewport", (next) => { next.designer.viewport.width = clamp(value, 120, 4000); }))),
            labeled(t("designer.height"), numberInput(viewport.height, (value) => store.update("Viewport", (next) => { next.designer.viewport.height = clamp(value, 120, 4000); }))),
          ),
        ),
      );
    }

    const propFields = propEditors(node);
    if (propFields.length) {
      inspector.append(el("section", { class: "inspector-section" }, el("h3", { text: t("designer.props") }), ...propFields));
    }
  }

  function dimensionEditor(axis, dim) {
    const current = dim || { mode: "fill", value: 100 };
    const valueInput = numberInput(current.value, (value) => updateNode("Size", (target) => {
      target.style[axis] = { mode: target.style[axis]?.mode || "fixed", value };
    }), { min: 0, max: 100000 });
    valueInput.disabled = !["fixed", "percent"].includes(current.mode);
    return el("div", { class: "dimension-row" },
      el("span", { class: "field-label", text: t(axis === "width" ? "designer.width" : "designer.height") }),
      selectInput(
        MODES.map((mode) => ({ value: mode, label: t(`designer.mode.${mode}`) })),
        current.mode,
        (mode) => updateNode("Size", (target) => {
          target.style[axis] = { mode, value: target.style[axis]?.value ?? 100 };
        }),
      ),
      valueInput,
    );
  }

  function propEditors(node) {
    const fields = [];
    const add = (label, control) => fields.push(labeled(label, control));
    const update = (label, fn) => updateNode(label, (target) => fn(target.props));
    switch (node.type) {
      case "button":
        add(t("chains.text"), textInput(node.props.label, (value) => update("Button label", (props) => { props.label = value; })));
        break;
      case "label":
        add(t("chains.text"), textInput(node.props.text, (value) => update("Label text", (props) => { props.text = value; })));
        add(t("designer.align"), selectInput(
          [
            { value: "left", label: t("designer.textAlign.left") },
            { value: "center", label: t("designer.textAlign.center") },
            { value: "right", label: t("designer.textAlign.right") },
          ],
          node.props.align || "left",
          (value) => update("Label align", (props) => { props.align = value; }),
        ));
        break;
      case "slider":
        fields.push(el("div", { class: "field-row" },
          labeled(t("designer.min"), numberInput(node.props.min, (value) => update("Slider", (props) => { props.min = value; }))),
          labeled(t("designer.max"), numberInput(node.props.max, (value) => update("Slider", (props) => { props.max = value; }))),
        ));
        fields.push(el("div", { class: "field-row" },
          labeled(t("designer.step"), numberInput(node.props.step, (value) => update("Slider", (props) => { props.step = value; }), { min: 0.0001 })),
          labeled(t("common.value"), numberInput(node.props.value, (value) => update("Slider", (props) => { props.value = value; }))),
        ));
        break;
      case "switch":
        add(t("chains.text"), textInput(node.props.label, (value) => update("Switch label", (props) => { props.label = value; })));
        add(t("common.value"), el("input", { type: "checkbox", checked: !!node.props.checked, onchange: (event) => update("Switch", (props) => { props.checked = event.target.checked; }) }));
        break;
      case "text-input":
        add(t("chains.text"), textInput(node.props.placeholder, (value) => update("Placeholder", (props) => { props.placeholder = value; })));
        add(t("designer.maxLength"), numberInput(node.props.maxLength, (value) => update("Max length", (props) => { props.maxLength = value; }), { min: 1, max: 512 }));
        break;
      case "touchpad":
        add(t("chains.text"), textInput(node.props.hint, (value) => update("Touchpad hint", (props) => { props.hint = value; })));
        break;
      case "progress":
        fields.push(el("div", { class: "field-row" },
          labeled(t("common.value"), numberInput(node.props.value, (value) => update("Progress", (props) => { props.value = value; }))),
          labeled("max", numberInput(node.props.max, (value) => update("Progress", (props) => { props.max = value; }))),
        ));
        break;
      case "image": {
        const assetOptions = [{ value: "", label: t("common.none") }, ...Object.values(project.assets).map((asset) => ({ value: asset.id, label: asset.name }))];
        add(t("export.icon"), selectInput(assetOptions, node.props.assetId || "", (value) => update("Image asset", (props) => { props.assetId = value || null; })));
        add(t("designer.alt"), textInput(node.props.alt, (value) => update("Image alt", (props) => { props.alt = value; })));
        add(t("designer.fit"), selectInput(
          [
            { value: "contain", label: t("designer.imageFit.contain") },
            { value: "cover", label: t("designer.imageFit.cover") },
            { value: "fill", label: t("designer.imageFit.fill") },
          ],
          node.props.fit || "contain",
          (value) => update("Image fit", (props) => { props.fit = value; }),
        ));
        break;
      }
      default:
        break;
    }
    return fields;
  }

  function renderAll() {
    renderPalette();
    renderTreePanel();
    renderCanvas();
    renderInspector();
  }

  // Selection and drag inside the shadow tree.
  shadow.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const path = event.composedPath();
    const element = path.find((item) => item instanceof HTMLElement && item.dataset?.nodeId);
    if (!element) return;
    const id = element.dataset.nodeId;
    selectedId = id;
    shadow.querySelectorAll("[data-node-id]").forEach((node) => {
      node.classList.toggle("is-selected", node.getAttribute("data-node-id") === id);
    });
    renderTreePanel();
    renderInspector();

    const parent = findParent(project.designer.root, id);
    if (parent?.type !== "free") return;
    const node = findNode(project.designer.root, id);
    if (!node) return;
    event.preventDefault();
    drag = {
      id,
      element,
      startX: event.clientX,
      startY: event.clientY,
      originX: Number(node.layout?.x) || 0,
      originY: Number(node.layout?.y) || 0,
      x: Number(node.layout?.x) || 0,
      y: Number(node.layout?.y) || 0,
      moved: false,
    };
  });

  const onMove = (event) => {
    if (!drag) return;
    const scale = drag.element.closest(".designer-canvas-frame")?.getBoundingClientRect().width / project.designer.viewport.width || 1;
    const dx = (event.clientX - drag.startX) / scale;
    const dy = (event.clientY - drag.startY) / scale;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
    drag.x = Math.max(0, Math.round(drag.originX + dx));
    drag.y = Math.max(0, Math.round(drag.originY + dy));
    drag.element.style.left = `${drag.x}px`;
    drag.element.style.top = `${drag.y}px`;
  };
  const onUp = () => {
    if (!drag) return;
    const finished = drag;
    drag = null;
    if (finished.moved) {
      store.update("Move node", (next) => {
        const node = findNode(next.designer.root, finished.id);
        if (node) node.layout = { x: finished.x, y: finished.y };
      });
    }
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  const resizeObserver = new ResizeObserver(() => renderCanvas());
  resizeObserver.observe(stage);

  const focus = takeFocus("designer");
  if (focus?.componentId && findNode(project.designer.root, focus.componentId)) {
    selectedId = focus.componentId;
  }
  renderAll();
  tree.querySelector(".tree-row.is-selected")?.scrollIntoView({ block: "nearest" });
  return () => {
    unsubscribe();
    resizeObserver.disconnect();
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
  };
}

function paletteGlyph(type) {
  return {
    vertical: "▥", horizontal: "▤", grid: "▦", free: "◇",
    button: "⬢", label: "T", slider: "◐", switch: "◉", "text-input": "⌨",
    dpad: "✛", joystick: "◎", touchpad: "▭", progress: "▰", image: "▣",
  }[type] || "•";
}
