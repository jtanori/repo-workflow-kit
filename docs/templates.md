# Template reference

Templates live in `templates/core/` (stack-agnostic) and
`templates/adapters/<preset>/` (adapter overrides/partials). The CLI renders
them with values from `.workflow-kit.json`, flags, and detection.

## Renderer syntax

The zero-dependency renderer in `src/render.mjs` supports:

- `{{project.owner}}`, `{{commands.verify}}` — dotted variable interpolation.
- `{{this}}`, `{{@index}}`, `{{@key}}`, `{{@root.project.owner}}` — loop
  metadata and root scope.
- `{{#if expr}}...{{else}}...{{/if}}` — truthiness (`false`, `null`,
  `undefined`, `""`, `0`, empty arrays/objects are false).
- `{{#each expr}}...{{else}}...{{/each}}` — arrays/objects; outer-scope
  variables remain accessible inside loops.
- `{{! comment }}` — ignored.
- `${{ github.ref }}` — preserved for GitHub Actions; `\{{` outputs a literal
  `{{`.

Unknown variables throw during rendering so broken templates fail fast.
Templates must not contain product-specific paths, names, or real secrets.

## Core templates (`templates/core/`)

| Target | Kind | Notes |
|---|---|---|
| `AGENTS.md` | Managed block | Project notes stay outside `<!-- workflow-kit:start -->` / `<!-- workflow-kit:end -->`; sync restores block content. |
| `SECURITY.md` | File | Private vulnerability reporting, scope, expectations, security features. |
| `CODEOWNERS` | File | Critical paths (preset-specific) before default `*`; uses `{{project.owner}}`. |
| `.github/PULL_REQUEST_TEMPLATE.md` | File | 7 required sections: Issue acceptance criteria, In scope, Scope amendments, Out of scope / deferred, Verification, Adversarial review, Review rounds. |
| `.github/ISSUE_TEMPLATE/bug_report.yml` | File | Generic bug issue form with area options. |
| `.github/ISSUE_TEMPLATE/feature_request.yml` | File | Generic feature issue form with acceptance/out-of-scope fields. |
| `.github/ISSUE_TEMPLATE/config.yml` | File | Disables blank issues; links DoD and security policy. |
| `.github/dependabot.yml` | File | Ecosystems from the preset; grouped minor/patch updates. |
| `.github/workflows/pr-scope.yml` | File | Enforces linked issue + 7 sections; hardened permissions/concurrency/timeout. |
| `.github/workflows/ci.yml` | File | Core generic CI skeleton; overridden by adapters (pnpm adds Node/corepack/install). Hardened checkout/permissions/concurrency/timeout. |
| `.coderabbit.yaml` | File | Advisory review, scope/anti-creep path instructions, path filters from preset. |
| `scripts/pr-scope-selftest.mjs` | File (executable) | Extracts embedded pr-scope script and tests fixtures. |
| `scripts/check-workflow.sh` | File (executable) | Shell/JS syntax, DoD/agent-local checks, YAML parse, verify↔CI parity, CI env parity, selftest, CODEOWNERS placeholders. |
| `scripts/verify.sh` | File (executable) | Single gate: exports `ciEnvVars` defaults and runs `verifyCommands` + `check-workflow.sh`. |
| `scripts/secret-scan.mjs` | File (executable) | Dependency-free scan of tracked files for common secrets and tracked `.env`. |
| `docs/definition-of-done.md` | File | Parameterized closure checklist, commands, security/scope/adversarial review rules. |
| `docs/workflow-plan.md` | File | Single gate, parity, local-vs-CI, scope contract, hardening, managed files. |
| `docs/agent-local.example.md` | File | Copy to untracked `.agent-local.md` for machine-specific policy. |
| `docs/operations/repository-security.md` | File | Read-only GitHub settings/ruleset audit checklist and routine maintenance. |
| `.gitignore` | Managed lines | Ensures `.agent-local.md` is ignored without rewriting other entries. |

Optional templates live in `templates/core/optional/` and are intentionally
**not** applied by `init`/`sync`; copy and adapt them manually:

- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`
- `LICENSE` (explicit placeholder asking the maintainer to choose a license;
  it does not silently pick one)
- `CHANGELOG.md`, `docs/release-process.md`, `docs/adr/0000-template.md`

## Render context variables

Top-level variables available to templates:

- `kitVersion`, `preset`
- `project`: `name`, `owner`, `repo`, `defaultBranch`, `areas`,
  `ownerHandle` (`@owner`)
- `stack`: `packageManager`, `languages`, `nodeVersion`
- `commands`: `install`, `verify`, and any extra entries
- `verifyCommands`: `{ name, run, nameYaml, runYaml, nameShell, runShell }`
- `ciEnvVars`, `ciEnvVarNames`, `ciEnvYaml`, `verifyEnvSetup`
- `codeqlLanguages`, `issueAreas`, `hooks`
- `dependabotUpdates`: `{ ecosystem, directory, schedule, day, limit, group }`
- `codeownersCriticalEntries`: `{ pattern, ownerHandle }`;
  `codeownersDefaultPattern`, `ownerHandle`
- `coderabbitPathFilters`: `{ value, valueYaml }` (quoted YAML scalars);
  `coderabbitPathInstructions`: `{ path, pathYaml, instructionsIndented }`
- `installCommand`, `nodeVersion`, `defaultBranch`,
  `verifyCommandDisplay`

Adapter partials (`coderabbitPathInstructionFiles`) are rendered with the
same context before injection.

## Managed files, blocks, and lines

- **Managed files** (most templates): rendered output must match the file.
  `.workflow-kit.json` stores the SHA-256 under `managedFiles`. `sync` updates
  a file only when the on-disk hash matches the recorded hash (or `--force`);
  unexpected local edits become conflicts and are preserved.
- **Managed block** (`AGENTS.md`): markers delimit kit-owned content; content
  outside the markers is project-owned and preserved. `sync` restores marker
  content and `--check` reports drift. Init appends the block to existing
  `AGENTS.md` instead of overwriting it.
- **Managed lines** (`.gitignore`): `sync` appends missing lines (and the
  comment header) without touching existing entries.
- **Project-owned files**: `init` records pre-existing non-generated files
  (e.g. `README.md`, `package.json`) and skipped conflicts in
  `projectOwnedFiles`; `sync`/`audit` leave them alone.
- **Safe defaults**: `init` never overwrites existing generated files without
  `--force`; `sync --dry-run` writes nothing; `sync --check` writes nothing
  and exits non-zero on drift/conflict.

## Placeholders to fill

Use flags or edit `.workflow-kit.json` then `workflow-kit sync`:

- `project.owner`, `project.repo`, `project.name`, `project.defaultBranch`
- `project.areas` (issue form options)
- `verifyCommands` and `commands.verify` / `commands.install`
- `ciEnvVars` (throwaway CI/local defaults; never real secrets)
- `stack` (package manager, languages, `nodeVersion`)
- `codeqlLanguages` (mapped to the repository's configured code scanning)
- preset-driven Dependabot ecosystems, CodeRabbit filters/instructions,
  CODEOWNERS critical paths, and optional manual steps documented by the
  selected adapter.

`workflow-kit audit` and `workflow-kit doctor` flag placeholder
`project.owner` / `project.repo` values and unresolved template variables.
