/**
 * User-owned Ed25519 signing keys.
 *
 * Keys live only in this browser's IndexedDB. They are never put in a project
 * file or a .w2in package, and are never sent anywhere. A missing key is an
 * error: signing never silently replaces it.
 */

import { getPublicKeyAsync, signAsync, utils } from "../lib/ed25519.js";
import {
  base64Decode,
  base64Encode,
  bytesToHex,
  decryptWithPassword,
  encryptWithPassword,
  sha256Hex,
} from "./crypto.js";
import { dbDelete, dbGet, dbGetAll, dbPut } from "./db.js";

const BACKUP_FORMAT = "easyw2in-key-backup";
const BACKUP_VERSION = 1;

export class KeyError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "KeyError";
    this.code = code;
  }
}

export function defaultKeyId(fingerprint) {
  return `easyw2in-${fingerprint.slice(0, 8)}`;
}

export async function describeSeed(seed) {
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new KeyError("INVALID_SEED", "Ed25519 seed must be 32 bytes");
  const publicKey = await getPublicKeyAsync(seed);
  const fingerprint = await sha256Hex(publicKey);
  return { seed, publicKey, fingerprint };
}

export async function generateKey(keyId = "") {
  const seed = utils.randomPrivateKey();
  const described = await describeSeed(seed);
  const record = {
    fingerprint: described.fingerprint,
    keyId: keyId || defaultKeyId(described.fingerprint),
    seed: described.seed,
    publicKey: described.publicKey,
    createdAt: new Date().toISOString(),
  };
  await dbPut("keys", record);
  return publicKeyInfo(record);
}

export function publicKeyInfo(record) {
  return {
    fingerprint: record.fingerprint,
    keyId: record.keyId,
    publicKey: record.publicKey,
    createdAt: record.createdAt,
  };
}

export async function listKeys() {
  const records = await dbGetAll("keys");
  return records.map(publicKeyInfo).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

export async function getKeyByFingerprint(fingerprint) {
  if (!fingerprint) return null;
  const record = await dbGet("keys", fingerprint);
  return record || null;
}

export async function deleteKey(fingerprint) {
  await dbDelete("keys", fingerprint);
}

export async function importSeed(seedBase64, keyId = "") {
  const seed = base64Decode(String(seedBase64).trim());
  const described = await describeSeed(seed);
  const existing = await getKeyByFingerprint(described.fingerprint);
  const record = {
    fingerprint: described.fingerprint,
    keyId: keyId || existing?.keyId || defaultKeyId(described.fingerprint),
    seed: described.seed,
    publicKey: described.publicKey,
    createdAt: existing?.createdAt || new Date().toISOString(),
  };
  await dbPut("keys", record);
  return publicKeyInfo(record);
}

export async function signManifest(fingerprint, manifestBytes, { keyId } = {}) {
  const record = await getKeyByFingerprint(fingerprint);
  if (!record) {
    throw new KeyError("KEY_NOT_FOUND", "The signing key for this project was not found in this browser. Restore it or explicitly choose another key.");
  }
  const signature = await signAsync(manifestBytes, record.seed);
  return {
    signature,
    publicKey: record.publicKey,
    keyId: keyId || record.keyId,
  };
}

export async function createEncryptedBackup(fingerprint, password) {
  const record = await getKeyByFingerprint(fingerprint);
  if (!record) throw new KeyError("KEY_NOT_FOUND", "Signing key not found");
  if (!password || String(password).length < 8) throw new KeyError("WEAK_PASSWORD", "Backup password must be at least 8 characters");
  const plaintext = new TextEncoder().encode(JSON.stringify({
    seed: base64Encode(record.seed),
    publicKey: base64Encode(record.publicKey),
    fingerprint: record.fingerprint,
    keyId: record.keyId,
  }));
  const encrypted = await encryptWithPassword(plaintext, password);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    fingerprint: record.fingerprint,
    keyId: record.keyId,
    publicKey: base64Encode(record.publicKey),
    kdf: {
      algorithm: "PBKDF2-SHA256",
      iterations: encrypted.iterations,
      salt: base64Encode(encrypted.salt),
    },
    cipher: {
      algorithm: "AES-256-GCM",
      iv: base64Encode(encrypted.iv),
      ciphertext: base64Encode(encrypted.ciphertext),
    },
  };
}

export async function restoreEncryptedBackup(text, password) {
  let backup;
  try {
    backup = JSON.parse(String(text));
  } catch {
    throw new KeyError("INVALID_BACKUP", "Backup is not valid JSON");
  }
  if (backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION) {
    throw new KeyError("INVALID_BACKUP", "Unsupported backup format");
  }
  if (backup.kdf?.algorithm !== "PBKDF2-SHA256" || backup.cipher?.algorithm !== "AES-256-GCM") {
    throw new KeyError("INVALID_BACKUP", "Unsupported backup algorithms");
  }
  let plaintext;
  try {
    plaintext = await decryptWithPassword(
      base64Decode(backup.cipher.ciphertext),
      password,
      base64Decode(backup.kdf.salt),
      base64Decode(backup.cipher.iv),
      Number(backup.kdf.iterations),
    );
  } catch {
    throw new KeyError("BAD_PASSWORD", "Could not decrypt the backup: wrong password or damaged file");
  }
  const payload = JSON.parse(new TextDecoder().decode(plaintext));
  const described = await describeSeed(base64Decode(payload.seed));
  if (described.fingerprint !== payload.fingerprint || described.fingerprint !== backup.fingerprint) {
    throw new KeyError("BACKUP_MISMATCH", "Backup public key fingerprint does not match its contents");
  }
  const record = {
    fingerprint: described.fingerprint,
    keyId: payload.keyId || backup.keyId || defaultKeyId(described.fingerprint),
    seed: described.seed,
    publicKey: described.publicKey,
    createdAt: new Date().toISOString(),
  };
  await dbPut("keys", record);
  return publicKeyInfo(record);
}

export function fingerprintDisplay(fingerprint) {
  if (!fingerprint) return "";
  return String(fingerprint).toUpperCase().match(/.{1,4}/g)?.join(" ") || String(fingerprint);
}

export function seedToBase64(seed) {
  return base64Encode(seed);
}

export function fingerprintHex(publicKey) {
  return bytesToHex(publicKey);
}
