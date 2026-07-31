#!/usr/bin/env bash

set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PATCH_FILE="$KIT_DIR/patches/biomedical-research.patch"
LEGACY_PATCH_FILES=(
  "$KIT_DIR/patches/biomedical-research-v10.patch"
  "$KIT_DIR/patches/biomedical-research-v9.patch"
  "$KIT_DIR/patches/biomedical-research-v8.patch"
  "$KIT_DIR/patches/biomedical-research-v7.patch"
  "$KIT_DIR/patches/biomedical-research-v6.patch"
  "$KIT_DIR/patches/biomedical-research-v5.patch"
  "$KIT_DIR/patches/biomedical-research-v4.patch"
  "$KIT_DIR/patches/biomedical-research-v3.patch"
  "$KIT_DIR/patches/biomedical-research-v2.patch"
  "$KIT_DIR/patches/biomedical-research-v1.patch"
)
SIGN_SCRIPT="$KIT_DIR/sign-macos-app.sh"
SOURCE_ROOT="${HERMES_SOURCE_ROOT:-${HOME}/.hermes/hermes-agent}"
HERMES_PROFILE_HOME="${HERMES_HOME:-${HOME}/.hermes}"
GNT_PLUGIN_ROOT="$KIT_DIR/plugins/gnt-pipeline"
CANVAS_PLUGIN_ROOT="$KIT_DIR/plugins/canvas-artifact"
PIPELINE_URL="${GNT_PIPELINE_URL:-http://10.49.35.235:9809}"
CREATE_ZIP=0
SKIP_PACKAGE=0
SKIP_PLUGIN=0

usage() {
  cat <<'EOF'
Install the Biomedical Research theme into a local Hermes Desktop source tree.

Usage:
  ./install.sh [--source PATH] [--pipeline-url URL] [--zip] [--build-only] [--skip-plugin]

Options:
  --source PATH  Hermes Agent source root. Default: ~/.hermes/hermes-agent
  --pipeline-url URL
                 GNT Pipeline origin. Default: http://10.49.35.235:9809
  --zip          Also create a distributable macOS app zip in theme-kit/dist.
  --build-only   Apply/verify the patch and build renderer files, but do not pack the app.
  --skip-plugin  Do not install or enable the bundled Canvas Artifact and GNT Pipeline plugins.
  -h, --help     Show this help.

Environment:
  HERMES_SOURCE_ROOT  Alternative to --source.
  HERMES_HOME         Hermes profile/data directory. Default: ~/.hermes
  GNT_PIPELINE_URL    Alternative to --pipeline-url.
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
    --zip)
      CREATE_ZIP=1
      shift
      ;;
    --pipeline-url)
      [ "$#" -ge 2 ] || die '--pipeline-url requires a URL'
      PIPELINE_URL="$2"
      shift 2
      ;;
    --build-only)
      SKIP_PACKAGE=1
      shift
      ;;
    --skip-plugin)
      SKIP_PLUGIN=1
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
[ "$SKIP_PLUGIN" -eq 1 ] || [ -f "$GNT_PLUGIN_ROOT/scripts/install_plugin.py" ] || die 'bundled GNT Pipeline plugin is missing'
[ "$SKIP_PLUGIN" -eq 1 ] || [ -f "$CANVAS_PLUGIN_ROOT/scripts/install_plugin.py" ] || die 'bundled Canvas Artifact plugin is missing'
[ -d "$SOURCE_ROOT/.git" ] || die "not a Hermes Git source tree: $SOURCE_ROOT"
[ -f "$SOURCE_ROOT/apps/desktop/src/themes/presets.ts" ] || die 'Hermes desktop theme source is missing'
[ -f "$SOURCE_ROOT/apps/desktop/package.json" ] || die 'Hermes desktop package is missing'
command -v git >/dev/null 2>&1 || die 'git is required'
command -v node >/dev/null 2>&1 || die 'Node.js is required'
command -v npm >/dev/null 2>&1 || die 'npm is required'
[ "$SKIP_PLUGIN" -eq 1 ] || command -v python3 >/dev/null 2>&1 || die 'Python 3 is required to install the bundled Hermes plugins'

if pgrep -f '/Hermes.app/Contents/MacOS/Hermes' >/dev/null 2>&1; then
  die 'Hermes is running. Quit it completely, then run this installer again.'
fi

DESKTOP_ROOT="$SOURCE_ROOT/apps/desktop"
BACKUP_BASE="$SOURCE_ROOT/.biomedical-theme-backups"
STATE_FILE="$SOURCE_ROOT/.biomedical-theme-installed"

backup_sources() {
  local stamp backup_dir relative source_file destination_file
  stamp="$(date '+%Y%m%d-%H%M%S')"
  backup_dir="$BACKUP_BASE/$stamp"

  for relative in \
    apps/desktop/electron/main.ts \
    apps/desktop/electron/preload.ts \
    apps/desktop/package.json \
    apps/desktop/scripts/bundle-electron-main.mjs \
    apps/desktop/src/themes/presets.ts \
    apps/desktop/src/styles.css \
    apps/desktop/src/components/Backdrop.tsx \
    apps/desktop/src/components/chat/intro.tsx \
    apps/desktop/src/app/chat/composer/index.tsx \
    apps/desktop/src/app/chat/composer/types.ts \
    apps/desktop/src/app/chat/composer/hooks/use-composer-queue.ts \
    apps/desktop/src/app/chat/hooks/use-composer-actions.ts \
    apps/desktop/src/app/chat/index.tsx \
    apps/desktop/src/app/chat/right-rail/preview-pane.tsx \
    apps/desktop/src/app/chat/right-rail/preview.tsx \
    apps/desktop/src/app/chat/session-tile.tsx \
    apps/desktop/src/app/chat/sidebar/index.tsx \
    apps/desktop/src/app/settings/index.tsx \
    apps/desktop/src/app/settings/primitives.tsx \
    apps/desktop/src/app/settings/model-settings.tsx \
    apps/desktop/src/app/contrib/controller.tsx \
    apps/desktop/src/app/contrib/wiring.tsx \
    apps/desktop/src/app/overlays/overlay-split-layout.tsx \
    apps/desktop/src/components/assistant-ui/thread/assistant-message.tsx \
    apps/desktop/src/components/assistant-ui/thread/message-parts.tsx \
    apps/desktop/src/components/assistant-ui/markdown-text.tsx \
    apps/desktop/src/components/assistant-ui/tool/fallback-model/index.ts \
    apps/desktop/src/components/assistant-ui/tool/fallback.tsx \
    apps/desktop/src/components/chat/preview-attachment.tsx \
    apps/desktop/src/global.d.ts \
    apps/desktop/src/i18n/en.ts \
    apps/desktop/src/i18n/ja.ts \
    apps/desktop/src/i18n/types.ts \
    apps/desktop/src/i18n/zh.ts \
    apps/desktop/src/lib/local-preview.ts \
    apps/desktop/src/lib/markdown-preprocess.ts \
    apps/desktop/src/lib/preview-targets.ts \
    apps/desktop/src/app/session/hooks/use-background-queue-drain.ts \
    apps/desktop/src/app/session/hooks/use-prompt-actions/slash.ts \
    apps/desktop/src/app/session/hooks/use-prompt-actions/submit.ts \
    apps/desktop/src/app/session/hooks/use-prompt-actions/utils.ts \
    apps/desktop/src/components/assistant-ui/thread/file-artifacts.tsx \
    apps/desktop/src/store/composer-queue.ts \
    apps/desktop/src/store/composer.ts \
    apps/desktop/src/store/preview.ts \
    agent/skill_commands.py \
    model_tools.py \
    package-lock.json \
    skills/creative/canvas/SKILL.md \
    skills/creative/canvas/references/component-api.md \
    tui_gateway/server.py
  do
    source_file="$SOURCE_ROOT/$relative"
    destination_file="$backup_dir/$relative"
    if [ -e "$source_file" ]; then
      mkdir -p "$(dirname "$destination_file")"
      cp -p "$source_file" "$destination_file"
    fi
  done

  {
    printf 'backup=%s\n' "$backup_dir"
    printf 'installed_at=%s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
    printf 'source_commit=%s\n' "$(git -C "$SOURCE_ROOT" rev-parse HEAD)"
  } > "$STATE_FILE"

  printf 'Backed up source files to %s\n' "$backup_dir"
}

LEGACY_PATCH_FILE=''
for candidate in "${LEGACY_PATCH_FILES[@]}"; do
  if [ -f "$candidate" ] && git -C "$SOURCE_ROOT" apply --reverse --check "$candidate" >/dev/null 2>&1; then
    LEGACY_PATCH_FILE="$candidate"
    break
  fi
done

if git -C "$SOURCE_ROOT" apply --reverse --check "$PATCH_FILE" >/dev/null 2>&1; then
  printf 'Biomedical Research theme patch is already applied.\n'
elif [ -n "$LEGACY_PATCH_FILE" ]; then
  backup_sources
  git -C "$SOURCE_ROOT" apply --reverse "$LEGACY_PATCH_FILE"

  if ! git -C "$SOURCE_ROOT" apply --check "$PATCH_FILE"; then
    git -C "$SOURCE_ROOT" apply "$LEGACY_PATCH_FILE"
    die 'the legacy theme was restored because the current patch does not match this Hermes source'
  fi

  git -C "$SOURCE_ROOT" apply "$PATCH_FILE"
  printf 'Upgraded Biomedical Research theme, file preview, and Canvas runtime.\n'
else
  if ! git -C "$SOURCE_ROOT" apply --check "$PATCH_FILE"; then
    die 'the patch does not match this Hermes version or overlaps local changes; no files were changed'
  fi

  backup_sources
  git -C "$SOURCE_ROOT" apply "$PATCH_FILE"
  printf 'Applied Biomedical Research theme patch.\n'
fi

CANVAS_SKILL_SOURCE="$SOURCE_ROOT/skills/creative/canvas"
CANVAS_SKILL_DESTINATION="$HERMES_PROFILE_HOME/skills/creative/canvas"
[ -f "$CANVAS_SKILL_SOURCE/SKILL.md" ] || die 'patched Canvas skill source is missing'
printf 'Synchronizing the Canvas skill into the active Hermes profile...\n'
mkdir -p "$CANVAS_SKILL_DESTINATION"
cp -R "$CANVAS_SKILL_SOURCE/." "$CANVAS_SKILL_DESTINATION/"
chmod +x "$CANVAS_SKILL_DESTINATION/scripts/validate-canvas.sh"

if [ "$SKIP_PLUGIN" -eq 0 ]; then
  printf 'Installing and enabling the Canvas Artifact plugin...\n'
  python3 "$CANVAS_PLUGIN_ROOT/scripts/install_plugin.py" \
    --hermes-home "$HERMES_PROFILE_HOME" \
    --force \
    --enable

  printf 'Installing and enabling the GNT Pipeline plugin...\n'
  python3 "$GNT_PLUGIN_ROOT/scripts/install_plugin.py" \
    --hermes-home "$HERMES_PROFILE_HOME" \
    --pipeline-url "$PIPELINE_URL" \
    --force \
    --enable
fi

[ -d "$SOURCE_ROOT/node_modules" ] || die 'root dependencies are missing; install Hermes desktop dependencies first'
[ -d "$DESKTOP_ROOT/node_modules" ] || die 'desktop dependencies are missing; install Hermes desktop dependencies first'

printf 'Installing locked Canvas workspace dependencies...\n'
npm --prefix "$SOURCE_ROOT" install --ignore-scripts

printf 'Running type checks...\n'
npm --prefix "$DESKTOP_ROOT" run typecheck

printf 'Building Hermes Desktop...\n'
npm --prefix "$DESKTOP_ROOT" run build

if [ "$SKIP_PACKAGE" -eq 1 ]; then
  printf '\nBuild complete. Packaging was skipped.\n'
  exit 0
fi

printf 'Packing the desktop app...\n'
CSC_IDENTITY_AUTO_DISCOVERY=false npm --prefix "$DESKTOP_ROOT" run builder -- --dir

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

if [ "$(uname -s)" = 'Darwin' ]; then
  [ -n "$APP_PATH" ] || die 'build succeeded, but the packaged Hermes.app was not found'
  "$SIGN_SCRIPT" "$APP_PATH" "$DESKTOP_ROOT"
  printf 'Packaged app: %s\n' "$APP_PATH"

  if [ "$CREATE_ZIP" -eq 1 ]; then
    command -v ditto >/dev/null 2>&1 || die 'ditto is required to create the macOS zip'
    mkdir -p "$KIT_DIR/dist"
    ARCH_NAME="$(uname -m)"
    ZIP_PATH="$KIT_DIR/dist/Hermes-Biomedical-Research-macOS-$ARCH_NAME.zip"
    ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "$ZIP_PATH"
    printf 'Distributable zip: %s\n' "$ZIP_PATH"
  fi
fi

printf '\nInstallation complete.\n'
printf 'Launch Hermes. New profiles use Biomedical Research by default.\n'
printf 'For an existing profile, choose Settings > Appearance > Biomedical Research once.\n'
printf 'Interactive Canvas is available through /canvas; validated artifacts open automatically and remain available as file chips.\n'
if [ "$SKIP_PLUGIN" -eq 0 ]; then
  printf 'Canvas Artifact v0.3.1 is enabled with deterministic lifecycle and data-fidelity visual-contract checks.\n'
  printf 'Rare-disease mode is enabled. Pipeline origin: %s\n' "$PIPELINE_URL"
  printf 'Restart the Hermes Agent API/gateway before the first analysis.\n'
fi
