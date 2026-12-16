import { COMPONENT_GUIDES, componentGuide } from "../src/core/component-guides.js";
import { COMPONENT_EVENTS, EVENT_VALUE_INFO } from "../src/core/component-events.js";
import { EVENT_TYPES } from "../src/core/chain-model.js";
import { NODE_TYPES } from "../src/core/layout.js";

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}

Deno.test("every event payload field has a base meaning", () => {
  for (const [event, def] of Object.entries(EVENT_TYPES)) {
    for (const field of def.payload) assert(EVENT_VALUE_INFO[field], `${event}.${field} has no description`);
  }
});

Deno.test("every designer component has a guide", () => {
  for (const type of NODE_TYPES) assert(COMPONENT_GUIDES[type], `missing guide for ${type}`);
});

Deno.test("guide text exists in Japanese and English", () => {
  for (const [type, guide] of Object.entries(COMPONENT_GUIDES)) {
    assert(guide.purpose?.ja && guide.purpose?.en, `${type} purpose`);
    assert(guide.operations?.ja?.length && guide.operations?.en?.length, `${type} operations`);
    assert(guide.example?.ja && guide.example?.en, `${type} example`);
  }
  for (const [field, info] of Object.entries(EVENT_VALUE_INFO)) {
    assert(info.label?.ja && info.label?.en, `${field} label`);
    assert(info.description?.ja && info.description?.en, `${field} description`);
  }
});

Deno.test("guides project the real events and component-specific types", () => {
  for (const [type, events] of Object.entries(COMPONENT_EVENTS)) {
    const guide = componentGuide(type);
    assert(guide.events.map((event) => event.id).join(",") === events.join(","), `${type} events differ`);
  }
  const sliderValue = componentGuide("slider").events[0].values.find((value) => value.field === "value");
  assert(sliderValue.type === "number", "slider value is a number");
  const switchValue = componentGuide("switch").events[0].values.find((value) => value.field === "value");
  assert(switchValue.type === "boolean", "switch value is boolean");
  const submit = componentGuide("text-input").events.find((event) => event.id === "submit");
  assert(submit.values.find((value) => value.field === "value").type === "string", "submitted text is a string");
  assert(componentGuide("label").events.length === 0, "label has no events");
  assert(componentGuide("vertical").events.length === 0, "container has no events");
  const buttonPress = componentGuide("button").events.find((event) => event.id === "press").values.map((value) => value.field);
  assert(!buttonPress.includes("direction"), "button does not provide direction");
  const dpadPress = componentGuide("dpad").events.find((event) => event.id === "press").values.map((value) => value.field);
  assert(dpadPress.includes("direction"), "dpad provides direction");
});
