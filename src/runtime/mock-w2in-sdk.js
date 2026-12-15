/*
 * Mock W2IN SDK for EasyW2IN Preview only.
 *
 * This file is never included in an exported .w2in package. It approximates the
 * public SDK surface so that the generated HTML/CSS/JS can run unchanged inside
 * a sandboxed iframe, and reports state to the parent for the Preview panels.
 */
(function () {
  "use strict";

  var boot = window.__EASY_W2IN_PREVIEW__ || {};
  var config = boot.config || boot;
  var nonce = config.nonce || boot.nonce || "";

  function post(payload) {
    try {
      window.parent.postMessage(Object.assign({ __easyw2inPreview: true, nonce: nonce }, payload), "*");
    } catch (_) { /* preview must not break */ }
  }

  var declared = new Set((config.permissions && config.permissions.declared) || []);
  var granted = new Set((config.permissions && config.permissions.granted) || []);
  var capabilities = new Set(config.capabilities || []);
  var viewport = Object.assign({ widthCss: 400, heightCss: 460, devicePixelRatio: 2, densityDpi: 420, orientation: "portrait", displayId: 0, insetsCss: { top: 0, right: 0, bottom: 0, left: 0 } }, config.viewport || {});
  var transport = config.transport || "connected";
  var ready = false;
  var session = null;
  var heldKeys = new Set();
  var heldButtons = new Set();
  var storage = new Map();
  var listeners = Object.create(null);
  var display = { uiLanguage: "ja", keyboardLayout: "auto", theme: "dark", cursorSpeed: 1, scrollSpeed: 1, naturalScroll: false, scrollInertia: false };

  function emit(type, payload) {
    var list = listeners[type] || [];
    list.slice().forEach(function (callback) {
      try { callback(payload); } catch (error) { post({ type: "log", level: "error", message: String(error && error.message || error) }); }
    });
    (listeners["*"] || []).slice().forEach(function (callback) {
      try { callback(type, payload); } catch (_) { /* ignore */ }
    });
    post({ type: "sdk-event", event: type, payload: payload });
  }

  function ackError(code, permission, message, detail) {
    var error = { code: code, message: message || code };
    if (permission) error.permission = permission;
    if (detail) error.detail = detail;
    return { ok: false, error: error };
  }

  function check(permission) {
    if (permission && !declared.has(permission)) return ackError("PERMISSION_NOT_DECLARED", permission, "permission is not declared by the package: " + permission);
    if (permission && !granted.has(permission)) return ackError("PERMISSION_DENIED", permission, "permission is not granted: " + permission);
    if (transport !== "connected" && permission) return ackError("NOT_CONNECTED", permission, "transport is not connected");
    return null;
  }

  function reportHeld() {
    post({ type: "held", keys: Array.from(heldKeys), buttons: Array.from(heldButtons) });
  }

  function record(method, args, ack) {
    post({ type: "ack", method: method, args: args, ack: ack });
    return ack;
  }

  function normalizeCode(code) {
    if (typeof code === "number") return code;
    return String(code == null ? "" : code).toUpperCase();
  }

  var api = {
    __sdk: true,
    version: "0.1.0-preview",
    codes: {},
    isExtended: function () { return false; },
    hasPermission: function (id) { return granted.has(id); },
    on: function (type, callback) {
      (listeners[type] || (listeners[type] = [])).push(callback);
      if (ready && (type === "ready" || type === "session")) setTimeout(function () { callback(session); }, 0);
      if (ready && type === "permissions") setTimeout(function () { callback({ permissions: Array.from(granted), revoked: [] }); }, 0);
      return api;
    },
    off: function (type, callback) {
      if (!listeners[type]) return api;
      listeners[type] = callback ? listeners[type].filter(function (item) { return item !== callback; }) : [];
      return api;
    },
    key: {
      down: function (code) {
        var bad = check("input.keyboard");
        if (bad) return record("key.down", [code], bad);
        heldKeys.add(normalizeCode(code));
        reportHeld();
        return record("key.down", [code], { ok: true });
      },
      up: function (code) {
        var bad = check("input.keyboard");
        if (bad) return record("key.up", [code], bad);
        heldKeys.delete(normalizeCode(code));
        reportHeld();
        return record("key.up", [code], { ok: true });
      },
      tap: function (code) {
        var bad = check("input.keyboard");
        if (bad) return record("key.tap", [code], bad);
        return record("key.tap", [code], { ok: true });
      },
      chord: function (modifiers, code) {
        var bad = check("input.keyboard");
        if (bad) return record("key.chord", [modifiers, code], bad);
        return record("key.chord", [modifiers, code], { ok: true });
      },
    },
    text: function (value) {
      var bad = check("input.text");
      if (bad) return record("text", [value], bad);
      if (!value) return record("text", [value], ackError("INVALID_ARGUMENT", "input.text", "empty text", "empty_text"));
      return record("text", [value], { ok: true });
    },
    pointer: {
      move: function (dx, dy) {
        var bad = check("input.pointer");
        if (bad) return record("pointer.move", [dx, dy], bad);
        return record("pointer.move", [dx, dy], { ok: true });
      },
      button: function (button, down) {
        var bad = check("input.pointer");
        if (bad) return record("pointer.button", [button, down], bad);
        if (down) heldButtons.add(button); else heldButtons.delete(button);
        reportHeld();
        return record("pointer.button", [button, down], { ok: true });
      },
      click: function (button) {
        var bad = check("input.pointer");
        if (bad) return record("pointer.click", [button], bad);
        return record("pointer.click", [button], { ok: true });
      },
      scroll: function (dx, dy) {
        var bad = check("input.scroll");
        if (bad) return record("pointer.scroll", [dx, dy], bad);
        return record("pointer.scroll", [dx, dy], { ok: true });
      },
      wheel: function (dx, dy) {
        var bad = check("input.scroll");
        if (bad) return record("wheel", [dx, dy], bad);
        return record("wheel", [dx, dy], { ok: true });
      },
    },
    displayTouch: function (enabled) {
      var bad = check("input.display-touch");
      if (bad) return record("displayTouch", [enabled], bad);
      return record("displayTouch", [enabled], { ok: true });
    },
    releaseAll: function () {
      heldKeys.clear();
      heldButtons.clear();
      reportHeld();
      return record("releaseAll", [], { ok: true });
    },
    disconnect: function () {
      var bad = check("session.disconnect");
      if (bad) return record("disconnect", [], bad);
      transport = "disconnected";
      emit("transport", { state: transport, kind: "preview" });
      return record("disconnect", [], { ok: true });
    },
    storage: {
      get: function (key) {
        var bad = check("storage.private");
        if (bad) return Promise.reject(new Error(bad.error.code));
        return Promise.resolve(storage.has(key) ? storage.get(key) : null);
      },
      set: function (key, value) {
        var bad = check("storage.private");
        if (bad) return Promise.reject(new Error(bad.error.code));
        storage.set(key, String(value));
        return Promise.resolve(true);
      },
    },
    document: {
      open: function () {
        var bad = check("storage.document");
        if (bad) return Promise.reject(new Error(bad.error.code));
        return Promise.reject(new Error("document.open is not simulated in Preview"));
      },
      save: function () {
        var bad = check("storage.document");
        if (bad) return Promise.reject(new Error(bad.error.code));
        return Promise.reject(new Error("document.save is not simulated in Preview"));
      },
    },
    haptic: {
      play: function (effect) {
        var bad = check("feedback.haptic");
        if (bad) return record("haptic.play", [effect], bad);
        return record("haptic.play", [effect], { ok: true });
      },
    },
    clipboard: {
      write: function (text) {
        var bad = check("clipboard.write");
        if (bad) return record("clipboard.write", [text], bad);
        return record("clipboard.write", [text], { ok: true });
      },
    },
    share: {
      text: function (text, subject) {
        var bad = check("system.share");
        if (bad) return record("share.text", [text, subject], bad);
        return record("share.text", [text, subject], { ok: true });
      },
    },
    whenReady: function () {
      if (ready) return Promise.resolve(session);
      return new Promise(function (resolve) { api.on("ready", resolve); });
    },
  };

  Object.defineProperties(api, {
    ready: { get: function () { return ready; } },
    session: { get: function () { return session; } },
    display: { get: function () { return display; } },
    transport: { get: function () { return transport; } },
    viewport: { get: function () { return viewport; } },
    permissions: { get: function () { return Array.from(granted); } },
    capabilities: { get: function () { return Array.from(capabilities); } },
    heldModifiers: { get: function () { return Array.from(heldKeys); } },
  });

  window.W2IN = api;
  window.W2INNative = {
    log: function (message) { post({ type: "log", message: String(message) }); },
    post: function (json) {
      var message;
      try { message = JSON.parse(String(json)); } catch (_) { return JSON.stringify(ackError("invalid_json", null, "invalid JSON")); }
      var type = message && message.type;
      if (type === "ping") return JSON.stringify({ ok: true });
      if (type === "input.releaseAll") { api.releaseAll(); return JSON.stringify({ ok: true }); }
      return JSON.stringify({ ok: true, note: "mock bridge: " + String(type) });
    },
  };

  function makeSession() {
    return {
      v: 1,
      type: "session.ready",
      sessionId: "preview-session",
      protocolVersion: 1,
      specVersion: "0.1",
      package: {
        id: config.packageId || "dev.example.preview",
        name: config.packageName || "Preview",
        version: config.packageVersion || "0.1.0",
        publisherId: "preview",
        publisherName: "Preview",
        manifestSha256: "0".repeat(64),
        packageSha256: "0".repeat(64),
        signatureVerified: false,
        signerKeyId: null,
      },
      transport: { kind: "preview", state: transport },
      capabilities: Array.from(capabilities),
      permissions: Array.from(granted),
      requestedPermissions: Array.from(declared),
      requiredPermissions: Array.from(declared),
      optionalPermissions: [],
      permissionDetails: Array.from(declared).map(function (id) {
        return { id: id, required: true, reason: null, runtimeDescription: "Preview permission", declared: true, supported: true, granted: granted.has(id), revoked: false };
      }),
      viewport: viewport,
      limits: { maxMessageBytes: 16384, maxHeldKeys: 16, maxTextCodePoints: 64, maxDelta: 2048, maxWheel: 1200, maxStorageValue: 65536 },
      client: { requestedCapabilities: [] },
      display: display,
    };
  }

  setTimeout(function () {
    session = makeSession();
    ready = true;
    emit("ready", session);
    emit("session", session);
  }, 0);

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.__easyw2inHost !== true || data.nonce !== nonce) return;
    if (data.type === "config") {
      var next = data.config || {};
      if (next.viewport) {
        viewport = Object.assign({}, viewport, next.viewport);
        if (session) session.viewport = viewport;
        emit("viewport", viewport);
      }
      if (next.permissions) {
        if (next.permissions.granted) granted = new Set(next.permissions.granted);
        if (next.permissions.declared) declared = new Set(next.permissions.declared);
        if (session) {
          session.permissions = Array.from(granted);
          session.requestedPermissions = Array.from(declared);
          session.requiredPermissions = Array.from(declared);
          session.permissionDetails = Array.from(declared).map(function (id) {
            return { id: id, required: true, reason: null, runtimeDescription: "Preview permission", declared: true, supported: true, granted: granted.has(id), revoked: false };
          });
        }
        emit("permissions", { permissions: Array.from(granted), revoked: [] });
      }
      if (next.capabilities) {
        capabilities = new Set(next.capabilities);
        if (session) session.capabilities = Array.from(capabilities);
        emit("capabilities", Array.from(capabilities));
      }
      if (next.transport) {
        transport = next.transport;
        if (session) session.transport = { kind: "preview", state: transport };
        emit("transport", { state: transport, kind: "preview" });
      }
      if (next.display) {
        display = Object.assign({}, display, next.display);
        if (session) session.display = display;
        emit("config", display);
      }
      if (next.command === "releaseAll") api.releaseAll();
    }
  });
})();
