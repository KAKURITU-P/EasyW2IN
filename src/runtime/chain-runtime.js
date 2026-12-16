/*
 * EasyW2IN chain runtime (generated Inputs include this file).
 *
 * It interprets the structured chain graph only. It never evaluates strings as
 * code. Input ownership is tracked so a key or pointer button is released when
 * its last owner ends, and every run is bounded in steps and time.
 */
(function (global) {
  "use strict";

  var VERSION = "0.1.0";
  var MAX_ACTIVE_RUNS = 32;
  var MAX_TOTAL_STEPS = 100000;
  var SLICE_STEPS = 500;
  var MAX_CALL_DEPTH = 16;
  var MAX_REPEAT = 1000;
  var MIN_WAIT = 10;
  var MAX_WAIT = 600000;
  var MAX_TIMER = 3600000;

  function clamp(value, min, max) {
    var number = Number(value);
    if (!isFinite(number)) return min;
    return Math.min(max, Math.max(min, number));
  }

  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function createRuntime(options) {
    options = options || {};
    var sdk = options.sdk || global.W2IN || null;
    var chains = options.chains || { nodes: [], connections: [] };
    var setTimeoutFn = options.setTimeout || global.setTimeout.bind(global);
    var clearTimeoutFn = options.clearTimeout || global.clearTimeout.bind(global);
    var setIntervalFn = options.setInterval || global.setInterval.bind(global);
    var clearIntervalFn = options.clearInterval || global.clearInterval.bind(global);
    var now = options.now || function () { return Date.now(); };
    var debug = options.debug || null;
    var logger = typeof options.log === "function" ? options.log : null;

    var nodesById = Object.create(null);
    var edgesFrom = Object.create(null);
    var eventNodes = [];
    var groupEntries = Object.create(null);
    var variables = new Map();
    var keyOwners = new Map();
    var buttonOwners = new Map();
    var holdOrder = [];
    var endedSources = new Map();
    var sourceSeq = 0;
    var inputEpoch = 0;
    var inputBlocked = false;
    var runs = new Map();
    var sessionTimers = new Map();
    var timerTicks = Object.create(null);
    var timersPaused = false;
    var pageVisible = options.pageVisible !== false;
    var started = false;
    var stopped = false;
    var runCounter = 0;

    asArray(chains.nodes).forEach(function (node) {
      if (node && typeof node.id === "string") nodesById[node.id] = node;
    });
    asArray(chains.nodes).forEach(function (node) {
      if (!node) return;
      if (node.type === "event") eventNodes.push(node);
      if (node.type === "group.start" && node.params && node.params.name) {
        groupEntries[String(node.params.name)] = node;
      }
    });
    asArray(chains.connections).forEach(function (edge) {
      if (!edge || !edge.from || !edge.to) return;
      edgesFrom[edge.from.node + ":" + edge.from.port] = edge;
    });

    function report(payload) {
      if (debug && typeof debug.report === "function") {
        try { debug.report(payload); } catch (_) { /* debug must never break the Input */ }
      }
    }

    function log(message, level) {
      var text = "[EasyW2IN] " + String(message);
      if (logger) logger(text, level || "info");
      else if (level === "error" && global.console) global.console.error(text);
      else if (global.console) global.console.log(text);
      report({ type: "log", level: level || "info", message: String(message), at: now() });
    }

    function reportVariables() {
      var values = {};
      variables.forEach(function (value, key) { values[key] = value; });
      report({ type: "variables", values: values });
    }

    function reportHeld() {
      report({
        type: "held",
        keys: Array.from(keyOwners.keys()),
        buttons: Array.from(buttonOwners.keys()),
      });
    }

    function ackError(label, ack) {
      var error = ack && ack.error ? ack.error : {};
      var code = error.code || "error";
      var extra = [];
      if (error.permission) extra.push("permission=" + error.permission);
      if (error.detail) extra.push("detail=" + error.detail);
      log(label + " rejected: " + code + (extra.length ? " (" + extra.join(", ") + ")" : ""), "warn");
    }

    function sdkCall(label, fn) {
      if (!sdk) {
        log(label + " skipped: W2IN SDK is not available", "warn");
        return null;
      }
      try {
        var ack = fn();
        if (ack && ack.ok === false) ackError(label, ack);
        return ack;
      } catch (error) {
        log(label + " failed: " + (error && error.message ? error.message : error), "error");
        return null;
      }
    }

    function follow(nodeId, port) {
      var edge = edgesFrom[nodeId + ":" + port];
      if (!edge) return null;
      return { node: edge.to.node, port: edge.to.port };
    }

    function evalValue(ref, run) {
      if (ref === null || ref === undefined) return null;
      if (typeof ref !== "object") return ref;
      if (ref.mode === "literal") return ref.value === undefined ? null : ref.value;
      if (ref.mode === "event") return run.payload && ref.path in run.payload ? run.payload[ref.path] : null;
      if (ref.mode === "variable") return variables.has(ref.name) ? variables.get(ref.name) : null;
      return null;
    }

    function toNumber(value) {
      var number = Number(value);
      return isFinite(number) ? number : 0;
    }

    function compare(left, right, op) {
      var a = left;
      var b = right;
      if (typeof a === "string" && typeof b === "number" && a.trim() !== "" && !isNaN(Number(a))) a = Number(a);
      if (typeof b === "string" && typeof a === "number" && b.trim() !== "" && !isNaN(Number(b))) b = Number(b);
      switch (op) {
        case "==": return a === b;
        case "!=": return a !== b;
        case ">": return a > b;
        case ">=": return a >= b;
        case "<": return a < b;
        case "<=": return a <= b;
        default: return false;
      }
    }

    function ledgerFor(type) {
      return type === "key" ? keyOwners : buttonOwners;
    }

    function ownerIdFor(run, holdMode) {
      if (holdMode === "run") return "run:" + run.id;
      if (holdMode === "source") {
        var sourceId = run.payload && run.payload.sourceId ? String(run.payload.sourceId) : "unknown";
        var direction = run.payload && run.payload.direction ? ":" + String(run.payload.direction) : "";
        return "source:" + sourceId + direction;
      }
      return "session:" + run.id;
    }

    function acquire(owner, type, code, run) {
      code = String(code);
      if (inputBlocked || (run && run.epoch !== inputEpoch)) {
        log("input skipped: a full input release happened; operate a control to resume", "warn");
        return false;
      }
      if (sourceHoldBlocked(owner, run)) {
        log("input skipped: the source gesture already ended", "warn");
        return false;
      }
      var ledger = ledgerFor(type);
      var owners = ledger.get(code);
      if (!owners) {
        owners = new Set();
        ledger.set(code, owners);
      }
      if (owners.has(owner)) return true;
      if (owners.size === 0) {
        var ack = type === "key"
          ? sdkCall("key.down " + code, function () { return sdk.key.down(code); })
          : sdkCall("pointer.button " + code + " down", function () { return sdk.pointer.button(code, true); });
        if (!ack || ack.ok === false) {
          if (owners.size === 0) ledger.delete(code);
          return false;
        }
      }
      owners.add(owner);
      holdOrder.push({ type: type, code: code, owner: owner });
      reportHeld();
      return true;
    }

    function release(owner, type, code) {
      code = String(code);
      var ledger = ledgerFor(type);
      var owners = ledger.get(code);
      if (!owners || !owners.has(owner)) return false;
      owners.delete(owner);
      for (var i = holdOrder.length - 1; i >= 0; i--) {
        var entry = holdOrder[i];
        if (entry.type === type && entry.code === code && entry.owner === owner) {
          holdOrder.splice(i, 1);
          break;
        }
      }
      if (owners.size === 0) {
        ledger.delete(code);
        if (type === "key") sdkCall("key.up " + code, function () { return sdk.key.up(code); });
        else sdkCall("pointer.button " + code + " up", function () { return sdk.pointer.button(code, false); });
      }
      reportHeld();
      return true;
    }

    function releaseAllOwners(type, code) {
      code = String(code);
      var ledger = ledgerFor(type);
      var owners = ledger.get(code);
      if (!owners || owners.size === 0) return;
      ledger.delete(code);
      for (var i = holdOrder.length - 1; i >= 0; i--) {
        if (holdOrder[i].type === type && holdOrder[i].code === code) holdOrder.splice(i, 1);
      }
      if (type === "key") sdkCall("key.up " + code, function () { return sdk.key.up(code); });
      else sdkCall("pointer.button " + code + " up", function () { return sdk.pointer.button(code, false); });
      reportHeld();
    }

    function ownerMatchesPrefix(owner, prefix) {
      return owner === prefix || owner.indexOf(prefix + ":") === 0;
    }

    function sourceHoldBlocked(owner, run) {
      if (String(owner).indexOf("source:") !== 0) return false;
      var startSeq = run ? run.startSeq : sourceSeq;
      var blocked = false;
      endedSources.forEach(function (seq, prefix) {
        if (seq > startSeq && ownerMatchesPrefix(owner, prefix)) blocked = true;
      });
      return blocked;
    }

    function releaseOwnerPrefix(prefix) {
      var snapshot = holdOrder.slice();
      for (var i = snapshot.length - 1; i >= 0; i--) {
        var entry = snapshot[i];
        if (ownerMatchesPrefix(entry.owner, prefix)) release(entry.owner, entry.type, entry.code);
      }
    }

    function inputAllowed(run) {
      if (inputBlocked) {
        log("input skipped: a full input release happened; operate a control to resume", "warn");
        return false;
      }
      if (run && run.epoch !== inputEpoch) {
        log("input skipped: this run started before a full input release", "warn");
        return false;
      }
      return true;
    }

    function releaseRunInput(run) {
      releaseOwnerPrefix("run:" + run.id);
    }

    function releaseOwnRunInput(run, type, code) {
      code = String(code);
      var ledger = ledgerFor(type);
      var owners = ledger.get(code);
      if (!owners) return false;
      var released = false;
      ["run:" + run.id, "session:" + run.id].forEach(function (owner) {
        if (owners.has(owner)) released = release(owner, type, code) || released;
      });
      return released;
    }

    function releaseSource(sourceId, suffix) {
      var source = String(sourceId || "unknown");
      var prefix = "source:" + source + (suffix ? ":" + suffix : "");
      sourceSeq += 1;
      endedSources.set(prefix, sourceSeq);
      releaseOwnerPrefix(prefix);
      // Only releases newer than an active run's start can still block it.
      var minStart = Infinity;
      runs.forEach(function (active) { if (active.startSeq < minStart) minStart = active.startSeq; });
      endedSources.forEach(function (seq, key) { if (seq <= minStart) endedSources.delete(key); });
    }

    function clearRunTimers(run) {
      run.timers.forEach(function (id) { clearTimeoutFn(id); });
      run.timers.clear();
    }

    function finishRun(run) {
      if (run.done) return;
      run.done = true;
      clearRunTimers(run);
      releaseRunInput(run);
      runs.delete(run.id);
      report({ type: "run-end", runId: run.id, reason: "end", steps: run.steps });
    }

    function cancelRun(run, reason) {
      if (run.done) return;
      run.cancelled = true;
      run.done = true;
      clearRunTimers(run);
      releaseRunInput(run);
      runs.delete(run.id);
      report({ type: "run-end", runId: run.id, reason: reason || "cancelled", steps: run.steps });
    }

    function scheduleSlice(run) {
      var id = setTimeoutFn(function () {
        run.timers.delete(id);
        if (!run.cancelled) step(run);
      }, 0);
      run.timers.add(id);
    }

    function executeNode(run, node) {
      var target;
      switch (node.type) {
        case "event":
        case "group.start":
          return { next: follow(node.id, "out") };

        case "key.down": {
          var downHold = node.params.hold === "run" || node.params.hold === "source" ? node.params.hold : "session";
          acquire(ownerIdFor(run, downHold), "key", node.params.code, run);
          return { next: follow(node.id, "out") };
        }
        case "key.up":
          if (node.params.scope === "key") releaseAllOwners("key", node.params.code);
          else releaseOwnRunInput(run, "key", node.params.code);
          return { next: follow(node.id, "out") };
        case "key.tap": {
          var tapCode = String(node.params.code);
          var tapOwners = keyOwners.get(tapCode);
          if (tapOwners && tapOwners.size > 0) {
            log("key.tap " + tapCode + " skipped: key is already held", "warn");
          } else if (inputAllowed(run)) {
            sdkCall("key.tap " + tapCode, function () { return sdk.key.tap(tapCode); });
          }
          return { next: follow(node.id, "out") };
        }
        case "key.releaseAll":
          releaseAll({ block: true });
          return { next: follow(node.id, "out") };

        case "text.send": {
          if (!inputAllowed(run)) return { next: follow(node.id, "out") };
          var textValue = evalValue(node.params.text, run);
          sdkCall("text", function () { return sdk.text(String(textValue === null || textValue === undefined ? "" : textValue)); });
          return { next: follow(node.id, "out") };
        }

        case "pointer.move": {
          if (!inputAllowed(run)) return { next: follow(node.id, "out") };
          var dx = clamp(toNumber(evalValue(node.params.dx, run)), -2048, 2048);
          var dy = clamp(toNumber(evalValue(node.params.dy, run)), -2048, 2048);
          sdkCall("pointer.move", function () { return sdk.pointer.move(dx, dy); });
          return { next: follow(node.id, "out") };
        }
        case "pointer.button": {
          var buttonCode = String(node.params.button);
          if (node.params.down) {
            var buttonHold = node.params.hold === "run" || node.params.hold === "source" ? node.params.hold : "session";
            acquire(ownerIdFor(run, buttonHold), "button", buttonCode, run);
          } else {
            if (node.params.scope === "key") releaseAllOwners("button", buttonCode);
            else releaseOwnRunInput(run, "button", buttonCode);
          }
          return { next: follow(node.id, "out") };
        }
        case "pointer.click":
          if (inputAllowed(run)) sdkCall("pointer.click", function () { return sdk.pointer.click(node.params.button); });
          return { next: follow(node.id, "out") };
        case "wheel": {
          if (!inputAllowed(run)) return { next: follow(node.id, "out") };
          var wx = clamp(toNumber(evalValue(node.params.dx, run)), -1200, 1200);
          var wy = clamp(toNumber(evalValue(node.params.dy, run)), -1200, 1200);
          sdkCall("wheel", function () { return sdk.pointer.wheel(wx, wy); });
          return { next: follow(node.id, "out") };
        }

        case "wait": {
          var ms = clamp(toNumber(evalValue(node.params.ms, run)), MIN_WAIT, MAX_WAIT);
          target = follow(node.id, "out");
          var timer = setTimeoutFn(function () {
            run.timers.delete(timer);
            if (run.cancelled) return;
            run.current = target ? target.node : null;
            run.currentPort = target ? target.port : null;
            step(run);
          }, ms);
          run.timers.add(timer);
          return { wait: true };
        }

        case "setVar": {
          var name = String(node.params.name || "");
          if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(name)) {
            log("setVar: invalid variable name", "warn");
          } else {
            variables.set(name, evalValue(node.params.value, run));
            reportVariables();
          }
          return { next: follow(node.id, "out") };
        }

        case "if":
          return {
            next: compare(
              evalValue(node.params.left, run),
              evalValue(node.params.right, run),
              node.params.op,
            )
              ? follow(node.id, "true")
              : follow(node.id, "false"),
          };

        case "repeat": {
          var frame = run.frames[node.id];
          if (run.currentPort !== "loop" || !frame) {
            frame = { remaining: Math.trunc(clamp(toNumber(evalValue(node.params.count, run)), 0, MAX_REPEAT)) };
            run.frames[node.id] = frame;
          }
          if (frame.remaining > 0) {
            frame.remaining -= 1;
            return { next: follow(node.id, "body") };
          }
          delete run.frames[node.id];
          return { next: follow(node.id, "done") };
        }

        case "log":
          log(String(node.params.message || ""));
          return { next: follow(node.id, "out") };

        case "call": {
          var group = String(node.params.group || "");
          var entry = groupEntries[group];
          if (!entry) {
            log("call: common chain not found: " + group, "error");
            cancelRun(run, "missing-group");
            return { wait: true };
          }
          if (run.callStack.length >= MAX_CALL_DEPTH) {
            log("call: depth limit reached", "error");
            cancelRun(run, "call-depth");
            return { wait: true };
          }
          run.callStack.push(follow(node.id, "out"));
          return { next: follow(entry.id, "out") };
        }

        default:
          log("unknown node type: " + node.type, "error");
          cancelRun(run, "unknown-node");
          return { wait: true };
      }
    }

    function step(run) {
      if (run.cancelled || run.done) return;
      while (true) {
        if (run.current === null || run.current === undefined) {
          if (run.callStack.length > 0) {
            var returned = run.callStack.pop();
            run.current = returned ? returned.node : null;
            run.currentPort = returned ? returned.port : null;
            continue;
          }
          finishRun(run);
          return;
        }
        if (run.steps >= MAX_TOTAL_STEPS) {
          log("run stopped: step limit (" + MAX_TOTAL_STEPS + ")", "error");
          cancelRun(run, "step-limit");
          return;
        }
        run.steps += 1;
        var node = nodesById[run.current];
        if (!node) {
          log("run stopped: missing node " + run.current, "error");
          cancelRun(run, "missing-node");
          return;
        }
        var outcome;
        try {
          outcome = executeNode(run, node);
        } catch (error) {
          log("run stopped: " + (error && error.message ? error.message : error), "error");
          cancelRun(run, "node-error");
          return;
        }
        if (run.cancelled || run.done) return;
        if (outcome && outcome.wait) return;
        if (outcome && "next" in outcome) {
          var next = outcome.next;
          run.current = next ? next.node : null;
          run.currentPort = next ? next.port : null;
        }
        if (run.steps % SLICE_STEPS === 0) {
          scheduleSlice(run);
          return;
        }
      }
    }

    function startRun(eventNode, payload) {
      var first = follow(eventNode.id, "out");
      if (!first) return null;
      runCounter += 1;
      var run = {
        id: "run_" + runCounter,
        current: first.node,
        currentPort: first.port,
        payload: payload || {},
        epoch: inputEpoch,
        startSeq: sourceSeq,
        frames: Object.create(null),
        callStack: [],
        cancelled: false,
        done: false,
        timers: new Set(),
        steps: 0,
      };
      runs.set(run.id, run);
      report({ type: "run-start", runId: run.id, eventNode: eventNode.id });
      step(run);
      return run.id;
    }

    function dispatch(eventType, payload, sourceId) {
      if (stopped) return [];
      if (sourceId) inputBlocked = false;
      payload = Object.assign({}, payload || {});
      if (sourceId !== undefined && payload.sourceId === undefined) payload.sourceId = sourceId;
      var startedRuns = [];
      for (var i = 0; i < eventNodes.length; i++) {
        var node = eventNodes[i];
        if (!node.params || node.params.event !== eventType) continue;
        if (eventType === "timer" && payload.timerNodeId !== node.id) continue;
        if (node.params.sourceId && node.params.sourceId !== sourceId) continue;
        if (node.params.direction && payload.direction !== node.params.direction) continue;
        if (runs.size >= MAX_ACTIVE_RUNS) {
          log("event dropped: run limit (" + MAX_ACTIVE_RUNS + ")", "warn");
          break;
        }
        var runId = startRun(node, payload);
        if (runId) startedRuns.push(runId);
      }
      report({ type: "event", event: eventType, sourceId: sourceId || null, payload: payload, runs: startedRuns });
      return startedRuns;
    }

    function releaseAll(options) {
      options = options || {};
      if (options.block) {
        inputEpoch += 1;
        inputBlocked = true;
      }
      // A full release also ends every gesture hold; a waiting chain must not
      // re-acquire a source hold for a gesture that is already over.
      runs.forEach(function (active) {
        var sourceId = active.payload && active.payload.sourceId;
        if (sourceId) {
          sourceSeq += 1;
          endedSources.set("source:" + sourceId, sourceSeq);
        }
      });
      holdOrder.forEach(function (entry) {
        if (String(entry.owner).indexOf("source:") === 0) {
          sourceSeq += 1;
          endedSources.set(entry.owner, sourceSeq);
        }
      });
      keyOwners.clear();
      buttonOwners.clear();
      holdOrder.length = 0;
      sdkCall("input.releaseAll", function () {
        if (sdk.releaseAll) return sdk.releaseAll();
        return null;
      });
      reportHeld();
    }

    function onExternalRelease() {
      inputEpoch += 1;
      inputBlocked = true;
      keyOwners.clear();
      buttonOwners.clear();
      holdOrder.length = 0;
      reportHeld();
    }

    function onPermissionsChanged(event) {
      var revoked = event && Array.isArray(event.revoked) ? event.revoked : [];
      if (!revoked.length) return;
      log("permissions revoked: " + revoked.join(", ") + "; releasing held input", "warn");
      releaseAll({ block: true });
    }

    function startTimers() {
      if (timersPaused) return;
      eventNodes.forEach(function (node) {
        if (!node.params || node.params.event !== "timer") return;
        if (sessionTimers.has(node.id)) return;
        var ms = clamp(node.params.interval, 50, MAX_TIMER);
        var state = { id: 0, interval: ms, tick: timerTicks[node.id] || 0 };
        state.id = setIntervalFn(function () {
          state.tick += 1;
          timerTicks[node.id] = state.tick;
          dispatch("timer", { tick: state.tick, timerNodeId: node.id });
        }, ms);
        sessionTimers.set(node.id, state);
      });
    }

    function stopTimers() {
      sessionTimers.forEach(function (state) { clearIntervalFn(state.id); });
      sessionTimers.clear();
    }

    function setPageVisible(visible) {
      pageVisible = !!visible;
      if (!started || stopped) return;
      if (pageVisible) {
        timersPaused = false;
        startTimers();
        log("page visible: timers resumed", "info");
      } else {
        timersPaused = true;
        stopTimers();
        releaseAll();
        log("page hidden: timers paused and input released", "info");
      }
    }

    function start() {
      if (started || stopped) return;
      started = true;
      timersPaused = !pageVisible;
      startTimers();
      dispatch("start", { timestamp: now() });
    }

    function cancelAll(reason) {
      Array.from(runs.values()).forEach(function (run) { cancelRun(run, reason || "cancelled"); });
    }

    function stop() {
      if (stopped) return;
      dispatch("stop", { timestamp: now() });
      stopped = true;
      stopTimers();
      cancelAll("session-stop");
      releaseAll();
    }

    function ownerSnapshot(ledger) {
      var out = {};
      ledger.forEach(function (owners, code) { out[code] = Array.from(owners); });
      return out;
    }

    function getState() {
      var values = {};
      variables.forEach(function (value, key) { values[key] = value; });
      return {
        started: started,
        stopped: stopped,
        pageVisible: pageVisible,
        timersPaused: timersPaused,
        timerCount: sessionTimers.size,
        variables: values,
        heldKeys: Array.from(keyOwners.keys()),
        heldButtons: Array.from(buttonOwners.keys()),
        keyOwners: ownerSnapshot(keyOwners),
        buttonOwners: ownerSnapshot(buttonOwners),
        activeRuns: runs.size,
      };
    }

    function dispose() {
      stop();
      runs.clear();
      variables.clear();
      keyOwners.clear();
      buttonOwners.clear();
      holdOrder.length = 0;
      sessionTimers.clear();
    }

    return {
      version: VERSION,
      start: start,
      stop: stop,
      dispatch: dispatch,
      releaseAll: releaseAll,
      onExternalRelease: onExternalRelease,
      onPermissionsChanged: onPermissionsChanged,
      setPageVisible: setPageVisible,
      releaseSource: releaseSource,
      cancelAll: cancelAll,
      getState: getState,
      dispose: dispose,
    };
  }

  global.EasyW2INRuntime = { version: VERSION, createRuntime: createRuntime };
})(typeof globalThis !== "undefined" ? globalThis : this);
