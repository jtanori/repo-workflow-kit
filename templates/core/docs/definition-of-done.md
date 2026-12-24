# Definition of Done — {{project.name}}

> A change is **done** only when it meets **every** criterion below. If one is
> missing, the PR does not merge.
>
> **What CI verifies automatically:** `{{verifyCommandDisplay}}`
> (`scripts/verify.sh`) runs the configured verify commands and
> `scripts/check-workflow.sh`, checks workflow/template health, and enforces
> verify↔CI parity. The rest of this list is the manual PR checklist (see
> `.github/PULL_REQUEST_TEMPLATE.md`, enforced by
> `.github/workflows/pr-scope.yml`).

## 1. Scope and traceability

- [ ] The PR links **one** issue (`Closes #N`). One issue per PR; no refactors
      or changes outside scope.
- [ ] **Scope lock:** the issue/plan defines acceptance criteria and non-goals
      before coding; any API/contract/schema/auth/new-UX change not declared
      requires explicit maintainer approval **before** implementation and is
      recorded in `Scope amendments` in the PR.
- [ ] The change does **only** what the issue asks. Every changed file is
      declared in `In scope`.
- [ ] Every review finding is triaged before fixing: in-scope defect or PR
      regression (fix here); new behavior, UX, architecture/hardening,
      pre-existing, or duplicate (follow-up issue and defer). `Minor`/`Quick
      win` labels do not expand scope.
- [ ] The **2 review/fix round cap** is respected; after it, a maintainer
      scope review freezes scope and only in-scope defects or PR regressions
      are fixed. Any later scope amendment is approved and recorded in
      `Scope amendments`.

## 2. Code

{{#if verifyCommands}}{{#each verifyCommands}}- [ ] `{{run}}` passes ({{name}}).
{{/each}}{{else}}- [ ] Configure `verifyCommands` in `.workflow-kit.json` and run
      `workflow-kit sync` so the gate checks the repository.
{{/if}}- [ ] No secrets in code, logs, or commits; real values live only in
      environment variables. `.env.example` documents key names, never real
      values.
- [ ] No debug logging or unexplained commented-out code.

## 3. Tests and gates

- [ ] Unit/behavior tests pass as part of `{{verifyCommandDisplay}}`.
- [ ] If the change touches a service, database, or runtime boundary, relevant
      integration tests pass in CI or locally as documented.
- [ ] New behavior has a test that covers it. A bug is closed with a test or
      gate that reproduces the failure.
- [ ] A new gate was seen **fail** with the bug present before being accepted
      (reintroduce the bug, observe red, restore).

## 4. Security and dependencies

- [ ] Dependency advisories are triaged; new advisories are recorded or fixed
      rather than silently ignored.
- [ ] The change does not expand personal/tenant data surface without updating
      the relevant docs/inventory.
- [ ] No changes to shared infrastructure (auth/session, tenant/data
      isolation, webhook signature verification, schema/migrations,
      retention/backup) unless the issue explicitly requires it or it is
      necessary for in-scope work or a PR regression; when necessary, keep it
      minimal, isolated, and tested.
- [ ] Workflow files keep least-privilege `permissions`, `concurrency`,
      timeouts, and `persist-credentials: false` on checkout.

## 5. Documentation

- [ ] If a command, environment variable, or deployment flow changes, update
      `README.md` or the relevant doc under `docs/`.
- [ ] If an API/contract changes, document it in the PR (explicit breaking
      change or "no breaking changes").
- [ ] Security-relevant process changes update `SECURITY.md` and
      `docs/operations/repository-security.md` as needed.

## 6. Verification in the real environment

- [ ] If `.agent-local.md` exists at the repository root, its local policy was
      followed (ignored by Git, machine-specific). It never weakens CI or
      modifies `scripts/verify.sh`.
- [ ] On a constrained local machine, focused checks for the touched area ran
      and the PR states exactly what ran locally; **CI is authoritative** for
      `{{verifyCommandDisplay}}`, heavy builds, and full integration/E2E
      suites.
- [ ] The change was exercised locally when the environment allows, or the PR
      explains why that does not apply.
- [ ] Never claim a check passed if it was skipped or could not run.

## 7. Adversarial review (before opening the PR and before every push)

- [ ] Adversarial pass over the diff recorded in the PR: scope, security, edge
      cases, tests, documentation.
- [ ] Before every push to an open PR, repeat the pass over the incremental
      and cumulative diff and update dispositions.
- [ ] Every finding has a disposition: fixed / deferred to follow-up issue /
      rejected with rationale.
- [ ] `Scope amendments` records any approved scope change (or says `None`).

## 8. Review

- [ ] CI is green on the branch (`verify` and `PR scope contract`).
- [ ] CodeRabbit was requested on PR creation and its status/rounds are
      recorded in `Review rounds`; if skipped or rate-limited, the reason and
      retry/record is documented.
- [ ] At most 2 review/fix rounds; after scope freeze only in-scope defects or
      PR regressions were fixed, and other findings have linked follow-ups.
- [ ] All review threads have a recorded disposition and are resolved (branch
      protection requires resolved conversations).
- [ ] Required checks pass: `verify` and `PR scope contract` (plus any
      configured additional checks). See `docs/operations/repository-security.md`.
