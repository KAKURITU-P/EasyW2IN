import { createNode } from "../src/core/layout.js";
import { insertChild } from "../src/core/tree.js";
import { createDefaultProject } from "../src/core/project.js";
import { createChainNode } from "../src/core/chain-model.js";
import { generateExportFiles, generatePreviewHtml } from "../src/core/codegen.js";
import { decoder } from "../src/core/util.js";

const readSource = (name) => Deno.readTextFile(new URL(`../src/runtime/${name}`, import.meta.url));

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}

Deno.test("codegen emits a readable, escaped package", async () => {
  const project = createDefaultProject("Codegen");
  const button = createNode("button", "Jump");
  button.props.label = `"><script>alert(1)</script>`;
  insertChild(project.designer.root, button);

  const event = createChainNode("event", 0, 0);
  event.params.event = "tap";
  event.params.sourceId = button.id;
  const action = createChainNode("key.down", 200, 0);
  action.params.code = "A";
  project.chains.nodes = [event, action];
  project.chains.connections = [{ id: "e1", from: { node: event.id, port: "out" }, to: { node: action.id, port: "in" } }];

  const files = generateExportFiles(project, {
    runtimeSource: await readSource("chain-runtime.js"),
    bindingsSource: await readSource("component-bindings.js"),
  });
  const html = decoder.decode(files.get("content/index.html"));
  const app = decoder.decode(files.get("content/app.js"));
  assert(html.includes('data-component="button"'), "button rendered");
  assert(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "label escaped");
  assert(!html.includes("<script>alert(1)</script>"), "no raw user script");
  assert(app.includes('"key.down"'), "chain embedded");
  assert(!app.includes("__easyw2inDebug"), "no preview debug hook in export");
});

Deno.test("preview inlines the mock SDK and debug hook", async () => {
  const project = createDefaultProject("Preview");
  const html = generatePreviewHtml(project, {
    runtimeSource: await readSource("chain-runtime.js"),
    bindingsSource: await readSource("component-bindings.js"),
    mockSdkSource: "/* mock sdk marker */",
    nonce: "abc123",
    config: {},
  });
  assert(html.includes("/* mock sdk marker */"), "mock sdk included");
  assert(html.includes("__easyw2inDebug"), "debug hook included");
  assert(html.includes('"nonce":"abc123"'), "nonce embedded");
  assert(html.includes("default-src"), "CSP is restrictive");
  assert(html.includes("connect-src"), "network denied");
});
