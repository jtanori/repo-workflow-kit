# Implementation brief — repo-workflow-kit v0

This file is the handoff brief for an implementation agent working **only in
this repository** (`/Users/dev/Projects/repo-workflow-kit`). Do not modify
`/Users/dev/Projects/asistente`; that repository is the reference source and
continues its own product development.

## Goal

Create a small, reusable, public toolkit that lets a solo maintainer apply the
process, CI, review, and repository-hardening practices from
`jtanori/asistente` to any repository, regardless of language/stack.

Primary delivery: **canonical repo + Node CLI (`npx`) + agent skill**.
An optional GitHub template repository may be generated later from the same
templates; do not maintain a second copy.

## Non-negotiable decisions

1. Public GitHub repository `jtanori/repo-workflow-kit`; GitHub-first
   distribution (`npx github:jtanori/repo-workflow-kit ...`). npm publish is a
   later decision.
2. English everywhere.
3. v0 scope: **core (`generic`) + `pnpm` adapter**. Document but do not build
   yet: `next-dashboard`, `postgres-api`, `rust`, `go`, `python`,
   `docker/deploy`.
4. CLI uses Node >=20 built-ins only (minimal/no external dependencies),
   ESM, `bin` entry for `npx`. Tests use `node:test` and golden fixtures.
5. No secrets, no product/domain code, no repo-specific IDs from `asistente`.
   Parameterize owner/repo, paths, package manager, verify commands, CI env,
   path instructions, and branch/security settings.
6. License is TBD pending maintainer confirmation (MIT suggested). You may
   leave a placeholder `LICENSE` note in README/DECISIONS; do not assume a
   license silently.

## Reference inventory (from `jtanori/asistente`)

Read-only references:

- `AGENTS.md` (scope lock, triage, 2-round review cap, CodeRabbit flow,
  adversarial review before PR/each push, local verification policy).
- `docs/definition-of-done.md`, `docs/workflow-plan.md`.
- `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/*`,
  `.github/workflows/pr-scope.yml`, `scripts/pr-scope-selftest.mjs`.
- `.github/workflows/ci.yml`, `scripts/verify.sh`, `scripts/check-workflow.sh`,
  `scripts/ci-local.sh`, `scripts/secret-scan.mjs`, `audit-gate.mjs` pattern.
- `.coderabbit.yaml` (scope/anti-creep instructions, path filters),
  `docs/agent-local.example.md`, `.gitignore` `.agent-local.md` rule.
- Hardening reference (PR #87 in `asistente`, added after snapshot):
  `SECURITY.md`, `.github/dependabot.yml` (npm + github-actions + docker
  grouping), workflow `permissions: contents: read`, `concurrency`,
  `timeout-minutes`, `persist-credentials: false`, and
  `docs/operations/repository-security.md` (ruleset + repo settings checklist).

Benchmark: `asistente` has a branch `snapshot/pre-kit-hardening` created
before the hardening PR. When v0 is ready, run the kit's audit against that
snapshot (in a temporary worktree/copy) and verify it detects/proposes the same
security hardening (SECURITY.md, Dependabot, workflow hardening, settings
audit). Record the comparison; do not modify the snapshot branch.

## Separation of responsibilities

### A. Static templates (`templates/core/` + `templates/adapters/<preset>/`)

Core (stack-agnostic, versioned templates):
- Process docs: AGENTS.md managed block/snippet, `docs/definition-of-done.md`,
  `docs/workflow-plan.md` (parameterized commands/paths).
- PR template + generic issue forms (bug/feature/config) with placeholders.
- `SECURITY.md` template; optional `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `LICENSE` (ask/flag, not silently invented).
- `CODEOWNERS` template with `{{OWNER}}` and critical-path placeholders.
- `.github/workflows/pr-scope.yml` + `scripts/pr-scope-selftest.mjs` +
  `.github/PULL_REQUEST_TEMPLATE.md` (7 required sections incl. Scope
  amendments + Review rounds).
- `.github/dependabot.yml` template (ecosystems from adapter/preset).
- Workflow hardening template (permissions/concurrency/timeouts/checkout
  persist-credentials), CI workflow skeleton with verify commands/env from
  config, deploy job optional placeholder.
- `.coderabbit.yaml` base (tone, scope/anti-creep, generic path filters;
  path-specific instructions injected by adapter).
- `scripts/check-workflow.sh` generic checks driven by config + parity checks;
  `scripts/verify.sh` skeleton; `scripts/secret-scan.mjs` pattern if useful.
- `.agent-local.example.md` + `.gitignore` snippet for `.agent-local.md`.
- Docs: repository-security settings/ruleset checklist, release/changelog/ADR
  optional templates, local-vs-CI verification policy.
- No product code, no hardcoded pnpm/Next/Postgres/Railway.

Adapters:
- `pnpm` first: detect/record package manager, script names
  (typecheck/lint/test/build/verify), pnpm workspace filters if present,
  CI env variables, Dependabot `npm` + `github-actions`, workflow verify job
  skeleton, local targeted verification policy. Leave generic hooks for
  services/DB if not present.
- Document future adapter contracts (`rust`, `go`, `python`, `docker`,
  `next-dashboard`, `postgres-api`, `railway-deploy`), with the same config
  surface: verify commands, CI env/services, Dependabot ecosystems, CodeQL
  languages, CodeRabbit path instructions, optional manual steps.

### B. CLI (`bin/workflow-kit.mjs` / `src/`)

Commands (v0):
- `workflow-kit audit [--json]`: read-only report of missing/divergent files
  against configured preset; detect stack/package manager; check verify↔CI
  parity (via generated config), `.agent-local.md` ignore + example, PR
  template/pr-scope sections (7), SECURITY.md, Dependabot config/settings
  checklist, workflow hardening presence, CodeRabbit config; optional read-only
  `gh api` checks if available (never change settings here).
- `workflow-kit init --preset generic|pnpm [--dry-run] [--force]`: interactive
  or flag-driven setup; renders templates with `{{variables}}`; never
  overwrites existing files unless `--force`; prints diff; creates
  `.workflow-kit.json` (kitVersion, preset, verifyCommands, ciEnvVars,
  managedFiles/projectOwnedFiles, stack).
- `workflow-kit sync [--dry-run] [--check]`: updates managed files/blocks with
  markers `<!-- workflow-kit:start -->` / `<!-- workflow-kit:end -->` or
  checksums in `.workflow-kit.json`; preserves project-owned content; shows
  diff; `--check` exits non-zero if drift (for CI).
- `workflow-kit doctor`: runs lightweight local checks (shell/yaml parse,
  generated selftest, config parity); never heavy suites.
- `workflow-kit add-preset <name>`: optional v0+ stub/help or documented next.

CLI rules:
- Node built-ins only; no network except optional read-only `gh` audit
  explicitly invoked; no automatic writes to GitHub settings/branches.
- Idempotent, deterministic, safe by default; tests with fixtures + golden
  expected trees and CLI exit codes.
- `git status` in target repo after init should show only intended files;
  `.agent-local.md` stays ignored.

### C. Skill (`skills/repo-workflow-kit/SKILL.md`)

The skill is the agent-facing companion (not the source of truth for static
templates and not a CI gate):
- Detect stack/languages/package managers/build/test/lint commands, CI,
  Dockerfiles, deploy provider, repo visibility, existing docs/templates.
- Run the kit `audit`; produce a concise gap report and proposed adapter(s).
- Use `init`/`sync --dry-run` first; ask before applying; fill placeholders
  (`OWNER`, `REPO`, areas, dev/verify commands, env vars, CodeQL languages,
  path instructions).
- Setup guidance for stack-specific gates:
  - pnpm/Node: typecheck/lint/unit/build, Dependabot npm/actions, optional
    Next/Playwright/Postgres presets.
  - Rust: cargo fmt/clippy/test, cargo-audit/deny, Dependabot cargo, toolchain.
  - Go: gofmt/vet/test, govulncheck, Dependabot gomod.
  - Python: ruff/mypy/pytest, pip-audit/uv/poetry, Dependabot.
- GitHub settings/security audit checklist (read-only via `gh` when available):
  duplicate classic branch protection + rulesets, bypass actors, missing
  required checks, Dependabot alerts/security updates, secret scanning/push
  protection, private vulnerability reporting, CodeQL/code scanning, default
  workflow permissions, `sha_pinning_required`, stale unprotected branches.
  Never mutate settings/branches automatically.
- Record scope boundaries (one issue/PR, scope lock, follow-ups first), respect
  `.agent-local.md`, and never claim checks passed if skipped.
- The skill must work for non-Node repos; if Node is unavailable, it can guide
  manual template application while keeping same process contract.

## Suggested repo layout

```text
repo-workflow-kit/
  README.md
  BRIEF.md (this file)
  DECISIONS.md
  package.json (private initially? public package if published; bin workflow-kit)
  bin/workflow-kit.mjs
  src/ (cli, config, render, sync, audit)
  templates/core/...
  templates/adapters/pnpm/...
  skills/repo-workflow-kit/SKILL.md
  tests/ (node:test + fixtures)
```

No commit should contain `.env`, secrets, or absolute local paths in
reusable docs/templates (repo docs/tests may use relative paths only).

## v0 definition of done

- `npx github:jtanori/repo-workflow-kit audit --help` or local `node
  bin/workflow-kit.mjs` commands behave/exit correctly; `package.json` bin
  configured for GitHub-first `npx github:...`.
- `init --preset generic --dry-run` and `init --preset pnpm --dry-run` show
  deterministic diffs; actual init creates usable files in a temp fixture.
- `sync --check` detects drift; `sync` updates only managed content; tests
  cover no-overwrite, markers, placeholders, unknown preset, `--dry-run`,
  `--force`, idempotency.
- Core templates cover the 7-section PR scope contract, SECURITY.md,
  Dependabot template, workflow hardening, `.agent-local.example.md`, generic
  issue forms, CODEOWNERS, CodeRabbit base, DoD/workflow/AGENTS snippets.
- `pnpm` adapter renders a valid `verify.sh`/CI parity setup for a fixture
  pnpm repo (typecheck/lint/test/build commands parameterized; no
  Postgres/Next assumptions).
- Skill `SKILL.md` present and consistent with CLI commands/decisions.
- Benchmark audit against `asistente` `snapshot/pre-kit-hardening` run and
  recorded in `tests/benchmark/asistente-snapshot.md` or similar: proposes
  SECURITY.md, Dependabot, workflow permissions/concurrency/timeouts, settings
  audit/ruleset consolidation; comparison notes any gaps.
- Kit's own CI runs tests/checks (Node) and `check-workflow` if included;
  README documents usage and next adapters.
- No secrets/product-specific names/IDs from `asistente` except in the
  benchmark reference docs explicitly labeled as example.

## Out of scope for v0

- Full adapters beyond pnpm (document only).
- Automatic GitHub settings mutation/PR comment bots.
- npm publication/trusted publishing.
- Migrating `asistente` files to the kit (phase 2; later sync/PR).
- CodeQL extended query suites, dependency-review integration beyond docs,
  release/changelog automation, licensing decision.
