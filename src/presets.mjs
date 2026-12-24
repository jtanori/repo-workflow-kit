import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CORE_LINE_TARGETS,
  CORE_TEMPLATE_TARGETS,
  FUTURE_ADAPTERS,
} from "./manifest.mjs";

export const KIT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const TEMPLATES_DIR = path.join(KIT_ROOT, "templates");

export function getKitVersion() {
  const pkg = JSON.parse(readFileSync(path.join(KIT_ROOT, "package.json"), "utf8"));
  return pkg.version;
}

const GENERIC_PRESET = {
  name: "generic",
  description: "Stack-agnostic process, workflow, and hardening templates.",
  defaults: {
    stack: { packageManager: null, languages: [], nodeVersion: "" },
    commands: { verify: "./scripts/verify.sh" },
    verifyCommands: [],
    ciEnvVars: {},
    hooks: { ciServices: [], database: null },
    issueAreas: [
      "application",
      "ci / workflows",
      "docs",
      "dependencies / security",
    ],
    codeqlLanguages: [],
    dependabotUpdates: [
      {
        ecosystem: "github-actions",
        directory: "/",
        schedule: "weekly",
        day: "monday",
        limit: 5,
        group: "actions-minor-patch",
      },
    ],
    criticalPaths: [
      "/.github/workflows/**",
      "/.github/ISSUE_TEMPLATE/**",
      "/.github/PULL_REQUEST_TEMPLATE.md",
      "/scripts/**",
      "/docs/definition-of-done.md",
      "/docs/workflow-plan.md",
      "/docs/operations/repository-security.md",
      "/SECURITY.md",
      "/CODEOWNERS",
      "/.coderabbit.yaml",
    ],
    coderabbitPathFilters: [
      "!**/node_modules/**",
      "!**/dist/**",
      "!**/build/**",
      "!**/coverage/**",
    ],
    coderabbitPathInstructionFiles: [
      {
        path: "**/*",
        file: "core/partials/coderabbit-scope-instructions.md",
      },
    ],
    overrides: [],
  },
};

function readAdapterPreset(name) {
  const presetPath = path.join(TEMPLATES_DIR, "adapters", name, "preset.json");
  if (!existsSync(presetPath)) return null;
  try {
    return JSON.parse(readFileSync(presetPath, "utf8"));
  } catch (error) {
    throw new Error(`Invalid adapter preset ${presetPath}: ${error.message}`);
  }
}

export function listPresets() {
  const adaptersDir = path.join(TEMPLATES_DIR, "adapters");
  const names = ["generic"];
  if (existsSync(adaptersDir)) {
    for (const entry of ["pnpm"]) {
      if (existsSync(path.join(adaptersDir, entry, "preset.json"))) names.push(entry);
    }
  }
  return names;
}

export function loadPreset(name) {
  if (name === "generic") {
    return {
      ...GENERIC_PRESET,
      targets: composeTargets(GENERIC_PRESET.defaults.overrides),
    };
  }
  const adapter = readAdapterPreset(name);
  if (!adapter) {
    const available = listPresets().join(", ");
    const future = FUTURE_ADAPTERS.join(", ");
    throw new Error(
      `Unknown preset '${name}'. Available presets: ${available}. ` +
        `Documented but not implemented yet: ${future}.`,
    );
  }
  return {
    name: adapter.name ?? name,
    description: adapter.description ?? "",
    defaults: { ...GENERIC_PRESET.defaults, ...adapter.defaults },
    targets: composeTargets(adapter.overrides ?? []),
    overrides: adapter.overrides ?? [],
  };
}

function composeTargets(overrides) {
  const byTarget = new Map();
  for (const item of CORE_TEMPLATE_TARGETS) byTarget.set(item.target, item);
  for (const item of overrides) {
    if (item.kind === "file" || item.kind === "block") {
      const base = byTarget.get(item.target) ?? {};
      byTarget.set(item.target, { ...base, ...item });
    }
  }
  return {
    templates: [...byTarget.values()],
    lines: CORE_LINE_TARGETS,
  };
}

export function readTemplate(templatePath) {
  const fullPath = path.join(TEMPLATES_DIR, templatePath);
  if (!existsSync(fullPath)) {
    throw new Error(`Template not found: ${templatePath}`);
  }
  return readFileSync(fullPath, "utf8");
}
