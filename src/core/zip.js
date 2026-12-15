/**
 * Minimal deterministic ZIP reader/writer.
 *
 * Writer: STORE only, UTF-8 names, fixed 1980-01-01 timestamps, entries sorted
 * by path. Reader: STORE and DEFLATE (via DecompressionStream), with path,
 * archive, entry and expanded-size limits enforced while reading.
 */

import { concatBytes, encoder, isSafeRelativePath } from "./util.js";

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const DOS_TIME = 0;
const DOS_DATE = 0x21; // 1980-01-01
const UTF8_FLAG = 0x0800;
const DATA_DESCRIPTOR_FLAG = 0x0008;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {Array<{name:string,data:Uint8Array}>} entries
 * @returns {Uint8Array}
 */
export function writeZip(entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error("ZIP has no entries");
  const seen = new Set();
  const sorted = entries
    .map((entry) => ({
      name: String(entry.name),
      data: entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of sorted) {
    if (seen.has(entry.name)) throw new Error(`duplicate ZIP entry: ${entry.name}`);
    seen.add(entry.name);
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, LOCAL_SIG, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, UTF8_FLAG, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, DOS_TIME, true);
    lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, CENTRAL_SIG, true);
    cv.setUint16(4, 20, true); // version made by (DOS, 2.0)
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, UTF8_FLAG, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, DOS_TIME, true);
    cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true); // extra
    cv.setUint16(32, 0, true); // comment
    cv.setUint16(34, 0, true); // disk
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centralParts.push(central);
    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, EOCD_SIG, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, sorted.length, true);
  ev.setUint16(10, sorted.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return concatBytes(...localParts, ...centralParts, eocd);
}

function sizeLimitGuard(maxBytes) {
  let total = 0;
  return new TransformStream({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > maxBytes) {
        controller.error(new Error(`decompressed ZIP entry exceeds the limit (${maxBytes} bytes)`));
        return;
      }
      controller.enqueue(chunk);
    },
  });
}

async function inflateRaw(data, maxBytes) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("DEFLATE is not supported in this environment");
  }
  const stream = new Blob([data]).stream()
    .pipeThrough(new DecompressionStream("deflate-raw"))
    .pipeThrough(sizeLimitGuard(maxBytes));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * @param {Uint8Array} bytes
 * @param {{maxEntries?:number,maxEntryBytes?:number,maxTotalBytes?:number,maxPathLength?:number,maxArchiveBytes?:number}} [limits]
 * @returns {Promise<Array<{name:string,data:Uint8Array}>>}
 */
export async function readZip(bytes, limits = {}) {
  if (!(bytes instanceof Uint8Array)) throw new Error("ZIP input must be bytes");
  const {
    maxEntries = 1024,
    maxEntryBytes = 16 * 1024 * 1024,
    maxTotalBytes = 64 * 1024 * 1024,
    maxPathLength = 180,
    maxArchiveBytes = 64 * 1024 * 1024,
  } = limits;

  if (bytes.length < 22) throw new Error("not a ZIP archive (too short)");
  if (bytes.length > maxArchiveBytes) throw new Error(`ZIP archive is too large: ${bytes.length} bytes`);

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const lowest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= lowest; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a ZIP archive (EOCD not found)");
  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const commentLength = view.getUint16(eocd + 20, true);

  if (eocd + 22 + commentLength !== bytes.length) {
    throw new Error("ZIP has trailing data or an invalid comment length");
  }
  if (disk !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
    throw new Error("multi-disk ZIP is not supported");
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error("ZIP64 is not supported");
  }
  if (entryCount > maxEntries) throw new Error(`too many ZIP entries: ${entryCount}`);
  if (centralOffset + centralSize > eocd) throw new Error("ZIP central directory overlaps the EOCD");

  const entries = [];
  const names = new Set();
  const ranges = [];
  let cursor = centralOffset;
  let total = 0;

  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== CENTRAL_SIG) {
      throw new Error("invalid ZIP central directory");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = new TextDecoder().decode(nameBytes);
    const isDirectory = name.endsWith("/");

    if (flags & 1) throw new Error(`encrypted ZIP entry is not supported: ${name}`);
    if (!isSafeRelativePath(isDirectory ? name.slice(0, -1) : name, maxPathLength)) {
      throw new Error(`unsafe ZIP path: ${JSON.stringify(name)}`);
    }
    if (names.has(name)) throw new Error(`duplicate ZIP entry: ${name}`);
    names.add(name);
    if (uncompressedSize > maxEntryBytes) throw new Error(`ZIP entry is too large: ${name}`);
    if (total + uncompressedSize > maxTotalBytes) throw new Error("ZIP contents are too large");
    if (isDirectory && (compressedSize !== 0 || uncompressedSize !== 0)) {
      throw new Error(`ZIP directory entry has content: ${name}`);
    }

    if (localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== LOCAL_SIG) {
      throw new Error(`invalid ZIP local header: ${name}`);
    }
    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    const localCrc = view.getUint32(localOffset + 14, true);
    const localCompressedSize = view.getUint32(localOffset + 18, true);
    const localUncompressedSize = view.getUint32(localOffset + 22, true);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    if (localMethod !== method) throw new Error(`ZIP local/central method mismatch: ${name}`);
    if (localFlags !== flags) throw new Error(`ZIP local/central flag mismatch: ${name}`);
    const localNameBytes = bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength);
    if (!sameBytes(localNameBytes, nameBytes)) throw new Error(`ZIP local/central name mismatch: ${name}`);
    if (!(flags & DATA_DESCRIPTOR_FLAG)) {
      if (localCrc !== crc || localCompressedSize !== compressedSize || localUncompressedSize !== uncompressedSize) {
        throw new Error(`ZIP local/central size or CRC mismatch: ${name}`);
      }
    }

    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > centralOffset) throw new Error(`ZIP entry overlaps the central directory: ${name}`);
    for (const [start, end] of ranges) {
      if (dataStart < end && start < dataEnd) throw new Error(`overlapping ZIP entries: ${name}`);
    }
    ranges.push([dataStart, dataEnd]);

    const raw = bytes.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      if (compressedSize !== uncompressedSize) throw new Error(`stored ZIP entry size mismatch: ${name}`);
      data = raw.slice();
    } else if (method === 8) {
      if (isDirectory) data = new Uint8Array();
      else data = await inflateRaw(raw, Math.min(maxEntryBytes, maxTotalBytes - total));
    } else {
      throw new Error(`unsupported ZIP compression method ${method}: ${name}`);
    }
    if (data.length !== uncompressedSize) throw new Error(`ZIP size mismatch: ${name}`);
    if (total + data.length > maxTotalBytes) throw new Error("ZIP contents are too large");
    if (crc32(data) !== crc) throw new Error(`ZIP CRC mismatch: ${name}`);
    total += data.length;
    if (!isDirectory) entries.push({ name, data });
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}
