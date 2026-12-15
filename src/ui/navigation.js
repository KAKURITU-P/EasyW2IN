/**
 * One-shot handoff between the Designer and Chains views.
 *
 * A view asks for a target, the hash changes, and the destination view
 * consumes the request when it mounts. Nothing is persisted.
 */
let pending = null;

export function requestFocus(target) {
  pending = target && typeof target === "object" ? target : null;
}

export function takeFocus(view) {
  if (!pending || pending.view !== view) return null;
  const target = pending;
  pending = null;
  return target;
}
