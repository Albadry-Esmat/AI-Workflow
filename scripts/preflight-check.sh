#!/usr/bin/env bash
# Local preflight gate. Runs without a remote repository or hosted runner.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# Prefer the already-declared project venv for Python toolchain checks. It is
# disposable, pinned via requirements-dev.txt, and takes precedence over old
# system Python installations (for example Apple's Python 3.9).
if [[ -x "$ROOT/.venv/bin/python3" ]]; then
  export PATH="$ROOT/.venv/bin:$PATH"
fi

run_check() {
  local name="$1"
  shift
  printf '\n== %s ==\n' "$name"
  "$@"
}

run_check "Git >= 2.45.0 (required for --no-lazy-fetch)" node scripts/check-git-version.js
run_check "ripgrep >= 13 (planning evidence prerequisite)" node scripts/check-ripgrep-version.js
run_check "Pinned toolchain" .venv/bin/python scripts/check-toolchain.py --check-only --no-network

run_check "Skill validation" bash scripts/validate-skills.sh
run_check "Runtime parity" bash scripts/validate-runtime-parity.sh
run_check "Documentation links" node scripts/validate-doc-links.js
run_check "Canonical JSON" python3 scripts/canonical-json.py --check
run_check "Website check-mode regression" bash tests/test-website-sync-check.sh
run_check "Component regressions" make test-components
run_check "Governance policies" bash tests/test-governance-policies.sh
run_check "Workflow state" bash tests/test-workflow-p2.sh
run_check "Execution kernel" bash tests/test-execution-kernel.sh
run_check "MCP projections" bash tests/test-mcp-projections.sh
run_check "Local website mirror" bash scripts/sync-website-data.sh --check
run_check "Diff integrity" git diff --check

echo "LOCAL PREFLIGHT: all checks passed. No remote operations were performed."
