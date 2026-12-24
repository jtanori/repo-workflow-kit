import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function readTextOrNull(filePath) {
  try {
    return readFileSync(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

export function writeText(filePath, content, mode) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, mode ? { mode } : undefined);
}

export function listFiles(root, options = {}) {
  const ignore = new Set(options.ignore ?? [".git", "node_modules"]);
  const results = [];
  function walk(current, prefix) {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (ignore.has(entry.name)) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        results.push(rel);
      }
    }
  }
  walk(root, "");
  return results;
}

export function isDirectory(dir) {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

export function fileExists(filePath) {
  return existsSync(filePath);
}

export function splitLines(text) {
  if (text === "") return [];
  const normalized = text.endsWith("\n") ? text.slice(0, -1) : text;
  return normalized.split("\n");
}

/**
 * Deterministic line diff (LCS based). Returns unified-style lines.
 * Kept dependency-free and good enough for human review output.
 */
export function diffLines(oldText, newText, oldLabel, newLabel) {
  const oldLines = splitLines(oldText ?? "");
  const newLines = splitLines(newText ?? "");
  const out = [];
  out.push(`--- ${oldText === null || oldText === undefined ? "/dev/null" : oldLabel}`);
  out.push(`+++ ${newLabel}`);

  const n = oldLines.length;
  const m = newLines.length;
  let ops;
  if (n * m > 400_000) {
    ops = [
      ...oldLines.map((line) => ({ type: "del", line })),
      ...newLines.map((line) => ({ type: "add", line })),
    ];
  } else {
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        dp[i][j] =
          oldLines[i] === newLines[j]
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    ops = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (oldLines[i] === newLines[j]) {
        ops.push({ type: "ctx", line: oldLines[i] });
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: "del", line: oldLines[i] });
        i += 1;
      } else {
        ops.push({ type: "add", line: newLines[j] });
        j += 1;
      }
    }
    while (i < n) {
      ops.push({ type: "del", line: oldLines[i] });
      i += 1;
    }
    while (j < m) {
      ops.push({ type: "add", line: newLines[j] });
      j += 1;
    }
  }

  out.push(`@@ -1,${n} +1,${m} @@`);
  for (const op of ops) {
    if (op.type === "ctx") out.push(` ${op.line}`);
    else if (op.type === "del") out.push(`-${op.line}`);
    else out.push(`+${op.line}`);
  }
  return out.join("\n");
}

export function shellSingleQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

export function escapeDoubleQuotedShell(value) {
  return String(value).replace(/([\\"`$])/g, "\\$1");
}

export function jsonString(value) {
  return JSON.stringify(String(value));
}

export function indentLines(text, spaces) {
  const pad = " ".repeat(spaces);
  return text
    .replace(/\r\n/g, "\n")
    .trimEnd()
    .split("\n")
    .map((line) => (line.length > 0 ? pad + line : ""))
    .join("\n");
}

export function normalizeNewline(text) {
  if (text === "") return "";
  return text.endsWith("\n") ? text : `${text}\n`;
}
