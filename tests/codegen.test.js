import { createNode } from "../src/core/layout.js";
import { insertChild } from "../src/core/tree.js";
import { createDefaultProject } from "../src/core/project.js";
import { createChainNode } from "../src/core/chain-model.js";
import { collectReferencedAssetFiles, generateExportFiles, generatePreviewHtml } from "../src/core/codegen.js";
import { assetPath, decoder } from "../src/core/util.js";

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

Deno.test("codegen only asks bindings to delay taps when doubleTap is used", async () => {
  const sources = {
    runtimeSource: await readSource("chain-runtime.js"),
    bindingsSource: await readSource("component-bindings.js"),
  };
  const project = createDefaultProject("Double tap");
  const tap = createChainNode("event", 0, 0);
  tap.params.event = "tap";
  project.chains.nodes = [tap];
  let app = decoder.decode(generateExportFiles(project, sources).get("content/app.js"));
  assert(!app.includes('"doubleTap"'), "no doubleTap delay without a doubleTap chain");

  const doubleTap = createChainNode("event", 0, 120);
  doubleTap.params.event = "doubleTap";
  project.chains.nodes.push(doubleTap);
  app = decoder.decode(generateExportFiles(project, sources).get("content/app.js"));
  assert(app.includes('"doubleTap"'), "doubleTap present in USED_EVENTS");
});

Deno.test("codegen includes image assets at the path used by the HTML", async () => {
  const project = createDefaultProject("Images");
  const image = createNode("image", "Picture");
  image.props.assetId = "asset_pic";
  insertChild(project.designer.root, image);
  const data = new Uint8Array([1, 2, 3]);
  const meta = { id: "asset_pic", name: "pic.png", mime: "image/png", size: data.length };
  meta.path = assetPath(meta);
  project.assets[meta.id] = meta;
  const assets = new Map([[meta.id, { meta, data }]]);

  const files = generateExportFiles(project, {
    runtimeSource: await readSource("chain-runtime.js"),
    bindingsSource: await readSource("component-bindings.js"),
    assets,
  });
  const html = decoder.decode(files.get("content/index.html"));
  assert(html.includes(`src="${meta.path}"`), "image src uses the package path");
  const referenced = collectReferencedAssetFiles(project, assets);
  assert(referenced.has(meta.path), "the referenced asset is added to the package");
});

Deno.test("generated Input code avoids post-ES2017 APIs", async () => {
  const project = createDefaultProject("Minimum web environment");
  const files = generateExportFiles(project, {
    runtimeSource: await readSource("chain-runtime.js"),
    bindingsSource: await readSource("component-bindings.js"),
  });
  const forbidden = ["?.", "??", "||=", "&&=", "??=", ".flat(", ".flatMap(", "Object.fromEntries", "Promise.allSettled", ".matchAll(", ".replaceAll(", ".at(", "Object.hasOwn", "structuredClone", "findLast"];
  for (const name of ["content/chain-runtime.js", "content/component-bindings.js", "content/app.js"]) {
    const text = decoder.decode(files.get(name));
    for (const token of forbidden) {
      assert(!text.includes(token), `${name} must not use ${token}`);
    }
  }
});

Deno.test("the editor HTML declares a restrictive CSP", async () => {
  const html = await Deno.readTextFile(new URL("../index.html", import.meta.url));
  for (const token of ["Content-Security-Policy", "default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'"]) {
    assert(html.includes(token), `index.html must include ${token}`);
  }
});
