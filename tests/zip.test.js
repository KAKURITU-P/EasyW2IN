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

Deno.test("ZIP reader accepts a standard DEFLATE archive", async () => {
  const bytes = await Deno.readFile(new URL("./fixtures/deflate-valid.zip", import.meta.url));
  const entries = await readZip(bytes);
  equal(entries.length, 1, "one entry");
  equal(entries[0].name, "hello.txt", "name");
  equal(decoder.decode(entries[0].data), "hello deflate", "deflated content");
});

Deno.test("ZIP reader stops a lying DEFLATE entry while it expands", async () => {
  const bytes = await Deno.readFile(new URL("./fixtures/deflate-size-lie.zip", import.meta.url));
  let message = "";
  try {
    await readZip(bytes, { maxEntryBytes: 1000 });
  } catch (error) {
    message = error.message;
  }
  if (!message.includes("decompressed ZIP entry exceeds")) {
    throw new Error(`expected the streaming size guard to stop the entry, got: ${message || "no error"}`);
  }
});

Deno.test("ZIP reader rejects unsafe paths and oversized archives", async () => {
  const unsafe = writeZip([{ name: "../escape.txt", data: encoder.encode("x") }]);
  let pathError = "";
  try { await readZip(unsafe); } catch (error) { pathError = error.message; }
  if (!pathError.includes("unsafe ZIP path")) throw new Error(`expected unsafe path rejection, got: ${pathError || "no error"}`);

  const payload = writeZip([{ name: "a.txt", data: encoder.encode("a") }]);
  let sizeError = "";
  try { await readZip(payload, { maxArchiveBytes: payload.length - 1 }); } catch (error) { sizeError = error.message; }
  if (!sizeError.includes("too large")) throw new Error(`expected archive size rejection, got: ${sizeError || "no error"}`);
});

Deno.test("ZIP reader rejects header mismatches and trailing data", async () => {
  const payload = writeZip([{ name: "a.txt", data: encoder.encode("a") }]);
  const tampered = payload.slice();
  tampered[30] = "b".charCodeAt(0); // local name now differs from the central name
  let nameError = "";
  try { await readZip(tampered); } catch (error) { nameError = error.message; }
  if (!nameError.includes("name mismatch")) throw new Error(`expected name mismatch, got: ${nameError || "no error"}`);

  const withTrailing = new Uint8Array(payload.length + 3);
  withTrailing.set(payload, 0);
  withTrailing.set([1, 2, 3], payload.length);
  let trailingError = "";
  try { await readZip(withTrailing); } catch (error) { trailingError = error.message; }
  if (!trailingError.includes("trailing data")) throw new Error(`expected trailing-data rejection, got: ${trailingError || "no error"}`);
});
