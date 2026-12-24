import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KIT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const BIN = path.join(KIT_ROOT, "bin/workflow-kit.mjs");

export function makeTempRepo(fixtureName) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "workflow-kit-test-"));
  cpSync(path.join(KIT_ROOT, "tests/fixtures", fixtureName), dir, {
    recursive: true,
  });
  return dir;
}

export function makeEmptyTempRepo() {
  return mkdtempSync(path.join(os.tmpdir(), "workflow-kit-test-"));
}

export function runCli(dir, args, options = {}) {
  const finalArgs = dir ? [...args, "--cwd", dir] : args;
  const result = spawnSync(process.execPath, [BIN, ...finalArgs], {
    cwd: dir ?? KIT_ROOT,
    encoding: "utf8",
    env: { ...process.env, ...(options.env ?? {}) },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    signal: result.signal,
  };
}

export function readText(dir, rel) {
  return readFileSync(path.join(dir, rel), "utf8");
}

export function writeText(dir, rel, content) {
  const full = path.join(dir, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
}

export function listTree(dir, { exclude = [] } = {}) {
  const excluded = new Set(exclude);
  const results = [];
  function walk(current, prefix) {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (excluded.has(rel) || excluded.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) results.push(rel);
    }
  }
  walk(dir, "");
  return results;
}

export function hasYamlParser() {
  const python = spawnSync("python3", ["-c", "import yaml"], { encoding: "utf8" });
  if (!python.error && python.status === 0) return true;
  const ruby = spawnSync("ruby", ["-ryaml", "-e", "exit 0"], { encoding: "utf8" });
  return !ruby.error && ruby.status === 0;
}

/**
 * Tests use a tiny fake `python3` with a `yaml` module on PATH so they do not
 * depend on (or wait for) a real PyYAML/psych install. It reports a syntax
 * error when a YAML file contains the marker `BROKEN_YAML`.
 */
export function fakeYamlParserEnv() {
  const binDir = mkdtempSync(path.join(os.tmpdir(), "workflow-kit-bin-"));
  const script = `#!/bin/sh
if [ "$1" = "-c" ]; then
  shift
  code="$1"
  shift
  case "$code" in
    *yaml*) ;;
    *) exit 0 ;;
  esac
fi
if [ "$#" -eq 0 ]; then
  set -- .github/ISSUE_TEMPLATE/*.yml .github/workflows/*.yml .github/dependabot.yml .coderabbit.yaml
fi
for f in "$@"; do
  if [ -f "$f" ] && grep -q "BROKEN_YAML" "$f" 2>/dev/null; then
    echo "yaml.scanner.ScannerError: BROKEN_YAML" >&2
    exit 1
  fi
done
exit 0
`;
  const file = path.join(binDir, "python3");
  writeFileSync(file, script);
  chmodSync(file, 0o755);
  return { binDir, env: { PATH: `${binDir}:${process.env.PATH}` } };
}

export function runBash(dir, script, args = [], options = {}) {
  const result = spawnSync("bash", [script, ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...(options.env ?? {}) },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

export function initCleanPnpm(dir, extraArgs = []) {
  return runCli(dir, [
    "init",
    "--preset",
    "pnpm",
    "--non-interactive",
    "--owner",
    "acme",
    "--repo",
    "demo",
    "--name",
    "Demo App",
    ...extraArgs,
  ]);
}
