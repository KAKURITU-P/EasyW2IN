/** IndexedDB storage. No network, no server. */

const DB_NAME = "easyw2in";
const DB_VERSION = 1;
let databasePromise = null;

export function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this browser"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" });
      if (!db.objectStoreNames.contains("assets")) db.createObjectStore("assets", { keyPath: "id" });
      if (!db.objectStoreNames.contains("keys")) db.createObjectStore("keys", { keyPath: "fingerprint" });
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("failed to open IndexedDB"));
    request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked by another tab"));
  });
  return databasePromise;
}

async function withStore(store, mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const objectStore = tx.objectStore(store);
    let result;
    try {
      result = callback(objectStore);
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export function dbGet(store, key) {
  return withStore(store, "readonly", (objectStore) => objectStore.get(key));
}

export function dbGetAll(store) {
  return withStore(store, "readonly", (objectStore) => objectStore.getAll());
}

export function dbPut(store, value, key) {
  return withStore(store, "readwrite", (objectStore) => (key === undefined ? objectStore.put(value) : objectStore.put(value, key)));
}

export function dbDelete(store, key) {
  return withStore(store, "readwrite", (objectStore) => objectStore.delete(key));
}

export function dbClear(store) {
  return withStore(store, "readwrite", (objectStore) => objectStore.clear());
}

/** Run several stores in one atomic IndexedDB transaction. */
export async function dbTransaction(stores, mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    try {
      result = callback(tx);
    } catch (error) {
      try { tx.abort(); } catch { /* already aborted */ }
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export async function getSetting(key, fallback = null) {
  const record = await dbGet("settings", key);
  return record ? record.value : fallback;
}

export async function setSetting(key, value) {
  await dbPut("settings", { key, value });
  return value;
}
