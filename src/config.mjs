import path from "node:path";
import { getKitVersion, loadPreset } from "./presets.mjs";
import { detectGitRemote, detectStack } from "./detect.mjs";
import { readTextOrNull } from "./util.mjs";

export const CONFIG_FILE = ".workflow-kit.json";

export function normalizeOwner(owner) {
  return String(owner ?? "").replace(/^@+/, "").trim();
}

export function normalizeVerifyCommands(commands) {
  if (!Array.isArray(commands)) return [];
  return commands.map((item, index) => {
    if (typeof item === "string") return { name: item, run: item };
    if (!item || typeof item !== "object") {
      throw new Error(`verifyCommands[${index}] must be a string or { name, run } object`);
    }
    const run = item.run ?? item.command;
    if (!run) throw new Error(`verifyCommands[${index}] is missing 'run'`);
    const name = item.name ?? `step ${index + 1}`;
    return { name, run };
  });
}

export function buildConfig(options = {}) {
  const dir = options.dir ?? process.cwd();
  const presetName = options.preset ?? "generic";
  const preset = loadPreset(presetName);
  const defaults = preset.defaults;
  const detected = detectStack(dir);
  const remote = detectGitRemote(dir);
  const flag = options.flags ?? {};
  const pkg = detected.hasPackageJson ? safePackageJson(dir) : null;

  const projectName =
    flag.name ?? pkg?.name ?? path.basename(path.resolve(dir)) ?? "project";
  const owner = normalizeOwner(flag.owner ?? remote?.owner ?? "OWNER");
  const repo = flag.repo ?? remote?.repo ?? path.basename(path.resolve(dir)) ?? "REPO";
  const defaultBranch = flag.defaultBranch ?? "main";

  const stackDefaults = defaults.stack ?? {};
  const stack = {
    packageManager:
      stackDefaults.packageManager ?? detected.packageManager ?? null,
    languages:
      Array.isArray(stackDefaults.languages) && stackDefaults.languages.length > 0
        ? [...stackDefaults.languages]
        : [...detected.languages],
    nodeVersion:
      stackDefaults.nodeVersion || detected.nodeVersion || "",
    ...(options.stack ?? {}),
  };

  const verifyCommands = flag.verifyCommands
    ? normalizeVerifyCommands(flag.verifyCommands)
    : normalizeVerifyCommands(defaults.verifyCommands ?? []);
  const ciEnvVars = {
    ...(defaults.ciEnvVars ?? {}),
    ...(flag.ciEnvVars ?? {}),
  };
  const commands = {
    ...(defaults.commands ?? {}),
    ...(flag.commands ?? {}),
  };
  if (!commands.verify) commands.verify = "./scripts/verify.sh";

  return {
    kitVersion: getKitVersion(),
    preset: preset.name,
    project: {
      name: projectName,
      owner,
      repo,
      defaultBranch,
      areas: [...(defaults.issueAreas ?? ["application", "docs"])],
    },
    stack,
    commands,
    verifyCommands,
    ciEnvVars,
    codeqlLanguages: [...(defaults.codeqlLanguages ?? [])],
    hooks: {
      ciServices: [],
      database: null,
      ...(defaults.hooks ?? {}),
    },
    managedFiles: {},
    managedBlocks: {},
    managedLines: {},
    projectOwnedFiles: [],
  };
}

function safePackageJson(dir) {
  const text = readTextOrNull(path.join(dir, "package.json"));
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return ["config must be a JSON object"];
  }
  for (const key of ["kitVersion", "preset", "project", "stack", "verifyCommands", "ciEnvVars"]) {
    if (!(key in config)) errors.push(`missing required field '${key}'`);
  }
  if (typeof config.preset !== "string") errors.push("preset must be a string");
  if (config.project && typeof config.project !== "object") {
    errors.push("project must be an object");
  }
  if (config.project) {
    for (const key of ["name", "owner", "repo", "defaultBranch"]) {
      if (typeof config.project[key] !== "string" || !config.project[key]) {
        errors.push(`project.${key} must be a non-empty string`);
      }
    }
  }
  if (config.verifyCommands !== undefined) {
    try {
      normalizeVerifyCommands(config.verifyCommands);
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (
    config.ciEnvVars !== undefined &&
    (typeof config.ciEnvVars !== "object" || config.ciEnvVars === null || Array.isArray(config.ciEnvVars))
  ) {
    errors.push("ciEnvVars must be an object");
  }
  return errors;
}

export function loadConfig(dir) {
  const filePath = path.join(dir, CONFIG_FILE);
  const text = readTextOrNull(filePath);
  if (text === null) return { config: null, error: null, filePath };
  try {
    const config = JSON.parse(text);
    const errors = validateConfig(config);
    if (errors.length > 0) {
      return { config: null, error: `Invalid ${CONFIG_FILE}: ${errors.join("; ")}`, filePath };
    }
    return { config, error: null, filePath };
  } catch (error) {
    return {
      config: null,
      error: `Cannot parse ${CONFIG_FILE}: ${error.message}`,
      filePath,
    };
  }
}

export function normalizeConfigForPlan(config) {
  const preset = loadPreset(config.preset);
  return {
    ...config,
    project: {
      ...config.project,
      owner: normalizeOwner(config.project.owner),
      areas: Array.isArray(config.project.areas)
        ? config.project.areas
        : [...(preset.defaults.issueAreas ?? ["application", "docs"])],
    },
    stack: {
      packageManager: null,
      languages: [],
      nodeVersion: "",
      ...config.stack,
    },
    commands: {
      ...config.commands,
      verify: config.commands?.verify ?? "./scripts/verify.sh",
    },
    verifyCommands: normalizeVerifyCommands(config.verifyCommands),
    ciEnvVars: config.ciEnvVars ?? {},
    codeqlLanguages: Array.isArray(config.codeqlLanguages) ? config.codeqlLanguages : [],
    hooks: {
      ciServices: [],
      database: null,
      ...(config.hooks ?? {}),
    },
    managedFiles: config.managedFiles ?? {},
    managedBlocks: config.managedBlocks ?? {},
    managedLines: config.managedLines ?? {},
    projectOwnedFiles: Array.isArray(config.projectOwnedFiles)
      ? config.projectOwnedFiles
      : [],
  };
}

export function serializeConfig(config) {
  return `${JSON.stringify(config, null, 2)}\n`;
}
