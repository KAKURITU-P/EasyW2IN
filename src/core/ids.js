const ALPHABET = "0123456789abcdef";

function randomHex(bytes) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  let out = "";
  for (const byte of buffer) out += ALPHABET[byte >> 4] + ALPHABET[byte & 15];
  return out;
}

/**
 * Collision-resistant local identifier. Not a UUID and not a security token.
 * @param {string} prefix
 */
export function newId(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${randomHex(6)}`;
}

export function randomToken(bytes = 16) {
  return randomHex(bytes);
}
