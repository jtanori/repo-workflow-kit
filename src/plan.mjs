import {
  escapeDoubleQuotedShell,
  indentLines,
  jsonString,
  shellSingleQuote,
} from "./util.mjs";
import { loadPreset, readTemplate, TEMPLATES_DIR } from "./presets.mjs";
import { normalizeConfigForPlan } from "./config.mjs";
import { renderTemplate } from "./render.mjs";

export function buildContext(config, preset) {
  const defaults = preset.defaults;
  const verifyCommands = config.verifyCommands.map((cmd) => ({
    name: cmd.name,
    run: cmd.run,
    nameYaml: jsonString(cmd.name),
    runYaml: jsonString(cmd.run),
    nameShell: shellSingleQuote(cmd.name),
    runShell: shellSingleQuote(cmd.run),
  }));

  const envEntries = Object.entries(config.ciEnvVars ?? {});
  const ciEnvYaml = envEntries
    .map(([key, value]) => `      ${key}: ${jsonString(value)}`)
    .join("\n");
  const ciEnvVarNames = envEntries.map(([key]) => key);

  let verifyEnvSetup = "";
  if (envEntries.length > 0) {
    const lines = envEntries.map(
      ([key, value]) =>
        `: "\${${key}:=${escapeDoubleQuotedShell(value)}}"`,
    );
    lines.push(`export ${envEntries.map(([key]) => key).join(" ")}`);
    verifyEnvSetup = lines.join("\n");
  }

  const ownerHandle = `@${config.project.owner}`;
  const criticalPaths = Array.isArray(defaults.criticalPaths)
    ? defaults.criticalPaths
    : [];
  const codeownersCriticalEntries = criticalPaths.map((pattern) => ({
    pattern,
    ownerHandle,
  }));
  const codeownersDefaultPattern = "*";

  const pathFilterValues = [...(defaults.coderabbitPathFilters ?? [])];

  const dependabotUpdates = (defaults.dependabotUpdates ?? []).map((item) => ({
    ecosystem: item.ecosystem,
    directory: item.directory ?? "/",
    schedule: item.schedule ?? "weekly",
    day: item.day ?? "monday",
    limit: String(item.limit ?? 5),
    group: item.group ?? `${item.ecosystem}-minor-patch`,
  }));

  const baseContext = {
    kitVersion: config.kitVersion,
    preset: config.preset,
    project: {
      ...config.project,
      ownerHandle,
    },
    stack: config.stack,
    commands: config.commands,
    verifyCommands,
    ciEnvVars: config.ciEnvVars ?? {},
    ciEnvYaml,
    ciEnvVarNames,
    verifyEnvSetup,
    hooks: config.hooks,
    codeqlLanguages: config.codeqlLanguages ?? [],
    dependabotUpdates,
    issueAreas: config.project.areas ?? defaults.issueAreas ?? [],
    codeownersCriticalEntries,
    codeownersDefaultPattern,
    ownerHandle,
    coderabbitPathFilters: pathFilterValues.map((value) => ({
      value,
      valueYaml: jsonString(value),
    })),
    installCommand: config.commands.install ?? "",
    nodeVersion: config.stack.nodeVersion || "20",
    defaultBranch: config.project.defaultBranch,
    verifyCommandDisplay:
      config.commands.verify ?? "./scripts/verify.sh",
  };

  // Render adapter/core partial instruction files after the base context exists.
  const partialSpecs = defaults.coderabbitPathInstructionFiles ?? [];
  const coderabbitPathInstructions = partialSpecs.map((spec) => {
    const raw = readTemplate(spec.file);
    const rendered = renderTemplate(raw, baseContext);
    return {
      path: spec.path,
      pathYaml: jsonString(spec.path),
      instructionsIndented: indentLines(rendered, 8),
    };
  });
  const extraFilters = defaults.coderabbitPathFilters ?? [];

  return {
    ...baseContext,
    coderabbitPathFilters: [...new Set([...pathFilterValues, ...extraFilters])].map(
      (value) => ({ value, valueYaml: jsonString(value) }),
    ),
    coderabbitPathInstructions,
    templatesDir: TEMPLATES_DIR,
  };
}

export function buildPlan(config, preset) {
  const normalized = normalizeConfigForPlan(config);
  const context = buildContext(normalized, preset);
  const files = [];
  const blocks = [];
  const lineTargets = [];

  for (const item of preset.targets.templates) {
    const source = readTemplate(item.template);
    const rendered = renderTemplate(source, context);
    if (item.kind === "block") {
      blocks.push({
        target: item.target,
        template: item.template,
        content: rendered.replace(/\s+$/, ""),
        createHeader: item.createHeader ?? "",
      });
    } else {
      const content = rendered.endsWith("\n") ? rendered : `${rendered}\n`;
      files.push({
        target: item.target,
        template: item.template,
        content,
        executable: Boolean(item.executable),
      });
    }
  }

  for (const item of preset.targets.lines ?? []) {
    lineTargets.push({
      target: item.target,
      comment: item.comment ?? "",
      lines: [...item.lines],
    });
  }

  return { context, files, blocks, lineTargets };
}

export function getPresetForConfig(config) {
  return loadPreset(config.preset);
}
