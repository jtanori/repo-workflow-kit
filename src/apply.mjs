import { chmodSync, existsSync } from "node:fs";
import path from "node:path";
import {
  CONFIG_FILE,
  buildConfig,
  loadConfig,
  normalizeConfigForPlan,
  serializeConfig,
} from "./config.mjs";
import { BLOCK_END, BLOCK_START } from "./manifest.mjs";
import { buildPlan, getPresetForConfig } from "./plan.mjs";
import { getKitVersion } from "./presets.mjs";
import {
  diffLines,
  normalizeNewline,
  readTextOrNull,
  sha256,
  writeText,
} from "./util.mjs";

export function renderManagedBlock(blockContent) {
  return `${BLOCK_START}\n${blockContent.trim()}\n${BLOCK_END}`;
}

export function extractManagedBlock(content) {
  const regex = new RegExp(
    `^${escapeRegex(BLOCK_START)}[ \\t]*\\r?\\n([\\s\\S]*?)^${escapeRegex(BLOCK_END)}[ \\t]*$`,
    "m",
  );
  const match = content.match(regex);
  if (!match) return { found: false, before: content, block: "", after: "" };
  const start = match.index;
  const end = start + match[0].length;
  return {
    found: true,
    before: content.slice(0, start),
    block: match[1].trim(),
    after: content.slice(end),
  };
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function createBlockFile(header, blockContent) {
  const trimmedHeader = header ? `${header.trim()}\n\n` : "";
  return normalizeNewline(`${trimmedHeader}${renderManagedBlock(blockContent)}`);
}

export function appendManagedBlock(existingContent, blockContent) {
  const trimmed = existingContent.replace(/\s*$/, "");
  const separator = trimmed ? "\n\n" : "";
  return normalizeNewline(`${trimmed}${separator}${renderManagedBlock(blockContent)}`);
}

export function replaceManagedBlock(content, blockContent) {
  const extracted = extractManagedBlock(content);
  if (!extracted.found) return appendManagedBlock(content, blockContent);
  const replacement = renderManagedBlock(blockContent);
  return normalizeNewline(`${extracted.before}${replacement}${extracted.after}`);
}

export function ensureManagedLines(existingContent, spec) {
  const current = existingContent ?? "";
  const lines = current.split("\n");
  const missing = spec.lines.filter((line) => !lines.includes(line));
  if (missing.length === 0) {
    return { content: existingContent === null ? `${spec.lines.join("\n")}\n` : current, changed: existingContent === null };
  }
  let next = current;
  if (next.length > 0 && !next.endsWith("\n")) next += "\n";
  if (spec.comment && !next.split("\n").includes(spec.comment)) {
    if (next.length > 0) next += "\n";
    next += `${spec.comment}\n`;
  }
  for (const line of missing) next += `${line}\n`;
  return { content: next, changed: true };
}

function writeManagedFile(dir, target, content, executable) {
  const full = path.join(dir, target);
  writeText(full, content);
  if (executable) {
    try {
      chmodSync(full, 0o755);
    } catch {
      // chmod is best effort on platforms without POSIX modes.
    }
  }
}

function configOutput(config) {
  return { target: CONFIG_FILE, content: serializeConfig(config) };
}

export function initRepo({ dir, presetName, flags = {}, force = false, dryRun = false }) {
  const configPath = path.join(dir, CONFIG_FILE);
  const existingConfigText = readTextOrNull(configPath);
  if (existingConfigText !== null && !force) {
    throw new Error(
      `Repository is already initialized (${CONFIG_FILE} exists). Use 'workflow-kit sync' or pass --force to reinitialize.`,
    );
  }

  const config = buildConfig({ dir, preset: presetName, flags });
  const preset = getPresetForConfig(config);
  const plan = buildPlan(config, preset);
  const outputs = [];
  const conflicts = [];
  const owned = new Set();

  for (const candidate of ["README.md", "package.json", "CONTRIBUTING.md", "LICENSE"]) {
    if (existsSync(path.join(dir, candidate))) owned.add(candidate);
  }

  for (const item of plan.files) {
    const full = path.join(dir, item.target);
    const current = readTextOrNull(full);
    if (current === item.content) {
      config.managedFiles[item.target] = sha256(item.content);
      outputs.push({ action: "unchanged", target: item.target });
    } else if (current === null) {
      if (!dryRun) writeManagedFile(dir, item.target, item.content, item.executable);
      config.managedFiles[item.target] = sha256(item.content);
      outputs.push({
        action: "create",
        target: item.target,
        diff: diffLines("", item.content, `/dev/null`, `b/${item.target}`),
      });
    } else if (force) {
      if (!dryRun) writeManagedFile(dir, item.target, item.content, item.executable);
      config.managedFiles[item.target] = sha256(item.content);
      outputs.push({
        action: "overwrite",
        target: item.target,
        diff: diffLines(current, item.content, `a/${item.target}`, `b/${item.target}`),
      });
    } else {
      conflicts.push(item.target);
      owned.add(item.target);
      outputs.push({ action: "skip", target: item.target, reason: "file exists" });
    }
  }

  for (const item of plan.blocks) {
    const full = path.join(dir, item.target);
    const current = readTextOrNull(full);
    const expectedBlock = item.content.trim();
    if (current === null) {
      const next = createBlockFile(item.createHeader, item.content);
      if (!dryRun) writeManagedFile(dir, item.target, next, false);
      config.managedBlocks[item.target] = sha256(expectedBlock);
      outputs.push({
        action: "create",
        target: item.target,
        diff: diffLines("", next, `/dev/null`, `b/${item.target}`),
      });
      continue;
    }
    const extracted = extractManagedBlock(current);
    if (extracted.found) {
      if (extracted.block === expectedBlock) {
        config.managedBlocks[item.target] = sha256(expectedBlock);
        outputs.push({ action: "unchanged", target: item.target });
      } else if (force) {
        const next = replaceManagedBlock(current, item.content);
        if (!dryRun) writeManagedFile(dir, item.target, next, false);
        config.managedBlocks[item.target] = sha256(expectedBlock);
        outputs.push({
          action: "overwrite-block",
          target: item.target,
          diff: diffLines(current, next, `a/${item.target}`, `b/${item.target}`),
        });
      } else {
        conflicts.push(item.target);
        owned.add(item.target);
        outputs.push({
          action: "skip",
          target: item.target,
          reason: "managed block exists with different content",
        });
      }
    } else {
      const next = appendManagedBlock(current, item.content);
      if (!dryRun) writeManagedFile(dir, item.target, next, false);
      config.managedBlocks[item.target] = sha256(expectedBlock);
      outputs.push({
        action: "append-block",
        target: item.target,
        diff: diffLines(current, next, `a/${item.target}`, `b/${item.target}`),
      });
    }
  }

  for (const spec of plan.lineTargets) {
    const full = path.join(dir, spec.target);
    const current = readTextOrNull(full);
    const result = ensureManagedLines(current, spec);
    config.managedLines[spec.target] = [...spec.lines];
    if (current === null) {
      if (!dryRun) writeManagedFile(dir, spec.target, result.content, false);
      outputs.push({
        action: "create",
        target: spec.target,
        diff: diffLines("", result.content, `/dev/null`, `b/${spec.target}`),
      });
    } else if (result.changed) {
      if (!dryRun) writeManagedFile(dir, spec.target, result.content, false);
      outputs.push({
        action: "update",
        target: spec.target,
        diff: diffLines(current, result.content, `a/${spec.target}`, `b/${spec.target}`),
      });
    } else {
      outputs.push({ action: "unchanged", target: spec.target });
    }
  }

  config.managedFiles = sortObject(config.managedFiles);
  config.managedBlocks = sortObject(config.managedBlocks);
  config.managedLines = sortObject(config.managedLines);
  config.projectOwnedFiles = [...owned].sort();
  const configText = serializeConfig(config);
  if (!dryRun) writeText(configPath, configText);
  outputs.push({
    action: existingConfigText === null ? "create" : "overwrite",
    target: CONFIG_FILE,
    diff: diffLines(existingConfigText ?? "", configText, `a/${CONFIG_FILE}`, `b/${CONFIG_FILE}`),
  });

  return { config, outputs, conflicts, dryRun };
}

export function syncRepo({ dir, dryRun = false, check = false, force = false }) {
  const loaded = loadConfig(dir);
  if (loaded.error) throw new Error(loaded.error);
  if (!loaded.config) {
    throw new Error(
      `${CONFIG_FILE} not found in ${dir}. Run 'workflow-kit init --preset <preset>' first.`,
    );
  }

  const config = normalizeConfigForPlan(loaded.config);
  const preset = getPresetForConfig(config);
  const plan = buildPlan(config, preset);
  const originalConfigText = loaded.config ? serializeConfig(loaded.config) : "";
  const outputs = [];
  const conflicts = [];
  let drift = 0;

  const writeAllowed = !dryRun && !check;

  for (const item of plan.files) {
    const full = path.join(dir, item.target);
    const current = readTextOrNull(full);
    const expectedSha = sha256(item.content);
    const currentSha = current === null ? null : sha256(current);
    const recorded = config.managedFiles[item.target];

    if (
      config.projectOwnedFiles.includes(item.target) &&
      !recorded &&
      current !== null
    ) {
      outputs.push({ action: "unchanged", target: item.target });
      continue;
    }

    if (current === item.content) {
      if (config.managedFiles[item.target] !== expectedSha) {
        config.managedFiles[item.target] = expectedSha;
        drift += 1;
        outputs.push({ action: "checksum", target: item.target });
      } else {
        outputs.push({ action: "unchanged", target: item.target });
      }
    } else if (current === null) {
      drift += 1;
      if (writeAllowed) writeManagedFile(dir, item.target, item.content, item.executable);
      config.managedFiles[item.target] = expectedSha;
      outputs.push({
        action: "create",
        target: item.target,
        diff: diffLines("", item.content, `/dev/null`, `b/${item.target}`),
      });
    } else if (force || (recorded && recorded === currentSha)) {
      drift += 1;
      if (writeAllowed) writeManagedFile(dir, item.target, item.content, item.executable);
      config.managedFiles[item.target] = expectedSha;
      outputs.push({
        action: "update",
        target: item.target,
        diff: diffLines(current, item.content, `a/${item.target}`, `b/${item.target}`),
      });
    } else {
      conflicts.push(item.target);
      drift += 1;
      outputs.push({
        action: "conflict",
        target: item.target,
        reason: "file was modified outside workflow-kit (use --force to overwrite)",
        diff: diffLines(current, item.content, `a/${item.target}`, `b/${item.target}`),
      });
    }
  }

  for (const item of plan.blocks) {
    const full = path.join(dir, item.target);
    const current = readTextOrNull(full);
    const expectedBlock = item.content.trim();
    const expectedSha = sha256(expectedBlock);
    const recorded = config.managedBlocks[item.target];

    if (
      config.projectOwnedFiles.includes(item.target) &&
      !recorded &&
      current !== null
    ) {
      outputs.push({ action: "unchanged", target: item.target });
      continue;
    }

    if (current === null) {
      drift += 1;
      const next = createBlockFile(item.createHeader, item.content);
      if (writeAllowed) writeManagedFile(dir, item.target, next, false);
      config.managedBlocks[item.target] = expectedSha;
      outputs.push({
        action: "create",
        target: item.target,
        diff: diffLines("", next, `/dev/null`, `b/${item.target}`),
      });
      continue;
    }

    const extracted = extractManagedBlock(current);
    if (!extracted.found) {
      drift += 1;
      const next = appendManagedBlock(current, item.content);
      if (writeAllowed) writeManagedFile(dir, item.target, next, false);
      config.managedBlocks[item.target] = expectedSha;
      outputs.push({
        action: "append-block",
        target: item.target,
        diff: diffLines(current, next, `a/${item.target}`, `b/${item.target}`),
      });
      continue;
    }

    if (extracted.block === expectedBlock) {
      if (recorded !== expectedSha) {
        config.managedBlocks[item.target] = expectedSha;
        drift += 1;
        outputs.push({ action: "checksum", target: item.target });
      } else {
        outputs.push({ action: "unchanged", target: item.target });
      }
      continue;
    }

    // Markers delimit the managed region; project-owned content outside the
    // markers is always preserved. Any edit inside the markers is drift and is
    // restored by sync (or reported by --check).
    drift += 1;
    const next = replaceManagedBlock(current, item.content);
    if (writeAllowed) writeManagedFile(dir, item.target, next, false);
    config.managedBlocks[item.target] = expectedSha;
    outputs.push({
      action: "update-block",
      target: item.target,
      diff: diffLines(current, next, `a/${item.target}`, `b/${item.target}`),
    });
  }

  for (const spec of plan.lineTargets) {
    const full = path.join(dir, spec.target);
    const current = readTextOrNull(full);
    const result = ensureManagedLines(current, spec);
    const recordedLines = config.managedLines[spec.target];
    const linesMatch =
      Array.isArray(recordedLines) &&
      recordedLines.length === spec.lines.length &&
      spec.lines.every((line, index) => recordedLines[index] === line);
    if (!linesMatch) {
      config.managedLines[spec.target] = [...spec.lines];
      drift += 1;
      outputs.push({ action: "checksum", target: spec.target });
    }
    if (current === null) {
      drift += 1;
      if (writeAllowed) writeManagedFile(dir, spec.target, result.content, false);
      outputs.push({
        action: "create",
        target: spec.target,
        diff: diffLines("", result.content, `/dev/null`, `b/${spec.target}`),
      });
    } else if (result.changed) {
      drift += 1;
      if (writeAllowed) writeManagedFile(dir, spec.target, result.content, false);
      outputs.push({
        action: "update",
        target: spec.target,
        diff: diffLines(current, result.content, `a/${spec.target}`, `b/${spec.target}`),
      });
    } else if (outputs.every((out) => out.target !== spec.target)) {
      outputs.push({ action: "unchanged", target: spec.target });
    }
  }

  const nextConfig = {
    ...config,
    kitVersion: getKitVersion(),
  };
  // Preserve the original key ordering from the loaded config where possible.
  const orderedConfig = {
    kitVersion: nextConfig.kitVersion,
    preset: nextConfig.preset,
    project: nextConfig.project,
    stack: nextConfig.stack,
    commands: nextConfig.commands,
    verifyCommands: nextConfig.verifyCommands,
    ciEnvVars: nextConfig.ciEnvVars,
    codeqlLanguages: nextConfig.codeqlLanguages,
    hooks: nextConfig.hooks,
    managedFiles: sortObject(nextConfig.managedFiles),
    managedBlocks: sortObject(nextConfig.managedBlocks),
    managedLines: sortObject(nextConfig.managedLines),
    projectOwnedFiles: [...(nextConfig.projectOwnedFiles ?? [])].sort(),
  };
  const nextConfigText = serializeConfig(orderedConfig);
  if (nextConfigText !== originalConfigText) {
    drift += 1;
    if (writeAllowed) writeText(path.join(dir, CONFIG_FILE), nextConfigText);
    outputs.push({
      action: "config",
      target: CONFIG_FILE,
      diff: diffLines(originalConfigText, nextConfigText, `a/${CONFIG_FILE}`, `b/${CONFIG_FILE}`),
    });
  }

  return { config: orderedConfig, outputs, conflicts, drift, check, dryRun };
}

function sortObject(object) {
  return Object.fromEntries(
    Object.entries(object ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  );
}

export function formatApplyOutput(result, { dryRun = false, check = false } = {}) {
  const lines = [];
  const prefix = dryRun ? "[dry-run] " : check ? "[check] " : "";
  for (const output of result.outputs) {
    if (output.action === "unchanged") continue;
    if (output.action === "skip") {
      lines.push(`${prefix}skip ${output.target} (${output.reason})`);
      continue;
    }
    if (output.action === "conflict") {
      lines.push(`${prefix}conflict ${output.target}: ${output.reason}`);
      if (output.diff) lines.push(output.diff);
      continue;
    }
    if (output.action === "checksum" || output.action === "config") {
      lines.push(`${prefix}${output.action} ${output.target}`);
      if (output.diff) lines.push(output.diff);
      continue;
    }
    lines.push(`${prefix}${output.action} ${output.target}`);
    if (output.diff) lines.push(output.diff);
  }
  const changed = result.outputs.filter(
    (o) => !["unchanged", "checksum", "config", "skip", "conflict"].includes(o.action),
  ).length;
  const unchanged = result.outputs.filter((o) => o.action === "unchanged").length;
  lines.push(
    `${prefix}summary: ${changed} changed, ${unchanged} unchanged, ${result.conflicts.length} skipped/conflict(s)`,
  );
  return lines.join("\n");
}
