/**
 * Events each Designer component can emit, and the meaning of their values.
 *
 * This module is the single source for the Chains value picker, the type
 * validation and the component guides. Keep it in sync with
 * src/runtime/component-bindings.js; tests/component-events.test.js checks the
 * emitted event names.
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

const DIRECTION_COMPONENTS = new Set(["dpad", "joystick", "touchpad"]);

/** Whether this component actually fills a payload field for the event. */
export function componentProvidesValue(componentType, _eventType, field) {
  if (field === "direction") return DIRECTION_COMPONENTS.has(componentType);
  return true;
}

/**
 * Base meaning of every payload field used by EVENT_TYPES.
 * type is one of: number, string, boolean, dynamic, unknown.
 */
export const EVENT_VALUE_INFO = {
  sourceId: {
    type: "string",
    label: { ja: "入力元ID", en: "Source ID" },
    description: {
      ja: "イベントを発生させた部品の識別子です。数値ではありません。",
      en: "Identifier of the component that emitted the event. It is not a number.",
    },
  },
  direction: {
    type: "string",
    label: { ja: "操作方向", en: "Direction" },
    description: {
      ja: "up / down / left / right のいずれかです。",
      en: "One of up, down, left or right.",
    },
  },
  x: {
    type: "number",
    label: { ja: "位置 X", en: "Position X" },
    description: { ja: "操作した位置の X 座標です。", en: "X coordinate of the interaction." },
  },
  y: {
    type: "number",
    label: { ja: "位置 Y", en: "Position Y" },
    description: { ja: "操作した位置の Y 座標です。", en: "Y coordinate of the interaction." },
  },
  dx: {
    type: "number",
    label: { ja: "横方向の移動量", en: "Horizontal delta" },
    description: { ja: "前回の位置からの横方向の移動量です。", en: "Horizontal movement since the previous position." },
  },
  dy: {
    type: "number",
    label: { ja: "縦方向の移動量", en: "Vertical delta" },
    description: { ja: "前回の位置からの縦方向の移動量です。", en: "Vertical movement since the previous position." },
  },
  value: {
    type: "dynamic",
    label: { ja: "値", en: "Value" },
    description: {
      ja: "部品によって数値・真偽値・文字列のいずれかになります。",
      en: "A number, boolean or string depending on the component.",
    },
  },
  tick: {
    type: "number",
    label: { ja: "発火回数", en: "Tick" },
    description: { ja: "タイマーが発火した回数です。", en: "Number of timer ticks so far." },
  },
  timestamp: {
    type: "number",
    label: { ja: "時刻", en: "Timestamp" },
    description: { ja: "イベントが発生した時刻（ミリ秒）です。", en: "Time of the event in milliseconds." },
  },
  state: {
    type: "string",
    label: { ja: "セッション状態", en: "Session state" },
    description: { ja: "接続やセッションの状態です。", en: "Connection or session state." },
  },
  detail: {
    type: "string",
    label: { ja: "詳細", en: "Detail" },
    description: { ja: "状態の補足情報です。", en: "Extra information about the state." },
  },
  reason: {
    type: "string",
    label: { ja: "理由", en: "Reason" },
    description: { ja: "キャンセルなどの理由です。", en: "Why the event happened, for example a cancel reason." },
  },
};

/**
 * Component-specific meaning. Only entries that differ from EVENT_VALUE_INFO
 * need to be listed. value is the field whose type changes between components.
 */
export const COMPONENT_EVENT_VALUE_OVERRIDES = {
  button: {
    press: { x: { description: { ja: "押した位置の画面座標です。", en: "Screen coordinate of the press." } }, y: { description: { ja: "押した位置の画面座標です。", en: "Screen coordinate of the press." } } },
    release: { x: { description: { ja: "離した位置の画面座標です。", en: "Screen coordinate of the release." } }, y: { description: { ja: "離した位置の画面座標です。", en: "Screen coordinate of the release." } } },
  },
  slider: {
    change: {
      value: {
        type: "number",
        label: { ja: "現在のスライダー値", en: "Current slider value" },
        description: {
          ja: "スライダーの現在値です。変更前との差分や、動かし続ける速度ではありません。",
          en: "The current slider value. It is not a delta or a continuous speed.",
        },
      },
    },
  },
  switch: {
    change: {
      value: {
        type: "boolean",
        label: { ja: "スイッチの状態", en: "Switch state" },
        description: { ja: "オンなら true、オフなら false です。", en: "true when on, false when off." },
      },
    },
  },
  "text-input": {
    change: {
      value: {
        type: "string",
        label: { ja: "入力中の文字列", en: "Current text" },
        description: { ja: "入力欄の全文です。1 文字ずつの差分ではありません。", en: "The whole field value, not a per-character delta." },
      },
    },
    submit: {
      value: {
        type: "string",
        label: { ja: "確定した文字列", en: "Submitted text" },
        description: { ja: "Enter で確定したときの全文です。", en: "The whole value when Enter was pressed." },
      },
    },
  },
  dpad: {
    press: { direction: { description: { ja: "押した方向です。", en: "Direction that was pressed." } } },
    release: { direction: { description: { ja: "離した方向です。", en: "Direction that was released." } } },
    cancel: { direction: { description: { ja: "キャンセルされた方向です。", en: "Direction that was cancelled." } } },
  },
  touchpad: {
    press: { x: { description: { ja: "面の左上を基準とした位置です。", en: "Position relative to the top-left of the pad." } }, y: { description: { ja: "面の左上を基準とした位置です。", en: "Position relative to the top-left of the pad." } } },
    tap: { x: { description: { ja: "面の左上を基準とした位置です。", en: "Position relative to the top-left of the pad." } }, y: { description: { ja: "面の左上を基準とした位置です。", en: "Position relative to the top-left of the pad." } } },
    drag: { dx: { description: { ja: "前回のイベントからの移動量です。", en: "Movement since the previous event." } }, dy: { description: { ja: "前回のイベントからの移動量です。", en: "Movement since the previous event." } } },
    dragEnd: { dx: { description: { ja: "ドラッグ全体の移動量です。", en: "Total movement of the drag." } }, dy: { description: { ja: "ドラッグ全体の移動量です。", en: "Total movement of the drag." } } },
    flick: { dx: { description: { ja: "フリックの移動量です。", en: "Movement of the flick." } }, dy: { description: { ja: "フリックの移動量です。", en: "Movement of the flick." } } },
  },
  joystick: {
    drag: { dx: { description: { ja: "中心からのノブの変位です。", en: "Knob offset from the center." } }, dy: { description: { ja: "中心からのノブの変位です。", en: "Knob offset from the center." } } },
    flick: { dx: { description: { ja: "フリックの移動量です。", en: "Movement of the flick." } }, dy: { description: { ja: "フリックの移動量です。", en: "Movement of the flick." } } },
  },
};

export const VALUE_TYPE_LABELS = {
  number: { ja: "数値", en: "number" },
  string: { ja: "文字列", en: "string" },
  boolean: { ja: "真偽値", en: "boolean" },
  dynamic: { ja: "部品による", en: "depends on the component" },
  unknown: { ja: "不明", en: "unknown" },
};

export function valueTypeLabel(type, language = "ja") {
  return (VALUE_TYPE_LABELS[type] || VALUE_TYPE_LABELS.unknown)[language] || VALUE_TYPE_LABELS.unknown.en;
}

/**
 * Meaning of one payload field for a component and event.
 * Returns { field, type, label, description }.
 */
export function describeEventValue(componentType, eventType, field) {
  const base = EVENT_VALUE_INFO[field] || {
    type: "unknown",
    label: { ja: String(field), en: String(field) },
    description: { ja: "", en: "" },
  };
  const override = COMPONENT_EVENT_VALUE_OVERRIDES[componentType]?.[eventType]?.[field];
  return { field, ...base, ...(override || {}) };
}
