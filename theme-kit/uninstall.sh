#!/usr/bin/env bash

set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PATCH_FILE="$KIT_DIR/patches/biomedical-research.patch"
SIGN_SCRIPT="$KIT_DIR/sign-macos-app.sh"
SOURCE_ROOT="${HERMES_SOURCE_ROOT:-${HOME}/.hermes/hermes-agent}"
REBUILD=1

usage() {
  cat <<'EOF'
Remove the Biomedical Research theme from a local Hermes Desktop source tree.

Usage:
  ./uninstall.sh [--source PATH] [--no-build]

Options:
  --source PATH  Hermes Agent source root. Default: ~/.hermes/hermes-agent
  --no-build     Reverse the source patch without rebuilding the desktop app.
  -h, --help     Show this help.
EOF
}

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --source)
      [ "$#" -ge 2 ] || die '--source requires a path'
      SOURCE_ROOT="$2"
      shift 2
      ;;
    --no-build)
      REBUILD=0
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "unknown option: $1"
      ;;
  esac
done

[ -f "$PATCH_FILE" ] || die "patch not found: $PATCH_FILE"
[ -x "$SIGN_SCRIPT" ] || die "macOS signing helper is missing or not executable: $SIGN_SCRIPT"
[ -d "$SOURCE_ROOT/.git" ] || die "not a Hermes Git source tree: $SOURCE_ROOT"

if pgrep -f '/Hermes.app/Contents/MacOS/Hermes' >/dev/null 2>&1; then
  die 'Hermes is running. Quit it completely, then run this uninstaller again.'
fi

if ! git -C "$SOURCE_ROOT" apply --reverse --check "$PATCH_FILE"; then
  die 'the installed source no longer matches this patch; nothing was changed (see .biomedical-theme-backups for recovery)'
fi

git -C "$SOURCE_ROOT" apply --reverse "$PATCH_FILE"
rm -f "$SOURCE_ROOT/.biomedical-theme-installed"
printf 'Removed Biomedical Research source changes.\n'

if [ "$REBUILD" -eq 0 ]; then
  printf 'Desktop rebuild skipped.\n'
  exit 0
fi

DESKTOP_ROOT="$SOURCE_ROOT/apps/desktop"
[ -d "$DESKTOP_ROOT/node_modules" ] || die 'desktop dependencies are missing; source was reverted, but the app was not rebuilt'

printf 'Rebuilding stock Hermes Desktop...\n'
npm --prefix "$DESKTOP_ROOT" run build
CSC_IDENTITY_AUTO_DISCOVERY=false npm --prefix "$DESKTOP_ROOT" run builder -- --dir

if [ "$(uname -s)" = 'Darwin' ]; then
  APP_PATH=''
  for candidate in \
    "$DESKTOP_ROOT/release/mac-arm64/Hermes.app" \
    "$DESKTOP_ROOT/release/mac/Hermes.app"
  do
    if [ -d "$candidate" ]; then
      APP_PATH="$candidate"
      break
    fi
  done
  [ -n "$APP_PATH" ] || die 'build succeeded, but the packaged Hermes.app was not found'
  "$SIGN_SCRIPT" "$APP_PATH" "$DESKTOP_ROOT"
fi

printf 'Uninstall complete.\n'
