/**
 * Events each Designer component can emit.
 *
 * Keep this in sync with src/runtime/component-bindings.js. The test
 * tests/component-events.test.js checks the runtime source against this map.
 */
export const COMPONENT_EVENTS = {
  button: ["press", "release", "tap", "longPress", "doubleTap", "cancel"],
  slider: ["change"],
  switch: ["change"],
  "text-input": ["change", "submit"],
  dpad: ["press", "release", "cancel"],
  joystick: ["press", "drag", "release", "flick", "cancel"],
  touchpad: ["press", "dragStart", "drag", "dragEnd", "release", "tap", "longPress", "doubleTap", "flick", "cancel"],
};

export function eventsForComponent(type) {
  return COMPONENT_EVENTS[type] || [];
}

export function componentSupportsEvent(type, event) {
  return eventsForComponent(type).includes(event);
}

export function componentsSupportingEvent(event) {
  return Object.keys(COMPONENT_EVENTS).filter((type) => componentSupportsEvent(type, event));
}
