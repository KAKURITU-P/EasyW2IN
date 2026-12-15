export const encoder = new TextEncoder();
export const decoder = new TextDecoder();

export function clamp(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

export function deepClone(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

/** Safe filename fragment (never a path). */
export function sanitizeFilename(value, fallback = "file") {
  const cleaned = String(value ?? "")
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

/** Deterministic, collision-resistant asset path used by project and package files. */
export function assetPath(asset) {
  return `assets/${asset.id}-${sanitizeFilename(asset.name, "asset.bin")}`;
}

/** Reject absolute paths, traversal, backslashes, drive letters and NUL. */
export function isSafeRelativePath(path, maxLength = 180) {
  if (typeof path !== "string" || path.length === 0 || path.length > maxLength) return false;
  if (path.startsWith("/") || path.includes("\\") || path.includes(":") || path.includes("\u0000")) return false;
  const parts = path.split("/");
  return parts.every((part) => part !== "" && part !== "." && part !== "..");
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
}

export function debounce(fn, delay = 400) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = sanitizeFilename(filename, "download");
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Stable JSON matching the W2IN reference tool's StableJson:
 * sorted object keys, two-space indentation, UTF-8 (non-ASCII kept literal),
 * and one trailing newline.
 */
export function stableStringify(value) {
  const out = [];
  const indent = (level) => out.push("  ".repeat(level));

  const write = (item, level) => {
    if (item === null) out.push("null");
    else if (item === true) out.push("true");
    else if (item === false) out.push("false");
    else if (typeof item === "string") out.push(JSON.stringify(item));
    else if (typeof item === "number") {
      if (!Number.isFinite(item)) throw new Error("non-finite JSON number");
      out.push(Number.isInteger(item) ? String(item) : String(item));
    } else if (Array.isArray(item)) {
      if (item.length === 0) {
        out.push("[]");
        return;
      }
      out.push("[\n");
      item.forEach((entry, index) => {
        indent(level + 1);
        write(entry, level + 1);
        if (index !== item.length - 1) out.push(",");
        out.push("\n");
      });
      indent(level);
      out.push("]");
    } else if (isPlainObject(item)) {
      const keys = Object.keys(item).sort();
      if (keys.length === 0) {
        out.push("{}");
        return;
      }
      out.push("{\n");
      keys.forEach((key, index) => {
        indent(level + 1);
        out.push(JSON.stringify(key), ": ");
        write(item[key], level + 1);
        if (index !== keys.length - 1) out.push(",");
        out.push("\n");
      });
      indent(level);
      out.push("}");
    } else {
      throw new Error(`unsupported JSON value: ${typeof item}`);
    }
  };

  write(value, 0);
  out.push("\n");
  return out.join("");
}

export function concatBytes(...chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
