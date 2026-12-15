import { COMPONENT_EVENTS } from "../src/core/component-events.js";

function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}

Deno.test("component event map matches the runtime bindings", async () => {
  const source = await Deno.readTextFile(new URL("../src/runtime/component-bindings.js", import.meta.url));
  const blocks = new Map();
  const blockPattern = /each\('\[data-component="([^"]+)"\]', function \(element\) \{([\s\S]*?)\n {4}\}\);/g;
  for (const match of source.matchAll(blockPattern)) {
    const emitted = new Set([...match[2].matchAll(/emit\("([^"]+)"/g)].map((item) => item[1]));
    blocks.set(match[1], emitted);
  }
  equal([...blocks.keys()].sort().join(","), Object.keys(COMPONENT_EVENTS).sort().join(","), "component list");
  for (const [type, expected] of Object.entries(COMPONENT_EVENTS)) {
    const actual = blocks.get(type);
    if (!actual) throw new Error(`no bindings block for ${type}`);
    equal([...actual].sort().join(","), [...expected].sort().join(","), `${type} events`);
  }
});
