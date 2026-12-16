import { componentGuide } from "../core/component-guides.js";
import { valueTypeLabel } from "../core/component-events.js";
import { isContainer } from "../core/layout.js";
import { getLanguage, t } from "../lib/i18n.js";
import { el, modal } from "./dom.js";

const SEEN_KEY = "easyw2in.guideSeen";
const AUTO_KEY = "easyw2in.guideAuto";

function readSeen() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function markSeen(type) {
  try {
    const seen = new Set(readSeen());
    seen.add(type);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch { /* storage is optional */ }
}

export function guideAutoEnabled() {
  try { return localStorage.getItem(AUTO_KEY) !== "off"; } catch { return true; }
}

export function setGuideAutoEnabled(enabled) {
  try { localStorage.setItem(AUTO_KEY, enabled ? "on" : "off"); } catch { /* ignore */ }
}

function text(value) {
  return value?.[getLanguage()] || value?.en || value?.ja || "";
}

function list(value) {
  return value?.[getLanguage()] || value?.en || value?.ja || [];
}

function diagram(type) {
  const shape = isContainer(type)
    ? type === "vertical"
      ? '<rect x="14" y="12" width="132" height="66" rx="6" class="g-frame"/><rect x="26" y="22" width="108" height="12" rx="3" class="g-box"/><rect x="26" y="40" width="108" height="12" rx="3" class="g-box"/><rect x="26" y="58" width="108" height="12" rx="3" class="g-box"/>'
      : type === "horizontal"
        ? '<rect x="14" y="12" width="132" height="66" rx="6" class="g-frame"/><rect x="24" y="26" width="32" height="38" rx="3" class="g-box"/><rect x="64" y="26" width="32" height="38" rx="3" class="g-box"/><rect x="104" y="26" width="32" height="38" rx="3" class="g-box"/>'
        : type === "grid"
          ? '<rect x="14" y="12" width="132" height="66" rx="6" class="g-frame"/><rect x="26" y="22" width="48" height="18" rx="3" class="g-box"/><rect x="86" y="22" width="48" height="18" rx="3" class="g-box"/><rect x="26" y="50" width="48" height="18" rx="3" class="g-box"/><rect x="86" y="50" width="48" height="18" rx="3" class="g-box"/>'
          : '<rect x="14" y="12" width="132" height="66" rx="6" class="g-frame"/><rect x="24" y="20" width="52" height="20" rx="3" class="g-box"/><rect x="82" y="34" width="52" height="20" rx="3" class="g-box"/><rect x="34" y="58" width="52" height="14" rx="3" class="g-box"/>'
    : type === "button"
      ? '<rect x="30" y="26" width="100" height="38" rx="8" class="g-box"/><text x="80" y="50" text-anchor="middle" class="g-text">Button</text>'
      : type === "label"
        ? '<text x="80" y="38" text-anchor="middle" class="g-text">Label</text><rect x="36" y="48" width="88" height="4" rx="2" class="g-line"/>'
        : type === "slider"
          ? '<rect x="24" y="40" width="112" height="8" rx="4" class="g-line"/><rect x="66" y="30" width="16" height="28" rx="6" class="g-box"/>'
          : type === "switch"
            ? '<rect x="44" y="30" width="72" height="30" rx="15" class="g-frame"/><circle cx="94" cy="45" r="11" class="g-box"/>'
            : type === "text-input"
              ? '<rect x="24" y="28" width="112" height="34" rx="6" class="g-box"/><rect x="34" y="42" width="2" height="14" class="g-caret"/><rect x="42" y="46" width="60" height="3" rx="1" class="g-line"/>'
              : type === "dpad"
                ? '<rect x="62" y="8" width="36" height="24" rx="4" class="g-box"/><rect x="62" y="58" width="36" height="24" rx="4" class="g-box"/><rect x="30" y="34" width="36" height="24" rx="4" class="g-box"/><rect x="94" y="34" width="36" height="24" rx="4" class="g-box"/><rect x="62" y="34" width="36" height="24" rx="4" class="g-frame"/>'
                : type === "touchpad"
                  ? '<rect x="22" y="16" width="116" height="58" rx="8" class="g-frame"/><path d="M 56 48 L 92 34 M 92 34 L 82 34 M 92 34 L 88 43" class="g-arrow"/>'
                  : '<rect x="34" y="24" width="92" height="42" rx="8" class="g-frame"/><text x="80" y="50" text-anchor="middle" class="g-text">?</text>';
  return `<svg viewBox="0 0 160 90" role="img" aria-hidden="true" class="guide-svg">${shape}</svg>`;
}

function valueLine(value) {
  const lang = getLanguage();
  return el("li", { class: "guide-value" },
    el("span", { class: "guide-value-label", text: value.label?.[lang] || value.label?.en || value.field }),
    el("code", { text: value.field }),
    el("span", { class: "guide-value-type", text: valueTypeLabel(value.type, lang) }),
    el("span", { class: "guide-value-desc", text: value.description?.[lang] || value.description?.en || "" }),
  );
}

function section(title, ...children) {
  return el("section", { class: "guide-section" }, el("h3", { text: title }), ...children);
}

function htmlBox(className, markup) {
  const node = el("div", { class: className });
  node.innerHTML = markup;
  return node;
}

export function openComponentGuide(type, { force = false } = {}) {
  const lang = getLanguage();
  const guide = componentGuide(type);
  const seen = new Set(readSeen());
  if (!force && (!guideAutoEnabled() || seen.has(type))) return Promise.resolve(false);
  markSeen(type);

  const autoCheckbox = el("input", { type: "checkbox", checked: guideAutoEnabled() });
  const eventNodes = guide.events.length
    ? guide.events.map((event) => el("div", { class: "guide-event" },
        el("h4", {}, event.title?.[lang] || event.title?.en || event.id, el("code", { text: event.id })),
        el("ul", { class: "guide-values" }, ...event.values.map(valueLine)),
      ))
    : [el("p", { class: "muted small", text: t("guide.noEvents") })];

  const body = el("div", { class: "guide" },
    htmlBox("guide-diagram", diagram(type)),
    section(t("guide.purpose"), el("p", { text: text(guide.purpose) })),
    section(t("guide.operations"), el("ul", {}, ...list(guide.operations).map((item) => el("li", { text: item })))),
    section(`${t("guide.events")}`, ...eventNodes),
    guide.example?.ja || guide.example?.en ? section(t("guide.example"), el("pre", { class: "guide-example", text: text(guide.example) })) : null,
    list(guide.notes).length ? section(t("guide.notes"), el("ul", {}, ...list(guide.notes).map((item) => el("li", { text: item })))) : null,
    el("label", { class: "field checkbox-field guide-auto" }, autoCheckbox, el("span", { text: t("guide.autoShow") })),
  );

  return modal({
    title: t("guide.title", { name: guide.title?.[lang] || guide.title?.en || type }),
    body,
    wide: true,
    actions: [{ label: t("guide.close"), value: true, className: "primary" }],
  }).then(() => {
    setGuideAutoEnabled(!!autoCheckbox.checked);
    return true;
  });
}

export function maybeShowComponentGuide(type) {
  return openComponentGuide(type);
}
