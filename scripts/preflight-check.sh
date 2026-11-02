#!/usr/bin/env bash
# Local preflight gate. Runs without a remote repository or hosted runner.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

run_check() {
  local name="$1"
  shift
  printf '\n== %s ==\n' "$name"
  "$@"
}

run_check "Canonical JSON" python3 scripts/canonical-json.py --check
run_check "Component regressions" make test-components
run_check "Governance policies" bash tests/test-governance-policies.sh
run_check "Workflow state" bash tests/test-workflow-p2.sh
run_check "Execution kernel" bash tests/test-execution-kernel.sh
run_check "MCP projections" bash tests/test-mcp-projections.sh
run_check "Local website mirror" bash scripts/sync-website-data.sh --check
run_check "Diff integrity" git diff --check

echo "LOCAL PREFLIGHT: all checks passed. No remote operations were performed."
