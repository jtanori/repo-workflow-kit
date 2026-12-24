# Decisions

| Topic | Decision |
|---|---|
| Repository | `jtanori/repo-workflow-kit`, public on GitHub |
| Distribution | GitHub-first (`npx github:jtanori/repo-workflow-kit ...`); npm publish evaluated later |
| Language | English (templates, CLI, skill, docs) |
| v0 presets | `generic` core + `pnpm` adapter first |
| Later adapters | `next-dashboard`, `postgres-api`, `rust`, `go`, `python`, `docker/deploy` |
| Composition | Canonical kit repo + Node CLI (`init`/`audit`/`sync`) + agent skill + optional generated template repo |
| License | **MIT** (decided by maintainer; see `LICENSE`, copyright jtanori 2026). Optional `LICENSE` template for target repos still flags the choice instead of inventing one. |
| Local verification | Optional untracked `.agent-local.md`; CI is authoritative for full gates |
| Reference repo | `jtanori/asistente` (extract generic practices; never copy product/domain code) |
| Pre-hardening benchmark | `asistente` branch `snapshot/pre-kit-hardening` created before hardening PR #87; kit audit should detect and propose the same security/hardening items |

## Scope rules baked into the kit

- Static process/rules files belong in versioned templates (core or adapter).
- The skill inspects the target repo's stack and fills/selects adapters; it must
  not replace CI enforcement or modify critical GitHub settings without
  maintainer approval.
- `init` and `sync` are idempotent, show diffs, preserve project-owned content
  (markers/checksums), and never copy secrets or product-specific code.

## Security baseline expected from the kit (v0)

- `SECURITY.md` template (private reporting, scope, expectations).
- `.github/dependabot.yml` template (ecosystems selected by adapter; grouped
  minor/patch updates).
- Workflow hardening: top-level read-only permissions, concurrency,
  timeouts, checkout `persist-credentials: false`.
- GitHub settings audit checklist: private vulnerability reporting, secret
  scanning/push protection, Dependabot alerts + security updates, CodeQL/code
  scanning, default workflow permissions read-only, ruleset/branch protection,
  repository settings audit for duplicate/contradictory protection and stale
  branches.
- Solo-maintainer-safe branch protection ruleset: no required second approval,
  no code-owner approval requirement, no admin bypass catch-22, required
  checks + conversation resolution + strict up-to-date policy as configured.
