# repo-workflow-kit

Reusable workflow, repository-hardening, and agent-process kit for
solo-maintainer repositories, extracted from practices used on
`jtanori/asistente` and other solo-maintainer projects.

Status: **v0** — core (`generic`) + `pnpm` adapter implemented; the CLI is a
zero-dependency Node >= 20 ESM package with a `workflow-kit` bin entry.

License: **MIT** (see [LICENSE](LICENSE), copyright 2026 jtanori).

## What it gives you

- Stack-agnostic process templates: `AGENTS.md` managed block,
  `docs/definition-of-done.md`, `docs/workflow-plan.md`,
  `docs/operations/repository-security.md`, `.agent-local.example.md`.
- Security and repository hardening: `SECURITY.md`, `.github/dependabot.yml`
  (ecosystems per preset), least-privilege workflow permissions, concurrency,
  timeouts, and `persist-credentials: false`.
- Review scope discipline: 7-section `.github/PULL_REQUEST_TEMPLATE.md`,
  `.github/workflows/pr-scope.yml`, `scripts/pr-scope-selftest.mjs`,
  `.coderabbit.yaml` base with scope/anti-creep path instructions.
- Single acceptance gate: `scripts/verify.sh`, `scripts/check-workflow.sh`
  (parity + workflow checks), `scripts/secret-scan.mjs`, and `.gitignore`
  handling for `.agent-local.md`.
- Generic issue forms (bug/feature/config), `CODEOWNERS` with critical paths,
  and optional templates (`CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `LICENSE` placeholder, `CHANGELOG.md`, ADR template, release process).
- Agent skill: [`skills/repo-workflow-kit/SKILL.md`](skills/repo-workflow-kit/SKILL.md).

## Quick start

GitHub-first distribution (no npm publish yet). `package.json` keeps
`"private": true` to prevent accidental npm publishing; npm's `private` flag
does not block `npx github:...` (git/pack installs), which remains the
supported distribution path until a publish decision is made.

```bash
# read-only gap report (detects preset when .workflow-kit.json is absent)
npx github:jtanori/repo-workflow-kit audit

# preview files without writing
npx github:jtanori/repo-workflow-kit init --preset generic --dry-run
npx github:jtanori/repo-workflow-kit init --preset pnpm --dry-run \
  --owner <handle> --repo <name> --name "<display name>"

# apply (never overwrites existing files unless --force)
npx github:jtanori/repo-workflow-kit init --preset pnpm \
  --owner <handle> --repo <name> --name "<display name>"

# later: update managed templates
npx github:jtanori/repo-workflow-kit sync --dry-run
npx github:jtanori/repo-workflow-kit sync --check   # exits non-zero on drift
npx github:jtanori/repo-workflow-kit sync

# lightweight local checks
npx github:jtanori/repo-workflow-kit doctor
```

From a local checkout of this repository, use
`node bin/workflow-kit.mjs <command> ...` instead of `npx github:...`.
All commands accept `--cwd <dir>` to target another repository.

## CLI commands

| Command | Purpose | Notes |
|---|---|---|
| `audit [--json] [--gh]` | Read-only report of missing/divergent files, PR template sections, `SECURITY.md`, Dependabot config/ecosystems, workflow hardening, CodeRabbit config, `.agent-local.md` ignore/example, and verify↔CI parity. | Exit `1` when errors are found. `--gh` adds read-only `gh api` repository-settings checks; never mutates settings. |
| `init --preset generic\|pnpm [--dry-run] [--force]` | Render templates with placeholders, create `.workflow-kit.json`, append the managed `AGENTS.md` block, ensure `.gitignore` lines. | Existing files are skipped unless `--force`; existing `AGENTS.md` notes are preserved outside markers. Project fields come from flags, git origin detection, or prompts (TTY); `--non-interactive` disables prompts. |
| `sync [--dry-run] [--check] [--force]` | Re-render managed files/blocks from `.workflow-kit.json`; update tracked content, preserve project-owned content. | `--check` writes nothing and exits `1` on drift/conflict (for CI). Modified managed files conflict unless `--force`; content inside AGENTS markers is always restored. |
| `doctor` | Lightweight checks: config, placeholders, managed drift, `bash -n`, YAML parsing via available parser, generated `pr-scope` selftest, verify↔CI parity. | Never runs heavy test suites/builds. Reports `SKIPPED` when a parser/check cannot run. |
| `add-preset <name>` | v0 help stub for adding future adapters. | Presets beyond `generic` and `pnpm` are documented in [`docs/adapters.md`](docs/adapters.md) but not implemented yet. |

Other flags: `--owner`, `--repo`, `--name`, `--default-branch`,
`--ci-env KEY=VALUE` (repeatable), `--verify-command NAME=COMMAND`
(repeatable), `--help`, `--version`.

### Exit codes

- `0` — success / clean audit / clean sync check.
- `1` — audit found errors, `sync --check` found drift, sync left conflicts, or
  doctor found failures.
- `2` — usage/config/template errors.

## `.workflow-kit.json`

```json
{
  "kitVersion": "0.1.0",
  "preset": "pnpm",
  "project": {
    "name": "Example App",
    "owner": "acme",
    "repo": "example-app",
    "defaultBranch": "main",
    "areas": ["application", "ci / workflows", "docs"]
  },
  "stack": {
    "packageManager": "pnpm",
    "languages": ["javascript", "typescript"],
    "nodeVersion": "20"
  },
  "commands": {
    "install": "pnpm install --frozen-lockfile",
    "verify": "pnpm verify"
  },
  "verifyCommands": [
    { "name": "Typecheck", "run": "pnpm typecheck" },
    { "name": "Lint", "run": "pnpm lint" },
    { "name": "Tests", "run": "pnpm test" },
    { "name": "Build", "run": "pnpm build" }
  ],
  "ciEnvVars": {},
  "codeqlLanguages": ["javascript-typescript"],
  "hooks": { "ciServices": [], "database": null },
  "managedFiles": { "SECURITY.md": "<sha256>" },
  "managedBlocks": { "AGENTS.md": "<sha256>" },
  "managedLines": { ".gitignore": [".agent-local.md"] },
  "projectOwnedFiles": ["README.md", "package.json"]
}
```

- `verifyCommands` drives `scripts/verify.sh`, `.github/workflows/ci.yml`, and
  `scripts/check-workflow.sh` parity checks. Use `workflow-kit sync` after
  editing the config.
- `ciEnvVars` are throwaway defaults exported by `scripts/verify.sh` and
  supplied in CI; never store real secrets there.
- `managedFiles` stores checksums of kit-written files; a file modified outside
  the kit conflicts on `sync` unless `--force`.
- `managedBlocks` tracks `AGENTS.md` content between
  `<!-- workflow-kit:start -->` and `<!-- workflow-kit:end -->`; project notes
  outside markers are preserved.
- `projectOwnedFiles` records pre-existing files that were not overwritten
  during `init`; `sync` and `audit` leave them alone.

## Presets and next adapters

Implemented presets:

- **`generic`** — stack-agnostic core; default Dependabot ecosystem is
  `github-actions`; verify commands are empty until configured.
- **`pnpm`** — pnpm/Node adapter: corepack install, script-based
  typecheck/lint/test/build verify commands, `npm` + `github-actions`
  Dependabot updates (grouped minor/patch), JS/TS CodeQL defaults, and pnpm
  lockfile filtering/instructions for CodeRabbit. No Postgres/Next assumptions;
  hooks for services/DB are reserved for future adapters.

Documented but not implemented in v0: `next-dashboard`, `postgres-api`,
`rust`, `go`, `python`, `docker/deploy`. See
[`docs/adapters.md`](docs/adapters.md) for the adapter contract and
[`docs/templates.md`](docs/templates.md) for template variables, markers, and
optional files.

## Security model

- Templates and CLI never include real secrets; test/CI placeholders are
  clearly throwaway values.
- `audit --gh` only performs read-only GitHub API reads and never changes
  repository settings, branch protection, or rulesets.
- The generated settings checklist
  (`docs/operations/repository-security.md`) targets a solo-maintainer-safe
  ruleset: no required second approval, no code-owner approval requirement,
  no admin bypass catch-22, required checks, and conversation resolution.
- No product-specific code, names, or IDs from reference repositories are
  included in reusable templates. The only reference-repo mentions are in
  planning/benchmark documents explicitly labeled as examples.

## Benchmark

The kit's audit was run against a temporary copy of the `asistente` branch
`snapshot/pre-kit-hardening` (pre-hardening snapshot). Results and comparison
with the hardening baseline are recorded in
[`tests/benchmark/asistente-snapshot.md`](tests/benchmark/asistente-snapshot.md).

## Development

Zero runtime dependencies; Node >= 20 built-ins only.

```bash
node --test tests/*.test.mjs      # unit + fixture/golden tests (node:test)
npm run verify                    # scripts/verify.sh: tests + secret scan + workflow checks
bash scripts/check-workflow.sh    # shell/JS syntax, YAML, parity, selftest
node scripts/pr-scope-selftest.mjs
node scripts/secret-scan.mjs
node bin/workflow-kit.mjs --help
```

Golden files live in `tests/golden/` and fixtures in `tests/fixtures/`.
`BRIEF.md` and `DECISIONS.md` record the v0 scope and decisions.

## Repository layout

```text
bin/workflow-kit.mjs        CLI entry (ESM, zero deps)
src/                        CLI, config, render, plan, sync/init, audit, doctor, presets
templates/core/             Stack-agnostic templates (+ optional/)
templates/adapters/pnpm/    pnpm adapter preset, CI override, CodeRabbit partial
skills/repo-workflow-kit/   Agent-facing skill
docs/                       Adapter/template docs and dogfooded process docs
tests/                      node:test suites, fixtures, golden files, benchmark record
```

## License

MIT © 2026 jtanori. See [LICENSE](LICENSE). The optional template
`templates/core/optional/LICENSE` intentionally flags the license choice for
target repositories instead of silently picking one.
