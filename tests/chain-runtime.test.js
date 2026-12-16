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

function fakeClock() {
  let time = 0;
  let nextId = 1;
  const timers = new Map();
  function add(fn, ms, interval) {
    const id = nextId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { fn, due: time + delay, interval: interval ? Math.max(1, delay) : 0 });
    return id;
  }
  return {
    setTimeout: (fn, ms) => add(fn, ms, false),
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => add(fn, ms, true),
    clearInterval: (id) => timers.delete(id),
    now: () => time,
    advance(ms) {
      const end = time + ms;
      while (true) {
        let pick = null;
        for (const [id, timer] of timers) {
          if (timer.due > end) continue;
          if (!pick || timer.due < pick.timer.due || (timer.due === pick.timer.due && id < pick.id)) pick = { id, timer };
        }
        if (!pick) break;
        time = pick.timer.due;
        if (pick.timer.interval) pick.timer.due = time + pick.timer.interval;
        else timers.delete(pick.id);
        pick.timer.fn();
      }
      time = end;
    },
  };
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

Deno.test("chain runtime shares key ownership between sources", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "press" }), node("down", "key.down", { code: "A", hold: "source" }), node("wait", "wait", { ms: { mode: "literal", value: 5000 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  runtime.dispatch("press", {}, "btnA");
  runtime.dispatch("press", {}, "btnB");
  equal(sdk.calls.down.length, 1, "only the first owner sends down");
  runtime.releaseSource("btnA");
  equal(sdk.calls.up.length, 0, "the second owner still holds the key");
  runtime.releaseSource("btnB");
  equal(sdk.calls.up.length, 1, "up only after the last owner ends");
  runtime.stop();
});

Deno.test("a press chain leaves a session hold for a later release chain", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("pressEv", "event", { event: "press" }),
      node("down", "key.down", { code: "A", hold: "session" }),
      node("releaseEv", "event", { event: "release" }),
      node("up", "key.up", { code: "A", scope: "key" }),
    ],
    [edge("pressEv", "out", "down"), edge("releaseEv", "out", "up")],
  ), sdk);
  runtime.dispatch("press", {});
  equal(sdk.calls.down.join(","), "A", "key pressed");
  equal(sdk.calls.up.length, 0, "press run ended but the key is still held");
  runtime.dispatch("release", {});
  equal(sdk.calls.up.join(","), "A", "release chain in a different run released the key");
  runtime.stop();
});

Deno.test("key.up with self scope does not release another chain's hold", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("pressEv", "event", { event: "press" }),
      node("down", "key.down", { code: "A", hold: "session" }),
      node("releaseEv", "event", { event: "release" }),
      node("up", "key.up", { code: "A", scope: "self" }),
    ],
    [edge("pressEv", "out", "down"), edge("releaseEv", "out", "up")],
  ), sdk);
  runtime.dispatch("press", {});
  runtime.dispatch("release", {});
  equal(sdk.calls.up.length, 0, "another run's session hold is kept");
  equal(runtime.getState().heldKeys.join(","), "A", "key is still held");
  runtime.releaseAll();
  equal(sdk.calls.releaseAll, 1, "emergency release still releases everything");
});

Deno.test("event direction filters which chain starts", () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [
      node("upEv", "event", { event: "press", direction: "up" }),
      node("upLog", "log", { message: "up" }),
      node("downEv", "event", { event: "press", direction: "down" }),
      node("downLog", "log", { message: "down" }),
    ],
    [edge("upEv", "out", "upLog"), edge("downEv", "out", "downLog")],
  ), sdk, logs);
  runtime.dispatch("press", { direction: "up" }, "pad");
  assert(logs.some((entry) => entry.message.includes("up")), "up chain ran");
  assert(!logs.some((entry) => entry.message.includes("down")), "down chain did not run");
  runtime.dispatch("press", { direction: "down" }, "pad");
  assert(logs.some((entry) => entry.message.includes("down")), "down chain ran");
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
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A", hold: "run" }), node("wait", "wait", { ms: { mode: "literal", value: 5000 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  runtime.dispatch("tap", {});
  equal(runtime.getState().heldKeys.join(","), "A", "held");
  runtime.stop();
  equal(sdk.calls.up.join(","), "A", "released on stop");
});

Deno.test("key.tap does not fight a held key", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("pressEv", "event", { event: "press" }),
      node("down", "key.down", { code: "A", hold: "session" }),
      node("tapEv", "event", { event: "tap" }),
      node("tap", "key.tap", { code: "A" }),
    ],
    [edge("pressEv", "out", "down"), edge("tapEv", "out", "tap")],
  ), sdk);
  runtime.dispatch("press", {});
  runtime.dispatch("tap", {});
  equal(sdk.calls.tap.length, 0, "tap skipped while the key is held");
  runtime.releaseAll();
  runtime.stop();
});

Deno.test("cancel releases run holds but keeps session holds", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A", hold: "run" }), node("wait", "wait", { ms: { mode: "literal", value: 5000 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  runtime.dispatch("tap", {});
  runtime.cancelAll();
  equal(sdk.calls.up.join(","), "A", "run-owned key released");
  runtime.stop();

  const sdk2 = makeSdk();
  const runtime2 = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "B", hold: "session" }), node("wait", "wait", { ms: { mode: "literal", value: 5000 } })],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk2);
  runtime2.dispatch("tap", {});
  runtime2.cancelAll();
  equal(sdk2.calls.up.length, 0, "session hold survives a run cancel");
  runtime2.releaseAll();
  equal(sdk2.calls.releaseAll, 1, "session release uses releaseAll");
  runtime2.stop();
});

Deno.test("permission revocation releases held input", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "tap" }), node("down", "key.down", { code: "A", hold: "session" })],
    [edge("ev", "out", "down")],
  ), sdk);
  runtime.dispatch("tap", {});
  equal(runtime.getState().heldKeys.join(","), "A");
  runtime.onPermissionsChanged({ revoked: ["input.keyboard"] });
  equal(sdk.calls.releaseAll, 1, "releaseAll on revocation");
  equal(runtime.getState().heldKeys.length, 0, "ledger cleared");
  runtime.stop();
});

Deno.test("pointer button press and release span runs", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("pressEv", "event", { event: "press" }),
      node("bdown", "pointer.button", { button: "left", down: true, hold: "session" }),
      node("releaseEv", "event", { event: "release" }),
      node("bup", "pointer.button", { button: "left", down: false, scope: "key" }),
    ],
    [edge("pressEv", "out", "bdown"), edge("releaseEv", "out", "bup")],
  ), sdk);
  runtime.dispatch("press", {});
  equal(JSON.stringify(sdk.calls.button), JSON.stringify([["left", true]]), "button down");
  runtime.dispatch("release", {});
  equal(JSON.stringify(sdk.calls.button), JSON.stringify([["left", true], ["left", false]]), "button up");
  runtime.stop();
});

Deno.test("text.send reads the event value", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [node("ev", "event", { event: "change" }), node("send", "text.send", { text: { mode: "event", path: "value" } })],
    [edge("ev", "out", "send")],
  ), sdk);
  runtime.dispatch("change", { value: "hello" });
  equal(sdk.calls.text.join(","), "hello", "text from event");
  runtime.stop();
});

Deno.test("timer event nodes fire independently", () => {
  const clock = fakeClock();
  const logs = [];
  const runtime = Runtime.createRuntime({
    chains: chain(
      [
        node("fastEv", "event", { event: "timer", interval: 50 }),
        node("fastLog", "log", { message: "fast" }),
        node("slowEv", "event", { event: "timer", interval: 100 }),
        node("slowLog", "log", { message: "slow" }),
      ],
      [edge("fastEv", "out", "fastLog"), edge("slowEv", "out", "slowLog")],
    ),
    sdk: makeSdk(),
    log: (message) => logs.push(message),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    now: clock.now,
  });
  runtime.start();
  clock.advance(300);
  equal(logs.filter((message) => message.includes("fast")).length, 6, "fast timer count");
  equal(logs.filter((message) => message.includes("slow")).length, 3, "slow timer count");
  runtime.stop();
});

Deno.test("timers pause while hidden and resume when visible", () => {
  const clock = fakeClock();
  const sdk = makeSdk();
  const logs = [];
  const runtime = Runtime.createRuntime({
    chains: chain(
      [node("ev", "event", { event: "timer", interval: 50 }), node("tick", "log", { message: "tick" })],
      [edge("ev", "out", "tick")],
    ),
    sdk,
    log: (message) => logs.push(message),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    now: clock.now,
  });
  runtime.start();
  clock.advance(50);
  equal(logs.filter((message) => message.includes("tick")).length, 1, "one tick");
  runtime.setPageVisible(false);
  clock.advance(200);
  equal(logs.filter((message) => message.includes("tick")).length, 1, "paused while hidden");
  assert(sdk.calls.releaseAll >= 1, "held input released while hidden");
  runtime.setPageVisible(true);
  clock.advance(50);
  equal(logs.filter((message) => message.includes("tick")).length, 2, "resumed");
  runtime.stop();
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

Deno.test("run owner ids are compared exactly", async () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "tap" }),
      node("down", "key.down", { code: "A", hold: "run" }),
      node("wait", "wait", { ms: { mode: "event", path: "ms" } }),
    ],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  for (let i = 0; i < 10; i++) runtime.dispatch("tap", { ms: i === 0 ? 10 : 5000 });
  await sleep(80);
  const owners = runtime.getState().keyOwners.A || [];
  assert(!owners.includes("run:run_1"), "run_1 has ended");
  assert(owners.includes("run:run_10"), "run_10 still owns the key");
  runtime.stop();
});

Deno.test("source owner ids are compared exactly", () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "press" }),
      node("down", "key.down", { code: "A", hold: "source" }),
      node("wait", "wait", { ms: { mode: "literal", value: 5000 } }),
    ],
    [edge("ev", "out", "down"), edge("down", "out", "wait")],
  ), sdk);
  runtime.dispatch("press", {}, "btn1");
  runtime.dispatch("press", {}, "btn10");
  runtime.releaseSource("btn1");
  equal(sdk.calls.up.length, 0, "btn10 still holds the key");
  runtime.releaseSource("btn10");
  equal(sdk.calls.up.length, 1, "up after the last owner");
  runtime.stop();
});

Deno.test("a source hold acquired after the gesture ended is refused", async () => {
  const sdk = makeSdk();
  const logs = [];
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "press" }),
      node("wait", "wait", { ms: { mode: "literal", value: 100 } }),
      node("down", "key.down", { code: "A", hold: "source" }),
    ],
    [edge("ev", "out", "wait"), edge("wait", "out", "down")],
  ), sdk, logs);
  runtime.dispatch("press", {}, "btn1");
  runtime.releaseSource("btn1");
  await sleep(200);
  equal(sdk.calls.down.length, 0, "no key down after the gesture ended");
  assert(logs.some((entry) => entry.message.includes("source gesture already ended")), "refusal is logged");
  runtime.stop();
});

Deno.test("a full release also ends source holds for waiting runs", async () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "press" }),
      node("wait", "wait", { ms: { mode: "literal", value: 100 } }),
      node("down", "key.down", { code: "A", hold: "source" }),
    ],
    [edge("ev", "out", "wait"), edge("wait", "out", "down")],
  ), sdk);
  runtime.dispatch("press", {}, "btn1");
  runtime.releaseAll();
  await sleep(200);
  equal(sdk.calls.down.length, 0, "no key down after a full release");
  runtime.stop();
});

Deno.test("a pointer button hold after the gesture ended is refused", async () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "press" }),
      node("wait", "wait", { ms: { mode: "literal", value: 100 } }),
      node("down", "pointer.button", { button: "left", down: true, hold: "source" }),
    ],
    [edge("ev", "out", "wait"), edge("wait", "out", "down")],
  ), sdk);
  runtime.dispatch("press", {}, "pad1");
  runtime.releaseSource("pad1");
  await sleep(200);
  equal(sdk.calls.button.length, 0, "no pointer button after the gesture ended");
  runtime.stop();
});

Deno.test("a deliberate delayed macro still runs after the gesture ends", async () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "press" }),
      node("wait", "wait", { ms: { mode: "literal", value: 50 } }),
      node("down", "key.down", { code: "A", hold: "run" }),
    ],
    [edge("ev", "out", "wait"), edge("wait", "out", "down")],
  ), sdk);
  runtime.dispatch("press", {}, "btn1");
  runtime.releaseSource("btn1");
  await sleep(120);
  equal(sdk.calls.down.join(","), "A", "run hold is allowed");
  equal(sdk.calls.up.join(","), "A", "run hold ends with the run");
  runtime.stop();
});

Deno.test("an emergency release blocks waiting runs until a new gesture", async () => {
  const sdk = makeSdk();
  const runtime = makeRuntime(chain(
    [
      node("ev", "event", { event: "tap" }),
      node("wait", "wait", { ms: { mode: "literal", value: 50 } }),
      node("down", "key.down", { code: "A", hold: "run" }),
      node("tapB", "key.tap", { code: "B" }),
      node("pressEv", "event", { event: "press" }),
      node("tapC", "key.tap", { code: "C" }),
    ],
    [
      edge("ev", "out", "wait"),
      edge("wait", "out", "down"),
      edge("down", "out", "tapB"),
      edge("pressEv", "out", "tapC"),
    ],
  ), sdk);
  runtime.dispatch("tap", {});
  runtime.releaseAll({ block: true });
  await sleep(120);
  equal(sdk.calls.down.length, 0, "waiting run cannot press");
  equal(sdk.calls.tap.length, 0, "waiting run cannot tap");
  runtime.dispatch("press", {}, "btn1");
  equal(sdk.calls.tap.join(","), "C", "a new gesture resumes input");
  runtime.stop();
});
