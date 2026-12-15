import {
  CHAIN_NODE_WIDTH,
  autoLayoutGraph,
  chainNodeHeight,
  findFreePosition,
} from "../src/core/chain-model.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function overlaps(a, b) {
  return a.x < b.x + CHAIN_NODE_WIDTH && a.x + CHAIN_NODE_WIDTH > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

Deno.test("auto layout puts each edge in a later column and never overlaps", () => {
  const nodes = [
    { id: "ev", type: "event" },
    { id: "if", type: "if" },
    { id: "yes", type: "key.down" },
    { id: "no", type: "key.up" },
    { id: "other", type: "event" },
  ];
  const connections = [
    { from: { node: "ev", port: "out" }, to: { node: "if", port: "in" } },
    { from: { node: "if", port: "true" }, to: { node: "yes", port: "in" } },
    { from: { node: "if", port: "false" }, to: { node: "no", port: "in" } },
  ];
  const positions = autoLayoutGraph(nodes, connections);
  assert(positions.size === nodes.length, "every node is placed");
  assert(positions.get("ev").x < positions.get("if").x, "event before if");
  assert(positions.get("if").x < positions.get("yes").x, "if before true branch");
  assert(positions.get("if").x < positions.get("no").x, "if before false branch");
  const boxes = nodes.map((node) => ({ ...positions.get(node.id), height: chainNodeHeight(node) }));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      assert(!overlaps(boxes[i], boxes[j]), `nodes ${i} and ${j} overlap`);
    }
  }
});

Deno.test("auto layout keeps cycles bounded and places every node", () => {
  const nodes = [
    { id: "a", type: "event" },
    { id: "b", type: "if" },
    { id: "c", type: "repeat" },
  ];
  const connections = [
    { from: { node: "a", port: "out" }, to: { node: "b", port: "in" } },
    { from: { node: "b", port: "true" }, to: { node: "c", port: "in" } },
    { from: { node: "c", port: "body" }, to: { node: "b", port: "in" } },
  ];
  const positions = autoLayoutGraph(nodes, connections);
  assert(positions.size === 3, "cycle nodes are still placed");
  for (const point of positions.values()) {
    assert(Number.isFinite(point.x) && Number.isFinite(point.y), "finite position");
  }
});

Deno.test("findFreePosition avoids existing nodes", () => {
  const nodes = [{ id: "a", type: "event", x: 100, y: 100 }];
  const spot = findFreePosition(nodes, 100, 100, CHAIN_NODE_WIDTH, 84);
  const box = { ...spot, height: 84 };
  assert(!overlaps(box, { x: 100, y: 100, height: chainNodeHeight(nodes[0]) }), "new node does not overlap");
});
