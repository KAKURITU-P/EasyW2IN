import "../src/runtime/component-bindings.js";

const Bindings = globalThis.EasyW2INBindings;

function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}

Deno.test("double-tap delay is only used when a matching chain listens for it", () => {
  equal(Bindings.usesDoubleTap({}, "button"), false, "no doubleTap chain");
  equal(Bindings.usesDoubleTap({ "*": ["tap"] }, "button"), false, "other global events");
  equal(Bindings.usesDoubleTap({ "*": ["doubleTap"] }, "button"), true, "global doubleTap");
  equal(Bindings.usesDoubleTap({ button: ["tap", "doubleTap"] }, "button"), true, "source doubleTap");
  equal(Bindings.usesDoubleTap({ other: ["doubleTap"] }, "button"), false, "different source");
});
