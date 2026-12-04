#!/usr/bin/env bash
# scripts/sync-website-data.sh — Sync website/data/ from authoritative source files.
#
# Run from the project root:  aiw sync             (sync this repo's website/data/)
# This command only updates the local website/data mirror. It never contacts or
# writes to an external repository.
#
# The website reads from website/data/ at build time. This script keeps that
# directory in sync with the source-of-truth files in the project root.
#
# Syncs:
#   skills/index.yaml              → website/data/skills/index.yaml
#   skills/registry.json           → website/data/skills/registry.json
#   skills/graph/skill-graph.yaml  → website/data/skills/graph/skill-graph.yaml
#   skills/pipelines/              → website/data/skills/pipelines/  (all *.json)
#   docs/changelog.md              → website/data/docs/changelog.md
#   opencode.json                  → website/data/opencode.json
#   config/agent-runtime-catalog.json → website/data/agent-runtimes.json
#   config/onboarding-o0-contract.json → website/data/onboarding-o0.json
#   config/onboarding-o2-contract.json → website/data/onboarding-o2.json
#   config/onboarding-o2-policy.json → website/data/onboarding-o2-policy.json
#   config/onboarding-o3-contract.json → website/data/onboarding-o3.json
#   config/onboarding-o3-policy.json → website/data/onboarding-o3-policy.json
#   config/onboarding-o4-contract.json → website/data/onboarding-o4.json
#   config/onboarding-o4-policy.json → website/data/onboarding-o4-policy.json
#   config/onboarding-o5-contract.json → website/data/onboarding-o5.json
#   config/onboarding-o5-policy.json → website/data/onboarding-o5-policy.json
#   config/onboarding-o5-state-schema.json → website/data/onboarding-o5-state-schema.json
#   config/onboarding-o6-contract.json → website/data/onboarding-o6.json
#   config/onboarding-o6-policy.json → website/data/onboarding-o6-policy.json
#   config/onboarding-o6-state-schema.json → website/data/onboarding-o6-state-schema.json
#   config/onboarding-o6-trust-root-schema.json → website/data/onboarding-o6-trust-root-schema.json
#   config/runtime-attestation-o6-catalog.json → website/data/runtime-attestation-o6-catalog.json
#   config/runtime-attestation-o6-catalog-schema.json → website/data/runtime-attestation-o6-catalog-schema.json
#   config/onboarding-o7-contract.json → website/data/onboarding-o7.json
#   config/onboarding-o7-policy.json → website/data/onboarding-o7-policy.json
#   config/onboarding-o7-state-schema.json → website/data/onboarding-o7-state-schema.json
#   config/verifier-adapter-o7-catalog.json → website/data/verifier-adapter-o7-catalog.json
#   config/verifier-adapter-o7-catalog-schema.json → website/data/verifier-adapter-o7-catalog-schema.json
#   config/runtime-installer-catalog.json → website/data/runtime-installer-catalog.json
#   config/runtime-installer-catalog-schema.json → website/data/runtime-installer-catalog-schema.json
#   config/toolchain-manifest.json → website/data/toolchain.json
#   config/toolchain-policy.json → website/data/toolchain-policy.json
#   .agents/skills/              → website/data/.agents/skills/  (all SKILL.md)
#
#   NOTE (P0): website/data/.agents/skills/ is GENERATED NON-EXECUTABLE website
#   data for the companion website repo (skill detail pages). It is a byte copy
#   produced solely by this script — never hand-edited, never a runtime skill
#   source. No AI runtime discovers website/data/ as a skill root at normal
#   working directories; the canonical executable body remains
#   .agents/skills/<name>/SKILL.md (one per portable skill).
#   website/data/site-content.json → (already in website/data/, synced via rsync)
#
# Flags:
#   --dry-run    Show what would be synced without writing anything
#   --check      Exit 1 if any file is out of sync

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Load shared utilities
# shellcheck source=scripts/lib/common.sh
source "$ROOT/scripts/lib/common.sh"

DATA_DIR="${AIW_SYNC_DATA_DIR:-$ROOT/website/data}"
DRY_RUN=false
CHECK_MODE=false
TEST_DELETION=false
SYNCED=0
UP_TO_DATE=0
ERRORS=0

for arg in "$@"; do
  case "$arg" in
    --dry-run)  DRY_RUN=true       ;;
    --check)    CHECK_MODE=true    ;;
    --website|--push) echo "Remote publishing is not supported; this command only updates the local mirror." >&2; exit 2 ;;
    --test-deletion) TEST_DELETION=true  ;;
    --help|-h)
      echo "Usage: $0 [--dry-run] [--check] [--test-deletion]"
      echo "  --dry-run    Show what would be synced without writing anything"
      echo "  --check      Exit 1 if any file is out of sync"
      echo "  --test-deletion Run an isolated stale-file deletion regression test"
      exit 0
      ;;
  esac
done

banner "Sync Website Data"

if [[ "$DRY_RUN" == "true" ]]; then
  info "Dry-run mode — no files will be written"
elif [[ "$CHECK_MODE" == "true" ]]; then
  info "Check mode — will exit 1 if any file is out of sync"
fi

# ── Pre-sync: patch site-content.json with live-derived counts ────────────────
if command -v node &>/dev/null; then
  header "Auto-patch site-content.json (live counts)"
  if [[ "$CHECK_MODE" == "true" || "$DRY_RUN" == "true" ]]; then
    node "$ROOT/scripts/patch-site-content.js" --check --site-content "$DATA_DIR/site-content.json"
  else
    node "$ROOT/scripts/patch-site-content.js" --site-content "$DATA_DIR/site-content.json"
  fi
fi

# ── Guard: website/data must exist ────────────────────────────────────────────
if [[ ! -d "$DATA_DIR" ]]; then
  warn "website/data/ not found — skipping sync"
  echo "  Expected path: $DATA_DIR"
  echo "  The local website data mirror is optional; no remote checkout is required."
  exit 0
fi

# ── Helper: sync a single file ─────────────────────────────────────────────────
sync_file() {
  local src="$1"
  local dst="$2"

  if [[ ! -f "$src" ]]; then
    fail "Source not found: $src"
    ERRORS=$((ERRORS+1))
    return
  fi

  if [[ "$CHECK_MODE" != "true" && "$DRY_RUN" != "true" ]]; then
    mkdir -p "$(dirname "$dst")"
  fi

  if [[ -f "$dst" ]] && cmp -s "$src" "$dst"; then
    info "Up to date: ${src#"$ROOT/"}"
    UP_TO_DATE=$((UP_TO_DATE+1))
    return
  fi

  if [[ "$DRY_RUN" == "true" ]] || [[ "$CHECK_MODE" == "true" ]]; then
    if [[ "$CHECK_MODE" == "true" ]]; then
      fail "Out of sync: ${src#"$ROOT/"} → ${dst#"$ROOT/"}"
    else
      ok "Would sync: ${src#"$ROOT/"} → ${dst#"$ROOT/"}"
    fi
    SYNCED=$((SYNCED+1))
  else
    cp "$src" "$dst"
    ok "Synced: ${src#"$ROOT/"} → ${dst#"$ROOT/"}"
    SYNCED=$((SYNCED+1))
  fi
}

# ── Helper: sync a directory (recursive copy of matching files) ────────────────
sync_dir() {
  local src_dir="$1"
  local dst_dir="$2"
  local pattern="${3:-*}"

  if [[ ! -d "$src_dir" ]]; then
    warn "Source directory not found: $src_dir — skipping"
    return
  fi

  if [[ "$CHECK_MODE" != "true" && "$DRY_RUN" != "true" ]]; then
    mkdir -p "$dst_dir"
  fi

  while IFS= read -r -d '' src_file; do
    rel="${src_file#"$src_dir/"}"
    dst_file="$dst_dir/$rel"
    sync_file "$src_file" "$dst_file"
  done < <(find "$src_dir" -name "$pattern" -type f -print0 2>/dev/null || true)

  # Remove destination files that no longer exist in the authoritative source.
  # This prevents deleted skills or pipelines from remaining in website/data/.
  if [[ -d "$dst_dir" ]]; then
    while IFS= read -r -d '' dst_file; do
      rel="${dst_file#"$dst_dir/"}"
      base="$(basename "$dst_file")"
      case "$base" in
        $pattern) ;;
        *) continue ;;
      esac
      if [[ ! -f "$src_dir/$rel" ]]; then
        if [[ "$CHECK_MODE" == "true" ]]; then
          fail "Stale mirror file: ${dst_file#"$ROOT/"}"
          SYNCED=$((SYNCED+1))
        elif [[ "$DRY_RUN" == "true" ]]; then
          info "Would remove stale: ${dst_file#"$ROOT/"}"
          SYNCED=$((SYNCED+1))
        else
          rm -f "$dst_file"
          ok "Removed stale: ${dst_file#"$ROOT/"}"
          SYNCED=$((SYNCED+1))
        fi
      fi
    done < <(find "$dst_dir" -type f -print0 2>/dev/null || true)
    if [[ "$CHECK_MODE" != "true" && "$DRY_RUN" != "true" ]]; then
      find "$dst_dir" -depth -type d -empty -delete 2>/dev/null || true
    fi
  fi
}

# ── Regression: deletion semantics ─────────────────────────────────────────────
run_deletion_test() {
  local test_root check_log sync_log
  test_root="$(mktemp -d -t aiw-sync-test.XXXXXX)"
  check_log="$(mktemp)"
  sync_log="$(mktemp)"

  cp -a "$DATA_DIR/." "$test_root/"
  mkdir -p "$test_root/skills/pipelines"
  printf '%s\n' '{"stale":true}' > "$test_root/skills/pipelines/__batch2_stale__.json"

  if AIW_SYNC_DATA_DIR="$test_root" "$0" --check >"$check_log" 2>&1; then
    cat "$check_log"
    rm -rf "$test_root" "$check_log" "$sync_log"
    fail "Deletion regression test did not detect the injected stale file"
    return 1
  fi

  AIW_SYNC_DATA_DIR="$test_root" "$0" >"$sync_log" 2>&1
  if [[ -e "$test_root/skills/pipelines/__batch2_stale__.json" ]]; then
    cat "$sync_log"
    rm -rf "$test_root" "$check_log" "$sync_log"
    fail "Deletion regression test did not remove the injected stale file"
    return 1
  fi

  if ! AIW_SYNC_DATA_DIR="$test_root" "$0" --check >"$check_log" 2>&1; then
    cat "$check_log"
    rm -rf "$test_root" "$check_log" "$sync_log"
    fail "Deletion regression test left the temporary mirror out of sync"
    return 1
  fi

  rm -rf "$test_root" "$check_log" "$sync_log"
  ok "Deletion regression test: stale mirror files are detected and removed"
}

if [[ "$TEST_DELETION" == "true" ]]; then
  header "Deletion regression test"
  run_deletion_test
  exit $?
fi

# ── Sync: skills/ root files ──────────────────────────────────────────────────
header "Skills registry files"
sync_file "$ROOT/skills/index.yaml"             "$DATA_DIR/skills/index.yaml"
sync_file "$ROOT/skills/integrations.json"      "$DATA_DIR/skills/integrations.json"
sync_file "$ROOT/skills/registry.json"          "$DATA_DIR/skills/registry.json"
sync_file "$ROOT/skills/graph/skill-graph.yaml" "$DATA_DIR/skills/graph/skill-graph.yaml"

# ── Sync: pipeline JSON files ─────────────────────────────────────────────────
header "Pipeline templates"
sync_dir "$ROOT/skills/pipelines" "$DATA_DIR/skills/pipelines" "*.json"

# ── Sync: docs/changelog.md ───────────────────────────────────────────────────
header "Documentation"
sync_file "$ROOT/docs/changelog.md" "$DATA_DIR/docs/changelog.md"

# ── Sync: root opencode.json ──────────────────────────────────────────────────
header "opencode.json"
sync_file "$ROOT/opencode.json" "$DATA_DIR/opencode.json"

# ── Sync: agent-neutral onboarding contracts ───────────────────────────────────
header "Agent runtime and onboarding contracts"
sync_file "$ROOT/config/agent-runtime-catalog.json" "$DATA_DIR/agent-runtimes.json"
sync_file "$ROOT/config/onboarding-o0-contract.json" "$DATA_DIR/onboarding-o0.json"
sync_file "$ROOT/config/onboarding-o2-contract.json" "$DATA_DIR/onboarding-o2.json"
sync_file "$ROOT/config/onboarding-o2-policy.json" "$DATA_DIR/onboarding-o2-policy.json"
sync_file "$ROOT/config/onboarding-o3-contract.json" "$DATA_DIR/onboarding-o3.json"
sync_file "$ROOT/config/onboarding-o3-policy.json" "$DATA_DIR/onboarding-o3-policy.json"
sync_file "$ROOT/config/onboarding-o4-contract.json" "$DATA_DIR/onboarding-o4.json"
sync_file "$ROOT/config/onboarding-o4-policy.json" "$DATA_DIR/onboarding-o4-policy.json"
sync_file "$ROOT/config/onboarding-o5-contract.json" "$DATA_DIR/onboarding-o5.json"
sync_file "$ROOT/config/onboarding-o5-policy.json" "$DATA_DIR/onboarding-o5-policy.json"
sync_file "$ROOT/config/onboarding-o5-state-schema.json" "$DATA_DIR/onboarding-o5-state-schema.json"
sync_file "$ROOT/config/onboarding-o6-contract.json" "$DATA_DIR/onboarding-o6.json"
sync_file "$ROOT/config/onboarding-o6-policy.json" "$DATA_DIR/onboarding-o6-policy.json"
sync_file "$ROOT/config/onboarding-o6-state-schema.json" "$DATA_DIR/onboarding-o6-state-schema.json"
sync_file "$ROOT/config/onboarding-o6-trust-root-schema.json" "$DATA_DIR/onboarding-o6-trust-root-schema.json"
sync_file "$ROOT/config/runtime-attestation-o6-catalog.json" "$DATA_DIR/runtime-attestation-o6-catalog.json"
sync_file "$ROOT/config/runtime-attestation-o6-catalog-schema.json" "$DATA_DIR/runtime-attestation-o6-catalog-schema.json"
sync_file "$ROOT/config/onboarding-o7-contract.json" "$DATA_DIR/onboarding-o7.json"
sync_file "$ROOT/config/onboarding-o7-policy.json" "$DATA_DIR/onboarding-o7-policy.json"
sync_file "$ROOT/config/onboarding-o7-state-schema.json" "$DATA_DIR/onboarding-o7-state-schema.json"
sync_file "$ROOT/config/verifier-adapter-o7-catalog.json" "$DATA_DIR/verifier-adapter-o7-catalog.json"
sync_file "$ROOT/config/verifier-adapter-o7-catalog-schema.json" "$DATA_DIR/verifier-adapter-o7-catalog-schema.json"
sync_file "$ROOT/config/runtime-installer-o5-catalog.json" "$DATA_DIR/runtime-installer-o5-catalog.json"
sync_file "$ROOT/config/runtime-installer-o5-catalog-schema.json" "$DATA_DIR/runtime-installer-o5-catalog-schema.json"
sync_file "$ROOT/config/runtime-installer-catalog.json" "$DATA_DIR/runtime-installer-catalog.json"
sync_file "$ROOT/config/runtime-installer-catalog-schema.json" "$DATA_DIR/runtime-installer-catalog-schema.json"
sync_file "$ROOT/config/toolchain-manifest.json" "$DATA_DIR/toolchain.json"
sync_file "$ROOT/config/toolchain-policy.json" "$DATA_DIR/toolchain-policy.json"

# ── Sync: .agents/skills/ SKILL.md files ────────────────────────────────────
header "Skill files (.agents/skills/)"
sync_dir "$ROOT/.agents/skills" "$DATA_DIR/.agents/skills" "SKILL.md"

# ── Summary ───────────────────────────────────────────────────────────────────
echo
echo -e "${BOLD}════════════════════════════════════════${NC}"
if [[ "$CHECK_MODE" == "true" ]]; then
  if [[ "$SYNCED" -gt 0 ]] || [[ "$ERRORS" -gt 0 ]]; then
    echo -e "  ${RED}${BOLD}Sync check FAILED${NC} — $SYNCED file(s) out of sync, $ERRORS source file(s) missing"
    echo "  Run 'make sync' to update website/data/"
    echo -e "${BOLD}════════════════════════════════════════${NC}"
    exit 1
  else
    echo -e "  ${GREEN}${BOLD}Sync check PASSED${NC} — all $UP_TO_DATE file(s) are up to date"
  fi
elif [[ "$DRY_RUN" == "true" ]]; then
  echo -e "  Dry-run: $SYNCED file(s) would be synced, $UP_TO_DATE already up to date"
else
  if [[ "$SYNCED" -gt 0 ]]; then
    echo -e "  ${GREEN}Sync complete${NC} — $SYNCED file(s) updated, $UP_TO_DATE already up to date"
    echo
    echo "  Tip: commit website/data/ changes along with the source files"
  else
    echo -e "  ${GREEN}Nothing to sync${NC} — all $UP_TO_DATE file(s) are up to date"
  fi
fi
echo -e "${BOLD}════════════════════════════════════════${NC}"
echo

[[ "$ERRORS" -eq 0 ]]
