#!/usr/bin/env bash
# tests/test-opencode-discovery.sh — P0 OpenCode discovery compatibility (Case B).
#
# Proves:
#   1. `.agents/skills/` holds all canonical skills (count == index.yaml).
#   2. `.opencode/skills/` holds NO independently maintained skill bodies
#      (absent entirely, or a symlink — never a physical directory with SKILL.md).
#   3. Every `opencode.json` agent skill path resolves to `.agents/skills/` on disk.
#   4. No duplicate executable bodies per skill ID across discovery roots
#      (`.agents/skills`, `.opencode/skills`, `.claude/skills`).
#      Invariant: ONE CANONICAL EXECUTABLE BODY per portable skill.
#      website/data/.agents/skills/ is generated non-executable publication
#      data (not a discovery root) and is excluded here by design.
#   5. No unsupported CLI command is assumed to enumerate skills. OpenCode's
#      public debug command currently has agents/config/heap-dump/paths, but no
#      skill-listing subcommand. Repository filesystem invariants remain the
#      deterministic source for skill inventory validation.
#
# Evidence basis: artifacts/p0-opencode-discovery/SUMMARY.md
#   (opencode 1.18.32: baseline 123 unique/0 dupes via .agents; symlink trial
#   123 unique/0 dupes but 70/51 ambiguous source split → Case B selected).
#
# Exit 0 on pass, non-zero on fail. Deterministic, no network, no secrets.

set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PASS=0
FAIL=0
_ok()   { echo "  PASS: $1"; PASS=$((PASS+1)); }
_fail() { echo "  FAIL: $1"; FAIL=$((FAIL+1)); }

echo "=== OpenCode discovery compatibility (P0 Case B) ==="

# 1. Canonical count parity
INDEX_COUNT=$(grep -c "^- id:" skills/index.yaml || echo 0)
DIR_COUNT=$(find .agents/skills -mindepth 1 -maxdepth 1 \( -type d -o -type l \) 2>/dev/null | wc -l | tr -d ' ')
INTEGRATION_COUNT=0
if INTEGRATION_COUNT=$(node scripts/skill-inventory.js --integration-count); then
  _ok "canonical and integration inventory validates"
else
  _fail "canonical and integration inventory is invalid"
  INTEGRATION_COUNT=0
fi
echo "  index.yaml entries : $INDEX_COUNT"
echo "  integration workflows : $INTEGRATION_COUNT"
echo "  .agents/skills/    : $DIR_COUNT"
if [[ "$INDEX_COUNT" -gt 0 && "$((INDEX_COUNT+INTEGRATION_COUNT))" -eq "$DIR_COUNT" ]]; then
  _ok "canonical count parity ($INDEX_COUNT portable + $INTEGRATION_COUNT integration workflows)"
else
  _fail "count mismatch — index.yaml ($INDEX_COUNT) vs .agents/skills/ ($DIR_COUNT)"
fi

# 2. No physical .opencode/skills bodies
if [[ ! -e ".opencode/skills" ]]; then
  _ok ".opencode/skills absent (sole discoverable path is .agents/skills/)"
elif [[ -L ".opencode/skills" ]]; then
  _fail ".opencode/skills is a symlink — Case B forbids the shim (remove it)"
else
  BODIES=$(find .opencode/skills -name "SKILL.md" 2>/dev/null | wc -l | tr -d ' ')
  if [[ "$BODIES" -eq 0 ]]; then
    _ok ".opencode/skills exists but holds no SKILL.md bodies"
  else
    _fail ".opencode/skills holds $BODIES independently maintained bodies (invariant: one canonical body per skill)"
  fi
fi

# 3. opencode.json paths resolve under .agents/skills/
if command -v node &>/dev/null; then
  MISSING=$(node -e "
    const fs = require('fs');
    const cfg = JSON.parse(fs.readFileSync('opencode.json', 'utf8'));
    const missing = [];
    for (const agent of Object.values(cfg.agent || {})) {
      const paths = [];
      if (agent.skill)  paths.push(agent.skill);
      if (agent.skills) paths.push(...agent.skills);
      for (const p of paths) {
        if (!p.startsWith('.agents/skills/')) missing.push('NON_CANONICAL:' + p);
        else if (!fs.existsSync(p)) missing.push('MISSING:' + p);
      }
    }
    missing.forEach(m => console.log(m));
  " 2>/dev/null || true)
  if [[ -z "$MISSING" ]]; then
    _ok "all opencode.json skill paths canonical (.agents/skills/) and on disk"
  else
    while IFS= read -r line; do _fail "$line"; done <<< "$MISSING"
  fi
else
  echo "  SKIP: node unavailable — cannot verify opencode.json paths"
fi

# 4. No duplicate bodies across discovery roots (by skill dir name)
TMP_DUPES=$(mktemp)
{
  [[ -d ".agents/skills" ]] && find .agents/skills -mindepth 1 -maxdepth 1 -type d -exec basename {} \; 2>/dev/null
} | sort | uniq -d > "$TMP_DUPES" || true
# Cross-root check: same skill name with a physical SKILL.md in more than one root
CROSS=0
for root in ".opencode/skills" ".claude/skills"; do
  if [[ -d "$root" && ! -L "$root" ]]; then
    while IFS= read -r d; do
      name=$(basename "$d")
      if [[ -f ".agents/skills/$name/SKILL.md" && -f "$d/SKILL.md" ]]; then
        # Allow Claude symlinks (they resolve into .agents); flag only real duplicate bodies
        if [[ ! -L "$d" && ! -L "$d/SKILL.md" ]]; then
          echo "  FAIL: duplicate body for '$name' in $root + .agents/skills/"
          CROSS=$((CROSS+1))
        fi
      fi
    done < <(find "$root" -mindepth 1 -maxdepth 1 -type d 2>/dev/null || true)
  fi
done
if [[ "$CROSS" -eq 0 ]]; then
  _ok "one canonical executable body per portable skill (no cross-root duplicate bodies)"
else
  FAIL=$((FAIL+CROSS))
fi
rm -f "$TMP_DUPES"

# 5. Inspect the installed public CLI without invoking an unsupported skill
# subcommand. Confirm project agents load (configuration path), record the CLI's
# supported debug commands, and state plainly that skills discovery itself is
# not exposed as a public CLI probe.
if command -v opencode &>/dev/null; then
  OPENCODE_VERSION="$(opencode --version 2>&1 | head -n 1)"
  if ! OPENCODE_DEBUG_HELP="$(opencode debug --help 2>&1)"; then
    _fail "installed OpenCode $OPENCODE_VERSION debug help failed; inspect CLI/config compatibility"
  elif ! grep -Eq 'agents[[:space:]]+List all agents' <<<"$OPENCODE_DEBUG_HELP" \
    || grep -Eq '^[[:space:]]+skill[[:space:]]' <<<"$OPENCODE_DEBUG_HELP"; then
    _fail "installed OpenCode $OPENCODE_VERSION debug command set changed; update the supported discovery probe"
  elif ! OPENCODE_AGENTS="$(opencode debug agents --standalone 2>/dev/null)"; then
    _fail "installed OpenCode $OPENCODE_VERSION could not load project agent configuration"
  elif ! node -e 'const x=JSON.parse(process.argv[1]); if (!Array.isArray(x) || !x.some(a=>a.id==="analyzer") || !x.some(a=>a.id==="primary")) process.exit(1)' "$OPENCODE_AGENTS"; then
    _fail "installed OpenCode $OPENCODE_VERSION loaded no expected project agents"
  else
    _ok "installed $OPENCODE_VERSION loads project agents; public debug CLI has no skill-listing command (skills discovery remains statically validated)"
  fi
else
  echo "  INFO: OpenCode binary absent; live project-agent config probe skipped; filesystem invariant above remains authoritative"
fi

echo
echo "OpenCode discovery: $PASS passed, $FAIL failed"
[[ "$FAIL" -eq 0 ]]
