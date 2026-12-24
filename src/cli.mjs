import { createInterface } from "node:readline/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { auditRepo, formatAuditReport } from "./audit.mjs";
import { formatApplyOutput, initRepo, syncRepo } from "./apply.mjs";
import { doctorRepo, formatDoctorReport } from "./doctor.mjs";
import { detectGitRemote, detectStack } from "./detect.mjs";
import { FUTURE_ADAPTERS } from "./manifest.mjs";
import { getKitVersion, listPresets, loadPreset } from "./presets.mjs";

const VALUE_OPTIONS = new Set([
  "preset",
  "cwd",
  "owner",
  "repo",
  "name",
  "default-branch",
  "ci-env",
  "verify-command",
]);
const REPEATABLE_OPTIONS = new Set(["ci-env", "verify-command"]);
const BOOLEAN_OPTIONS = new Set([
  "help",
  "version",
  "dry-run",
  "check",
  "force",
  "json",
  "gh",
  "non-interactive",
]);

function parseArgs(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "-h") {
      flags.help = true;
      continue;
    }
    if (token === "-v") {
      flags.version = true;
      continue;
    }
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }
    let name = token.slice(2);
    let value;
    if (name.includes("=")) {
      const index = name.indexOf("=");
      value = name.slice(index + 1);
      name = name.slice(0, index);
    }
    if (BOOLEAN_OPTIONS.has(name)) {
      if (value !== undefined) throw new Error(`Option --${name} does not take a value`);
      flags[name] = true;
      continue;
    }
    if (VALUE_OPTIONS.has(name)) {
      if (value === undefined) {
        i += 1;
        value = argv[i];
      }
      if (value === undefined) throw new Error(`Option --${name} requires a value`);
      if (REPEATABLE_OPTIONS.has(name)) {
        flags[name] = [...(flags[name] ?? []), value];
      } else {
        flags[name] = value;
      }
      continue;
    }
    throw new Error(`Unknown option --${name}`);
  }
  return { flags, positionals };
}

function topLevelHelp() {
  return `workflow-kit ${getKitVersion()} — reusable repo workflow, hardening, and agent-process kit

Usage:
  workflow-kit <command> [options]

Commands:
  audit [--json] [--gh]            Read-only gap report against the configured/detected preset
  init --preset <name> [options]   Initialize templates and .workflow-kit.json
  sync [--dry-run] [--check]       Update managed files/blocks; --check exits non-zero on drift
  doctor                           Lightweight local checks (scripts, YAML, selftest, parity, drift)
  add-preset <name>                Show how to add a future adapter (v0 stub)

Global options:
  --cwd <dir>      Target repository directory (default: current directory)
  --help, -h       Show help
  --version, -v    Show version

Init options:
  --preset generic|pnpm   Preset to apply (required)
  --dry-run               Preview diffs without writing
  --force                 Overwrite existing generated files/blocks
  --owner <handle>        GitHub owner/org (auto-detected from git origin when omitted)
  --repo <name>           GitHub repository name (auto-detected)
  --name <display>        Project display name (default: package name or directory)
  --default-branch <name> Default branch (default: main)
  --ci-env KEY=VALUE      Add a throwaway CI env var (repeatable)
  --verify-command NAME=COMMAND  Override verify commands (repeatable)
  --non-interactive       Never prompt for missing project fields

Presets available: ${listPresets().join(", ")}
Future adapters (documented, not implemented): ${FUTURE_ADAPTERS.join(", ")}
`;
}

function commandHelp(command) {
  if (command === "audit") {
    return `Usage: workflow-kit audit [--json] [--gh] [--cwd <dir>]

Read-only audit of the target repository against the configured preset (or the
detected preset when .workflow-kit.json is absent). Reports missing/divergent
managed files, PR scope contract sections, SECURITY.md, Dependabot config and
ecosystems, workflow hardening (permissions, concurrency, timeouts, checkout
persist-credentials), CodeRabbit config, .agent-local.md ignore/example, and
verify<->CI parity. Exit code 1 when errors are found, 0 otherwise.

Options:
  --json    Print machine-readable JSON
  --gh      Also run read-only 'gh api' checks for GitHub repository settings
            (never mutates settings)
`;
  }
  if (command === "init") {
    return `Usage: workflow-kit init --preset <generic|pnpm> [options]

Renders templates with placeholders from flags/detection, creates
.workflow-kit.json, and never overwrites existing files unless --force.
Existing AGENTS.md content is preserved by appending a managed block between
<!-- workflow-kit:start --> and <!-- workflow-kit:end -->.

Options:
  --preset generic|pnpm
  --dry-run
  --force
  --owner <handle> --repo <name> --name <display> --default-branch <name>
  --ci-env KEY=VALUE (repeatable)
  --verify-command NAME=COMMAND (repeatable)
  --non-interactive
`;
  }
  if (command === "sync") {
    return `Usage: workflow-kit sync [--dry-run] [--check] [--force] [--cwd <dir>]

Re-renders managed files/blocks from .workflow-kit.json and current templates.
Updates only content that the kit recorded (checksums/markers); preserves
project-owned content. Refuses to overwrite files modified outside the kit
unless --force is given.

Options:
  --dry-run   Show diffs without writing
  --check     Do not write; exit 1 if any drift/conflict is detected (for CI)
  --force     Overwrite conflicting managed files/blocks
`;
  }
  if (command === "doctor") {
    return `Usage: workflow-kit doctor [--cwd <dir>]

Runs lightweight local checks: config validation, placeholder check, managed
drift, bash -n for scripts, YAML parse via available parser, generated pr-scope
selftest, and verify<->CI parity. Never runs heavy builds or test suites.
`;
  }
  if (command === "add-preset") {
    return `Usage: workflow-kit add-preset <name>

v0 stub: presets beyond generic and pnpm are documented in docs/adapters.md.
To add one, create templates/adapters/<name>/preset.json plus template
overrides/partials following the adapter contract. Built-in presets:
${listPresets().join(", ")}. Future: ${FUTURE_ADAPTERS.join(", ")}.
`;
  }
  return topLevelHelp();
}

function parseCiEnv(values) {
  const output = {};
  for (const item of values ?? []) {
    const index = item.indexOf("=");
    if (index <= 0) throw new Error(`Invalid --ci-env '${item}'; expected KEY=VALUE`);
    const key = item.slice(0, index).trim();
    const value = item.slice(index + 1);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new Error(`Invalid --ci-env key '${key}'`);
    }
    output[key] = value;
  }
  return output;
}

function parseVerifyCommands(values) {
  if (!values || values.length === 0) return undefined;
  return values.map((item) => {
    const index = item.indexOf("=");
    if (index === -1) return { name: item, run: item };
    const name = item.slice(0, index).trim();
    const run = item.slice(index + 1).trim();
    if (!name || !run) throw new Error(`Invalid --verify-command '${item}'; expected NAME=COMMAND`);
    return { name, run };
  });
}

async function promptProjectFields(dir, flags) {
  if (flags["non-interactive"] || !process.stdin.isTTY || !process.stdout.isTTY) return flags;
  const detected = detectStack(dir);
  const remote = detectGitRemote(dir);
  const defaults = {
    name: flags.name ?? detected.packageName ?? path.basename(path.resolve(dir)),
    owner: flags.owner ?? remote?.owner ?? "",
    repo: flags.repo ?? remote?.repo ?? path.basename(path.resolve(dir)),
    "default-branch": flags["default-branch"] ?? "main",
  };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const ask = async (label, key) => {
      const fallback = defaults[key];
      const answer = (
        await rl.question(fallback ? `${label} [${fallback}]: ` : `${label}: `)
      ).trim();
      return answer || fallback;
    };
    const next = { ...flags };
    next.name = await ask("Project display name", "name");
    next.owner = (await ask("GitHub owner or organization", "owner")) || "OWNER";
    next.repo = await ask("GitHub repository name", "repo");
    next["default-branch"] = await ask("Default branch", "default-branch");
    return next;
  } finally {
    rl.close();
  }
}

export async function main(argv) {
  try {
    const { flags, positionals } = parseArgs(argv);
    if (flags.version && !positionals[0]) {
      console.log(getKitVersion());
      return 0;
    }
    const command = positionals[0];
    if (!command || (flags.help && !command)) {
      console.log(topLevelHelp());
      return 0;
    }
    if (flags.help) {
      console.log(commandHelp(command));
      return 0;
    }

    const dir = path.resolve(flags.cwd ?? process.cwd());
    if (!existsSync(dir)) {
      console.error(`error: target directory does not exist: ${dir}`);
      return 2;
    }

    if (command === "audit") {
      const report = auditRepo({ dir, gh: Boolean(flags.gh) });
      if (flags.json) console.log(JSON.stringify(report, null, 2));
      else console.log(formatAuditReport(report));
      return report.summary.errors > 0 ? 1 : 0;
    }

    if (command === "init") {
      if (!flags.preset) {
        console.error("error: init requires --preset generic|pnpm");
        console.error("Run 'workflow-kit init --help' for usage.");
        return 2;
      }
      loadPreset(flags.preset);
      const promptsResolved = await promptProjectFields(dir, flags);
      const initFlags = {
        owner: promptsResolved.owner,
        repo: promptsResolved.repo,
        name: promptsResolved.name,
        defaultBranch: promptsResolved["default-branch"],
        ciEnvVars: parseCiEnv(promptsResolved["ci-env"]),
        verifyCommands: parseVerifyCommands(promptsResolved["verify-command"]),
      };
      const result = initRepo({
        dir,
        presetName: promptsResolved.preset,
        flags: initFlags,
        force: Boolean(flags.force),
        dryRun: Boolean(flags["dry-run"]),
      });
      console.log(formatApplyOutput(result, { dryRun: Boolean(flags["dry-run"]) }));
      if (result.conflicts.length > 0) {
        console.error(
          `note: ${result.conflicts.length} existing file(s) were left untouched: ${result.conflicts.join(", ")}`,
        );
      }
      return 0;
    }

    if (command === "sync") {
      const result = syncRepo({
        dir,
        dryRun: Boolean(flags["dry-run"]),
        check: Boolean(flags.check),
        force: Boolean(flags.force),
      });
      console.log(
        formatApplyOutput(result, {
          dryRun: Boolean(flags["dry-run"]),
          check: Boolean(flags.check),
        }),
      );
      if (flags.check) {
        if (result.drift > 0) {
          console.error(`drift detected: ${result.drift} item(s) need sync`);
          return 1;
        }
        return 0;
      }
      if (!flags["dry-run"] && result.conflicts.length > 0) {
        console.error(
          `error: ${result.conflicts.length} conflict(s) were not overwritten: ${result.conflicts.join(", ")}`,
        );
        return 1;
      }
      return 0;
    }

    if (command === "doctor") {
      const report = doctorRepo({ dir });
      console.log(formatDoctorReport(report));
      return report.exitCode;
    }

    if (command === "add-preset") {
      const name = positionals[1];
      if (!name) {
        console.error(commandHelp("add-preset"));
        return 2;
      }
      console.log(commandHelp("add-preset"));
      console.log(`Adapter contract for '${name}': see docs/adapters.md in the kit repository.`);
      return 0;
    }

    console.error(`error: unknown command '${command}'`);
    console.error("Run 'workflow-kit --help' for usage.");
    return 2;
  } catch (error) {
    console.error(`error: ${error.message}`);
    return 2;
  }
}
