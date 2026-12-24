import test from "node:test";
import assert from "node:assert/strict";
import {
  fakeYamlParserEnv,
  initCleanPnpm,
  makeTempRepo,
  readText,
  runBash,
  runCli,
  writeText,
} from "./helpers.mjs";

function auditJson(dir, extra = []) {
  const result = runCli(dir, ["audit", "--json", ...extra]);
  let report = null;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    // assertion below will include stderr/stdout
  }
  return { result, report };
}

test("audit on an uninitialized repo reports missing files and detects the preset", () => {
  const dir = makeTempRepo("pnpm-repo");
  const { result, report } = auditJson(dir);
  assert.equal(result.status, 1);
  assert.ok(report, `expected JSON, got stdout=${result.stdout} stderr=${result.stderr}`);
  assert.equal(report.preset, "pnpm");
  assert.equal(report.configFound, false);
  assert.equal(report.detected.packageManager, "pnpm");
  assert.equal(report.detected.recommendedPreset, "pnpm");
  const messages = report.findings.map((f) => `${f.code} ${f.path} ${f.message}`).join("\n");
  for (const expected of [
    "missing-file SECURITY.md",
    "missing-file .github/dependabot.yml",
    "missing-file docs/operations/repository-security.md",
    "missing-file AGENTS.md",
  ]) {
    assert.match(messages, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  const human = runCli(dir, ["audit"]);
  assert.equal(human.status, 1);
  assert.match(human.stdout, /workflow-kit audit — preset: pnpm/);
  assert.match(human.stdout, /summary: \d+ error\(s\)/);
});

test("audit is clean after init and reports config placeholders", () => {
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);
  const clean = auditJson(dir);
  assert.equal(clean.result.status, 0, clean.result.stdout);
  assert.equal(clean.report.configFound, true);
  assert.equal(clean.report.summary.errors, 0);
  assert.equal(clean.report.summary.warnings, 0);

  const config = JSON.parse(readText(dir, ".workflow-kit.json"));
  config.project.owner = "OWNER";
  writeText(dir, ".workflow-kit.json", `${JSON.stringify(config, null, 2)}\n`);
  const placeholder = auditJson(dir);
  assert.equal(placeholder.result.status, 1);
  assert.ok(
    placeholder.report.findings.some((f) => f.code === "config-placeholder"),
  );
});

test("audit detects workflow hardening, PR template, and drift regressions", () => {
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);

  // Strip workflow hardening from ci.yml.
  const ci = readText(dir, ".github/workflows/ci.yml")
    .replace(/^permissions:\n[\s\S]*?\n\n/m, "")
    .replace(/^concurrency:\n[\s\S]*?\n\n/m, "")
    .replace(/^    timeout-minutes: \d+\n/m, "")
    .replace(/^\s*persist-credentials: false\n/m, "");
  writeText(dir, ".github/workflows/ci.yml", ci);

  // Remove a required PR section.
  const pr = readText(dir, ".github/PULL_REQUEST_TEMPLATE.md").replace(
    /^## Scope amendments$/m,
    "## Amendments",
  );
  writeText(dir, ".github/PULL_REQUEST_TEMPLATE.md", pr);

  const { result, report } = auditJson(dir);
  assert.equal(result.status, 1);
  const codes = new Set(report.findings.map((f) => f.code));
  for (const code of [
    "workflow-missing-permissions",
    "workflow-missing-concurrency",
    "workflow-missing-timeout",
    "workflow-checkout-persist-credentials",
    "pr-template-missing-section",
    "divergent-managed-file",
  ]) {
    assert.ok(codes.has(code), `expected audit code ${code}, got ${[...codes].join(", ")}`);
  }
});

test("audit detects SECURITY, Dependabot, agent-local, and settings checklist gaps", async () => {
  const { rmSync } = await import("node:fs");
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);
  rmSync(`${dir}/SECURITY.md`, { force: true });
  rmSync(`${dir}/.github/dependabot.yml`, { force: true });
  rmSync(`${dir}/docs/operations/repository-security.md`, { force: true });
  rmSync(`${dir}/docs/agent-local.example.md`, { force: true });
  writeText(dir, ".gitignore", "node_modules/\n");
  const { report } = auditJson(dir);
  const codes = new Set(report.findings.map((f) => f.code));
  for (const code of [
    "missing-managed-file",
    "missing-managed-line",
    "missing-agent-local-example",
  ]) {
    assert.ok(codes.has(code));
  }
  const paths = report.findings.map((f) => f.path);
  assert.ok(paths.includes("SECURITY.md"));
  assert.ok(paths.includes(".github/dependabot.yml"));
  assert.ok(paths.includes("docs/operations/repository-security.md"));
});

test("generated check-workflow fails on parity drift (prove the gate can fail)", () => {
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);
  const parser = fakeYamlParserEnv();
  writeText(
    dir,
    ".github/workflows/ci.yml",
    readText(dir, ".github/workflows/ci.yml").replace('run: "pnpm test"', 'run: "echo skipped"'),
  );
  const bad = runBash(dir, "scripts/check-workflow.sh", [], { env: parser.env });
  assert.notEqual(bad.status, 0);
  assert.match(
    bad.stdout + bad.stderr,
    /gate parity: 'pnpm test' is in scripts\/verify\.sh but not in CI/,
  );
});

test("doctor passes on an initialized repo and fails on drift or placeholders", () => {
  const parser = fakeYamlParserEnv();
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);
  const ok = runCli(dir, ["doctor"], { env: parser.env });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /✓ \[pass\] managed files in sync/);
  assert.match(ok.stdout, /✓ \[pass\] pr-scope selftest/);
  assert.match(ok.stdout, /✓ \[pass\] verify\/CI parity/);

  writeText(dir, "SECURITY.md", `${readText(dir, "SECURITY.md")}\ndrift\n`);
  writeText(dir, ".github/dependabot.yml", "version: 2 # BROKEN_YAML\n");
  const drift = runCli(dir, ["doctor"], { env: parser.env });
  assert.equal(drift.status, 1);
  assert.match(drift.stdout, /✗ \[fail\] managed files in sync/);
  assert.match(drift.stdout, /✗ \[fail\] yaml parse/);

  // Placeholder failure on a fresh init without owner/repo flags.
  const empty = makeTempRepo("pnpm-repo");
  const init = runCli(empty, [
    "init",
    "--preset",
    "pnpm",
    "--non-interactive",
    "--name",
    "No Remote",
  ]);
  assert.equal(init.status, 0, init.stderr);
  const placeholder = runCli(empty, ["doctor"], { env: parser.env });
  assert.equal(placeholder.status, 1);
  assert.match(placeholder.stdout, /✗ \[fail\] project placeholders/);
});

test("doctor reports missing config as a failure", () => {
  const dir = makeTempRepo("generic-repo");
  const result = runCli(dir, ["doctor"]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /✗ \[fail\] config present/);
});
