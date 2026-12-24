# Workflow plan — {{project.name}}

> **Status:** active. The operational source of truth is `AGENTS.md` (agent
> instructions), `docs/definition-of-done.md` (closure criteria),
> `scripts/verify.sh` (single gate), and `.workflow-kit.json` (managed kit
> configuration).

## 1. Single acceptance gate

The acceptance gate is `{{verifyCommandDisplay}}` (implemented in
`scripts/verify.sh`). It is the only definition of the gate; CI
(`.github/workflows/ci.yml`) runs the same steps. Never let local and CI
diverge.

Configured gate commands (from `.workflow-kit.json`):

{{#if verifyCommands}}{{#each verifyCommands}}- `{{run}}` — {{name}}
{{/each}}{{else}}- No verify commands configured yet. Set `verifyCommands` in
  `.workflow-kit.json` and run `workflow-kit sync`.
{{/if}}- `./scripts/check-workflow.sh` — workflow machinery and parity checks.

When adding or changing a gate, update `.workflow-kit.json` and run
`workflow-kit sync`; `scripts/check-workflow.sh` fails if any configured
command is missing from `scripts/verify.sh` or `.github/workflows/ci.yml`, or
if a CI environment variable used by the gate is missing from CI.

## 2. Environment parity

Any throwaway environment values needed by tests locally are declared in
`ciEnvVars` in `.workflow-kit.json`. `scripts/verify.sh` exports the same
defaults that `.github/workflows/ci.yml` supplies, so tests do not fail for
environmental reasons locally. Never put real secrets in either file; use
throwaway values for CI and local defaults.

## 3. Local vs CI

- CI on GitHub is authoritative for the full gate, heavy builds, integration
  suites, and E2E checks.
- If `.agent-local.md` exists at the repository root, read it before running
  verification commands. It is untracked and machine-specific, and may narrow
  what runs locally on a constrained machine. It must never weaken CI or edit
  `scripts/verify.sh`.
- The PR must list exact local checks and note that CI runs the full gate.
  Never claim a skipped check passed. See `docs/agent-local.example.md`.

## 4. Scope contract (enforced)

`.github/workflows/pr-scope.yml` fails a PR unless its body links an issue
(`Closes #N`, `Closes owner/repo#N`, or an issue URL) and contains the seven
required sections from `.github/PULL_REQUEST_TEMPLATE.md`:

1. Issue acceptance criteria
2. In scope
3. Scope amendments
4. Out of scope / deferred
5. Verification
6. Adversarial review
7. Review rounds

Fenced code blocks are stripped before checking, so pasting the template inside
a fence does not satisfy the contract. `scripts/pr-scope-selftest.mjs` tests
the embedded workflow script against fixtures; `check-workflow.sh` runs it.

## 5. Review discipline

- One issue per PR; declare scope before coding; record approved scope
  amendments before implementation.
- Triage every review finding: in-scope defect or PR regression -> fix here;
  new behavior/UX/hardening/pre-existing/duplicate -> follow-up issue; or
  reject with rationale.
- Hard cap of 2 review/fix rounds, then maintainer scope freeze.
- CodeRabbit flow: request `@coderabbitai review` on PR creation, record
  status in `Review rounds`; full review only initially or after an approved
  rewrite; never claim a review happened if it was skipped.
- Adversarial pass over the diff before opening the PR and before every push,
  recorded in the PR.

## 6. Repository hardening and branch protection

Workflow hardening baseline: top-level `permissions: contents: read`,
`concurrency` groups, job `timeout-minutes`, and checkout
`persist-credentials: false` (elevate permissions per job only when required).

- `SECURITY.md` documents private vulnerability reporting.
- `.github/dependabot.yml` selects ecosystems for the configured preset and
  groups minor/patch updates.
- `CODEOWNERS` routes critical paths to `{{ownerHandle}}`.
- `.coderabbit.yaml` encodes scope discipline and anti-creep path
  instructions.
- `.github/workflows/pr-scope.yml` enforces the PR scope contract.
- `docs/operations/repository-security.md` is the read-only checklist for
  repository settings and the `{{project.defaultBranch}}` ruleset. Agents must
  never mutate GitHub settings, branch protection, or rulesets automatically.

## 7. Managed files and updates

This repository is managed by `repo-workflow-kit` using `.workflow-kit.json`.
Generated files are tracked by checksum; `AGENTS.md` uses managed markers
(`<!-- workflow-kit:start -->` / `<!-- workflow-kit:end -->`); `.gitignore`
entries are ensured without overwriting other lines.

- `workflow-kit sync --dry-run` previews updates.
- `workflow-kit sync --check` exits non-zero on drift (suitable for CI).
- `workflow-kit sync` updates managed content and preserves project-owned
  content; modified managed files require `--force` to overwrite.
- `workflow-kit doctor` runs lightweight local checks (shell/YAML parsing,
  selftest, config parity, drift).
