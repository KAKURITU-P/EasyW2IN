/**
 * Short, implementation-based guides for the Designer components.
 *
 * The events and values are not written here: they are assembled from
 * COMPONENT_EVENTS / EVENT_TYPES / describeEventValue so the guide cannot
 * drift from the runtime vocabulary.
 */
import { TYPE_LABELS } from "./layout.js";
import { COMPONENT_EVENTS, componentProvidesValue, describeEventValue } from "./component-events.js";
import { EVENT_TYPES } from "./chain-model.js";

export const COMPONENT_GUIDES = {
  button: {
    purpose: {
      ja: "押した・離した・長押しなどの操作をイベントとして Chains に伝える基本の部品です。",
      en: "A basic control that turns press, release and long-press gestures into chain events.",
    },
    operations: {
      ja: ["タップ", "長押し（500ms 以上）", "ダブルタップ（ダブルタップを使うチェーンがある場合）"],
      en: ["Tap", "Long press (500ms or more)", "Double tap (only when a chain listens for it)"],
    },
    example: {
      ja: "ボタン → イベント: タップ → キーを押して離す（Enter）",
      en: "Button → Event: tap → Key tap (Enter)",
    },
    notes: {
      ja: ["長押しが成立すると、同じ操作からタップは出ません。", "ダブルタップを使うチェーンがある場合だけ、タップの確定が 300ms 遅れます。"],
      en: ["After a long press, the same gesture does not emit a tap.", "Tap confirmation is delayed by 300ms only when a chain listens for double tap."],
    },
  },
  label: {
    purpose: {
      ja: "文字や説明を表示するだけの部品です。入力イベントはありません。",
      en: "Displays text or a hint. It does not emit input events.",
    },
    operations: { ja: ["なし（表示のみ）"], en: ["None (display only)"] },
    example: {
      ja: "キー名や操作説明を画面に表示する。",
      en: "Show a key name or a short instruction.",
    },
    notes: {
      ja: ["現在は Chains から表示文字を変更できません。文字は Inspector で設定します。"],
      en: ["Chains cannot change the text yet. Edit it in the Inspector."],
    },
  },
  slider: {
    purpose: {
      ja: "数値を連続的に変更するための部品です。値を変更するたびに、現在の数値を Chains へ提供します。",
      en: "Changes a number continuously and sends the current number to Chains on every change.",
    },
    operations: { ja: ["つまみをドラッグする", "トラック上をクリックする"], en: ["Drag the thumb", "Click on the track"] },
    example: {
      ja: "スライダー → イベント: 値の変更 → ホイール（X: 固定値 0、Y: イベント値 value）",
      en: "Slider → Event: value change → Wheel (X: literal 0, Y: event value)",
    },
    notes: {
      ja: ["提供するのは現在値です。変更前との差分や、動かし続ける速度ではありません。", "Chains からスライダーの表示値を変更することはできません。"],
      en: ["The value is the current position, not a delta or a continuous speed.", "Chains cannot set the slider's displayed value."],
    },
  },
  switch: {
    purpose: {
      ja: "オンとオフを切り替える部品です。切り替えるたびに状態を Chains へ提供します。",
      en: "Toggles between on and off and sends the state to Chains.",
    },
    operations: { ja: ["オン / オフを切り替える"], en: ["Toggle on or off"] },
    example: {
      ja: "スイッチ → イベント: 値の変更 → 条件分岐（value == true）→ キー押下",
      en: "Switch → Event: value change → If (value == true) → Key down",
    },
    notes: {
      ja: ["状態は保存されません。再読み込みすると初期値に戻ります。", "Chains からスイッチの表示状態を変更することはできません。"],
      en: ["The state is not persisted; it resets on reload.", "Chains cannot change the switch's displayed state."],
    },
  },
  "text-input": {
    purpose: {
      ja: "文字列を入力する部品です。入力中の全文と、Enter で確定した値を Chains へ提供します。",
      en: "A text field. It sends the current text while typing and the final text on Enter.",
    },
    operations: { ja: ["文字を入力する", "Enter で確定する"], en: ["Type text", "Press Enter to submit"] },
    example: {
      ja: "テキスト入力 → イベント: 送信 → テキスト送信（イベント値 value）",
      en: "Text input → Event: submit → Send text (event value)",
    },
    notes: {
      ja: ["値の変更（change）は入力のたびに全文を送るため、受け側で文字が重複することがあります。送信（submit）を推奨します。", "IME の変換中は送信しません。", "Enter 以外では、フォーカスを外したときに change が出ます。"],
      en: ["Value change sends the whole text on each edit, which can duplicate text on the receiving side. Prefer submit.", "Nothing is sent while an IME composition is in progress.", "Without Enter, change is emitted when the field loses focus."],
    },
  },
  dpad: {
    purpose: {
      ja: "上下左右の方向操作を伝える部品です。複数の方向を同時に押せます。",
      en: "A directional pad. Several directions can be held at the same time.",
    },
    operations: { ja: ["方向キーを押す / 離す", "複数方向の同時押し"], en: ["Press or release a direction", "Hold several directions"] },
    example: {
      ja: "十字キー → イベント: 押下（方向: 上）→ キー押下（UP、保持: 操作が終わるまで）",
      en: "D-Pad → Event: press (direction: up) → Key down (UP, hold until the gesture ends)",
    },
    notes: {
      ja: ["方向ごとにチェーンを作る場合は、イベントノードの「方向」を指定します。", "斜め入力は 2 方向の同時押しとして扱います。"],
      en: ["To make one chain per direction, set the event node's Direction filter.", "Diagonal input is treated as two directions held together."],
    },
  },
  touchpad: {
    purpose: {
      ja: "指の移動を相対的なポインタ移動やクリックとして伝える部品です。",
      en: "Turns finger movement into relative pointer movement, clicks and drags.",
    },
    operations: { ja: ["ドラッグ", "タップ", "長押し", "フリック"], en: ["Drag", "Tap", "Long press", "Flick"] },
    example: {
      ja: "タッチパッド → ドラッグ開始 → ポインタボタン（左・押下）／ドラッグ → ポインタ移動（dx, dy）",
      en: "Touchpad → Drag start → Pointer button (left, down) / Drag → Pointer move (dx, dy)",
    },
    notes: {
      ja: ["4px 以上動くとドラッグとして扱い、長押しは発生しません。", "ドラッグの dx/dy は前回のイベントからの移動量です。", "2 本指スクロールには対応していません。"],
      en: ["Moving 4px or more is a drag, so long press does not fire.", "Drag dx/dy is the movement since the previous event.", "Two-finger scrolling is not supported."],
    },
  },
  vertical: {
    purpose: { ja: "子要素を縦に並べるコンテナです。画面全体のルートにも使います。", en: "Stacks children vertically. It is also the root of the screen." },
    operations: { ja: ["子要素を追加する", "子要素を並べ替える"], en: ["Add children", "Reorder children"] },
    example: { ja: "ラベル → 十字キー → ボタンの順に縦に並べる。", en: "Stack a label, a D-Pad and a button." },
    notes: { ja: ["入力イベントはありません。", "子の幅は「親に合わせる」「固定 px」「割合 %」「内容に合わせる」から選べます。"], en: ["It does not emit input events.", "Child width can fill the parent, be fixed, be a percentage, or fit the content."] },
  },
  horizontal: {
    purpose: { ja: "子要素を横に並べるコンテナです。", en: "Arranges children in a row." },
    operations: { ja: ["子要素を追加する", "子要素を並べ替える"], en: ["Add children", "Reorder children"] },
    example: { ja: "ボタンを横一列に並べる。", en: "Place buttons in one row." },
    notes: { ja: ["入力イベントはありません。"], en: ["It does not emit input events."] },
  },
  grid: {
    purpose: { ja: "子要素を格子状に並べるコンテナです。列数を指定します。", en: "Arranges children in a grid with a fixed number of columns." },
    operations: { ja: ["列数を変える", "子要素を追加する"], en: ["Change the column count", "Add children"] },
    example: { ja: "2 列のメニューを作る。", en: "Build a two-column menu." },
    notes: { ja: ["入力イベントはありません。"], en: ["It does not emit input events."] },
  },
  free: {
    purpose: { ja: "子要素を自由な位置に置くコンテナです。", en: "Positions children freely." },
    operations: { ja: ["子要素をドラッグして移動する", "Inspector で X / Y を指定する"], en: ["Drag a child", "Set X / Y in the Inspector"] },
    example: { ja: "背景の上にボタンを重ねる。", en: "Layer a button over a background." },
    notes: { ja: ["入力イベントはありません。", "重なり順はツリーの順序に従います。"], en: ["It does not emit input events.", "Stacking order follows the tree order."] },
  },
  joystick: {
    purpose: { ja: "実験的なスティック部品です。初期パレットには表示していません。", en: "An experimental stick control. It is not in the initial palette." },
    operations: { ja: ["ドラッグ"], en: ["Drag"] },
    example: { ja: "ドラッグ → ポインタ移動（dx, dy）", en: "Drag → Pointer move (dx, dy)" },
    notes: { ja: ["連続入力、デッドゾーン、中央復帰は設計中です。", "W2IN にはアナログ軸の API がありません。"], en: ["Continuous input, dead zone and recentering are still being designed.", "W2IN has no analog axis API."] },
  },
  progress: {
    purpose: { ja: "値を棒で表示する部品です。初期パレットには表示していません。", en: "Shows a value as a bar. It is not in the initial palette." },
    operations: { ja: ["なし（表示のみ）"], en: ["None (display only)"] },
    example: { ja: "現在は初期値を表示するだけです。", en: "Currently it only shows its initial value." },
    notes: { ja: ["Chains から値を更新する経路は未実装です。"], en: ["Chains cannot update the value yet."] },
  },
  image: {
    purpose: { ja: "プロジェクトの画像資産を表示する部品です。初期パレットには表示していません。", en: "Shows a project image asset. It is not in the initial palette." },
    operations: { ja: ["なし（表示のみ）"], en: ["None (display only)"] },
    example: { ja: "アイコンを画面に表示する。", en: "Show the project icon." },
    notes: { ja: ["任意の画像を取り込む UI は未実装です。"], en: ["There is no UI to import arbitrary images yet."] },
  },
};

export function componentGuide(type) {
  const guide = COMPONENT_GUIDES[type] || {
    purpose: { ja: "", en: "" },
    operations: { ja: [], en: [] },
    example: { ja: "", en: "" },
    notes: { ja: [], en: [] },
  };
  return {
    type,
    title: TYPE_LABELS[type] || { ja: type, en: type },
    ...guide,
    events: (COMPONENT_EVENTS[type] || []).map((event) => ({
      id: event,
      title: EVENT_TYPES[event] || { ja: event, en: event },
      values: (EVENT_TYPES[event]?.payload || [])
        .filter((field) => componentProvidesValue(type, event, field))
        .map((field) => describeEventValue(type, event, field)),
    })),
  };
}
