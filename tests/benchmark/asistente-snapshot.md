# Benchmark — `asistente` pre-hardening snapshot

This is an example/reference record only. It is the sole place in the kit
where reference-repo names and paths are intentionally documented; reusable
templates, CLI code, and the skill contain no product-specific code, names, or
IDs.

## Setup

- Reference repository: `jtanori/asistente`.
- Branch: `snapshot/pre-kit-hardening` (created before hardening PR #87).
- Method: a **temporary clone/checkout** of the branch was created outside the
  source repository. The source repository and snapshot branch were not
  modified. Commands (run from the kit repository, `<tmp>` is the temporary
  clone):

```bash
git clone --no-checkout <reference-repo> <tmp>/repo
git -C <tmp>/repo checkout snapshot/pre-kit-hardening

node bin/workflow-kit.mjs audit --json --cwd <tmp>/repo
node bin/workflow-kit.mjs init --preset pnpm --dry-run --non-interactive \
  --owner jtanori --repo asistente --name "Asistente" --cwd <tmp>/repo
```

## Audit result (pre-hardening snapshot)

- Detected stack: `packageManager=pnpm`, `recommendedPreset=pnpm`.
- No `.workflow-kit.json` in the snapshot, so the audit used the detected
  preset and reported presence/hardening gaps (it does not execute repository
  scripts or mutate the repo).
- Exit code: `1`; summary: **14 error(s), 0 warning(s)**.

| Finding code | Path | Gap detected |
|---|---|---|
| `missing-file` | `SECURITY.md` | No private vulnerability reporting / security policy. |
| `missing-file` | `.github/dependabot.yml` | No Dependabot version-update configuration. |
| `missing-file` | `docs/operations/repository-security.md` | No settings/ruleset audit checklist. |
| `workflow-missing-permissions` | `.github/workflows/ci.yml` | No top-level least-privilege `permissions` (only a job-level permission existed). |
| `workflow-missing-concurrency` | `.github/workflows/ci.yml` | No concurrency group. |
| `workflow-missing-timeout` | `.github/workflows/ci.yml` | Jobs `verify` and `deploy-railway` lack `timeout-minutes`. |
| `workflow-checkout-persist-credentials` | `.github/workflows/ci.yml` | Checkout step lacks `persist-credentials: false`. |
| `workflow-missing-concurrency` | `.github/workflows/pr-scope.yml` | No concurrency group. |
| `workflow-missing-timeout` | `.github/workflows/pr-scope.yml` | Job `pr-scope` lacks `timeout-minutes`. |
| `workflow-missing-concurrency` | `.github/workflows/screenshots.yml` | No concurrency group. |
| `workflow-missing-timeout` | `.github/workflows/screenshots.yml` | Job `screenshots` lacks `timeout-minutes`. |
| `workflow-checkout-persist-credentials` | `.github/workflows/screenshots.yml` | Checkout step lacks `persist-credentials: false`. |
| `missing-managed-block` | `AGENTS.md` | File exists but has no `workflow-kit` managed markers (expected before kit adoption). |

Notes from the report:

- `No .workflow-kit.json found; auditing against detected preset 'pnpm'.`
- `verify<->CI parity commands were not checked without .workflow-kit.json;
  run the repository's scripts/check-workflow.sh or initialize the kit.`

Existing scope/process files present in the snapshot (not reported missing):
`AGENTS.md` (no markers yet), `CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`
(7 sections), `.github/ISSUE_TEMPLATE/{bug_report,config,feature_request}.yml`,
`.github/workflows/pr-scope.yml` (contract enforced; missing hardening),
`.coderabbit.yaml`, `scripts/pr-scope-selftest.mjs`,
`scripts/check-workflow.sh`, `scripts/verify.sh`, `scripts/secret-scan.mjs`,
`docs/definition-of-done.md`, `docs/workflow-plan.md`,
`docs/agent-local.example.md`, and `.gitignore` already ignoring
`.agent-local.md`.

## `init --preset pnpm --dry-run` proposal

Dry-run exit code: `0` (nothing written). Because defaults are safe/no-overwrite:

- would **create**: `SECURITY.md`, `.github/dependabot.yml`,
  `docs/operations/repository-security.md`, `.workflow-kit.json`;
- would **append managed block**: `AGENTS.md` (existing notes preserved outside
  markers);
- would **skip existing files** (require manual diff/`--force` after review):
  `CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md`, generic issue templates,
  `.github/workflows/{ci,pr-scope}.yml`, `.coderabbit.yaml`, existing scripts
  and docs.

Applying the kit in a real migration PR would therefore require reviewing
existing files rather than blindly forcing, and editing
`.workflow-kit.json` (`verifyCommands`, `ciEnvVars`, areas/path instructions)
as needed.

## Comparison with hardening PR #87 (post-snapshot `main`)

Hardening PR #87 on `asistente` added `SECURITY.md`,
`.github/dependabot.yml` (npm, github-actions, and Docker ecosystems),
workflow `permissions: contents: read`, `concurrency`, `timeout-minutes`, and
`persist-credentials: false`, plus `docs/operations/repository-security.md`
(ruleset + settings checklist, duplicate classic protection guidance, solo
maintainer-safe ruleset, routine maintenance). The kit's audit detects and
proposes the same core hardening set:

| Hardening item | Audit detects on snapshot? | Kit proposal/coverage |
|---|---|---|
| `SECURITY.md` (private reporting, scope, expectations) | Yes (`missing-file`) | `templates/core/SECURITY.md` + settings checklist links it. |
| Dependabot config | Yes (`missing-file`) | `templates/core/.github/dependabot.yml` with per-preset ecosystems (`npm` + `github-actions` for pnpm) grouped minor/patch. |
| Workflow `permissions: contents: read` | Yes (ci.yml top-level) | Core and pnpm CI templates; pr-scope template hardened; audit checks all workflows. |
| Workflow `concurrency` | Yes (ci, pr-scope, screenshots) | Core/pnpm CI and pr-scope templates include concurrency; audit flags any workflow missing it. |
| Job `timeout-minutes` | Yes (ci jobs, pr-scope, screenshots) | Core/pnpm CI (30m) and pr-scope (10m) templates; audit flags missing per-job timeouts. |
| Checkout `persist-credentials: false` | Yes (ci, screenshots) | Core/pnpm CI checkout sets it; audit checks all checkout steps. |
| Settings/ruleset checklist & duplicate-protection guidance | Yes (`docs/operations/repository-security.md` missing) | `templates/core/docs/operations/repository-security.md`: private vulnerability reporting, Dependabot alerts/security updates, secret scanning/push protection, CodeQL, default workflow permissions read-only, ruleset consolidation (no duplicate classic protection), solo-maintainer-safe ruleset, `sha_pinning_required` follow-up, routine maintenance. |
| Read-only GitHub settings audit | Not run on snapshot (`gh` not requested) | `workflow-kit audit --gh` checks the same settings read-only; never mutates settings/branches/rulesets. |

### Gaps noted in the comparison

- The snapshot had **no `.workflow-kit.json`**, so command-level
  `verify↔CI` parity was not evaluated by `audit` (it reports a note instead
  of executing repo scripts). After a real `init` + config fill, `audit`,
  `doctor`, and the generated `scripts/check-workflow.sh` enforce parity.
- PR #87's Docker Dependabot entries (one per Dockerfile directory) are not
  generated by the v0 `pnpm` adapter; `docker/deploy` is a documented future
  adapter. Adding Docker entries is a small config/template extension for that
  adapter.
- The snapshot has an extra workflow (`.github/workflows/screenshots.yml`)
  not part of the core templates; the audit flags its missing hardening, but
  applying hardening to repo-specific workflows remains a manual change.
- Existing localized issue forms and PR template in the snapshot are reported
  present (not missing) without `.workflow-kit.json`; template divergence
  checks only run once the kit config exists, and the kit templates are
  English by decision.
- Kit markers in `AGENTS.md` are new; the snapshot's project notes are
  preserved by appending the managed block rather than replacing the file.
- The benchmark itself is documentation only; no snapshot files were changed.
