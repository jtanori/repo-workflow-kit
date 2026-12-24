# Presets and adapters

The kit composes a **core** template set (`templates/core/`, preset
`generic`) with an **adapter** directory
(`templates/adapters/<name>/`) that overrides selected targets and supplies
stack-specific defaults. v0 implements `generic` and `pnpm`; the remaining
adapters below are documented contracts for future work.

## Adapter contract

An adapter is a directory `templates/adapters/<name>/` containing:

- `preset.json` — preset name, description, defaults, and overrides:
  - `defaults.stack`: `packageManager`, `languages`, `nodeVersion` (optional).
  - `defaults.commands`: `install`, `verify`, etc. (used by templates; no
    product-specific paths).
  - `defaults.verifyCommands`: ordered `{ name, run }` list (also accepts
    strings) that must be kept in parity across `scripts/verify.sh`,
    `.github/workflows/ci.yml`, and `scripts/check-workflow.sh`.
  - `defaults.ciEnvVars`: throwaway `KEY: value` defaults exported by
    `scripts/verify.sh` and supplied in CI. Never real secrets.
  - `defaults.codeqlLanguages`: CodeQL/code-scanning languages to document in
    the settings checklist.
  - `defaults.dependabotUpdates`: array of `{ ecosystem, directory, schedule,
    day, limit, group }` entries rendered into `.github/dependabot.yml` with
    minor/patch grouping.
  - `defaults.criticalPaths`: CODEOWNERS critical path patterns (specific
    patterns before the default `*` rule).
  - `defaults.issueAreas`: options for generic issue forms.
  - `defaults.coderabbitPathFilters` and
    `defaults.coderabbitPathInstructionFiles`: filters and partial markdown
    files (relative to `templates/`, rendered with the same context) injected
    into `.coderabbit.yaml`.
  - `defaults.hooks`: reserved generic hooks for future services/DB
    (`ciServices: []`, `database: null`) so adapters can add CI service
    containers or database setup without changing core templates.
  - `defaults.overrides` / top-level `overrides`: list of
    `{ target, template, kind: "file" | "block", executable? }` entries that
    replace a core target (for example the pnpm CI workflow).
- Optional template overrides under the adapter directory.
- Optional partials under `partials/` referenced by
  `coderabbitPathInstructionFiles`.

### Adapter checklist

1. Keep `templates/core/` stack-agnostic. Put stack-specific commands,
   package managers, language/tool setup, ecosystems, CodeQL languages, and
   path instructions in the adapter.
2. Parameterize verify commands and env vars through `.workflow-kit.json`;
   never hardcode product paths or names.
3. If the adapter changes CI setup steps, override `.github/workflows/ci.yml`
   while keeping the same verify commands present in `scripts/verify.sh`,
   `scripts/check-workflow.sh`, and `.github/workflows/ci.yml` (parity is
   enforced).
4. Keep workflow hardening: top-level `permissions: contents: read`,
   `concurrency`, job `timeout-minutes`, checkout
   `persist-credentials: false`.
5. Add detection/recommendation hints and document manual steps in this file
   and in the skill's setup guidance.
6. Add fixture + golden tests covering the adapter's rendered tree and
   `doctor`/`audit` behavior.

## Implemented: `pnpm`

`templates/adapters/pnpm/`:

- Defaults: `packageManager: pnpm`, languages `javascript`/`typescript`,
  Node `20`; commands `pnpm install --frozen-lockfile` and `pnpm verify`;
  verify commands `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.
- CI override adds `actions/setup-node`, corepack, and the frozen-lockfile
  install step before the verify commands.
- Dependabot: `npm` and `github-actions` weekly updates grouped for
  minor/patch.
- CodeQL languages: `javascript-typescript`.
- CodeRabbit: ignores `pnpm-lock.yaml` and adds `package.json` script/dependency
  hygiene instructions.
- No Next.js, Postgres, Docker, or deploy-provider assumptions. Those belong
  to the future adapters below.
- Hooks left empty: `hooks.ciServices` and `hooks.database`; use them when a
  future adapter adds service/database gates.

Manual notes for adopting in a pnpm repo:

- Ensure `package.json` has the scripts referenced by `verifyCommands`
  (`typecheck`, `lint`, `test`, `build`) and a `verify` script such as
  `"verify": "./scripts/verify.sh"` if you want `pnpm verify` to run the gate.
- Commit `packageManager` in `package.json` so `corepack enable` selects the
  expected pnpm version.
- If a repo has a different script name or workspace filter, edit
  `verifyCommands` in `.workflow-kit.json` and run `workflow-kit sync`.

## Future adapters (documented, not implemented in v0)

Each future adapter follows the contract above and the same config surface:
verify commands, CI env/services, Dependabot ecosystems, CodeQL languages,
CodeRabbit path instructions, and optional manual steps.

| Adapter | Verify/gate guidance | CI env/services | Dependabot ecosystems | CodeQL languages | CodeRabbit path focus | Manual steps |
|---|---|---|---|---|---|---|
| `next-dashboard` | typecheck, lint, unit, production build, E2E smoke where available | build-time public env vars (throwaway) | `npm` | `javascript-typescript` | routes/public paths, auth middleware, server/client boundaries | deploy provider config, browser install for E2E |
| `postgres-api` | typecheck, lint, unit, integration against real DB, migration check | throwaway DB URLs, service container (Postgres), health timeout | `npm` | `javascript-typescript` | tenant/data isolation, signature verification, migrations, no secrets/PII in logs | local DB bootstrap command, migration/backup checklist |
| `rust` | `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`; optional `cargo-audit`/`cargo-deny` gate | toolchain env if pinned | `cargo` | Rust (where supported) or documented alternative | unsafe blocks, error handling, dependency advisories | toolchain pin (`rust-toolchain.toml`), cross-check targets |
| `go` | `gofmt -l`, `go vet ./...`, `go test ./...`, `govulncheck ./...` | `GOFLAGS` if needed | `gomod` | Go (where supported) or documented alternative | error handling, concurrency, input validation | Go version pin, module tidy check |
| `python` | `ruff check`, `mypy`, `pytest`; optional `pip-audit` or `uv`/`poetry` audit | virtualenv/tool cache if needed | `pip`/`uv` as selected | Python (where supported) or documented alternative | dependency pins, unsafe deserialization, path handling | lockfile/tool choice (`uv`, `poetry`, `pip-tools`) |
| `docker/deploy` | image build check; deploy job optional and manual-gated | registry/deploy provider variables (never secrets in templates) | `docker` per Dockerfile directory | n/a | Dockerfile base pinning, secret handling, deploy workflow permissions | registry/project IDs, environment protection rules, optional `workflow_dispatch` deploy input |

Cross-cutting notes for future adapters:

- `docker/deploy` should add Docker Dependabot entries with per-directory
  grouping and optional `workflow_dispatch` deploy jobs that require explicit
  variables/secrets and never run on untrusted PRs.
- Any adapter that adds a CI service or database must declare health checks,
  timeouts, and deterministic throwaway env values mirrored in
  `scripts/verify.sh`.
- Optional manual steps (deploy verification, registry setup, secret
  provisioning) must be documented and never claimed as completed unless
  verified by the maintainer.
- `workflow-kit add-preset <name>` is a help stub in v0; it prints this
  contract and exits.
