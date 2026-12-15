/*
 * EasyW2IN component bindings (generated Inputs include this file).
 * Converts DOM input into the small event vocabulary understood by chains.
 */
(function (global) {
  "use strict";

  var LONG_PRESS_MS = 500;
  var DOUBLE_TAP_MS = 300;
  var FLICK_MS = 320;
  var FLICK_DISTANCE = 28;

  function direction(dx, dy) {
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
    return dy >= 0 ? "down" : "up";
  }

  function usesDoubleTap(usedEvents, source) {
    var map = usedEvents || {};
    return (map["*"] || []).indexOf("doubleTap") >= 0 || (map[source] || []).indexOf("doubleTap") >= 0;
  }

  function bind(root, runtime, options) {
    if (!root || !runtime) return function () {};
    options = options || {};
    var cleanups = [];

    function emit(type, payload, sourceId) {
      runtime.dispatch(type, payload || {}, sourceId);
    }

    function on(target, type, handler, opts) {
      target.addEventListener(type, handler, opts);
      cleanups.push(function () { target.removeEventListener(type, handler, opts); });
    }

    function capture(element, event) {
      if (event.pointerId == null) return;
      try { element.setPointerCapture(event.pointerId); } catch (_) { /* not fatal */ }
    }

    function each(selector, callback) {
      Array.prototype.forEach.call(root.querySelectorAll(selector), callback);
    }

    each('[data-component="button"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      var delayDouble = usesDoubleTap(options.usedEvents, source);
      var state = null;
      var longTimer = 0;
      var singleTimer = 0;

      on(element, "pointerdown", function (event) {
        if (state) return;
        event.preventDefault();
        capture(element, event);
        state = { id: event.pointerId, at: Date.now(), long: false, x: event.clientX, y: event.clientY };
        element.classList.add("is-pressed");
        emit("press", { x: event.clientX, y: event.clientY }, source);
        longTimer = setTimeout(function () {
          if (!state) return;
          state.long = true;
          emit("longPress", { x: state.x, y: state.y }, source);
        }, LONG_PRESS_MS);
      });

      function finish(event, cancelled) {
        if (!state || (event.pointerId != null && event.pointerId !== state.id)) return;
        var held = state;
        state = null;
        clearTimeout(longTimer);
        element.classList.remove("is-pressed");
        if (cancelled) {
          emit("cancel", { reason: "pointercancel" }, source);
          runtime.releaseSource(source);
          return;
        }
        emit("release", { x: held.x, y: held.y }, source);
        if (!held.long) {
          if (!delayDouble) {
            emit("tap", { x: held.x, y: held.y }, source);
          } else if (singleTimer) {
            clearTimeout(singleTimer);
            singleTimer = 0;
            emit("doubleTap", { x: held.x, y: held.y }, source);
          } else {
            singleTimer = setTimeout(function () {
              singleTimer = 0;
              emit("tap", { x: held.x, y: held.y }, source);
            }, DOUBLE_TAP_MS);
          }
        }
        runtime.releaseSource(source);
      }

      on(element, "pointerup", function (event) { event.preventDefault(); finish(event, false); });
      on(element, "pointercancel", function (event) { finish(event, true); });
      on(element, "lostpointercapture", function (event) {
        if (state && event.pointerId === state.id) finish(event, true);
      });
      on(element, "click", function (event) {
        if (event.detail === 0) emit("tap", {}, source);
      });
    });

    each('[data-component="slider"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      on(element, "input", function () {
        emit("change", { value: Number(element.value) }, source);
        runtime.releaseSource(source);
      });
    });

    each('[data-component="switch"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      var input = element.querySelector('input[type="checkbox"]');
      if (!input) return;
      on(input, "change", function () {
        emit("change", { value: !!input.checked }, source);
        runtime.releaseSource(source);
      });
    });

    each('[data-component="text-input"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      var last = 0;
      var composing = false;
      on(element, "compositionstart", function () { composing = true; });
      on(element, "compositionend", function () { composing = false; });
      on(element, "input", function () {
        // Never send half-converted IME text.
        if (composing || element.composing) return;
        var now = Date.now();
        if (now - last < 100) return;
        last = now;
        emit("change", { value: element.value }, source);
        runtime.releaseSource(source);
      });
      on(element, "change", function () {
        if (composing || element.composing) return;
        emit("change", { value: element.value }, source);
        runtime.releaseSource(source);
      });
      on(element, "keydown", function (event) {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        emit("submit", { value: element.value }, source);
        runtime.releaseSource(source);
      });
    });

    each('[data-component="dpad"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      Array.prototype.forEach.call(element.querySelectorAll("[data-dir]"), function (key) {
        var dir = key.getAttribute("data-dir");
        var activePointer = null;
        function down(event) {
          if (activePointer !== null) return;
          activePointer = event.pointerId != null ? event.pointerId : "keyboard";
          event.preventDefault();
          capture(key, event);
          key.classList.add("is-pressed");
          emit("press", { direction: dir }, source);
        }
        function up(event, cancelled) {
          if (activePointer === null) return;
          if (event.pointerId != null && event.pointerId !== activePointer) return;
          activePointer = null;
          key.classList.remove("is-pressed");
          if (cancelled) emit("cancel", { direction: dir, reason: "pointercancel" }, source);
          else emit("release", { direction: dir }, source);
          runtime.releaseSource(source, dir);
        }
        on(key, "pointerdown", down);
        on(key, "pointerup", function (event) { event.preventDefault(); up(event, false); });
        on(key, "pointercancel", function (event) { up(event, true); });
        on(key, "lostpointercapture", function (event) { if (activePointer !== null) up(event, true); });
        on(key, "keydown", function (event) {
          if (event.key !== " " && event.key !== "Enter") return;
          if (event.repeat) { event.preventDefault(); return; }
          down(event);
        });
        on(key, "keyup", function (event) {
          if (event.key !== " " && event.key !== "Enter") return;
          up(event, false);
        });
        on(key, "blur", function (event) { if (activePointer !== null) up(event, true); });
      });
    });

    each('[data-component="joystick"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      var base = element.querySelector(".ew2in-joystick-base") || element;
      var knob = element.querySelector(".ew2in-joystick-knob");
      var state = null;

      function point(event) {
        var rect = base.getBoundingClientRect();
        return {
          x: event.clientX - rect.left - rect.width / 2,
          y: event.clientY - rect.top - rect.height / 2,
          radius: Math.max(1, Math.min(rect.width, rect.height) / 2),
        };
      }
      function setKnob(dx, dy) {
        if (knob) knob.style.transform = "translate(" + dx + "px," + dy + "px)";
      }
      on(element, "pointerdown", function (event) {
        if (state) return;
        event.preventDefault();
        capture(element, event);
        var p = point(event);
        state = { id: event.pointerId, x: event.clientX, y: event.clientY, at: Date.now(), moved: 0 };
        element.classList.add("is-active");
        emit("press", { x: p.x, y: p.y }, source);
      });
      on(element, "pointermove", function (event) {
        if (!state || event.pointerId !== state.id) return;
        event.preventDefault();
        var p = point(event);
        var limit = p.radius;
        var length = Math.hypot(p.x, p.y);
        var scale = length > limit ? limit / length : 1;
        var dx = Math.round(p.x * scale);
        var dy = Math.round(p.y * scale);
        setKnob(dx, dy);
        state.moved += Math.hypot(event.clientX - state.x, event.clientY - state.y);
        state.x = event.clientX;
        state.y = event.clientY;
        emit("drag", { dx: dx, dy: dy }, source);
      });
      function finish(event, cancelled) {
        if (!state || (event.pointerId != null && event.pointerId !== state.id)) return;
        var held = state;
        state = null;
        element.classList.remove("is-active");
        setKnob(0, 0);
        if (cancelled) {
          emit("cancel", { reason: "pointercancel" }, source);
          runtime.releaseSource(source);
          return;
        }
        emit("release", {}, source);
        if (held.moved >= FLICK_DISTANCE && Date.now() - held.at <= FLICK_MS) {
          var p = point(event);
          emit("flick", { dx: Math.round(p.x), dy: Math.round(p.y), direction: direction(p.x, p.y) }, source);
        }
        runtime.releaseSource(source);
      }
      on(element, "pointerup", function (event) { event.preventDefault(); finish(event, false); });
      on(element, "pointercancel", function (event) { finish(event, true); });
      on(element, "lostpointercapture", function (event) { if (state) finish(event, true); });
    });

    each('[data-component="touchpad"]', function (element) {
      if (element.__easyw2inBound) return;
      element.__easyw2inBound = true;
      var source = element.getAttribute("data-node-id");
      var delayDouble = usesDoubleTap(options.usedEvents, source);
      var state = null;
      var longTimer = 0;
      var singleTimer = 0;

      function point(event) {
        var rect = element.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
      }
      on(element, "pointerdown", function (event) {
        if (state) return;
        event.preventDefault();
        capture(element, event);
        var p = point(event);
        state = {
          id: event.pointerId, lastX: event.clientX, lastY: event.clientY,
          startX: event.clientX, startY: event.clientY, at: Date.now(),
          moved: 0, long: false, dragging: false, x: p.x, y: p.y,
        };
        element.classList.add("is-pressed");
        emit("press", { x: p.x, y: p.y }, source);
        longTimer = setTimeout(function () {
          if (!state || state.dragging) return;
          state.long = true;
          // The press phase is over: anything it held ends before the long-press action.
          runtime.releaseSource(source);
          emit("longPress", { x: state.x, y: state.y }, source);
          runtime.releaseSource(source);
        }, LONG_PRESS_MS);
      });
      on(element, "pointermove", function (event) {
        if (!state || event.pointerId !== state.id) return;
        event.preventDefault();
        if (state.long) return;
        var dx = event.clientX - state.lastX;
        var dy = event.clientY - state.lastY;
        state.lastX = event.clientX;
        state.lastY = event.clientY;
        state.moved += Math.hypot(dx, dy);
        var p = point(event);
        state.x = p.x;
        state.y = p.y;
        if (!state.dragging && state.moved >= 4) {
          state.dragging = true;
          clearTimeout(longTimer);
          emit("dragStart", { x: p.x, y: p.y }, source);
        }
        if (state.dragging && (dx !== 0 || dy !== 0)) emit("drag", { dx: dx, dy: dy }, source);
      });
      function finish(event, cancelled) {
        if (!state || (event.pointerId != null && event.pointerId !== state.id)) return;
        var held = state;
        state = null;
        clearTimeout(longTimer);
        element.classList.remove("is-pressed");
        if (cancelled) {
          emit("cancel", { reason: "pointercancel" }, source);
          runtime.releaseSource(source);
          return;
        }
        emit("release", { x: held.x, y: held.y }, source);
        // End the press phase before one-shot outcomes so a tap is not a click
        // while the same gesture still holds a pointer button.
        runtime.releaseSource(source);
        var totalDx = event.clientX - held.startX;
        var totalDy = event.clientY - held.startY;
        var duration = Date.now() - held.at;
        if (held.dragging) {
          emit("dragEnd", { dx: totalDx, dy: totalDy }, source);
          if (Math.hypot(totalDx, totalDy) >= FLICK_DISTANCE && duration <= FLICK_MS) {
            emit("flick", { dx: totalDx, dy: totalDy, direction: direction(totalDx, totalDy) }, source);
          }
          runtime.releaseSource(source);
          return;
        }
        if (held.long) {
          runtime.releaseSource(source);
          return;
        }
        if (!delayDouble) {
          emit("tap", { x: held.x, y: held.y }, source);
        } else if (singleTimer) {
          clearTimeout(singleTimer);
          singleTimer = 0;
          emit("doubleTap", { x: held.x, y: held.y }, source);
        } else {
          singleTimer = setTimeout(function () {
            singleTimer = 0;
            emit("tap", { x: held.x, y: held.y }, source);
            runtime.releaseSource(source);
          }, DOUBLE_TAP_MS);
        }
        runtime.releaseSource(source);
      }
      on(element, "pointerup", function (event) { event.preventDefault(); finish(event, false); });
      on(element, "pointercancel", function (event) { finish(event, true); });
      on(element, "lostpointercapture", function (event) { if (state) finish(event, true); });
    });

    return function unbind() {
      cleanups.forEach(function (cleanup) { cleanup(); });
      cleanups.length = 0;
    };
  }

  global.EasyW2INBindings = { bind: bind, usesDoubleTap: usesDoubleTap, version: "0.1.0" };
})(typeof globalThis !== "undefined" ? globalThis : this);
