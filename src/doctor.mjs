import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { CONFIG_FILE, loadConfig } from "./config.mjs";
import { buildPlan } from "./plan.mjs";
import { loadPreset } from "./presets.mjs";
import { syncRepo } from "./apply.mjs";
import { readTextOrNull } from "./util.mjs";

export function doctorRepo({ dir }) {
  const checks = [];
  function record(name, status, detail = "") {
    checks.push({ name, status, detail });
  }

  const loaded = loadConfig(dir);
  if (loaded.error) {
    record("config parse", "fail", loaded.error);
    return finish(checks);
  }
  if (!loaded.config) {
    record("config present", "fail", `${CONFIG_FILE} not found; run workflow-kit init`);
    return finish(checks);
  }
  record("config present", "pass", CONFIG_FILE);

  const config = loaded.config;
  let preset;
  try {
    preset = loadPreset(config.preset);
    record("preset valid", "pass", config.preset);
  } catch (error) {
    record("preset valid", "fail", error.message);
    return finish(checks);
  }

  if (config.project?.owner === "OWNER" || config.project?.repo === "REPO") {
    record(
      "project placeholders",
      "fail",
      "project.owner/project.repo are still placeholder values; set them and run workflow-kit sync",
    );
  } else {
    record("project placeholders", "pass");
  }

  try {
    buildPlan(config, preset);
    record("templates render", "pass");
  } catch (error) {
    record("templates render", "fail", error.message);
  }

  // Managed drift / config parity with generated outputs.
  try {
    const syncResult = syncRepo({ dir, check: true });
    const changedTargets = syncResult.outputs
      .filter((item) => !["unchanged"].includes(item.action))
      .map((item) => item.target);
    if (syncResult.drift === 0 && syncResult.conflicts.length === 0) {
      record("managed files in sync", "pass");
    } else {
      record(
        "managed files in sync",
        "fail",
        `drift in: ${[...new Set(changedTargets)].join(", ") || "config"} (run workflow-kit sync --dry-run)`,
      );
    }
  } catch (error) {
    record("managed files in sync", "fail", error.message);
  }

  // Shell syntax of generated scripts.
  const shellScripts = listScripts(dir, /\.sh$/);
  if (shellScripts.length === 0) {
    record("shell syntax", "skip", "no scripts/*.sh found");
  } else {
    const bashProbe = spawnSync("bash", ["--version"], { encoding: "utf8" });
    if (bashProbe.error) {
      record("shell syntax", "skip", "bash not available");
    } else {
      const failures = [];
      for (const rel of shellScripts) {
        const result = spawnSync("bash", ["-n", rel], { cwd: dir, encoding: "utf8" });
        if (result.status !== 0) {
          failures.push(`${rel}: ${(result.stderr || "").trim().split("\n")[0]}`);
        }
      }
      if (failures.length > 0) record("shell syntax", "fail", failures.join("; "));
      else record("shell syntax", "pass", `${shellScripts.length} file(s)`);
    }
  }

  // YAML parsing with whichever parser is available.
  const yamlFiles = listYamlFiles(dir);
  if (yamlFiles.length === 0) {
    record("yaml parse", "skip", "no workflow/template YAML files found");
  } else {
    const pyCode =
      "import sys, yaml\n" +
      "for f in sys.argv[1:]:\n" +
      "    with open(f, encoding='utf-8') as fh:\n" +
      "        yaml.safe_load(fh)\n";
    const python = spawnSync("python3", ["-c", pyCode, ...yamlFiles], {
      cwd: dir,
      encoding: "utf8",
    });
    if (!python.error && python.status === 0) {
      record("yaml parse", "pass", `python3 (${yamlFiles.length} files)`);
    } else if (!python.error && !/No module named ['"]?yaml/.test(python.stderr || "")) {
      record("yaml parse", "fail", `python3: ${(python.stderr || "").trim().split("\n").pop()}`);
    } else {
      const ruby = spawnSync(
        "ruby",
        ["-ryaml", "-e", "ARGV.each { |f| YAML.load_file(f) }", ...yamlFiles],
        { cwd: dir, encoding: "utf8" },
      );
      if (!ruby.error && ruby.status === 0) {
        record("yaml parse", "pass", `ruby (${yamlFiles.length} files)`);
      } else if (!ruby.error && !/cannot load such file -- yaml/.test(ruby.stderr || "")) {
        record("yaml parse", "fail", `ruby: ${(ruby.stderr || "").trim().split("\n").pop()}`);
      } else {
        record(
          "yaml parse",
          "skip",
          "no YAML parser available (python3+PyYAML or ruby+psych)",
        );
      }
    }
  }

  // Generated selftest for the PR scope workflow.
  const selftest = path.join(dir, "scripts/pr-scope-selftest.mjs");
  if (!existsSync(selftest)) {
    record("pr-scope selftest", "fail", "scripts/pr-scope-selftest.mjs missing");
  } else {
    const result = spawnSync(process.execPath, ["scripts/pr-scope-selftest.mjs"], {
      cwd: dir,
      encoding: "utf8",
    });
    if (result.status === 0) record("pr-scope selftest", "pass");
    else record("pr-scope selftest", "fail", (result.stderr || result.stdout || "").trim());
  }

  // Verify <-> CI config parity.
  const parity = checkParity(dir, config);
  if (parity.ok) record("verify/CI parity", "pass", parity.detail);
  else record("verify/CI parity", "fail", parity.detail);

  return finish(checks);
}

function listScripts(dir, regex) {
  const scriptsDir = path.join(dir, "scripts");
  if (!existsSync(scriptsDir)) return [];
  return readdirSync(scriptsDir)
    .filter((name) => regex.test(name))
    .sort()
    .map((name) => `scripts/${name}`);
}

function listYamlFiles(dir) {
  const files = [];
  const issueDir = path.join(dir, ".github/ISSUE_TEMPLATE");
  if (existsSync(issueDir)) {
    for (const name of readdirSync(issueDir).sort()) {
      if (name.endsWith(".yml") || name.endsWith(".yaml")) {
        files.push(`.github/ISSUE_TEMPLATE/${name}`);
      }
    }
  }
  const workflowDir = path.join(dir, ".github/workflows");
  if (existsSync(workflowDir)) {
    for (const name of readdirSync(workflowDir).sort()) {
      if (name.endsWith(".yml") || name.endsWith(".yaml")) {
        files.push(`.github/workflows/${name}`);
      }
    }
  }
  for (const candidate of [".github/dependabot.yml", ".coderabbit.yaml"]) {
    if (existsSync(path.join(dir, candidate))) files.push(candidate);
  }
  return files;
}

function stripComments(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/(^|[ \t])#.*$/, ""))
    .join("\n");
}

function checkParity(dir, config) {
  const verify = readTextOrNull(path.join(dir, "scripts/verify.sh"));
  const ci = readTextOrNull(path.join(dir, ".github/workflows/ci.yml"));
  if (verify === null) return { ok: false, detail: "scripts/verify.sh missing" };
  if (ci === null) return { ok: false, detail: ".github/workflows/ci.yml missing" };
  const verifyCode = stripComments(verify);
  const ciCode = stripComments(ci);
  const problems = [];
  const commands = (Array.isArray(config.verifyCommands) ? config.verifyCommands : [])
    .map((item) => (typeof item === "string" ? item : item.run ?? item.command ?? ""))
    .filter(Boolean);
  for (const command of commands) {
    if (!verifyCode.includes(command)) {
      problems.push(`'${command}' missing from scripts/verify.sh`);
    }
    if (!ciCode.includes(command)) {
      problems.push(`'${command}' missing from CI`);
    }
  }
  if (!verifyCode.includes("./scripts/check-workflow.sh")) {
    problems.push("'./scripts/check-workflow.sh' missing from scripts/verify.sh");
  }
  if (!ciCode.includes("./scripts/check-workflow.sh")) {
    problems.push("'./scripts/check-workflow.sh' missing from CI");
  }
  for (const key of Object.keys(config.ciEnvVars ?? {})) {
    if (!new RegExp(`^\\s*${key}\\s*:`, "m").test(ciCode)) {
      problems.push(`CI env '${key}' missing from CI`);
    }
  }
  if (problems.length > 0) return { ok: false, detail: problems.join("; ") };
  return {
    ok: true,
    detail: `${commands.length} verify command(s) + workflow checks match`,
  };
}

function finish(checks) {
  const summary = {
    passed: checks.filter((c) => c.status === "pass").length,
    failed: checks.filter((c) => c.status === "fail").length,
    skipped: checks.filter((c) => c.status === "skip").length,
  };
  return { checks, summary, exitCode: summary.failed > 0 ? 1 : 0 };
}

export function formatDoctorReport(report) {
  const lines = ["workflow-kit doctor"];
  for (const check of report.checks) {
    const symbol = check.status === "pass" ? "✓" : check.status === "fail" ? "✗" : "!";
    const detail = check.detail ? ` — ${check.detail}` : "";
    lines.push(`  ${symbol} [${check.status}] ${check.name}${detail}`);
  }
  lines.push(
    `summary: ${report.summary.passed} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped`,
  );
  return lines.join("\n");
}
