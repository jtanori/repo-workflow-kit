---
name: repo-workflow-kit
description: Apply reusable process, CI, review-scope, and repository-hardening templates to any repository using repo-workflow-kit. Use when auditing a repo's workflow/security baseline, initializing AGENTS.md/PR scope/verify gate templates, detecting stack and package manager, or checking GitHub settings read-only.
---

# repo-workflow-kit

Agent-facing companion for `jtanori/repo-workflow-kit`. The static templates
and CLI are the source of truth; this skill guides detection, audit,
placeholder filling, stack-specific gates, and read-only GitHub settings
checks. It is not a CI gate by itself.

Run the kit with:

```bash
npx github:jtanori/repo-workflow-kit <command> ...
# or from a local checkout:
node bin/workflow-kit.mjs <command> ...
```

All commands accept `--cwd <target-repo>`. Never mutate the target repository
without showing a plan first and getting consent.

## 1. Detect and audit (read-only)

1. Inspect the target repository stack:
   - languages and package managers (`package.json`/`packageManager`, lockfiles
     such as `pnpm-lock.yaml`, `yarn.lock`, `package-lock.json`, `Cargo.toml`,
     `go.mod`, `pyproject.toml`, `requirements.txt`);
   - build/test/lint/typecheck commands from scripts/tool configs;
   - CI workflows under `.github/workflows/`, issue/PR templates, `AGENTS.md`,
     `SECURITY.md`, `CODEOWNERS`, `.coderabbit.yaml`, Dependabot config;
   - Dockerfiles, deploy provider config, database/service needs;
   - repository visibility and existing branch protection/rulesets if `gh` is
     available (read-only).
2. Run `workflow-kit audit --json` (or plain `audit`). It detects the preset
   when `.workflow-kit.json` is absent and reports missing/divergent managed
   files, PR template sections, `SECURITY.md`, Dependabot ecosystems,
   workflow hardening, `.agent-local.md` ignore/example, CodeRabbit config,
   settings checklist, and verify↔CI parity.
3. Produce a concise gap report grouped by:
   - process/scope files (`AGENTS.md` block, DoD/workflow plan, PR template +
     `pr-scope`, issue forms, CodeRabbit);
   - verification/CI (`scripts/verify.sh`, CI parity, env defaults, hardening:
     permissions/concurrency/timeouts/persist-credentials);
   - security/repository settings (`SECURITY.md`, Dependabot, secret
     scanning/push protection, private vulnerability reporting, CodeQL,
     workflow token permissions, ruleset/duplicate protection);
   - proposed preset(s): `pnpm` for pnpm/Node repos, `generic` otherwise.
     Future documented adapters: `next-dashboard`, `postgres-api`, `rust`,
     `go`, `python`, `docker/deploy`.
4. Record proposed changes and ask the maintainer which to apply.

## 2. Apply templates safely

1. Preview first: `workflow-kit init --preset <generic|pnpm> --dry-run`
   with flags for missing fields (`--owner`, `--repo`, `--name`,
   `--default-branch`, repeatable `--ci-env KEY=VALUE`,
   repeatable `--verify-command NAME=COMMAND`) or use the existing
   `.workflow-kit.json`.
2. Fill/confirm placeholders before or after applying:
   - `project.owner`, `project.repo`, `project.name`, `project.defaultBranch`;
   - `project.areas` (issue form area options);
   - `verifyCommands` and `commands.verify`/`commands.install` (keep exact
     commands intended for the gate);
   - `ciEnvVars` (throwaway defaults only; never real secrets);
   - `stack` (package manager, languages, node version);
   - `codeqlLanguages`;
   - adapter path instructions/filters, CODEOWNERS critical paths, Dependabot
     ecosystems, and optional manual steps.
   Edit `.workflow-kit.json` then run `workflow-kit sync --dry-run` and
   `workflow-kit sync` if fields change after init. `workflow-kit audit` and
   `doctor` flag placeholder owner/repo values.
3. Apply with `workflow-kit init ...` only after approval. Defaults are safe:
   existing files are skipped unless `--force`; existing `AGENTS.md` content
   is preserved by appending the managed block between
   `<!-- workflow-kit:start -->` and `<!-- workflow-kit:end -->`; `.gitignore`
   only gains `.agent-local.md` (plus comment). Record skipped conflicts and
   ask before forcing.
4. Run `workflow-kit sync --check`, `workflow-kit doctor`, and the target
   repo's gate (`scripts/verify.sh` or configured command). If an adapter was
   not implemented for the stack, use `generic` and supply verify commands
   manually; do not invent adapter-specific assumptions.
5. Remember `.agent-local.md` stays untracked/ignored; never store secrets in
   it and never modify `scripts/verify.sh`/CI to skip checks. If Node is not
   available in the target environment, guide manual template application
   from `templates/core/` with the same process contract.

## 3. Stack-specific gates guidance

- **pnpm/Node**: typecheck, lint, unit tests, build; use the `pnpm` preset
  (`corepack enable`, `pnpm install --frozen-lockfile`, Dependabot `npm` +
  `github-actions` grouped minor/patch, JS/TS CodeQL defaults). Add
  Next/Playwright/Postgres specifics only via future adapters or explicit
  config, not core templates.
- **Rust**: `cargo fmt --check`, `cargo clippy -- -D warnings`,
  `cargo test`; optional `cargo-audit`/`cargo-deny`; Dependabot `cargo`;
  pin toolchain (`rust-toolchain.toml`); consider cross-target checks.
- **Go**: `gofmt -l`/format check, `go vet ./...`, `go test ./...`,
  `govulncheck ./...`; Dependabot `gomod`; document Go version pin.
- **Python**: `ruff check`, `mypy`, `pytest`; optional `pip-audit` or
  `uv`/`poetry` audit; Dependabot `pip`/ecosystem matching the tool; pin
  interpreter/tool choice and lockfile workflow.
- For any stack: keep verify commands identical in `scripts/verify.sh`,
  `.github/workflows/ci.yml`, and `scripts/check-workflow.sh` (parity is
  enforced), and keep workflow hardening (least-privilege permissions,
  concurrency, timeouts, checkout `persist-credentials: false`).

## 4. GitHub settings/security audit (read-only)

`workflow-kit audit --gh` performs read-only `gh api` checks when `gh` is
available. You may also inspect manually with read-only `gh api` GETs; **never
mutate repository settings, branch protection, rulesets, or secrets
automatically**. Report findings and ask the maintainer to apply changes in
the UI/API.

Checklist:

- duplicate classic branch protection **plus** rulesets on the default branch
  (consolidate to a single ruleset; verify replacement before removing old);
- bypass actors on rulesets (solo-maintainer ruleset should not require a
  second person, but should not leave an admin catch-22);
- missing required status checks (`verify`, `PR scope contract`, plus
  configured checks), conversation resolution, strict up-to-date policy,
  force-push/deletion blocks, squash merge;
- Dependabot alerts and security updates enabled;
- secret scanning and push protection enabled (validity checks/non-provider
  patterns optional);
- private vulnerability reporting enabled;
- CodeQL/code scanning configured for the repository's languages;
- default workflow permissions read-only, GitHub Actions cannot
  create/approve pull requests, and consider `sha_pinning_required`;
- stale/unprotected non-default branches.

Use `docs/operations/repository-security.md` as the expected-state checklist.

## 5. Scope discipline and verification honesty

- Keep one issue per PR; scope-lock before coding; declare allowed files in the
  PR body (`In scope`, `Scope amendments`, `Out of scope / deferred`).
- Triage every review finding: in-scope defect or PR regression -> fix here;
  new behavior/UX/architecture/hardening/pre-existing/duplicate -> follow-up
  issue; rejected -> rationale. Respect the 2 review/fix round cap.
- Request CodeRabbit review on PR creation and record its status in
  `Review rounds`; never claim a review happened if skipped.
- Run an adversarial pass over the diff before opening a PR and before every
  push; record dispositions.
- Respect `.agent-local.md` if present: run targeted checks locally only,
  never weaken CI or modify `scripts/verify.sh`, and never claim a check
  passed if it was skipped or could not run — state "not verified locally —
  CI will run it" instead.
