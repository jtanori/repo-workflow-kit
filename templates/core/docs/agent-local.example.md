# Local verification policy — example

> Copy this file to `.agent-local.md` in the repository root and adapt it to
> the current machine. `.agent-local.md` is ignored by Git and must never
> contain secrets or weaken CI / `scripts/verify.sh`.

# Local verification policy (untracked, machine-specific)

This machine is resource-constrained. Do not run full suites or heavy builds
locally.

## Run locally (only the touched area)
- Targeted type/lint/test checks for the changed files or package.
- Lightweight workflow checks when touching `.github/` or `scripts/`.

## Leave to CI (authoritative full gate)
- `{{verifyCommandDisplay}}`
- Heavy production builds
- Full integration suites and full E2E suites
- CI-only gates unless required by the change

## Rules
- Never modify `scripts/verify.sh`, CI workflows, or gates to skip checks.
- In the PR, list the exact local checks run and note that CI runs the full
  gate (`pending`/`passed`).
- Do not store secrets in this file.
- If the local policy changes the planned verification, never claim a skipped
  check passed.
