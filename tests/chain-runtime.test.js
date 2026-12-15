import "../src/runtime/chain-runtime.js";

const Runtime = globalThis.EasyW2INRuntime;

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}
function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}

function node(id, type, params = {}) {
  return { id, type, x: 0, y: 0, params };
}
function edge(from, fromPort, to, toPort = "in") {
  return { id: `${from}-${fromPort}-${to}-${toPort}`, from: { node: from, port: fromPort }, to: { node: to, port: toPort } };
}
function chain(nodes, connections) {
  return { nodes, connections };
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function waitFor(predicate, timeout = 4000) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeout) throw new Error("timed out");
    await sleep(20);
  }
}

function makeSdk() {
  const calls = { down: [], up: [], tap: [], text: [], move: [], button: [], click: [], wheel: [], releaseAll: 0 };
  let denied = false;
  const ack = () => (denied
    ? { ok: false, error: { code: "PERMISSION_DENIED", permission: "input.keyboard", message: "denied" } }
    : { ok: true });
  return {
    calls,
    setDenied(value) { denied = value; },
    key: {
      down(code) { calls.down.push(code); return ack(); },
      up(code) { calls.up.push(code); return ack(); },
      tap(code) { calls.tap.push(code); return ack(); },
    },
    pointer: {
      move(dx, dy) { calls.move.push([dx, dy]); return ack(); },
      button(button, down) { calls.button.push([button, down]); return ack(); },
      click(button) { calls.click.push(button); return ack(); },
      wheel(dx, dy) { calls.wheel.push([dx, dy]); return ack(); },
    },
    text(value) { calls.text.push(value); return ack(); },
    releaseAll() { calls.releaseAll += 1; return { ok: true }; },
  };
}

function makeRuntime(chains, sdk, logs = []) {
  const runtime = Runtime.createRuntime({
    chains,
    sdk,
    log: (message, level) => logs.push({ message, level }),
  });
  runtime.start();
  return runtime;
}

Deno.test("chain runtime presses and releases a key around wait", async () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A" }), node("wait", "wait", { ms: { mode: "literal", value: 15 } }), node("up", "key.up", { code: "A" })],
    [edge("ev", "out", "down"), edge("down", "out", "wait"), edge("wait", "out", "up")],
  ), sdk, logs);
  runtime.dispatch("tap", {}, "button1");
  equal(sdk.calls.down.join(","), "A", "down");
  await sleep(60);
  equal(sdk.calls.up.join(","), "A", "up after wait");
  runtime.stop();
});

Deno.test("chain runtime shares key ownership between concurrent runs", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A" }), node("wait", "wait", { ms: { mode: "literal", value: 5000 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  runtime.dispatch("tap", {});
  runtime.dispatch("tap", {});
  equal(sdk.calls.down.length, 1, "only the first owner sends down");
  runtime.cancelAll();
  equal(sdk.calls.up.length, 1, "up only after the last owner ends");
  runtime.stop();
});

Deno.test("chain runtime continues after a permission denial without holding input", () => {
  const sdk = makeSdk();
  const logs = [];
  sdk.setDenied(true);
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A" }), node("wait", "wait", { ms: { mode: "literal", value: 10 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk, logs);
  runtime.dispatch("tap", {});
  equal(runtime.getState().heldKeys.length, 0, "denied key is not in the ledger");
  assert(logs.some((entry) => entry.message.includes("rejected")), "denial is logged");
  sdk.setDenied(false);
  runtime.stop();
});

Deno.test("chain runtime evaluates variables and if branches", () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "tap" }),
      node("set", "setVar", { name: "x", value: { mode: "literal", value: 2 } }),
      node("if", "if", { left: { mode: "variable", name: "x" }, op: ">=", right: { mode: "literal", value: 2 } }),
      node("yes", "log", { message: "yes" }),
      node("no", "log", { message: "no" }),
    ],
    [edge("ev", "out", "set"), edge("set", "out", "if"), edge("if", "true", "yes"), edge("if", "false", "no")],
  ), sdk, logs);
  runtime.dispatch("tap", {});
  equal(runtime.getState().variables.x, 2, "variable set");
  assert(logs.some((entry) => entry.message.includes("yes")), "true branch ran");
  assert(!logs.some((entry) => entry.message.includes("no")), "false branch did not run");
  runtime.stop();
});

Deno.test("chain runtime repeats a body and reaches done", () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "tap" }),
      node("rep", "repeat", { count: { mode: "literal", value: 2 } }),
      node("tick", "log", { message: "tick" }),
      node("done", "log", { message: "done" }),
    ],
    [edge("ev", "out", "rep"), edge("rep", "body", "tick"), edge("tick", "out", "rep", "loop"), edge("rep", "done", "done")],
  ), sdk, logs);
  runtime.dispatch("tap", {});
  const messages = logs.map((entry) => entry.message);
  equal(messages.filter((message) => message.includes("tick")).length, 2, "two ticks");
  assert(messages.some((message) => message.includes("done")), "done ran");
  runtime.stop();
});

Deno.test("chain runtime calls a common chain and returns", () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "tap" }),
      node("start", "group.start", { name: "g" }),
      node("groupLog", "log", { message: "group" }),
      node("call", "call", { group: "g" }),
      node("after", "log", { message: "after" }),
    ],
    [edge("ev", "out", "call"), edge("start", "out", "groupLog"), edge("call", "out", "after")],
  ), sdk, logs);
  runtime.dispatch("tap", {});
  const messages = logs.map((entry) => entry.message);
  assert(messages.some((message) => message.includes("group")), "group ran");
  assert(messages.some((message) => message.includes("after")), "returned to caller");
  runtime.stop();
});

Deno.test("chain runtime stop releases held input", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A" }), node("wait", "wait", { ms: { mode: "literal", value: 5000 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  runtime.dispatch("tap", {});
  equal(runtime.getState().heldKeys.join(","), "A", "held");
  runtime.stop();
  equal(sdk.calls.up.join(","), "A", "released on stop");
});

Deno.test("chain runtime stops a runaway loop at the step limit", async () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "tap" }),
      node("if", "if", { left: { mode: "literal", value: 1 }, op: "==", right: { mode: "literal", value: 1 } }),
    ],
    [edge("ev", "out", "if"), edge("if", "true", "if")],
  ), sdk, logs);
  runtime.dispatch("tap", {});
  await waitFor(() => runtime.getState().activeRuns === 0);
  assert(logs.some((entry) => entry.message.includes("step limit")), "step limit logged");
  runtime.stop();
});
