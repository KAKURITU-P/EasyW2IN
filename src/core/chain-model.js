import { newId } from "./ids.js";
import { componentProvidesValue, componentSupportsEvent, describeEventValue } from "./component-events.js";

export const EVENT_TYPES = {
  press: { ja: "押下", en: "Press", payload: ["sourceId", "direction", "x", "y"] },
  release: { ja: "解放", en: "Release", payload: ["sourceId", "direction", "x", "y"] },
  tap: { ja: "タップ", en: "Tap", payload: ["sourceId", "x", "y"] },
  longPress: { ja: "長押し", en: "Long press", payload: ["sourceId", "x", "y"] },
  doubleTap: { ja: "ダブルタップ", en: "Double tap", payload: ["sourceId", "x", "y"] },
  flick: { ja: "フリック", en: "Flick", payload: ["sourceId", "dx", "dy", "direction"] },
  dragStart: { ja: "ドラッグ開始", en: "Drag start", payload: ["sourceId", "x", "y"] },
  drag: { ja: "ドラッグ", en: "Drag", payload: ["sourceId", "dx", "dy"] },
  dragEnd: { ja: "ドラッグ終了", en: "Drag end", payload: ["sourceId", "dx", "dy"] },
  change: { ja: "値の変更", en: "Value change", payload: ["sourceId", "value"] },
  submit: { ja: "送信", en: "Submit", payload: ["sourceId", "value"] },
  timer: { ja: "タイマー", en: "Timer", payload: ["tick"] },
  start: { ja: "起動", en: "Start", payload: ["timestamp"] },
  stop: { ja: "終了", en: "Stop", payload: ["timestamp"] },
  session: { ja: "セッション状態", en: "Session state", payload: ["state", "detail"] },
  cancel: { ja: "操作キャンセル", en: "Cancel", payload: ["sourceId", "reason"] },
};

export const EVENT_PAYLOAD_FIELDS = Array.from(
  new Set(Object.values(EVENT_TYPES).flatMap((event) => event.payload)),
);

export const KEY_NAMES = [
  "ESC", "TAB", "ENTER", "SPACE", "BACKSPACE", "DELETE",
  "CTRL", "SHIFT", "ALT", "WIN",
  "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12",
  "LEFT", "UP", "DOWN", "RIGHT",
  "PAGEUP", "PAGEDOWN", "HOME", "END",
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
  ..."0123456789".split(""),
];

export const COMPARISON_OPERATORS = ["==", "!=", ">", ">=", "<", "<="];

export const PORT_LABELS = {
  in: { ja: "入力", en: "in" },
  out: { ja: "次へ", en: "out" },
  true: { ja: "真", en: "true" },
  false: { ja: "偽", en: "false" },
  loop: { ja: "繰返し", en: "loop" },
  body: { ja: "本体", en: "body" },
  done: { ja: "完了", en: "done" },
};

export function valueRef(mode = "literal", value = 0) {
  if (mode === "event") return { mode: "event", path: typeof value === "string" ? value : "value" };
  if (mode === "variable") return { mode: "variable", name: typeof value === "string" ? value : "var1" };
  return { mode: "literal", value };
}

function fieldDefault(field) {
  if (field.default !== undefined) return structuredClone(field.default);
  switch (field.type) {
    case "value":
      return valueRef("literal", 0);
    case "number":
      return 0;
    case "boolean":
      return false;
    case "select":
      return field.options?.[0] ?? "";
    case "key":
      return "A";
    case "event":
      return "tap";
    case "variableName":
      return "var1";
    case "text":
      return "";
    default:
      return "";
  }
}

export const NODE_DEFS = {
  event: {
    category: "event",
    title: { ja: "イベント", en: "Event" },
    inputs: [],
    outputs: ["out"],
    fields: [
      { key: "event", type: "event", default: "tap" },
      { key: "sourceId", type: "component", default: "", optional: true },
      { key: "direction", type: "select", default: "", optional: true, showIfPayload: "direction", options: [
        { value: "", labelKey: "chains.direction.any" },
        { value: "up", labelKey: "chains.direction.up" },
        { value: "down", labelKey: "chains.direction.down" },
        { value: "left", labelKey: "chains.direction.left" },
        { value: "right", labelKey: "chains.direction.right" },
      ] },
      { key: "interval", type: "number", default: 1000, showIf: { field: "event", equals: "timer" } },
    ],
  },
  "key.down": {
    category: "action",
    title: { ja: "キー押下", en: "Key down" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [
      { key: "code", type: "key", default: "A" },
      {
        key: "hold",
        type: "select",
        default: "source",
        options: [
          { value: "source", labelKey: "chains.hold.source" },
          { value: "session", labelKey: "chains.hold.session" },
          { value: "run", labelKey: "chains.hold.run" },
        ],
      },
    ],
  },
  "key.up": {
    category: "action",
    title: { ja: "キー解放", en: "Key up" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [
      { key: "code", type: "key", default: "A" },
      { key: "scope", type: "select", default: "self", options: [
        { value: "self", labelKey: "chains.scope.self" },
        { value: "key", labelKey: "chains.scope.key" },
      ] },
    ],
  },
  "key.tap": {
    category: "action",
    title: { ja: "キー押して離す", en: "Key tap" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [{ key: "code", type: "key", default: "A" }],
  },
  "key.releaseAll": {
    category: "action",
    title: { ja: "全入力を解放", en: "Release all input" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [],
  },
  "text.send": {
    category: "action",
    title: { ja: "テキスト送信", en: "Send text" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [{ key: "text", type: "value", default: valueRef("literal", "") }],
  },
  "pointer.move": {
    category: "action",
    title: { ja: "ポインタ移動", en: "Pointer move" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [
      { key: "dx", type: "value", valueType: "number", default: valueRef("literal", 0) },
      { key: "dy", type: "value", valueType: "number", default: valueRef("literal", 0) },
    ],
  },
  "pointer.button": {
    category: "action",
    title: { ja: "ポインタボタン", en: "Pointer button" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [
      { key: "button", type: "select", options: ["left", "right"], default: "left" },
      { key: "down", type: "boolean", default: true },
      {
        key: "hold",
        type: "select",
        default: "source",
        showIf: { field: "down", equals: true },
        options: [
          { value: "source", labelKey: "chains.hold.source" },
          { value: "session", labelKey: "chains.hold.session" },
          { value: "run", labelKey: "chains.hold.run" },
        ],
      },
      {
        key: "scope",
        type: "select",
        default: "self",
        showIf: { field: "down", equals: false },
        options: [
          { value: "self", labelKey: "chains.scope.self" },
          { value: "key", labelKey: "chains.scope.button" },
        ],
      },
    ],
  },
  "pointer.click": {
    category: "action",
    title: { ja: "ポインタクリック", en: "Pointer click" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [{ key: "button", type: "select", options: ["left", "right"], default: "left" }],
  },
  wheel: {
    category: "action",
    title: { ja: "ホイール", en: "Wheel" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [
      { key: "dx", type: "value", valueType: "number", default: valueRef("literal", 0) },
      { key: "dy", type: "value", valueType: "number", default: valueRef("literal", 120) },
    ],
  },
  wait: {
    category: "flow",
    title: { ja: "待機", en: "Wait" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [{ key: "ms", type: "value", valueType: "number", default: valueRef("literal", 200) }],
  },
  setVar: {
    category: "variable",
    title: { ja: "変数設定", en: "Set variable" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [
      { key: "name", type: "variableName", default: "var1" },
      { key: "value", type: "value", default: valueRef("literal", 0) },
    ],
  },
  if: {
    category: "flow",
    title: { ja: "条件分岐", en: "If" },
    inputs: ["in"],
    outputs: ["true", "false"],
    fields: [
      { key: "left", type: "value", default: valueRef("literal", 0) },
      { key: "op", type: "select", options: COMPARISON_OPERATORS, default: "==" },
      { key: "right", type: "value", default: valueRef("literal", 0) },
    ],
  },
  repeat: {
    category: "flow",
    title: { ja: "繰り返し", en: "Repeat" },
    inputs: ["in", "loop"],
    outputs: ["body", "done"],
    fields: [{ key: "count", type: "value", valueType: "number", default: valueRef("literal", 3) }],
  },
  log: {
    category: "action",
    title: { ja: "ログ", en: "Log" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [{ key: "message", type: "text", default: "log" }],
  },
  "group.start": {
    category: "group",
    title: { ja: "共通チェーン入口", en: "Common chain start" },
    inputs: [],
    outputs: ["out"],
    fields: [{ key: "name", type: "text", default: "common" }],
  },
  call: {
    category: "group",
    title: { ja: "共通チェーン呼出", en: "Call common chain" },
    inputs: ["in"],
    outputs: ["out"],
    fields: [{ key: "group", type: "group", default: "" }],
  },
};

export const NODE_CATEGORIES = [
  { id: "event", ja: "イベント", en: "Events" },
  { id: "action", ja: "アクション", en: "Actions" },
  { id: "flow", ja: "制御", en: "Flow" },
  { id: "variable", ja: "変数", en: "Variables" },
  { id: "group", ja: "共通チェーン", en: "Common chains" },
];

export function defaultParamsFor(type) {
  const def = NODE_DEFS[type];
  if (!def) return {};
  const params = {};
  for (const field of def.fields) params[field.key] = fieldDefault(field);
  return params;
}

export function createChainNode(type, x = 80, y = 80) {
  const def = NODE_DEFS[type];
  if (!def) throw new Error(`unknown chain node type: ${type}`);
  return { id: newId("c"), type, x, y, params: defaultParamsFor(type) };
}

export function portExists(nodeType, port, direction) {
  const def = NODE_DEFS[nodeType];
  if (!def) return false;
  if (direction === "out") return def.outputs.includes(port);
  return def.inputs.includes(port);
}

export function nodeTitle(node, language = "ja") {
  if (node.type === "event") {
    const event = EVENT_TYPES[node.params?.event] || EVENT_TYPES.tap;
    return `${NODE_DEFS.event.title[language] || NODE_DEFS.event.title.en}: ${event[language] || event.en}`;
  }
  const def = NODE_DEFS[node.type];
  return def ? def.title[language] || def.title.en : node.type;
}

export function nodeSubtitle(node) {
  switch (node.type) {
    case "event":
      return node.params?.sourceId ? node.params.sourceId : "*";
    case "key.down":
    case "key.up":
    case "key.tap":
      return node.params?.code || "";
    case "setVar":
      return node.params?.name || "";
    case "call":
      return node.params?.group || "";
    case "group.start":
      return node.params?.name || "";
    case "wait":
      return `${node.params?.ms?.value ?? 0} ms`;
    default:
      return "";
  }
}

export function validateChainGraph(chains, designerRoot = null) {
  const errors = [];
  const warnings = [];
  const nodes = Array.isArray(chains?.nodes) ? chains.nodes : [];
  const connections = Array.isArray(chains?.connections) ? chains.connections : [];
  const byId = new Map();

  for (const node of nodes) {
    if (!node || typeof node.id !== "string") {
      errors.push("node without id");
      continue;
    }
    if (byId.has(node.id)) errors.push(`duplicate node id: ${node.id}`);
    if (!NODE_DEFS[node.type]) errors.push(`unknown node type: ${node.type}`);
    byId.set(node.id, node);
  }

  const fromUsed = new Set();
  const toUsed = new Set();
  for (const edge of connections) {
    const from = byId.get(edge.from?.node);
    const to = byId.get(edge.to?.node);
    if (!from || !to) {
      errors.push(`connection references a missing node: ${edge.id || "?"}`);
      continue;
    }
    if (!portExists(from.type, edge.from.port, "out")) {
      errors.push(`invalid output port: ${from.type}.${edge.from.port}`);
    }
    if (!portExists(to.type, edge.to.port, "in")) {
      errors.push(`invalid input port: ${to.type}.${edge.to.port}`);
    }
    const fromKey = `${edge.from.node}:${edge.from.port}`;
    const toKey = `${edge.to.node}:${edge.to.port}`;
    if (fromUsed.has(fromKey)) errors.push(`output port has multiple connections: ${fromKey}`);
    if (toUsed.has(toKey)) errors.push(`input port has multiple connections: ${toKey}`);
    fromUsed.add(fromKey);
    toUsed.add(toKey);
  }

  const componentTypes = new Map();
  if (designerRoot) {
    const walk = (node) => {
      if (["button", "slider", "switch", "text-input", "dpad", "joystick", "touchpad"].includes(node.type)) {
        componentTypes.set(node.id, node.type);
      }
      (node.children || []).forEach(walk);
    };
    walk(designerRoot);
  }

  const groupNames = new Set(
    nodes.filter((node) => node.type === "group.start").map((node) => node.params?.name).filter(Boolean),
  );
  const calledGroups = new Set();

  for (const node of nodes) {
    if (node.type === "event") {
      if (!EVENT_TYPES[node.params?.event]) errors.push(`unknown event: ${node.params?.event}`);
      if (node.params?.direction && !eventSupportsDirection(node.params.event)) {
        warnings.push(`event ${node.params.event} has no direction; the direction filter never matches`);
      }
      if (node.params?.sourceId) {
        if (designerRoot) {
          const sourceType = componentTypes.get(node.params.sourceId);
          if (!sourceType) errors.push(`event source does not exist: ${node.params.sourceId}`);
          else if (!componentSupportsEvent(sourceType, node.params.event)) {
            errors.push(`${sourceType} does not emit event ${node.params.event}`);
          }
        }
        if (!fromUsed.has(`${node.id}:out`)) warnings.push(`event has no outgoing connection: ${node.id}`);
      }
    }
    if (node.type === "call") {
      const group = node.params?.group;
      calledGroups.add(group);
      if (!group) warnings.push(`call node has no group: ${node.id}`);
      else if (!groupNames.has(group)) errors.push(`common chain not found: ${group}`);
    }
    if (node.type === "group.start" && !calledGroups.has(node.params?.name) && groupNames.size > 0) {
      // Checked after the loop; kept for clarity.
    }
    if (node.type === "repeat") {
      // loop input is optional; body without loop-back is allowed but runs once.
    }
  }
  for (const name of groupNames) {
    if (!calledGroups.has(name)) warnings.push(`common chain is never called: ${name}`);
  }

  // Value references: check that an upstream event provides the field and that
  // its type fits numeric action fields. These are warnings, not errors, so an
  // existing project keeps loading and exporting.
  const incoming = new Map(nodes.map((node) => [node.id, []]));
  for (const edge of connections) {
    if (byId.has(edge.to?.node) && byId.has(edge.from?.node)) incoming.get(edge.to.node).push(edge.from.node);
  }
  const sourceType = (eventNode) =>
    eventNode.params?.sourceId ? componentTypes.get(eventNode.params.sourceId) || null : null;
  const upstreamEvents = (nodeId) => {
    const found = new Map();
    const seen = new Set();
    const queue = [nodeId];
    while (queue.length) {
      const id = queue.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      for (const fromId of incoming.get(id) || []) {
        const from = byId.get(fromId);
        if (!from) continue;
        if (from.type === "event") found.set(from.id, from);
        else {
          queue.push(from.id);
          if (from.type === "group.start") {
            for (const caller of nodes) {
              if (caller.type === "call" && caller.params?.group === from.params?.name) queue.push(caller.id);
            }
          }
        }
      }
    }
    return [...found.values()];
  };
  const numeric = (value) => typeof value === "number" ? Number.isFinite(value) : typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));
  for (const node of nodes) {
    const def = NODE_DEFS[node.type];
    if (!def) continue;
    for (const field of def.fields || []) {
      if (field.type !== "value") continue;
      const ref = node.params?.[field.key];
      if (!ref || typeof ref !== "object") continue;
      const expected = field.valueType || "any";
      const where = `${def.title.en} (${node.id})`;
      if (ref.mode === "literal") {
        if (expected === "number" && !numeric(ref.value)) {
          warnings.push(`${where}: ${field.key} expects a number, but the literal is ${JSON.stringify(ref.value)}`);
        }
        continue;
      }
      if (ref.mode !== "event") continue; // a variable is only known at runtime
      const events = upstreamEvents(node.id);
      if (!events.length) continue;
      let provided = 0;
      const types = new Set();
      const missing = [];
      for (const eventNode of events) {
        const eventType = eventNode.params?.event;
        const source = sourceType(eventNode);
        const payload = EVENT_TYPES[eventType]?.payload || [];
        if (!payload.includes(ref.path) || (source && !componentProvidesValue(source, eventType, ref.path))) {
          missing.push(eventType || eventNode.id);
          continue;
        }
        provided += 1;
        types.add(describeEventValue(source, eventType, ref.path).type);
      }
      if (provided === 0) {
        warnings.push(`${where}: ${field.key} reads "${ref.path}", which no upstream event provides`);
        continue;
      }
      if (missing.length) warnings.push(`${where}: ${field.key} reads "${ref.path}", which is missing on ${missing.join(", ")}`);
      if (expected === "number") {
        const known = [...types].filter((type) => type !== "dynamic" && type !== "unknown");
        if (known.length && known.every((type) => type !== "number")) {
          warnings.push(`${where}: ${field.key} expects a number, but "${ref.path}" is ${known.join(" / ")}`);
        } else if (known.some((type) => type !== "number") || types.has("dynamic") || types.has("unknown") || missing.length) {
          warnings.push(`${where}: ${field.key} expects a number; "${ref.path}" may not be a number on every path`);
        }
      }
    }
  }
  return { errors, warnings };
}

const PERMISSION_REASONS = {
  "input.keyboard": "Send keyboard key press and release events.",
  "input.pointer": "Move the pointer and press pointer buttons.",
  "input.scroll": "Send wheel/scroll events.",
  "input.text": "Send Unicode text input.",
};

const PERMISSION_ORDER = [
  "input.keyboard",
  "input.pointer",
  "input.scroll",
  "input.text",
  "storage.private",
  "display.info",
  "storage.document",
  "feedback.haptic",
  "clipboard.write",
  "system.share",
  "input.display-touch",
  "session.disconnect",
];

export function inferPermissions(chains) {
  const found = new Map();
  for (const node of chains?.nodes || []) {
    let permission = null;
    if (node.type.startsWith("key.")) permission = "input.keyboard";
    else if (node.type.startsWith("pointer.")) permission = "input.pointer";
    else if (node.type === "wheel") permission = "input.scroll";
    else if (node.type === "text.send") permission = "input.text";
    if (!permission) continue;
    if (!found.has(permission)) found.set(permission, new Set());
    found.get(permission).add(node.type);
  }
  return [...found.entries()]
    .sort((a, b) => PERMISSION_ORDER.indexOf(a[0]) - PERMISSION_ORDER.indexOf(b[0]))
    .map(([id, usedBy]) => ({
      id,
      reason: PERMISSION_REASONS[id] || "Used by the generated Input.",
      usedBy: [...usedBy].sort(),
    }));
}

export function getGroupOptions(chains) {
  return (chains?.nodes || [])
    .filter((node) => node.type === "group.start" && node.params?.name)
    .map((node) => node.params.name);
}

export function chainToMermaid(chains) {
  const nodes = chains?.nodes || [];
  const connections = chains?.connections || [];
  const name = (node) => {
    const title = nodeTitle(node, "ja").replace(/["\n]/g, " ");
    return `${node.id}["${title}"]`;
  };
  const lines = ["flowchart TD"];
  for (const node of nodes) lines.push(`  ${name(node)}`);
  for (const edge of connections) {
    const label = edge.from.port === "out" ? "" : `|${edge.from.port}|`;
    lines.push(`  ${edge.from.node} -->${label} ${edge.to.node}`);
  }
  return lines.join("\n");
}

export function eventSupportsDirection(eventType) {
  return (EVENT_TYPES[eventType]?.payload || []).includes("direction");
}

export const CHAIN_NODE_WIDTH = 200;
export const CHAIN_PORT_TOP = 48;
export const CHAIN_PORT_SPACING = 22;

export function chainNodeHeight(node) {
  const def = NODE_DEFS[node?.type];
  const count = Math.max(def?.inputs.length || 0, def?.outputs.length || 0, 1);
  return Math.max(84, CHAIN_PORT_TOP + (count - 1) * CHAIN_PORT_SPACING + 24);
}

/**
 * Arrange a chain graph in layers: every edge points to a later column.
 * Cycles and disconnected nodes are placed without dropping any node.
 * Returns a Map of node id -> { x, y }; the caller applies it to the store.
 */
export function autoLayoutGraph(nodes, connections, { gapX = 80, gapY = 36 } = {}) {
  const list = Array.isArray(nodes) ? nodes.filter((node) => node && typeof node.id === "string") : [];
  const positions = new Map();
  if (list.length === 0) return positions;
  const ids = new Set(list.map((node) => node.id));
  const incoming = new Map(list.map((node) => [node.id, []]));
  const outgoing = new Map(list.map((node) => [node.id, []]));
  for (const edge of Array.isArray(connections) ? connections : []) {
    const from = edge?.from?.node;
    const to = edge?.to?.node;
    if (!ids.has(from) || !ids.has(to) || from === to) continue;
    incoming.get(to).push(from);
    outgoing.get(from).push(to);
  }

  const indegree = new Map(list.map((node) => [node.id, incoming.get(node.id).length]));
  const rank = new Map(list.map((node) => [node.id, 0]));
  const queue = list.filter((node) => indegree.get(node.id) === 0).map((node) => node.id);
  const ordered = new Set();
  while (queue.length) {
    const id = queue.shift();
    ordered.add(id);
    for (const next of outgoing.get(id)) {
      rank.set(next, Math.max(rank.get(next) || 0, (rank.get(id) || 0) + 1));
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  // Remaining nodes are part of a cycle. Place each after its known predecessors.
  for (const node of list) {
    if (ordered.has(node.id)) continue;
    const preds = incoming.get(node.id).filter((id) => ordered.has(id));
    rank.set(node.id, preds.length ? Math.max(...preds.map((id) => (rank.get(id) || 0) + 1)) : 0);
  }

  const byRank = new Map();
  for (const node of list) {
    const value = rank.get(node.id) || 0;
    if (!byRank.has(value)) byRank.set(value, []);
    byRank.get(value).push(node);
  }
  const originalIndex = new Map(list.map((node, index) => [node.id, index]));
  let x = 0;
  const rows = [];
  for (const value of [...byRank.keys()].sort((a, b) => a - b)) {
    const group = byRank.get(value);
    group.sort((a, b) => {
      const center = (node) => {
        const preds = incoming.get(node.id).map((id) => rows.find((row) => row.id === id)).filter(Boolean);
        return preds.length ? preds.reduce((sum, row) => sum + row.center, 0) / preds.length : Infinity;
      };
      const ca = center(a);
      const cb = center(b);
      if (ca !== cb) return ca === Infinity ? 1 : cb === Infinity ? -1 : ca - cb;
      return originalIndex.get(a.id) - originalIndex.get(b.id);
    });
    let y = 0;
    for (const node of group) {
      const height = chainNodeHeight(node);
      positions.set(node.id, { x, y });
      rows.push({ id: node.id, center: y + height / 2 });
      y += height + gapY;
    }
    x += CHAIN_NODE_WIDTH + gapX;
  }
  return positions;
}

/**
 * Find a free rectangle for a new node, scanning down and then right from the
 * desired position. Existing nodes keep their place.
 */
export function findFreePosition(nodes, desiredX, desiredY, width = CHAIN_NODE_WIDTH, height = 90, { gap = 20, maxTries = 240 } = {}) {
  const list = Array.isArray(nodes) ? nodes.filter((node) => node && Number.isFinite(node.x) && Number.isFinite(node.y)) : [];
  const overlaps = (x, y) =>
    list.some((node) =>
      x < node.x + CHAIN_NODE_WIDTH + gap &&
      x + width + gap > node.x &&
      y < node.y + chainNodeHeight(node) + gap &&
      y + height + gap > node.y
    );
  const stepY = height + gap;
  const stepX = width + gap + 20;
  const startX = Math.round(desiredX);
  const startY = Math.round(desiredY);
  for (let attempt = 0; attempt < maxTries; attempt++) {
    const column = Math.floor(attempt / 12);
    const row = attempt % 12;
    const x = startX + column * stepX;
    const y = startY + row * stepY;
    if (!overlaps(x, y)) return { x, y };
  }
  return { x: startX, y: startY };
}

/** One short explanation per chain node, shown in the Chains inspector. */
export const NODE_HELP = {
  event: {
    ja: "部品のイベントが起きたときにチェーンを開始します。「方向」を指定すると、その方向のイベントだけに絞れます。",
    en: "Starts the chain when a component event happens. Set Direction to narrow it to one direction.",
  },
  "key.down": {
    ja: "キーの保持を開始します。保持の既定は「操作が終わるまで」で、指を離すと解放されます。",
    en: "Starts holding a key. By default the hold ends when the gesture ends.",
  },
  "key.up": {
    ja: "指定した範囲のキー保持を解放します。「このチェーンが保持した分」は他の操作の保持を消しません。",
    en: "Releases a chosen range of key holds. The default releases only what this chain holds.",
  },
  "key.tap": {
    ja: "短い押下と解放を送ります。同じキーが既に保持されている場合は送りません。",
    en: "Sends a short press and release. It is skipped while the same key is already held.",
  },
  "key.releaseAll": {
    ja: "すべてのキーとポインタボタンを解放します。操作のキャンセルではなく、セッション全体の緊急停止用です。",
    en: "Releases every key and pointer button. Use it as an emergency stop, not for a normal cancel.",
  },
  "text.send": {
    ja: "指定した文字列を送信します。イベント値を選ぶと、その時点の値を送れます。",
    en: "Sends the given text. Choose an event value to send the value of the moment.",
  },
  "pointer.move": {
    ja: "ポインタを相対移動します。X・Y は絶対座標ではなく、現在位置からの移動量です。",
    en: "Moves the pointer relatively. X and Y are deltas from the current position, not absolute coordinates.",
  },
  "pointer.button": {
    ja: "ポインタボタンの保持を開始、または解放します。解放範囲はキーと同様に選べます。",
    en: "Starts or releases a pointer button hold. The release scope works like the key release scope.",
  },
  "pointer.click": {
    ja: "ポインタボタンを 1 回クリックします。保持や移動は行いません。",
    en: "Clicks a pointer button once. It does not hold or move the pointer.",
  },
  wheel: {
    ja: "ホイールを回します。X・Y はスクロール量で、正の Y は下方向です。",
    en: "Turns the wheel. X and Y are scroll amounts; positive Y scrolls down.",
  },
  wait: {
    ja: "指定時間だけチェーンの実行を中断します。待機中の操作終了や緊急解放は別に処理されます。",
    en: "Pauses this chain for the given time. Gesture end and emergency release are handled separately.",
  },
  setVar: {
    ja: "変数に値を保存します。変数はセッション内だけで、再読み込みすると消えます。",
    en: "Stores a value in a variable. Variables live for the session only.",
  },
  if: {
    ja: "2 つの値を比較し、真と偽で次のノードを分けます。文字列と数値の比較は数値に変換できる場合だけ数値として扱います。",
    en: "Compares two values and follows the true or false port. Numeric-looking strings are compared as numbers.",
  },
  repeat: {
    ja: "本体を指定回数繰り返します。本体の末尾から loop へ戻す接続が必要です。",
    en: "Repeats the body. Connect the end of the body back to loop.",
  },
  log: {
    ja: "メッセージを実行ログに記録します。入力は送りません。",
    en: "Writes a message to the runtime log. It sends no input.",
  },
  "group.start": {
    ja: "共通チェーンの入口です。複数のイベントから同じ処理を呼び出せます。",
    en: "Entry point of a common chain so several events can reuse it.",
  },
  call: {
    ja: "共通チェーンを呼び出し、終わると元のチェーンへ戻ります。",
    en: "Calls a common chain and returns to this chain when it ends.",
  },
};

