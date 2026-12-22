#!/usr/bin/env bash
# Linux twin of scripts/daily_export.ps1 (kept; same guards, same contract).
#
# Daily export of the Weird Wall / Ledger figures into site/listen/, then commit and push.
# Consumer: brokenbranch.dev/listen/ via the site's daily mirror-pull (07:17 UTC). On Linux it
# runs from scripts/systemd/seti-listen-export.timer, which is shipped DISABLED: nothing exists
# to export until Plan A's survey runner writes <staging>/state/survey.sqlite, and the timer is
# enabled only on Ben's go-live OK (Plan B, B7 step 2).
#
#   scripts/daily_export.sh [--no-push] [--no-export] [--dry-run] [--db PATH]
#
#   --dry-run   export into a temp dir (never site/listen/), print the counts and what the
#               git steps would do; no commit, no fetch, no push. Safe anywhere.
#   --db PATH   survey database (default: <staging>/state/survey.sqlite).
#
# It runs unattended against a PUBLIC repo, so it refuses to push anything but its own kind
# of commit: it must be on main, and every commit main is ahead of origin/main by may touch
# site/listen/ only. A review note, a seal or a work-in-progress commit sitting on main stops
# the push (the export commit stays local) instead of going public at dawn. Best run from a
# dedicated clone that nobody works in; an IN-USE.md at the repo root (someone is working
# here) also stops it.
#
# Staging root (survey/paths.py): $SETI_STAGING, else ${XDG_DATA_HOME:-~/.local/share}/seti-hunter.
# The interpreter is the staging venv, never a bare `python`.
set -euo pipefail

NO_PUSH=0 NO_EXPORT=0 DRY_RUN=0 DB=""
while [ $# -gt 0 ]; do
  case "$1" in
    --no-push) NO_PUSH=1 ;;
    --no-export) NO_EXPORT=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --db) DB="${2:?--db needs a path}"; shift ;;
    -h|--help) sed -n '2,24p' "$0"; exit 0 ;;
    *) echo "daily_export: unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

die() { echo "daily_export: $*" >&2; exit 1; }

REPO="$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
STAGING="${SETI_STAGING:-${XDG_DATA_HOME:-$HOME/.local/share}/seti-hunter}"
PY="$STAGING/venv/bin/python"
DB="${DB:-$STAGING/state/survey.sqlite}"
export PYTHONIOENCODING=utf-8 PYTHONUTF8=1
cd "$REPO"

[ -x "$PY" ] || die "no venv interpreter at $PY (create it: uv venv --python 3.12 $STAGING/venv && uv pip install -r requirements.txt)"

branch="$(git rev-parse --abbrev-ref HEAD)"
[ "$branch" = "main" ] || die "daily export runs on main only (this checkout is on '$branch')"
[ ! -e IN-USE.md ] || die "IN-USE.md present: someone is working in this checkout; run from a dedicated clone"

if [ "$DRY_RUN" = 1 ]; then
  [ -f "$DB" ] || die "dry-run: no survey database at $DB (Plan A's runner creates it; pass --db to point elsewhere)"
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  echo "daily_export (dry-run): exporting $DB into $tmp/listen/figures"
  "$PY" -m survey.figures_export --db "$DB" --out "$tmp/listen/figures" || die "figures_export failed ($?)"
  echo "daily_export (dry-run): would run: git add site/listen; git commit -m \"listen: daily export $(date -u +%F)\"" \
       "-- site/listen (only if changed)"
  [ "$NO_PUSH" = 1 ] || echo "daily_export (dry-run): would fetch origin main, refuse if any commit ahead touches files" \
                              "outside site/listen/, else push HEAD:main"
  exit 0
fi

if [ "$NO_EXPORT" = 0 ]; then
  [ -f "$DB" ] || die "no survey database at $DB (Plan A's runner creates it)"
  "$PY" -m survey.figures_export --db "$DB" --out site/listen/figures || die "figures_export failed ($?)"
fi

git add site/listen
if ! git diff --cached --quiet -- site/listen; then
  git commit -m "listen: daily export $(date -u +%F)" -- site/listen || die "git commit failed"
else
  echo "listen: nothing new today"
fi
[ "$NO_PUSH" = 0 ] || exit 0

git fetch --quiet origin main || die "git fetch failed"
mapfile -t ahead < <(git log --format= --name-only origin/main..HEAD | grep -v '^$' || true)
outside=()
for f in "${ahead[@]}"; do
  case "$f" in site/listen/*) ;; *) outside+=("$f") ;; esac
done
if [ "${#outside[@]}" -gt 0 ]; then
  die "refusing to push: commits ahead of origin/main touch files outside site/listen/: ${outside[*]}"
fi
if [ "${#ahead[@]}" -eq 0 ]; then echo "listen: nothing to push"; exit 0; fi
git push origin HEAD:main || die "git push failed"
