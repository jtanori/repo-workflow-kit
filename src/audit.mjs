import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { CONFIG_FILE, loadConfig } from "./config.mjs";
import { detectGitRemote, detectStack } from "./detect.mjs";
import { buildPlan } from "./plan.mjs";
import { loadPreset } from "./presets.mjs";
import { extractManagedBlock } from "./apply.mjs";
import { readTextOrNull } from "./util.mjs";

const PR_SECTIONS = [
  "Issue acceptance criteria",
  "In scope",
  "Scope amendments",
  "Out of scope / deferred",
  "Verification",
  "Adversarial review",
  "Review rounds",
];

export function auditRepo({ dir, gh = false }) {
  const findings = [];
  const notes = [];
  const seen = new Set();

  function add(severity, code, filePath, message) {
    const key = `${code}|${filePath}|${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ severity, code, path: filePath, message });
  }

  const detected = detectStack(dir);
  const loaded = loadConfig(dir);
  if (loaded.error) {
    add("error", "config-invalid", CONFIG_FILE, loaded.error);
  }
  const config = loaded.config;
  let presetName;
  if (config) {
    presetName = config.preset;
  } else {
    presetName = detected.recommendedPreset;
    notes.push(
      `No ${CONFIG_FILE} found; auditing against detected preset '${presetName}'. ` +
        "Run 'workflow-kit init --preset <preset> --dry-run' to preview files.",
    );
  }

  let preset;
  try {
    preset = loadPreset(presetName);
  } catch (error) {
    add("error", "preset-invalid", CONFIG_FILE, error.message);
    preset = loadPreset("generic");
    presetName = "generic";
  }

  const read = (rel) => readTextOrNull(path.join(dir, rel));

  if (config) {
    checkConfigPlaceholders(config, add);
    try {
      const plan = buildPlan(config, preset);
      const owned = new Set(config.projectOwnedFiles ?? []);
      const managedFiles = config.managedFiles ?? {};
      const managedBlocks = config.managedBlocks ?? {};
      for (const item of plan.files) {
        if (owned.has(item.target) && !managedFiles[item.target]) continue;
        const current = read(item.target);
        if (current === null) {
          add(
            "error",
            "missing-managed-file",
            item.target,
            "missing managed file (run: workflow-kit sync)",
          );
        } else if (current !== item.content) {
          add(
            "error",
            "divergent-managed-file",
            item.target,
            "content differs from the kit template (run: workflow-kit sync --dry-run)",
          );
        }
      }
      for (const item of plan.blocks) {
        if (owned.has(item.target) && !managedBlocks[item.target]) continue;
        const current = read(item.target);
        if (current === null) {
          add(
            "error",
            "missing-managed-block",
            item.target,
            "missing file with managed workflow-kit block (run: workflow-kit sync)",
          );
          continue;
        }
        const extracted = extractManagedBlock(current);
        if (!extracted.found) {
          add(
            "error",
            "missing-managed-block",
            item.target,
            "workflow-kit markers not found (run: workflow-kit sync)",
          );
        } else if (extracted.block !== item.content.trim()) {
          add(
            "error",
            "divergent-managed-block",
            item.target,
            "managed block differs from the kit template (run: workflow-kit sync --dry-run)",
          );
        }
      }
      for (const spec of plan.lineTargets) {
        const current = read(spec.target);
        const lines = current === null ? [] : current.split("\n");
        for (const line of spec.lines) {
          if (!lines.includes(line)) {
            add(
              "error",
              "missing-managed-line",
              spec.target,
              `missing required line '${line}' (run: workflow-kit sync)`,
            );
          }
        }
      }
    } catch (error) {
      add("error", "render-failed", CONFIG_FILE, `Cannot render templates: ${error.message}`);
    }
  } else {
    for (const item of preset.targets.templates) {
      const current = read(item.target);
      if (item.kind === "block") {
        if (current === null) {
          add("error", "missing-file", item.target, "missing file with managed workflow-kit block");
        } else if (!extractManagedBlock(current).found) {
          add(
            "error",
            "missing-managed-block",
            item.target,
            "workflow-kit managed markers not found",
          );
        }
      } else if (current === null) {
        add(
          "error",
          "missing-file",
          item.target,
          "required workflow/process file is missing",
        );
      }
    }
    for (const spec of preset.targets.lines ?? []) {
      const current = read(spec.target);
      const lines = current === null ? [] : current.split("\n");
      for (const line of spec.lines) {
        if (!lines.includes(line)) {
          add("error", "missing-managed-line", spec.target, `missing required line '${line}'`);
        }
      }
    }
  }

  // --- content and hardening checks (apply with or without config) ----------
  const prTemplate = read(".github/PULL_REQUEST_TEMPLATE.md");
  if (prTemplate !== null) {
    const missing = PR_SECTIONS.filter((section) => {
      if (section === "Out of scope / deferred") {
        return !/^##\s+Out of scope(?:\s*\/\s*deferred)?\s*$/im.test(prTemplate);
      }
      return !new RegExp(`^##\\s+${escapeRegex(section)}\\s*$`, "im").test(prTemplate);
    });
    if (missing.length > 0) {
      add(
        "error",
        "pr-template-missing-section",
        ".github/PULL_REQUEST_TEMPLATE.md",
        `missing required PR sections: ${missing.join(", ")}`,
      );
    }
  }

  const prScope = read(".github/workflows/pr-scope.yml");
  if (prScope !== null) {
    if (!prScope.includes("setFailed") || !prScope.includes("Issue acceptance criteria")) {
      add(
        "error",
        "pr-scope-incomplete",
        ".github/workflows/pr-scope.yml",
        "pr-scope workflow does not enforce the linked issue + 7-section contract",
      );
    }
  }

  const security = read("SECURITY.md");
  if (security !== null) {
    if (!/private vulnerability reporting|security\/advisories\/new/i.test(security)) {
      add(
        "error",
        "security-policy-incomplete",
        "SECURITY.md",
        "SECURITY.md must document private vulnerability reporting",
      );
    }
  }

  const dependabot = read(".github/dependabot.yml");
  if (dependabot !== null) {
    if (!/^version:\s*2\s*$/m.test(dependabot)) {
      add("error", "dependabot-invalid", ".github/dependabot.yml", "missing version: 2");
    }
    const expectedEcosystems = new Set(
      (preset.defaults.dependabotUpdates ?? []).map((item) => item.ecosystem),
    );
    for (const ecosystem of expectedEcosystems) {
      if (!new RegExp(`package-ecosystem:\\s*["']?${escapeRegex(ecosystem)}["']?`).test(dependabot)) {
        add(
          "error",
          "dependabot-missing-ecosystem",
          ".github/dependabot.yml",
          `expected package-ecosystem '${ecosystem}' for preset '${presetName}'`,
        );
      }
    }
    if (!dependabot.includes("groups:")) {
      add(
        "warn",
        "dependabot-missing-groups",
        ".github/dependabot.yml",
        "Dependabot updates are not grouped; consider grouping minor/patch updates",
      );
    }
  }

  const gitignore = read(".gitignore");
  if (gitignore === null || !gitignore.split("\n").includes(".agent-local.md")) {
    add(
      "error",
      "agent-local-not-ignored",
      ".gitignore",
      "must ignore .agent-local.md (machine-specific agent policy)",
    );
  }
  if (read("docs/agent-local.example.md") === null) {
    add(
      "error",
      "missing-agent-local-example",
      "docs/agent-local.example.md",
      "missing example local verification policy",
    );
  }

  const codeowners = read("CODEOWNERS");
  if (codeowners !== null) {
    const ruleLines = codeowners
      .split("\n")
      .filter((line) => !/^\s*(#|$)/.test(line));
    if (ruleLines.some((line) => /@(OWNER|YOUR_|username|usuario|all-maintainers)\b/.test(line))) {
      add(
        "error",
        "codeowners-placeholder",
        "CODEOWNERS",
        "CODEOWNERS mentions placeholder owner handles",
      );
    }
  }

  const coderabbit = read(".coderabbit.yaml");
  if (coderabbit !== null) {
    if (!coderabbit.includes("path_instructions:")) {
      add(
        "warn",
        "coderabbit-missing-path-instructions",
        ".coderabbit.yaml",
        "missing path_instructions for scope discipline/anti-creep guidance",
      );
    }
    if (!/request_changes_workflow:\s*false/.test(coderabbit)) {
      add(
        "warn",
        "coderabbit-request-changes-enabled",
        ".coderabbit.yaml",
        "request_changes_workflow should stay false for scope-disciplined advisory reviews",
      );
    }
  }

  const securityDoc = read("docs/operations/repository-security.md");
  if (securityDoc !== null) {
    const requiredTopics = [
      ["ruleset", /ruleset/i],
      ["secret scanning", /secret scanning/i],
      ["Dependabot", /dependabot/i],
      ["CodeQL/code scanning", /codeql|code scanning/i],
      ["private vulnerability reporting", /private vulnerability reporting/i],
      ["workflow permissions", /permissions/i],
    ];
    for (const [label, regex] of requiredTopics) {
      if (!regex.test(securityDoc)) {
        add(
          "warn",
          "repository-security-incomplete",
          "docs/operations/repository-security.md",
          `settings checklist does not mention ${label}`,
        );
      }
    }
  }

  const issueConfig = read(".github/ISSUE_TEMPLATE/config.yml");
  if (issueConfig !== null && !/blank_issues_enabled:\s*false/.test(issueConfig)) {
    add(
      "warn",
      "issue-template-blank-enabled",
      ".github/ISSUE_TEMPLATE/config.yml",
      "blank_issues_enabled should be false so issue forms are used",
    );
  }

  // --- workflow hardening ----------------------------------------------------
  const workflowDir = path.join(dir, ".github/workflows");
  if (existsSync(workflowDir)) {
    const files = readdirSync(workflowDir)
      .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
      .sort();
    for (const name of files) {
      const rel = `.github/workflows/${name}`;
      const content = read(rel) ?? "";
      checkWorkflowHardening(rel, content, add);
    }
  }

  // --- verify <-> CI parity --------------------------------------------------
  const verifyExists = existsSync(path.join(dir, "scripts/verify.sh"));
  const ciExists = existsSync(path.join(dir, ".github/workflows/ci.yml"));
  if (!verifyExists) {
    add("error", "missing-verify-script", "scripts/verify.sh", "missing acceptance gate script");
  }
  if (!ciExists) {
    add("error", "missing-ci-workflow", ".github/workflows/ci.yml", "missing CI workflow");
  }
  if (config && verifyExists && ciExists) {
    const verifyCode = stripShellComments(read("scripts/verify.sh") ?? "");
    const ciCode = stripShellComments(read(".github/workflows/ci.yml") ?? "");
    const commands = Array.isArray(config.verifyCommands)
      ? config.verifyCommands.map((item) =>
          typeof item === "string" ? item : item.run ?? item.command ?? "",
        )
      : [];
    for (const command of commands.filter(Boolean)) {
      if (!verifyCode.includes(command)) {
        add(
          "error",
          "gate-parity",
          "scripts/verify.sh",
          `configured verify command '${command}' is missing from scripts/verify.sh`,
        );
      }
      if (!ciCode.includes(command)) {
        add(
          "error",
          "gate-parity",
          ".github/workflows/ci.yml",
          `configured verify command '${command}' is missing from CI`,
        );
      }
    }
    for (const side of ["./scripts/check-workflow.sh"]) {
      if (!verifyCode.includes(side)) {
        add("error", "gate-parity", "scripts/verify.sh", `missing '${side}'`);
      }
      if (!ciCode.includes(side)) {
        add("error", "gate-parity", ".github/workflows/ci.yml", `missing '${side}'`);
      }
    }
    for (const key of Object.keys(config.ciEnvVars ?? {})) {
      if (!new RegExp(`^\\s*${escapeRegex(key)}\\s*:`, "m").test(ciCode)) {
        add(
          "error",
          "ci-env-missing",
          ".github/workflows/ci.yml",
          `CI env block is missing '${key}'`,
        );
      }
    }
  } else if (!config) {
    notes.push(
      "verify<->CI parity commands were not checked without .workflow-kit.json; " +
        "run the repository's scripts/check-workflow.sh or initialize the kit.",
    );
  }

  if (gh) {
    runReadOnlyGhAudit({ dir, config, preset, add, notes });
  }

  findings.sort((a, b) => {
    const rank = { error: 0, warn: 1, info: 2 };
    if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
    if (a.path !== b.path) return a.path.localeCompare(b.path);
    if (a.code !== b.code) return a.code.localeCompare(b.code);
    return a.message.localeCompare(b.message);
  });

  const summary = {
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warn").length,
  };

  return {
    preset: presetName,
    configFound: Boolean(config),
    detected,
    findings,
    notes,
    summary,
  };
}

function checkConfigPlaceholders(config, add) {
  if (!config.project) return;
  if (config.project.owner === "OWNER" || config.project.owner === "") {
    add(
      "error",
      "config-placeholder",
      CONFIG_FILE,
      "project.owner is still a placeholder; set it and run workflow-kit sync",
    );
  }
  if (config.project.repo === "REPO" || config.project.repo === "") {
    add(
      "error",
      "config-placeholder",
      CONFIG_FILE,
      "project.repo is still a placeholder; set it and run workflow-kit sync",
    );
  }
}

function checkWorkflowHardening(rel, content, add) {
  if (!/^permissions:/m.test(content)) {
    add(
      "error",
      "workflow-missing-permissions",
      rel,
      "missing top-level permissions (default to contents: read)",
    );
  } else if (/^permissions:\s*write-all\s*$/m.test(content)) {
    add("error", "workflow-write-all", rel, "use least-privilege permissions, not write-all");
  }
  if (!/^concurrency:/m.test(content)) {
    add(
      "error",
      "workflow-missing-concurrency",
      rel,
      "missing top-level concurrency group",
    );
  }

  const lines = content.split("\n");
  const jobsIndex = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (jobsIndex !== -1) {
    const jobs = [];
    let current = null;
    for (let i = jobsIndex + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\S/.test(line) && line.trim() !== "") break;
      const match = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
      if (match) {
        current = { name: match[1], hasTimeout: false };
        jobs.push(current);
        continue;
      }
      if (current && /^\s{4,}timeout-minutes:\s*\d+\s*$/.test(line)) {
        current.hasTimeout = true;
      }
    }
    for (const job of jobs) {
      if (!job.hasTimeout) {
        add(
          "error",
          "workflow-missing-timeout",
          rel,
          `job '${job.name}' is missing timeout-minutes`,
        );
      }
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!/uses:\s*actions\/checkout@/.test(line)) continue;
    const lineIndent = line.match(/^(\s*)/)[1].length;
    let stepBlock = line;
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j];
      if (next.trim() !== "") {
        const indent = next.match(/^(\s*)/)[1].length;
        if (indent <= lineIndent && /^\s*-/.test(next)) break;
        if (indent < lineIndent && next.trim() !== "") break;
      }
      stepBlock += `\n${next}`;
    }
    if (!/persist-credentials:\s*false/.test(stepBlock)) {
      const stepStart = line.trim();
      add(
        "error",
        "workflow-checkout-persist-credentials",
        rel,
        `checkout step must set persist-credentials: false (${stepStart})`,
      );
    }
  }
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripShellComments(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/(^|[ \t])#.*$/, ""))
    .join("\n");
}

function runGhAudit({ dir, config, preset, add, notes }) {
  const probe = spawnSync("gh", ["--version"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) {
    notes.push("read-only GitHub settings audit skipped: gh CLI not available.");
    return;
  }
  const remote = config?.project?.owner && config.project.owner !== "OWNER"
    ? { owner: config.project.owner, repo: config.project.repo }
    : detectGitRemote(dir);
  if (!remote || !remote.owner || !remote.repo) {
    notes.push(
      "read-only GitHub settings audit skipped: owner/repo unknown (set project.owner/repo or git origin).",
    );
    return;
  }
  const { owner, repo } = remote;
  const slug = `${owner}/${repo}`;
  const defaultBranch = config?.project?.defaultBranch ?? "main";

  function ghJson(endpoint) {
    const result = spawnSync("gh", ["api", endpoint], { encoding: "utf8" });
    if (result.error) return { ok: false, error: result.error.message };
    if (result.status !== 0) {
      return { ok: false, status: result.status, error: (result.stderr || "").trim() };
    }
    const stdout = (result.stdout || "").trim();
    if (!stdout) return { ok: true, data: null };
    try {
      return { ok: true, data: JSON.parse(stdout) };
    } catch {
      return { ok: true, data: null };
    }
  }

  const repoInfo = ghJson(`repos/${slug}`);
  if (!repoInfo.ok) {
    notes.push(`read-only gh audit: cannot read repository metadata (${repoInfo.error}).`);
  } else if (repoInfo.data) {
    const security = repoInfo.data.security_and_analysis ?? {};
    const expectEnabled = (key, code, label) => {
      const value = security[key]?.status;
      if (value !== "enabled") {
        add("error", code, ".github/settings", `${label} is not enabled (current: ${value ?? "unknown"})`);
      }
    };
    expectEnabled("secret_scanning", "gh-secret-scanning", "Secret scanning");
    expectEnabled(
      "secret_scanning_push_protection",
      "gh-secret-scanning-push-protection",
      "Secret scanning push protection",
    );
    expectEnabled(
      "dependabot_security_updates",
      "gh-dependabot-security-updates",
      "Dependabot security updates",
    );
    if (repoInfo.data.delete_branch_on_merge !== true) {
      add(
        "warn",
        "gh-delete-branch-on-merge",
        ".github/settings",
        "delete_branch_on_merge is not enabled",
      );
    }
    if (repoInfo.data.allow_squash_merge !== true) {
      add("warn", "gh-squash-merge", ".github/settings", "squash merge is not enabled");
    }
  }

  const pvr = ghJson(`repos/${slug}/private-vulnerability-reporting`);
  if (pvr.ok && pvr.data && pvr.data.enabled !== true) {
    add("error", "gh-private-vulnerability-reporting", ".github/settings", "private vulnerability reporting is disabled");
  } else if (!pvr.ok) {
    notes.push("read-only gh audit: private vulnerability reporting status unavailable.");
  }

  const workflowPerms = ghJson(`repos/${slug}/actions/permissions/workflow`);
  if (workflowPerms.ok && workflowPerms.data) {
    if (workflowPerms.data.default_workflow_permissions !== "read") {
      add(
        "error",
        "gh-default-workflow-permissions",
        ".github/settings",
        `default workflow permissions are '${workflowPerms.data.default_workflow_permissions}', expected 'read'`,
      );
    }
    if (workflowPerms.data.can_approve_pull_request_reviews === true) {
      add(
        "error",
        "gh-actions-approve-prs",
        ".github/settings",
        "GitHub Actions can approve pull requests; disable this",
      );
    }
  }

  const actionsPerms = ghJson(`repos/${slug}/actions/permissions`);
  if (actionsPerms.ok && actionsPerms.data && actionsPerms.data.sha_pinning_required === false) {
    add(
      "warn",
      "gh-sha-pinning",
      ".github/settings",
      "sha_pinning_required is disabled for GitHub Actions",
    );
  }

  const rulesets = ghJson(`repos/${slug}/rulesets`);
  if (rulesets.ok && Array.isArray(rulesets.data)) {
    const activeBranchRuleset = rulesets.data.some(
      (item) => item.target === "branch" && item.enforcement === "active",
    );
    if (!activeBranchRuleset) {
      add(
        "error",
        "gh-no-active-branch-ruleset",
        ".github/settings",
        `no active branch ruleset found for ${defaultBranch}`,
      );
    }
  } else if (!rulesets.ok) {
    notes.push("read-only gh audit: rulesets unavailable.");
  }

  const classic = spawnSync(
    "gh",
    ["api", `repos/${slug}/branches/${defaultBranch}/protection`],
    { encoding: "utf8" },
  );
  if (classic.status === 0) {
    add(
      "warn",
      "gh-duplicate-classic-protection",
      ".github/settings",
      `classic branch protection also exists on ${defaultBranch} alongside rulesets; consolidate to one mechanism`,
    );
  } else if (classic.status !== 0 && !/404|Not Found/i.test(`${classic.stderr ?? ""}${classic.stdout ?? ""}`)) {
    notes.push("read-only gh audit: classic branch protection status unavailable.");
  }

  const alerts = spawnSync("gh", ["api", `repos/${slug}/vulnerability-alerts`], {
    encoding: "utf8",
  });
  if (alerts.status !== 0 && /404|Not Found/i.test(`${alerts.stderr ?? ""}${alerts.stdout ?? ""}`)) {
    add("error", "gh-dependabot-alerts", ".github/settings", "Dependabot alerts are disabled");
  }

  const codeql = ghJson(`repos/${slug}/code-scanning/default-setup`);
  if (codeql.ok && codeql.data) {
    if (codeql.data.state !== "configured") {
      add(
        "warn",
        "gh-codeql-default-setup",
        ".github/settings",
        `CodeQL default setup state is '${codeql.data.state ?? "unknown"}'`,
      );
    }
  } else if (!codeql.ok) {
    notes.push("read-only gh audit: CodeQL default setup status unavailable.");
  }

  const branches = ghJson(`repos/${slug}/branches?per_page=100`);
  if (branches.ok && Array.isArray(branches.data)) {
    const stale = branches.data.filter(
      (branch) => branch.name !== defaultBranch && branch.protected === false,
    );
    if (stale.length > 0) {
      add(
        "warn",
        "gh-stale-unprotected-branches",
        ".github/settings",
        `unprotected non-default branches: ${stale.map((b) => b.name).join(", ")}`,
      );
    }
  }
}

export function formatAuditReport(report) {
  const lines = [];
  lines.push(
    `workflow-kit audit — preset: ${report.preset}` +
      (report.configFound ? " (from .workflow-kit.json)" : " (detected; no config)"),
  );
  const detectedParts = [];
  if (report.detected.packageManager) detectedParts.push(`packageManager=${report.detected.packageManager}`);
  if (report.detected.languages?.length) detectedParts.push(`languages=${report.detected.languages.join(",")}`);
  if (report.detected.recommendedPreset) detectedParts.push(`recommendedPreset=${report.detected.recommendedPreset}`);
  if (detectedParts.length > 0) lines.push(`detected: ${detectedParts.join(" ")}`);
  for (const note of report.notes) lines.push(`note: ${note}`);
  for (const finding of report.findings) {
    const symbol = finding.severity === "error" ? "✗" : "!";
    lines.push(
      `${symbol} [${finding.severity}] ${finding.path ? `${finding.path}: ` : ""}${finding.message}`,
    );
  }
  lines.push(
    `summary: ${report.summary.errors} error(s), ${report.summary.warnings} warning(s)`,
  );
  return lines.join("\n");
}
