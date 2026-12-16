import { validateChainGraph } from "../src/core/chain-model.js";
import { createNode, createRoot } from "../src/core/layout.js";
import { insertChild } from "../src/core/tree.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}

const node = (id, type, params) => ({ id, type, x: 0, y: 0, params });
const edge = (id, from, fromPort, to, toPort) => ({ id, from: { node: from, port: fromPort }, to: { node: to, port: toPort } });
const eventRef = (path) => ({ mode: "event", path });
const literal = (value) => ({ mode: "literal", value });

function setup() {
  const root = createRoot();
  const slider = createNode("slider", "Slider");
  const sw = createNode("switch", "Switch");
  const button = createNode("button", "Button");
  insertChild(root, slider);
  insertChild(root, sw);
  insertChild(root, button);
  return { root, slider, sw, button };
}

const valueWarnings = (result) => result.warnings.filter((message) => message.includes("expects a number") || message.includes("upstream event provides") || message.includes("is missing on"));

Deno.test("a string event value in a numeric field is reported", () => {
  const { root, slider } = setup();
  const chains = {
    nodes: [
      node("ev", "event", { event: "change", sourceId: slider.id }),
      node("move", "pointer.move", { dx: eventRef("sourceId"), dy: literal(1) }),
    ],
    connections: [edge("e1", "ev", "out", "move", "in")],
  };
  const result = validateChainGraph(chains, root);
  assert(result.errors.length === 0, "no structural error");
  const warnings = valueWarnings(result);
  assert(warnings.some((message) => message.includes("move") && message.includes("sourceId") && message.includes("string")), warnings.join("; "));
});

Deno.test("a numeric slider value is accepted", () => {
  const { root, slider } = setup();
  const chains = {
    nodes: [
      node("ev", "event", { event: "change", sourceId: slider.id }),
      node("wheel", "wheel", { dx: eventRef("value"), dy: literal(1) }),
    ],
    connections: [edge("e1", "ev", "out", "wheel", "in")],
  };
  const result = validateChainGraph(chains, root);
  assert(valueWarnings(result).length === 0, valueWarnings(result).join("; "));
});

Deno.test("a switch value is reported as non-numeric", () => {
  const { root, sw } = setup();
  const chains = {
    nodes: [
      node("ev", "event", { event: "change", sourceId: sw.id }),
      node("move", "pointer.move", { dx: eventRef("value"), dy: literal(1) }),
    ],
    connections: [edge("e1", "ev", "out", "move", "in")],
  };
  const warnings = valueWarnings(validateChainGraph(chains, root));
  assert(warnings.some((message) => message.includes("boolean")), warnings.join("; "));
});

Deno.test("a value that no upstream event provides is reported", () => {
  const { root, slider } = setup();
  const chains = {
    nodes: [
      node("ev", "event", { event: "change", sourceId: slider.id }),
      node("move", "pointer.move", { dx: eventRef("direction"), dy: literal(1) }),
    ],
    connections: [edge("e1", "ev", "out", "move", "in")],
  };
  const warnings = valueWarnings(validateChainGraph(chains, root));
  assert(warnings.some((message) => message.includes("no upstream event provides")), warnings.join("; "));
});

Deno.test("a non-numeric literal in a numeric field is reported", () => {
  const { root, slider } = setup();
  const chains = {
    nodes: [
      node("ev", "event", { event: "change", sourceId: slider.id }),
      node("wheel", "wheel", { dx: literal(0), dy: literal("abc") }),
    ],
    connections: [edge("e1", "ev", "out", "wheel", "in")],
  };
  const warnings = valueWarnings(validateChainGraph(chains, root));
  assert(warnings.some((message) => message.includes("dy") && message.includes("literal")), warnings.join("; "));
});

Deno.test("a variable is not restricted by static type checks", () => {
  const { root, slider } = setup();
  const chains = {
    nodes: [
      node("ev", "event", { event: "change", sourceId: slider.id }),
      node("move", "pointer.move", { dx: { mode: "variable", name: "amount" }, dy: literal(1) }),
    ],
    connections: [edge("e1", "ev", "out", "move", "in")],
  };
  assert(valueWarnings(validateChainGraph(chains, root)).length === 0, "variables are not checked statically");
});

Deno.test("a value missing on one path through a common chain is reported", () => {
  const { root, slider, button } = setup();
  const chains = {
    nodes: [
      node("evSlider", "event", { event: "change", sourceId: slider.id }),
      node("evButton", "event", { event: "tap", sourceId: button.id }),
      node("callSlider", "call", { group: "shared" }),
      node("callButton", "call", { group: "shared" }),
      node("group", "group.start", { name: "shared" }),
      node("move", "pointer.move", { dx: eventRef("value"), dy: literal(1) }),
    ],
    connections: [
      edge("e1", "evSlider", "out", "callSlider", "in"),
      edge("e2", "evButton", "out", "callButton", "in"),
      edge("e3", "group", "out", "move", "in"),
    ],
  };
  const warnings = valueWarnings(validateChainGraph(chains, root));
  assert(warnings.some((message) => message.includes("missing on tap")), warnings.join("; "));
});
