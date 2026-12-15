import { t } from "../lib/i18n.js";

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) node.setAttribute(key, "");
    else node.setAttribute(key, String(value));
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function option(value, label, selected = false) {
  return el("option", { value, selected }, label);
}

export function labeled(labelText, control, className = "") {
  return el("label", { class: `field ${className}`.trim() }, el("span", { class: "field-label", text: labelText }), control);
}

export function numberInput(value, onChange, { min, max, step = 1 } = {}) {
  return el("input", {
    type: "number",
    value: String(value ?? 0),
    min: min ?? undefined,
    max: max ?? undefined,
    step,
    onchange: (event) => onChange(Number(event.target.value)),
  });
}

export function textInput(value, onChange, placeholder = "") {
  return el("input", {
    type: "text",
    value: value ?? "",
    placeholder,
    onchange: (event) => onChange(event.target.value),
  });
}

export function colorInput(value, onChange) {
  return el("input", {
    type: "color",
    value: /^#[0-9a-fA-F]{6}$/.test(String(value)) ? value : "#111827",
    oninput: (event) => onChange(event.target.value),
  });
}

export function selectInput(values, value, onChange) {
  const select = el("select", { onchange: (event) => onChange(event.target.value) });
  for (const entry of values) {
    const item = typeof entry === "string" ? { value: entry, label: entry } : entry;
    select.append(option(item.value, item.label, item.value === value));
  }
  select.value = value;
  return select;
}

export function button(label, onClick, className = "") {
  return el("button", { type: "button", class: className, onclick: onClick }, label);
}

export function iconButton(label, title, onClick, className = "") {
  return el("button", { type: "button", class: `icon-button ${className}`.trim(), title, "aria-label": title, onclick: onClick }, label);
}

export function modal({ title, body, actions = [], wide = false }) {
  return new Promise((resolve) => {
    const dialog = el("dialog", { class: `modal${wide ? " modal-wide" : ""}` });
    const close = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.append(
      el("div", { class: "modal-head" },
        el("h2", {}, title),
        el("button", { type: "button", class: "icon-button", "aria-label": t("common.close"), onclick: () => close(null) }, "×"),
      ),
      el("div", { class: "modal-body" }, body),
      el("div", { class: "modal-actions" },
        ...actions.map((action) =>
          el("button", {
            type: "button",
            class: action.className || "",
            onclick: () => close(action.value ?? action.label),
          }, action.label),
        ),
      ),
    );
    document.body.append(dialog);
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(null); });
    dialog.showModal();
  });
}

export function promptText({ title, label, value = "", placeholder = "", type = "text" }) {
  const input = el("input", { type, value, placeholder });
  return modal({
    title,
    body: labeled(label, input),
    actions: [
      { label: t("common.cancel"), value: null, className: "secondary" },
      { label: t("common.ok"), value: "__ok__", className: "primary" },
    ],
  }).then((result) => (result === "__ok__" ? input.value : null));
}

export function promptTextArea({ title, label, value = "", placeholder = "" }) {
  const input = el("textarea", { rows: 5, placeholder }, value);
  return modal({
    title,
    body: labeled(label, input),
    actions: [
      { label: t("common.cancel"), value: null, className: "secondary" },
      { label: t("common.ok"), value: "__ok__", className: "primary" },
    ],
  }).then((result) => (result === "__ok__" ? input.value : null));
}

export function confirmDialog({ title, message, confirmLabel = null, danger = false }) {
  return modal({
    title,
    body: el("p", { text: message }),
    actions: [
      { label: t("common.cancel"), value: false, className: "secondary" },
      { label: confirmLabel || t("common.ok"), value: true, className: danger ? "danger" : "primary" },
    ],
  }).then(Boolean);
}

export function formatDate(iso, language = "ja") {
  try {
    return new Intl.DateTimeFormat(language === "ja" ? "ja-JP" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return String(iso || "");
  }
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(String(text));
    return;
  }
  const area = el("textarea", { style: { position: "fixed", opacity: "0" } }, String(text));
  document.body.append(area);
  area.select();
  document.execCommand("copy");
  area.remove();
}
