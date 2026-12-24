export const CORE_TEMPLATE_TARGETS = [
  {
    target: "AGENTS.md",
    template: "core/AGENTS.block.md",
    kind: "block",
    createHeader: "# AGENTS.md — notes for coding agents working in this repository",
  },
  { target: "SECURITY.md", template: "core/SECURITY.md", kind: "file" },
  { target: "CODEOWNERS", template: "core/CODEOWNERS", kind: "file" },
  {
    target: ".github/PULL_REQUEST_TEMPLATE.md",
    template: "core/.github/PULL_REQUEST_TEMPLATE.md",
    kind: "file",
  },
  {
    target: ".github/ISSUE_TEMPLATE/bug_report.yml",
    template: "core/.github/ISSUE_TEMPLATE/bug_report.yml",
    kind: "file",
  },
  {
    target: ".github/ISSUE_TEMPLATE/feature_request.yml",
    template: "core/.github/ISSUE_TEMPLATE/feature_request.yml",
    kind: "file",
  },
  {
    target: ".github/ISSUE_TEMPLATE/config.yml",
    template: "core/.github/ISSUE_TEMPLATE/config.yml",
    kind: "file",
  },
  {
    target: ".github/dependabot.yml",
    template: "core/.github/dependabot.yml",
    kind: "file",
  },
  {
    target: ".github/workflows/pr-scope.yml",
    template: "core/.github/workflows/pr-scope.yml",
    kind: "file",
  },
  {
    target: ".github/workflows/ci.yml",
    template: "core/.github/workflows/ci.yml",
    kind: "file",
  },
  { target: ".coderabbit.yaml", template: "core/.coderabbit.yaml", kind: "file" },
  {
    target: "scripts/pr-scope-selftest.mjs",
    template: "core/scripts/pr-scope-selftest.mjs",
    kind: "file",
    executable: true,
  },
  {
    target: "scripts/check-workflow.sh",
    template: "core/scripts/check-workflow.sh",
    kind: "file",
    executable: true,
  },
  {
    target: "scripts/verify.sh",
    template: "core/scripts/verify.sh",
    kind: "file",
    executable: true,
  },
  {
    target: "scripts/secret-scan.mjs",
    template: "core/scripts/secret-scan.mjs",
    kind: "file",
    executable: true,
  },
  {
    target: "docs/definition-of-done.md",
    template: "core/docs/definition-of-done.md",
    kind: "file",
  },
  {
    target: "docs/workflow-plan.md",
    template: "core/docs/workflow-plan.md",
    kind: "file",
  },
  {
    target: "docs/agent-local.example.md",
    template: "core/docs/agent-local.example.md",
    kind: "file",
  },
  {
    target: "docs/operations/repository-security.md",
    template: "core/docs/operations/repository-security.md",
    kind: "file",
  },
];

export const CORE_LINE_TARGETS = [
  {
    target: ".gitignore",
    comment: "# workflow-kit managed: local machine policy (untracked)",
    lines: [".agent-local.md"],
  },
];

export const BLOCK_START = "<!-- workflow-kit:start -->";
export const BLOCK_END = "<!-- workflow-kit:end -->";

export const OPTIONAL_TEMPLATES = [
  "core/optional/CONTRIBUTING.md",
  "core/optional/CODE_OF_CONDUCT.md",
  "core/optional/LICENSE",
  "core/optional/CHANGELOG.md",
  "core/optional/docs/adr/0000-template.md",
  "core/optional/docs/release-process.md",
];

export const FUTURE_ADAPTERS = [
  "next-dashboard",
  "postgres-api",
  "rust",
  "go",
  "python",
  "docker/deploy",
];
