import { readZip, writeZip } from "../src/core/zip.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}
function throws(fn, message) {
  let threw = false;
  try { fn(); } catch { threw = true; }
  if (!threw) throw new Error(message || "expected a throw");
}

Deno.test("ZIP roundtrip preserves names and bytes", async () => {
  const entries = [
    { name: "manifest.json", data: encoder.encode('{"a":1}') },
    { name: "content/日本語.html", data: encoder.encode("<p>hello</p>") },
    { name: "assets/icon.bin", data: new Uint8Array([0, 1, 2, 255, 128]) },
  ];
  const payload = writeZip(entries);
  const read = await readZip(payload);
  equal(read.length, 3, "entry count");
  equal(read[0].name, "assets/icon.bin", "sorted first");
  equal(decoder.decode(read.find((entry) => entry.name === "content/日本語.html").data), "<p>hello</p>", "utf-8 name and data");
  equal(Array.from(read.find((entry) => entry.name === "assets/icon.bin").data).join(","), "0,1,2,255,128", "binary data");
});

Deno.test("ZIP output is deterministic", () => {
  const entries = [
    { name: "b.txt", data: encoder.encode("b") },
    { name: "a.txt", data: encoder.encode("a") },
  ];
  const first = writeZip(entries);
  const second = writeZip([...entries].reverse());
  equal(Array.from(first).join(","), Array.from(second).join(","), "same bytes");
});

Deno.test("ZIP rejects duplicate and empty archives", () => {
  throws(() => writeZip([{ name: "a", data: new Uint8Array([1]) }, { name: "a", data: new Uint8Array([2]) }]), "duplicate");
  throws(() => writeZip([]), "empty");
});

Deno.test("ZIP reader enforces entry limits", async () => {
  const payload = writeZip([{ name: "a", data: encoder.encode("hello") }]);
  let failed = false;
  try { await readZip(payload, { maxEntryBytes: 2 }); } catch { failed = true; }
  equal(failed, true, "entry limit");
});
