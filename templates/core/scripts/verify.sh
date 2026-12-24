#!/usr/bin/env bash
# The full acceptance gate. Run before opening a PR.
#   {{verifyCommandDisplay}}
#
# This is the single definition of the gate: CI
# (.github/workflows/ci.yml) runs the same steps. Never let local and CI
# diverge — if you add a gate, update .workflow-kit.json and run
# `workflow-kit sync`. scripts/check-workflow.sh enforces parity.
#
# Honesty rule: a skipped check is reported as SKIPPED, never as passed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

{{#if verifyEnvSetup}}# --- deterministic test environment (same throwaway values as CI) -----------
{{verifyEnvSetup}}

{{/if}}step() { printf '\n> %s\n' "$1"; }

{{#if verifyCommands}}{{#each verifyCommands}}step {{nameShell}}
{{run}}

{{/each}}{{else}}echo "No verifyCommands configured in .workflow-kit.json." >&2
echo "Set verifyCommands and run: workflow-kit sync" >&2
exit 1

{{/if}}step "workflow checks"
./scripts/check-workflow.sh

echo ""
echo "✓ all checks passed"
