import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { findUnresolvedPlaceholders } from "../src/render.mjs";
import { sha256 } from "../src/util.mjs";
import {
  KIT_ROOT,
  fakeYamlParserEnv,
  initCleanPnpm,
  listTree,
  makeEmptyTempRepo,
  makeTempRepo,
  readText,
  runBash,
  runCli,
  writeText,
} from "./helpers.mjs";

const GOLDEN_DIR = path.join(KIT_ROOT, "tests/golden");

test("CLI help, version, and unknown command exit codes", () => {
  const help = runCli(null, ["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);
  assert.match(help.stdout, /audit/);
  const version = runCli(null, ["--version"]);
  assert.equal(version.status, 0);
  assert.match(version.stdout.trim(), /^\d+\.\d+\.\d+$/);
  const auditHelp = runCli(null, ["audit", "--help"]);
  assert.equal(auditHelp.status, 0);
  assert.match(auditHelp.stdout, /Usage: workflow-kit audit/);
  const unknown = runCli(null, ["nope"]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /unknown command/);
  const ap = runCli(null, ["add-preset", "rust"]);
  assert.equal(ap.status, 0);
  assert.match(ap.stdout, /docs\/adapters\.md/);
});

test("init rejects missing or unknown presets", () => {
  const dir = makeTempRepo("generic-repo");
  const missing = runCli(dir, ["init", "--non-interactive"]);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /requires --preset/);
  const unknown = runCli(dir, [
    "init",
    "--preset",
    "rust",
    "--dry-run",
    "--non-interactive",
  ]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown preset 'rust'/);
  assert.match(unknown.stderr, /generic, pnpm/);
  assert.match(unknown.stderr, /next-dashboard/);
});

test("init --preset generic --dry-run is deterministic and writes nothing", () => {
  const dirA = makeTempRepo("generic-repo");
  const dirB = makeTempRepo("generic-repo");
  const args = [
    "init",
    "--preset",
    "generic",
    "--dry-run",
    "--non-interactive",
    "--owner",
    "acme",
    "--repo",
    "demo",
    "--name",
    "Demo",
  ];
  const beforeA = listTree(dirA);
  const resultA = runCli(dirA, args);
  const resultB = runCli(dirB, args);
  assert.equal(resultA.status, 0, resultA.stderr);
  assert.equal(resultB.status, 0, resultB.stderr);
  assert.equal(resultA.stdout, resultB.stdout);
  assert.deepEqual(listTree(dirA), beforeA, "dry-run must not create files");
  assert.match(resultA.stdout, /\[dry-run\] create SECURITY\.md/);
  assert.match(resultA.stdout, /\[dry-run\] create \.workflow-kit\.json/);
  assert.match(resultA.stdout, /\[dry-run\] create \.github\/dependabot\.yml/);
  assert.doesNotMatch(resultA.stdout, /pnpm typecheck/);
});

test("init --preset pnpm --dry-run is deterministic and writes nothing", () => {
  const dirA = makeTempRepo("pnpm-repo");
  const dirB = makeTempRepo("pnpm-repo");
  const args = [
    "init",
    "--preset",
    "pnpm",
    "--dry-run",
    "--non-interactive",
    "--owner",
    "acme",
    "--repo",
    "demo",
    "--name",
    "Demo App",
  ];
  const before = listTree(dirA);
  const resultA = runCli(dirA, args);
  const resultB = runCli(dirB, args);
  assert.equal(resultA.status, 0, resultA.stderr);
  assert.equal(resultB.status, 0, resultB.stderr);
  assert.equal(resultA.stdout, resultB.stdout);
  assert.deepEqual(listTree(dirA), before);
  assert.match(resultA.stdout, /pnpm typecheck/);
  assert.match(resultA.stdout, /pnpm typecheck/);
  assert.match(resultA.stdout, /package-ecosystem: "npm"/);
  assert.match(resultA.stdout, /package-ecosystem: "github-actions"/);
});

test("init --preset pnpm creates the golden tree and usable files", () => {
  const dir = makeTempRepo("pnpm-repo");
  const result = initCleanPnpm(dir);
  assert.equal(result.status, 0, result.stderr + result.stdout);

  const fixtureFiles = new Set(["package.json", "pnpm-lock.yaml", "tsconfig.json", "README.md"]);
  const generated = listTree(dir).filter((rel) => !fixtureFiles.has(rel));
  const manifest = JSON.parse(readText(KIT_ROOT, "tests/golden/pnpm-init.manifest.json"));
  assert.deepEqual(generated.sort(), Object.keys(manifest.files).sort());

  for (const [rel, expectedHash] of Object.entries(manifest.files)) {
    assert.equal(
      sha256(readText(dir, rel)).slice(0, 12),
      expectedHash,
      `golden hash mismatch for ${rel}`,
    );
  }

  // YAML values starting with '!' are tags unless quoted; keep path_filters
  // valid for strict YAML 1.2 parsers (e.g. PyYAML in CI).
  const coderabbit = readText(dir, ".coderabbit.yaml");
  for (const line of coderabbit.split("\n")) {
    if (/^\s+- !/.test(line)) {
      assert.fail(`unquoted path_filter value in .coderabbit.yaml: ${line.trim()}`);
    }
  }
  assert.match(coderabbit, /- "!\*\*\/node_modules\/\*\*"/);
  assert.match(coderabbit, /- "!pnpm-lock\.yaml"/);

  // Golden full files for the most important outputs.
  assert.equal(
    readText(dir, ".github/workflows/ci.yml"),
    readText(KIT_ROOT, "tests/golden/pnpm-init/ci.yml"),
  );
  assert.equal(
    readText(dir, "scripts/verify.sh"),
    readText(KIT_ROOT, "tests/golden/pnpm-init/verify.sh"),
  );
  assert.equal(
    readText(dir, ".github/dependabot.yml"),
    readText(KIT_ROOT, "tests/golden/pnpm-init/dependabot.yml"),
  );

  const config = JSON.parse(readText(dir, ".workflow-kit.json"));
  assert.equal(config.preset, "pnpm");
  assert.equal(config.project.owner, "acme");
  assert.equal(config.project.repo, "demo");
  assert.equal(config.project.name, "Demo App");
  assert.ok(config.managedFiles[".github/workflows/ci.yml"]);
  assert.ok(config.managedBlocks["AGENTS.md"]);
  assert.deepEqual(config.managedLines[".gitignore"], [".agent-local.md"]);
  assert.ok(config.projectOwnedFiles.includes("README.md"));
  assert.ok(config.projectOwnedFiles.includes("package.json"));

  // Placeholders rendered.
  assert.match(
    readText(dir, "SECURITY.md"),
    /https:\/\/github\.com\/acme\/demo\/security\/advisories\/new/,
  );
  assert.match(readText(dir, "CODEOWNERS"), /@acme/);
  for (const rel of listTree(dir)) {
    if (fixtureFiles.has(rel)) continue;
    assert.deepEqual(
      findUnresolvedPlaceholders(readText(dir, rel)),
      [],
      `unresolved placeholder in ${rel}`,
    );
  }

  // Executable scripts.
  for (const rel of [
    "scripts/verify.sh",
    "scripts/check-workflow.sh",
    "scripts/pr-scope-selftest.mjs",
    "scripts/secret-scan.mjs",
  ]) {
    if (process.platform !== "win32") {
      const mode = statSync(path.join(dir, rel)).mode & 0o777;
      assert.ok((mode & 0o111) !== 0, `${rel} should be executable`);
    }
  }

  // `.agent-local.md` is ignored by Git; git status only shows intended files.
  const gitInit = spawnSync("git", ["init", "-q"], { cwd: dir, encoding: "utf8" });
  if (gitInit.status === 0) {
    writeText(dir, ".agent-local.md", "# local policy\n");
    const status = spawnSync("git", ["status", "--short", "--untracked-files=all"], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(status.status, 0);
    assert.doesNotMatch(status.stdout, /\.agent-local\.md/);
    const listed = status.stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => line.slice(3))
      .sort();
    const expected = [...fixtureFiles, ...Object.keys(manifest.files)].sort();
    assert.deepEqual(listed, expected);
  }

  // Second sync is a clean no-op; re-running init refuses without --force.
  const syncCheck = runCli(dir, ["sync", "--check"]);
  assert.equal(syncCheck.status, 0, syncCheck.stdout + syncCheck.stderr);
  assert.match(syncCheck.stdout, /summary: 0 changed/);
  const syncAgain = runCli(dir, ["sync"]);
  assert.equal(syncAgain.status, 0, syncAgain.stdout + syncAgain.stderr);
  const reinit = runCli(dir, ["init", "--preset", "pnpm", "--non-interactive"]);
  assert.equal(reinit.status, 2);
  assert.match(reinit.stderr, /already initialized/);
});

test("init never overwrites existing files by default and --force overwrites", () => {
  const dir = makeTempRepo("pnpm-repo");
  writeText(dir, "SECURITY.md", "CUSTOM SECURITY POLICY\n");
  writeText(dir, "AGENTS.md", "# Project Agents\n\nKeep my notes.\n");
  writeText(dir, "LICENSE", "custom license text\n");

  const result = initCleanPnpm(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readText(dir, "SECURITY.md"), "CUSTOM SECURITY POLICY\n");
  assert.match(result.stdout, /skip SECURITY\.md/);
  assert.match(readText(dir, "AGENTS.md"), /Keep my notes\./);
  assert.match(readText(dir, "AGENTS.md"), /<!-- workflow-kit:start -->/);
  assert.match(readText(dir, "AGENTS.md"), /Repository workflow — Demo App/);
  assert.equal(readText(dir, "LICENSE"), "custom license text\n");

  const config = JSON.parse(readText(dir, ".workflow-kit.json"));
  assert.equal(config.managedFiles["SECURITY.md"], undefined);
  assert.ok(config.projectOwnedFiles.includes("SECURITY.md"));
  assert.ok(config.projectOwnedFiles.includes("LICENSE"));
  assert.ok(config.managedBlocks["AGENTS.md"]);

  // Skipped/project-owned files do not count as drift after init.
  const check = runCli(dir, ["sync", "--check"]);
  assert.equal(check.status, 0, check.stdout + check.stderr);

  // --force on init overwrites managed targets but keeps project-owned content
  // outside the AGENTS markers.
  const forced = initCleanPnpm(dir, ["--force"]);
  assert.equal(forced.status, 0, forced.stderr);
  assert.match(readText(dir, "SECURITY.md"), /# Security Policy/);
  assert.match(readText(dir, "AGENTS.md"), /Repository workflow — Demo App/);
  assert.match(readText(dir, "AGENTS.md"), /Keep my notes\./);
  assert.match(readText(dir, "AGENTS.md"), /<!-- workflow-kit:start -->/);
  assert.match(readText(dir, "AGENTS.md"), /<!-- workflow-kit:end -->/);
});

test("sync manages markers/content, detects drift, and preserves project-owned content", () => {
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);

  // Add project-owned content around the AGENTS managed block.
  const agentsBefore = readText(dir, "AGENTS.md");
  writeText(
    dir,
    "AGENTS.md",
    `# Local project notes\n\nKeep this paragraph.\n\n${agentsBefore}\n\nTrailing project note.\n`,
  );
  // Corrupt managed block content.
  const agents = readText(dir, "AGENTS.md");
  writeText(
    dir,
    "AGENTS.md",
    agents.replace("- `pnpm lint` — Lint\n", ""),
  );
  // Modify a managed file outside the kit.
  writeText(dir, ".github/workflows/ci.yml", `${readText(dir, ".github/workflows/ci.yml")}# local edit\n`);

  const check = runCli(dir, ["sync", "--check"]);
  assert.equal(check.status, 1);
  assert.match(check.stderr, /drift detected/);
  assert.match(check.stdout, /AGENTS\.md/);
  assert.match(check.stdout, /\.github\/workflows\/ci\.yml/);

  // --check and --dry-run write nothing.
  const ciBefore = readText(dir, ".github/workflows/ci.yml");
  const agentsBroken = readText(dir, "AGENTS.md");
  const dry = runCli(dir, ["sync", "--dry-run"]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(readText(dir, ".github/workflows/ci.yml"), ciBefore);
  assert.equal(readText(dir, "AGENTS.md"), agentsBroken);

  // Normal sync updates the recorded managed block, preserves notes, and
  // refuses the externally modified managed file.
  const sync = runCli(dir, ["sync"]);
  assert.equal(sync.status, 1);
  assert.match(sync.stdout, /conflict \.github\/workflows\/ci\.yml/);
  assert.equal(readText(dir, ".github/workflows/ci.yml"), ciBefore);
  const agentsFixed = readText(dir, "AGENTS.md");
  assert.match(agentsFixed, /Keep this paragraph\./);
  assert.match(agentsFixed, /Trailing project note\./);
  assert.match(agentsFixed, /- `pnpm lint` — Lint/);

  // --force resolves the conflict.
  const forced = runCli(dir, ["sync", "--force"]);
  assert.equal(forced.status, 0, forced.stdout + forced.stderr);
  assert.equal(
    readText(dir, ".github/workflows/ci.yml"),
    readText(KIT_ROOT, "tests/golden/pnpm-init/ci.yml"),
  );
  assert.equal(readText(dir, "AGENTS.md"), agentsFixed);
  const clean = runCli(dir, ["sync", "--check"]);
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
});

test("sync propagates config changes to managed files and supports ciEnvVars", () => {
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);
  const config = JSON.parse(readText(dir, ".workflow-kit.json"));
  config.project.name = "Renamed App";
  config.ciEnvVars = { FIXTURE_TOKEN: "ci-fixture-token", FIXTURE_URL: "http://127.0.0.1:4000" };
  writeText(dir, ".workflow-kit.json", `${JSON.stringify(config, null, 2)}\n`);

  const check = runCli(dir, ["sync", "--check"]);
  assert.equal(check.status, 1);
  const sync = runCli(dir, ["sync"]);
  assert.equal(sync.status, 0, sync.stdout + sync.stderr);
  assert.match(readText(dir, "SECURITY.md"), /Renamed App/);
  assert.match(readText(dir, "docs/definition-of-done.md"), /Renamed App/);
  assert.match(readText(dir, "scripts/verify.sh"), /FIXTURE_TOKEN:=ci-fixture-token/);
  assert.match(readText(dir, ".github/workflows/ci.yml"), /FIXTURE_URL: "http:\/\/127\.0\.0\.1:4000"/);
  const checkAfter = runCli(dir, ["sync", "--check"]);
  assert.equal(checkAfter.status, 0, checkAfter.stdout + checkAfter.stderr);
  const cw = runBash(dir, "scripts/check-workflow.sh", [], {
    env: fakeYamlParserEnv().env,
  });
  assert.equal(cw.status, 0, cw.stdout + cw.stderr);
});

test("sync --check detects removed .gitignore managed line and restores it", () => {
  const dir = makeTempRepo("pnpm-repo");
  assert.equal(initCleanPnpm(dir).status, 0);
  writeText(dir, ".gitignore", "node_modules/\n");
  const check = runCli(dir, ["sync", "--check"]);
  assert.equal(check.status, 1);
  const sync = runCli(dir, ["sync"]);
  assert.equal(sync.status, 0);
  assert.match(readText(dir, ".gitignore"), /\.agent-local\.md/);
  assert.match(readText(dir, ".gitignore"), /node_modules\//);
});
