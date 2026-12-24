# Repository and branch security

> Operational baseline for `{{project.defaultBranch}}` on GitHub. Settings are
> maintained in the repository/account UI or via the GitHub API by the
> maintainer; this document records the expected state for a solo-maintainer
> workflow without external approvals. **Agents audit these settings read-only
> and never mutate repository settings, branch protection, or rulesets.**

## Required files

- `SECURITY.md`: private reporting process (GitHub private vulnerability
  reporting, scope, expectations).
- `.github/dependabot.yml`: scheduled version updates for the ecosystems
  selected by the preset (grouping minor/patch updates).
- `.github/workflows/ci.yml` and `.github/workflows/pr-scope.yml`: explicit
  least-privilege permissions, concurrency groups, and timeouts.
- `CODEOWNERS`: critical paths owned by `{{ownerHandle}}`.
- `.coderabbit.yaml`: advisory review with scope/anti-creep instructions.

## GitHub repository settings (expected)

- **Private vulnerability reporting:** enabled.
- **Dependabot alerts:** enabled.
- **Dependabot security updates:** enabled.
- **Secret scanning:** enabled.
- **Secret scanning push protection:** enabled.
- Optional: secret scanning validity checks and non-provider patterns.
- **Code scanning / CodeQL default setup:** configured{{#if codeqlLanguages}} for:
  {{#each codeqlLanguages}}{{this}}{{#if @index}}, {{/if}}{{/each}}.
{{else}} for the repository's supported languages (and GitHub Actions
  workflows).
{{/if}}
- **Actions default token permissions:** read-only; workflows declare explicit
  `permissions: contents: read` and elevate per job only when required.
- **Allow GitHub Actions to create/approve pull requests:** disabled.
- **Delete head branch on merge:** enabled.
- **Merge methods:** squash (repository default).
- **`sha_pinning_required` (Actions):** consider enabling once actions are
  pinned to commit SHAs; track as a follow-up if not yet enforced.

## Branch protection — `{{project.defaultBranch}}` ruleset (single source of truth)

A single active repository **Ruleset** targets the default branch
(`{{project.defaultBranch}}`):

- block deletions and non-fast-forward/force pushes;
- require a pull request before merging;
- `required_approving_review_count: 0` and `require_code_owner_review: false`
  (solo maintainer; no external approval gate);
- `required_review_thread_resolution: true`;
- allowed merge method: `squash`;
- required status checks: `verify` and `PR scope contract`
  (`strict_required_status_checks_policy: true` as configured);
- no bypass actors (rules apply to admins too). This is safe for solo work
  because no rule requires a second person; resolve review conversations
  before merge.

Do not keep a second classic branch protection on `{{project.defaultBranch}}`:
two overlapping mechanisms have caused contradictory code-owner/check/bypass
settings. If the ruleset is ever replaced, configure the replacement first,
verify it is enforced on a PR, then remove the old mechanism.

## Read-only audit checklist

Use `gh api` for read-only inspection (never PUT/PATCH/POST/DELETE from an
agent without explicit maintainer approval):

- repository security features (`security_and_analysis`):
  `gh api repos/{{project.owner}}/{{project.repo}}`
- private vulnerability reporting:
  `gh api repos/{{project.owner}}/{{project.repo}}/private-vulnerability-reporting`
- workflow token permissions:
  `gh api repos/{{project.owner}}/{{project.repo}}/actions/permissions/workflow`
- Actions permissions / `sha_pinning_required`:
  `gh api repos/{{project.owner}}/{{project.repo}}/actions/permissions`
- rulesets: `gh api repos/{{project.owner}}/{{project.repo}}/rulesets`
- classic branch protection (should be absent/duplicative):
  `gh api repos/{{project.owner}}/{{project.repo}}/branches/{{project.defaultBranch}}/protection`
- stale/unprotected branches: `gh api repos/{{project.owner}}/{{project.repo}}/branches`

Check for: duplicate classic branch protection plus rulesets, bypass actors,
missing required checks, disabled Dependabot alerts/security updates, missing
secret scanning/push protection, missing private vulnerability reporting,
CodeQL/code scanning not configured, default workflow permissions not
read-only, and stale unprotected branches.

## Routine maintenance

- Review Dependabot PRs and grouped minor/patch updates; keep lockfiles and
  GitHub Actions updated.
- Review CodeQL/secret scanning alerts and rotate any exposed secret
  immediately.
- Re-audit ruleset and repository settings after changing accounts/plans or
  adding collaborators.
- Run `workflow-kit audit` (and optionally `workflow-kit audit --gh` for
  read-only GitHub checks) after configuration changes.
