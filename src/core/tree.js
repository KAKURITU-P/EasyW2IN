import { newId } from "./ids.js";

export function walk(node, visitor, parent = null) {
  visitor(node, parent);
  for (const child of node.children || []) walk(child, visitor, node);
}

export function findNode(root, id) {
  let found = null;
  walk(root, (node) => {
    if (node.id === id) found = node;
  });
  return found;
}

export function findParent(root, id) {
  let found = null;
  walk(root, (node, parent) => {
    if (node.id === id) found = parent;
  });
  return found;
}

export function flatten(root) {
  const out = [];
  walk(root, (node) => out.push(node));
  return out;
}

export function removeNode(root, id) {
  if (root.id === id) return null;
  const parent = findParent(root, id);
  if (!parent) return null;
  const index = parent.children.findIndex((child) => child.id === id);
  if (index < 0) return null;
  return parent.children.splice(index, 1)[0];
}

export function insertChild(parent, child, index = parent.children.length) {
  parent.children.splice(Math.max(0, Math.min(index, parent.children.length)), 0, child);
  return child;
}

export function duplicateNode(node) {
  const copy = structuredClone(node);
  const reid = (item) => {
    item.id = newId("n");
    if (item.name) item.name = `${item.name} copy`;
    (item.children || []).forEach(reid);
  };
  reid(copy);
  return copy;
}

export function isDescendant(root, ancestorId, candidateId) {
  const ancestor = findNode(root, ancestorId);
  if (!ancestor) return false;
  let found = false;
  walk(ancestor, (node) => {
    if (node.id === candidateId) found = true;
  });
  return found;
}
