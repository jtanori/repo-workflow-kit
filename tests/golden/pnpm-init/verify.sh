#!/usr/bin/env bash
# The full acceptance gate. Run before opening a PR.
#   pnpm verify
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

step() { printf '\n> %s\n' "$1"; }

step 'Typecheck'
pnpm typecheck

step 'Lint'
pnpm lint

step 'Tests'
pnpm test

step 'Build'
pnpm build

step "workflow checks"
./scripts/check-workflow.sh

echo ""
echo "✓ all checks passed"
