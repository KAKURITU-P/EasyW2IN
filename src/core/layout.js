import { newId } from "./ids.js";
import { clamp, escapeAttr, escapeHtml } from "./util.js";

export const CONTAINER_TYPES = ["vertical", "horizontal", "grid", "free"];
export const COMPONENT_TYPES = [
  "button",
  "label",
  "slider",
  "switch",
  "text-input",
  "dpad",
  "joystick",
  "touchpad",
  "progress",
  "image",
];
export const NODE_TYPES = [...CONTAINER_TYPES, ...COMPONENT_TYPES];

// Components offered in the palette. The others stay in COMPONENT_TYPES so
// existing projects still load and validate, but they are not offered until
// their behavior is complete.
export const PALETTE_COMPONENT_TYPES = COMPONENT_TYPES.filter(
  (type) => !["joystick", "progress", "image"].includes(type),
);

export const TYPE_LABELS = {
  vertical: { ja: "縦配置", en: "Vertical" },
  horizontal: { ja: "横配置", en: "Horizontal" },
  grid: { ja: "格子配置", en: "Grid" },
  free: { ja: "自由配置", en: "Free" },
  button: { ja: "ボタン", en: "Button" },
  label: { ja: "ラベル", en: "Label" },
  slider: { ja: "スライダー", en: "Slider" },
  switch: { ja: "スイッチ", en: "Switch" },
  "text-input": { ja: "テキスト入力", en: "Text input" },
  dpad: { ja: "十字キー", en: "D-Pad" },
  joystick: { ja: "ジョイスティック", en: "Joystick" },
  touchpad: { ja: "タッチパッド", en: "Touchpad" },
  progress: { ja: "プログレスバー", en: "Progress" },
  image: { ja: "画像", en: "Image" },
};

export function isContainer(type) {
  return CONTAINER_TYPES.includes(type);
}

const DEFAULT_STYLE = {
  width: { mode: "fill", value: 100 },
  height: { mode: "content", value: 48 },
  padding: 8,
  gap: 8,
  background: "#111827",
  color: "#e5e7eb",
  radius: 8,
  fontSize: 14,
  align: "stretch",
  justify: "flex-start",
  columns: 2,
};

const TYPE_PROPS = {
  vertical: {},
  horizontal: {},
  grid: {},
  free: {},
  button: { label: "Button" },
  label: { text: "Label", align: "left" },
  slider: { min: 0, max: 100, step: 1, value: 50 },
  switch: { label: "Switch", checked: false },
  "text-input": { placeholder: "Text", maxLength: 64 },
  dpad: {},
  joystick: {},
  touchpad: { hint: "Touchpad" },
  progress: { value: 40, max: 100 },
  image: { assetId: null, alt: "", fit: "contain" },
};

export function defaultStyle(type) {
  const style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  if (isContainer(type)) {
    style.height = { mode: "content", value: 120 };
    style.background = "transparent";
    style.padding = 8;
  } else {
    style.background = "#1f2937";
    style.color = "#f9fafb";
  }
  if (type === "label" || type === "progress") {
    style.background = "transparent";
    style.padding = 4;
  }
  return style;
}

export function createNode(type, name) {
  if (!NODE_TYPES.includes(type)) throw new Error(`unknown node type: ${type}`);
  return {
    id: newId("n"),
    type,
    name: name || TYPE_LABELS[type].en,
    children: isContainer(type) ? [] : undefined,
    props: JSON.parse(JSON.stringify(TYPE_PROPS[type] || {})),
    style: defaultStyle(type),
    layout: { x: 0, y: 0 },
  };
}

export function createRoot() {
  const root = createNode("vertical", "Root");
  root.style.width = { mode: "fill", value: 100 };
  root.style.height = { mode: "fill", value: 100 };
  root.style.background = "#0b1120";
  root.style.padding = 12;
  root.style.gap = 10;
  return root;
}

const COLOR_RE =
  /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla)\([0-9.,%+\- ]+\)|transparent|currentColor|inherit|none)$/;

export function safeColor(value, fallback = "transparent") {
  const text = String(value ?? "").trim();
  return COLOR_RE.test(text) ? text : fallback;
}

function safeNumber(value, fallback = 0, min = -100000, max = 100000) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}

function dimensionValue(dim) {
  if (!dim) return "auto";
  const value = safeNumber(dim.value, 0, 0, 100000);
  if (dim.mode === "fixed") return `${value}px`;
  if (dim.mode === "percent") return `${clamp(value, 0, 100)}%`;
  return "auto";
}

function applyMainAxis(css, axis, dim) {
  const mode = dim?.mode || "content";
  if (mode === "fill") css.flex = "1 1 0";
  else if (mode === "content") css.flex = "0 0 auto";
  else {
    css[axis] = dimensionValue(dim);
    css.flex = "0 0 auto";
  }
}

function applyCrossAxis(css, axis, dim) {
  const mode = dim?.mode || "content";
  if (mode === "fill") css["align-self"] = "stretch";
  else if (mode === "content") css["align-self"] = "flex-start";
  else css[axis] = dimensionValue(dim);
}

function layoutCss(node, parentType, isRoot) {
  const css = {};
  const width = node.style?.width || { mode: "fill", value: 100 };
  const height = node.style?.height || { mode: "content", value: 48 };

  if (isRoot) {
    css.width = "100%";
    css.height = "100%";
    return css;
  }

  if (parentType === "vertical") {
    applyCrossAxis(css, "width", width);
    applyMainAxis(css, "height", height);
  } else if (parentType === "horizontal") {
    applyMainAxis(css, "width", width);
    applyCrossAxis(css, "height", height);
  } else if (parentType === "grid") {
    css.width = width.mode === "fill" ? "100%" : dimensionValue(width);
    css.height = height.mode === "fill" ? "100%" : dimensionValue(height);
  } else if (parentType === "free") {
    const x = safeNumber(node.layout?.x, 0);
    const y = safeNumber(node.layout?.y, 0);
    css.position = "absolute";
    css.left = `${x}px`;
    css.top = `${y}px`;
    if (width.mode === "fill") css.right = "0";
    else css.width = dimensionValue(width);
    if (height.mode === "fill") css.bottom = "0";
    else css.height = dimensionValue(height);
  }
  return css;
}

function commonCss(node) {
  const style = node.style || {};
  const css = {
    "box-sizing": "border-box",
    "min-width": "0",
    "min-height": "0",
    padding: `${safeNumber(style.padding, 8, 0, 200)}px`,
    gap: `${safeNumber(style.gap, 8, 0, 200)}px`,
    "border-radius": `${safeNumber(style.radius, 8, 0, 400)}px`,
    "font-size": `${safeNumber(style.fontSize, 14, 6, 96)}px`,
    color: safeColor(style.color, "#e5e7eb"),
    background: safeColor(style.background, "transparent"),
  };
  return css;
}

function containerCss(type, node) {
  const style = node.style || {};
  const css = {};
  if (type === "vertical" || type === "horizontal") {
    css.display = "flex";
    css["flex-direction"] = type === "vertical" ? "column" : "row";
    css["align-items"] = ["stretch", "flex-start", "center", "flex-end"].includes(style.align)
      ? style.align
      : "stretch";
    css["justify-content"] = ["flex-start", "center", "flex-end", "space-between", "space-around"]
      .includes(style.justify)
      ? style.justify
      : "flex-start";
  } else if (type === "grid") {
    css.display = "grid";
    css["grid-template-columns"] = `repeat(${clamp(safeNumber(style.columns, 2, 1, 12), 1, 12)}, minmax(0, 1fr))`;
    css["align-items"] = ["stretch", "start", "center", "end"].includes(style.align)
      ? style.align
      : "stretch";
    css["justify-content"] = ["flex-start", "center", "flex-end", "space-between", "space-around"]
      .includes(style.justify)
      ? style.justify
      : "flex-start";
  } else if (type === "free") {
    css.position = "relative";
  }
  return css;
}

function cssText(css) {
  return Object.entries(css)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}:${value}`)
    .join(";");
}

function progressValue(node) {
  const value = safeNumber(node.props?.value, 0);
  const max = Math.max(1, safeNumber(node.props?.max, 100));
  return clamp((value / max) * 100, 0, 100);
}

function renderChildren(node, options, parentType) {
  if (!Array.isArray(node.children) || node.children.length === 0) return "";
  return node.children
    .map((child) => renderNodeHtml(child, options, parentType, false))
    .join("");
}

/**
 * Shared renderer for Designer (static visuals), Preview and Export.
 * All user-provided strings are escaped; no user HTML is interpreted.
 */
export function renderNodeHtml(node, options = {}, parentType = null, isRoot = false) {
  const mode = options.mode || "designer";
  const interactive = mode !== "designer";
  const style = {
    ...commonCss(node),
    ...(isContainer(node.type)
      ? containerCss(node.type, node)
      : ["slider", "text-input"].includes(node.type)
        ? { display: "block" }
        : { display: "flex", "align-items": "center" }),
    ...layoutCss(node, parentType, isRoot),
  };
  const styleText = cssText(style);
  const attrs = `data-node-id="${escapeAttr(node.id)}" style="${escapeAttr(styleText)}"`;
  const label = escapeHtml(node.props?.label ?? node.name ?? "");

  if (isContainer(node.type)) {
    const children = renderChildren(node, options, node.type);
    return `<div class="ew2in-node ew2in-container ew2in-${node.type}" ${attrs}>${children}</div>`;
  }

  switch (node.type) {
    case "button":
      return interactive
        ? `<button type="button" class="ew2in-node ew2in-button" ${attrs} data-component="button">${label}</button>`
        : `<div class="ew2in-node ew2in-button" ${attrs}>${label}</div>`;
    case "label":
      return `<div class="ew2in-node ew2in-label" ${attrs} data-align="${escapeAttr(
        node.props?.align || "left",
      )}">${escapeHtml(node.props?.text ?? "")}</div>`;
    case "slider": {
      const min = safeNumber(node.props?.min, 0);
      const max = Math.max(min + 1, safeNumber(node.props?.max, 100));
      const value = clamp(safeNumber(node.props?.value, 50), min, max);
      const step = Math.max(0.0001, safeNumber(node.props?.step, 1));
      const pct = ((value - min) / (max - min)) * 100;
      return interactive
        ? `<input type="range" class="ew2in-node ew2in-slider" ${attrs} data-component="slider" aria-label="${escapeAttr(node.name || "Slider")}" min="${min}" max="${max}" step="${step}" value="${value}">`
        : `<div class="ew2in-node ew2in-slider" ${attrs}><div class="ew2in-slider-track"><div class="ew2in-slider-fill" style="width:${pct}%"></div><div class="ew2in-slider-thumb" style="left:${pct}%"></div></div></div>`;
    }
    case "switch": {
      const checked = !!node.props?.checked;
      const labelText = escapeHtml(node.props?.label ?? "");
      return `<label class="ew2in-node ew2in-switch" ${attrs} data-component="switch">
        <input type="checkbox" aria-label="${escapeAttr(node.props?.label ?? node.name ?? "Switch")}" ${checked ? "checked" : ""} ${interactive ? "" : "tabindex=\"-1\""}>
        <span class="ew2in-switch-track"><span class="ew2in-switch-thumb"></span></span>
        <span class="ew2in-switch-label">${labelText}</span>
      </label>`;
    }
    case "text-input":
      return interactive
        ? `<input type="text" class="ew2in-node ew2in-text" ${attrs} data-component="text-input" aria-label="${escapeAttr(node.name || "Text input")}" placeholder="${escapeAttr(
            node.props?.placeholder ?? "",
          )}" maxlength="${clamp(safeNumber(node.props?.maxLength, 64, 1, 512), 1, 512)}" autocomplete="off" autocapitalize="off" spellcheck="false">`
        : `<div class="ew2in-node ew2in-text" ${attrs}>${escapeHtml(
            node.props?.placeholder ?? "",
          )}</div>`;
    case "dpad": {
      const names = { up: "Up", down: "Down", left: "Left", right: "Right" };
      const key = (dir, glyph) =>
        interactive
          ? `<div class="ew2in-dpad-key" data-dir="${dir}" role="button" tabindex="0" aria-label="${names[dir]}">${glyph}</div>`
          : `<div class="ew2in-dpad-key" data-dir="${dir}">${glyph}</div>`;
      return `<div class="ew2in-node ew2in-dpad" ${attrs} ${interactive ? 'data-component="dpad" role="group" aria-label="Directional pad"' : ""}>
        <div class="ew2in-dpad-grid">
          ${key("up", "▲")}
          ${key("left", "◀")}
          <div class="ew2in-dpad-center"></div>
          ${key("right", "▶")}
          ${key("down", "▼")}
        </div>
      </div>`;
    }
    case "joystick":
      return `<div class="ew2in-node ew2in-joystick" ${attrs} ${interactive ? 'data-component="joystick"' : ""}>
        <div class="ew2in-joystick-base"><div class="ew2in-joystick-knob"></div></div>
      </div>`;
    case "touchpad":
      return `<div class="ew2in-node ew2in-touchpad" ${attrs} ${interactive ? `data-component="touchpad" role="group" aria-label="${escapeAttr(node.name || "Touchpad")}"` : ""}>
        <span class="ew2in-touchpad-hint">${escapeHtml(node.props?.hint ?? "Touchpad")}</span>
      </div>`;
    case "progress":
      return `<div class="ew2in-node ew2in-progress" ${attrs} role="progressbar" aria-valuenow="${safeNumber(
        node.props?.value,
        0,
      )}" aria-valuemax="${Math.max(1, safeNumber(node.props?.max, 100))}">
        <div class="ew2in-progress-bar" style="width:${progressValue(node)}%"></div>
      </div>`;
    case "image": {
      const src = options.assetResolver?.(node.props?.assetId) || "";
      if (!src) {
        return `<div class="ew2in-node ew2in-image ew2in-image-empty" ${attrs}>${escapeHtml(
          node.props?.alt || "Image",
        )}</div>`;
      }
      return `<img class="ew2in-node ew2in-image" ${attrs} src="${escapeAttr(
        src,
      )}" alt="${escapeAttr(node.props?.alt ?? "")}" style="${escapeAttr(
        `${styleText};object-fit:${["contain", "cover", "fill"].includes(node.props?.fit) ? node.props.fit : "contain"}`,
      )}">`;
    }
    default:
      return `<div class="ew2in-node" ${attrs}>${escapeHtml(TYPE_LABELS[node.type]?.en || node.type)}</div>`;
  }
}

export function renderTree(root, options = {}) {
  return renderNodeHtml(root, options, null, true);
}

export function collectComponentOptions(root) {
  const options = [];
  const walk = (node) => {
    if (["button", "slider", "switch", "text-input", "dpad", "joystick", "touchpad"].includes(node.type)) {
      options.push({ id: node.id, type: node.type, name: node.name });
    }
    (node.children || []).forEach(walk);
  };
  walk(root);
  return options;
}
