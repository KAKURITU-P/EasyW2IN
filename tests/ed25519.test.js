import { getPublicKeyAsync, signAsync, verifyAsync } from "../src/lib/ed25519.js";

function hex(text) {
  return Uint8Array.from(text.match(/.{2}/g).map((pair) => parseInt(pair, 16)));
}
function toHex(bytes) {
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message || "values differ"}: ${actual} !== ${expected}`);
}

// RFC 8032, section 7.1, test vector 1.
const seed = hex("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
const publicKey = hex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
const signature = hex("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
const message = new Uint8Array();

Deno.test("Ed25519 RFC 8032 test vector 1", async () => {
  equal(toHex(await getPublicKeyAsync(seed)), toHex(publicKey), "public key");
  equal(toHex(await signAsync(message, seed)), toHex(signature), "signature");
  equal(await verifyAsync(signature, message, publicKey), true, "verify");
  equal(await verifyAsync(signature, new Uint8Array([1]), publicKey), false, "verify wrong message");
});

Deno.test("Ed25519 rejects a modified signature", async () => {
  const modified = signature.slice();
  modified[0] ^= 1;
  equal(await verifyAsync(modified, message, publicKey), false, "modified signature");
});
