#!/usr/bin/env bash
# The full acceptance gate. Run before opening a PR.
#   ./scripts/verify.sh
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

step 'Tests'
node --test tests/*.test.mjs

step 'Secret scan'
node scripts/secret-scan.mjs

step "workflow checks"
./scripts/check-workflow.sh

echo ""
echo "✓ all checks passed"
