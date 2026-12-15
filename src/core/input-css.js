/*
 * Shared Input CSS. Used by the Designer canvas and by generated packages so
 * that what the Designer shows matches what the Input renders.
 */
export const INPUT_CSS = `:root { color-scheme: dark; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #000; }
*, *::before, *::after { box-sizing: border-box; }
body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans JP", sans-serif; }
.ew2in-node { font-family: inherit; }
.ew2in-button { border: 1px solid #334155; background: #1f2937; color: #f8fafc; border-radius: 8px; padding: 8px 12px; font: inherit; cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; text-align: center; }
.ew2in-button.is-pressed { filter: brightness(1.35); transform: translateY(1px); }
.ew2in-label { display: flex; align-items: center; white-space: pre-wrap; overflow-wrap: anywhere; }
.ew2in-label[data-align="center"] { justify-content: center; text-align: center; }
.ew2in-label[data-align="right"] { justify-content: flex-end; text-align: right; }
.ew2in-slider { height: 32px; accent-color: #38bdf8; touch-action: none; }
.ew2in-slider-track { position: relative; width: 100%; height: 6px; background: #334155; border-radius: 999px; }
.ew2in-slider-fill { position: absolute; inset: 0 auto 0 0; background: #38bdf8; border-radius: 999px; }
.ew2in-slider-thumb { position: absolute; top: 50%; width: 18px; height: 18px; margin-left: -9px; transform: translateY(-50%); border-radius: 50%; background: #38bdf8; box-shadow: 0 0 0 3px #0ea5e933; }
.ew2in-switch { display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; -webkit-user-select: none; }
.ew2in-switch input { position: absolute; opacity: 0; pointer-events: none; }
.ew2in-switch-track { width: 42px; height: 24px; border-radius: 999px; background: #334155; position: relative; transition: background .15s; flex: none; }
.ew2in-switch-thumb { position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: transform .15s; }
.ew2in-switch input:checked + .ew2in-switch-track { background: #0ea5e9; }
.ew2in-switch input:checked + .ew2in-switch-track .ew2in-switch-thumb { transform: translateX(18px); }
.ew2in-switch-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ew2in-text { border: 1px solid #334155; border-radius: 8px; background: #111827; color: inherit; padding: 8px 10px; font: inherit; width: 100%; }
.ew2in-text:focus { outline: 2px solid #38bdf8; outline-offset: 1px; }
.ew2in-dpad { display: flex; }
.ew2in-dpad-grid { display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); gap: 4px; width: 100%; height: 100%; min-height: 120px; }
.ew2in-dpad-key { display: flex; align-items: center; justify-content: center; background: #1f2937; border: 1px solid #334155; border-radius: 8px; user-select: none; -webkit-user-select: none; touch-action: none; cursor: pointer; }
.ew2in-dpad-key.is-pressed { background: #0ea5e9; color: #001018; }
.ew2in-dpad-key:focus-visible { outline: 2px solid #38bdf8; outline-offset: 1px; }
.ew2in-dpad-key[data-dir="up"] { grid-area: 1 / 2; }
.ew2in-dpad-key[data-dir="left"] { grid-area: 2 / 1; }
.ew2in-dpad-center { grid-area: 2 / 2; background: #0f172a; border-radius: 8px; }
.ew2in-dpad-key[data-dir="right"] { grid-area: 2 / 3; }
.ew2in-dpad-key[data-dir="down"] { grid-area: 3 / 2; }
.ew2in-joystick { display: flex; align-items: center; justify-content: center; touch-action: none; user-select: none; -webkit-user-select: none; }
.ew2in-joystick-base { width: min(100%, 160px); aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 50% 45%, #334155, #0f172a 70%); border: 1px solid #475569; display: flex; align-items: center; justify-content: center; }
.ew2in-joystick-knob { width: 38%; aspect-ratio: 1; border-radius: 50%; background: #38bdf8; box-shadow: 0 0 12px #0ea5e9aa; }
.ew2in-touchpad { display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #111827, #1e293b); border: 1px dashed #475569; border-radius: 12px; min-height: 120px; touch-action: none; user-select: none; -webkit-user-select: none; }
.ew2in-touchpad.is-pressed { border-color: #38bdf8; }
.ew2in-touchpad-hint { opacity: .6; font-size: 12px; }
.ew2in-progress { background: #1f2937; border-radius: 999px; overflow: hidden; height: 12px; padding: 0; }
.ew2in-progress-bar { height: 100%; background: #38bdf8; border-radius: 999px; }
.ew2in-image { display: block; max-width: 100%; max-height: 100%; }
.ew2in-image-empty { display: flex; align-items: center; justify-content: center; border: 1px dashed #475569; color: #94a3b8; min-height: 80px; }
`;

export const DESIGNER_CANVAS_CSS = `${INPUT_CSS}
.designer-canvas-frame { position: relative; overflow: hidden; }
.designer-canvas-frame .ew2in-node { cursor: pointer; }
.designer-canvas-frame [data-node-id] { outline-offset: -2px; }
.designer-canvas-frame [data-node-id].is-selected { outline: 2px solid #38bdf8; z-index: 2; }
.designer-canvas-frame [data-node-id]:hover { outline: 1px dashed #64748b; }
`;
