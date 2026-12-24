## Repository workflow — {{project.name}} (managed by repo-workflow-kit)

This block is maintained by `workflow-kit` between the workflow-kit start and
end markers. Project-owned notes belong outside the markers. Re-run
`workflow-kit sync` after changing `.workflow-kit.json`.

### Commands

The acceptance gate is `{{verifyCommandDisplay}}` (single definition:
`scripts/verify.sh`). CI (`.github/workflows/ci.yml`) runs the same steps, and
`scripts/check-workflow.sh` fails if local and CI commands drift apart.

{{#if verifyCommands}}{{#each verifyCommands}}- `{{run}}` — {{name}}
{{/each}}{{else}}- No verify commands are configured yet. Set `verifyCommands` in
  `.workflow-kit.json` and run `workflow-kit sync`.
{{/if}}

Never let local and CI diverge: when adding or changing a gate, update
`.workflow-kit.json` and run `workflow-kit sync` so `scripts/verify.sh`,
`.github/workflows/ci.yml`, and `scripts/check-workflow.sh` stay aligned.

### Local verification policy (optional, untracked)

If `.agent-local.md` exists at the repository root, read it before running
verification commands. It may narrow what should run locally on a constrained
machine, but it must **never** weaken CI or modify `scripts/verify.sh`. See
`docs/agent-local.example.md` for the format.

- On a constrained machine: run targeted checks for the touched area locally;
  leave the full gate, heavy builds, E2E suites, and CI-only checks to CI.
- The PR must state exactly which checks ran locally and that CI runs the
  full gate. Never claim a check passed if it was skipped or could not run.
- `.agent-local.md` is ignored by Git; do not commit it and do not store
  secrets in it.

### PR and review scope discipline

Every PR must stay bound to the acceptance criteria of its linked issue (see
`.github/PULL_REQUEST_TEMPLATE.md`, enforced by
`.github/workflows/pr-scope.yml`).

- **Scope lock before coding:** read the linked issue's acceptance criteria
  and non-goals; declare the allowed files/areas in the PR body. If the work
  needs a public API/contract change, schema migration, auth/shared-infra
  change, new UX flow, or an area not declared in the issue/plan, stop and get
  explicit maintainer approval **before coding**. Do not amend issue/PR scope
  after the fact to justify code already written.
- **Triage every review finding before fixing it:**
  1. In-scope defect or PR regression — fix in this PR.
  2. New behavior, UX, architecture/hardening, pre-existing issue, or
     duplicate — create/link a follow-up issue and defer it.
  3. Rejected — record the rationale.
  `Minor` or `Quick win` labels are advisory; they do not expand scope.
- **Hard review cap:** after 2 review/fix rounds, stop for a maintainer scope
  review. Only fix in-scope defects or PR regressions after that point;
  record everything else as deferred/rejected with follow-up links.
- Keep one issue per PR; no opportunistic refactors or speculative hardening.
- Record the disposition of every review finding (fixed / deferred with
  follow-up link / rejected with rationale) and resolve threads once recorded.
- Before each push, compare changed files against the declared scope; split
  unrelated changes into a separate issue/PR and record approved scope
  amendments in the PR's `Scope amendments` section.

### CodeRabbit review flow

- Request review on PR creation with `@coderabbitai review` and record the
  status. Use `@coderabbitai full review` only for the initial review or after
  an approved rewrite/scope reset; prefer incremental review otherwise.
- Respect the 2-round cap. If CodeRabbit is skipped or rate-limited, record
  that fact and proceed only after CI is green and prior findings are handled.
  Never claim a review happened when it did not.

### Adversarial review before opening a PR and before every push

No PR is opened without an adversarial pass over the diff, recorded in the PR
body (`Adversarial review` section). Repeat it over the incremental and
cumulative diff before every push and update dispositions:

1. **Scope:** every changed file declared in scope? One issue per PR? Any new
   behavior/API/schema/UX outside acceptance criteria?
2. **Security:** secrets, PII in logs, tenant/data isolation, signature
   verification, new public surface.
3. **Edge cases:** trailing slash, query strings, case sensitivity, unknown
   enum values, empty/error states.
4. **Tests:** is there a test or gate that reproduces the bug or verifies the
   fix? If not, why does it not apply?
5. **Docs:** did commands, env vars, or contracts change without docs?
6. **Disposition:** classify every finding as fixed / deferred / rejected.

**Prove a gate can fail.** A new check that has only ever been seen passing
is unverified: reintroduce the bug (or point it at a stale state), watch the
gate fail, then restore. If the local environment cannot run the gate,
document the expected red evidence and let CI provide the red-to-green result.

### Issues and security

- One issue per PR. Issues need description, reproduction steps, expected vs
  actual behavior, evidence (`path:line`, logs), and verifiable acceptance
  criteria. Use `.github/ISSUE_TEMPLATE/`.
- Never reference local absolute paths as deliverables; everything must be
  reachable from the repository URL.
- Report vulnerabilities privately as described in `SECURITY.md`; never open
  a public issue or PR with exploit details.
- GitHub repository settings and rulesets are audited **read-only** (see
  `docs/operations/repository-security.md`). Agents must never mutate GitHub
  settings, branch protection, or rulesets automatically.
