import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { KIT_ROOT, makeTempRepo, readText, runCli } from "./helpers.mjs";

test("audit on the pre-hardening fixture proposes the security hardening set", () => {
  const dir = makeTempRepo("pre-hardening-repo");
  const result = runCli(dir, ["audit", "--json"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.preset, "pnpm");
  assert.equal(report.configFound, false);
  const codes = new Set(report.findings.map((f) => f.code));
  for (const code of [
    "missing-file",
    "missing-managed-block",
    "workflow-missing-permissions",
    "workflow-missing-concurrency",
    "workflow-missing-timeout",
    "workflow-checkout-persist-credentials",
    "pr-template-missing-section",
    "agent-local-not-ignored",
  ]) {
    assert.ok(codes.has(code), `expected ${code}, got ${[...codes].join(", ")}`);
  }
  const paths = new Set(report.findings.map((f) => f.path));
  assert.ok(paths.has("SECURITY.md"));
  assert.ok(paths.has(".github/dependabot.yml"));
  assert.ok(paths.has("docs/operations/repository-security.md"));

  const human = runCli(dir, ["audit"]);
  assert.match(human.stdout, /SECURITY\.md/);
  assert.match(human.stdout, /dependabot\.yml/);
  assert.match(human.stdout, /repository-security\.md/);
  assert.match(human.stdout, /workflow/);
});

test("benchmark record documents the snapshot comparison and results", () => {
  const docPath = path.join(KIT_ROOT, "tests/benchmark/asistente-snapshot.md");
  assert.ok(existsSync(docPath), "tests/benchmark/asistente-snapshot.md should exist");
  const doc = readText(KIT_ROOT, "tests/benchmark/asistente-snapshot.md");
  for (const needle of [
    "snapshot/pre-kit-hardening",
    "SECURITY.md",
    "dependabot",
    "permissions",
    "concurrency",
    "timeout",
    "persist-credentials",
    "repository-security",
    "ruleset",
  ]) {
    assert.match(doc, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  }
});
