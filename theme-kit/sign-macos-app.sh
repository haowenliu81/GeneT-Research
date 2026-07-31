#!/usr/bin/env bash

set -euo pipefail

APP_PATH="${1:-}"
DESKTOP_ROOT="${2:-}"

if [ -z "$APP_PATH" ] || [ -z "$DESKTOP_ROOT" ]; then
  printf 'usage: %s /path/to/Hermes.app /path/to/apps/desktop\n' "$0" >&2
  exit 2
fi

[ -d "$APP_PATH" ] || { printf 'error: app not found: %s\n' "$APP_PATH" >&2; exit 1; }
[ -f "$DESKTOP_ROOT/electron/entitlements.mac.plist" ] || {
  printf 'error: main entitlements are missing under %s\n' "$DESKTOP_ROOT" >&2
  exit 1
}

# This is a deterministic local integrity signature. It deliberately avoids
# discovering personal signing identities or contacting Apple's timestamp
# service. Company distribution should re-sign with Developer ID and notarize.
SIGN_ARGS=(--force --timestamp=none --options runtime --sign -)
FRAMEWORKS="$APP_PATH/Contents/Frameworks"
ELECTRON_FRAMEWORK="$FRAMEWORKS/Electron Framework.framework"
APP_BASENAME="$(basename "$APP_PATH" .app)"

leaf_items=(
  "$ELECTRON_FRAMEWORK/Versions/A/Helpers/chrome_crashpad_handler"
  "$ELECTRON_FRAMEWORK/Versions/A/Libraries/libEGL.dylib"
  "$ELECTRON_FRAMEWORK/Versions/A/Libraries/libGLESv2.dylib"
  "$ELECTRON_FRAMEWORK/Versions/A/Libraries/libffmpeg.dylib"
  "$ELECTRON_FRAMEWORK/Versions/A/Libraries/libvk_swiftshader.dylib"
  "$FRAMEWORKS/Squirrel.framework/Versions/A/Resources/ShipIt"
)

for item in "${leaf_items[@]}"; do
  [ -e "$item" ] || continue
  codesign "${SIGN_ARGS[@]}" "$item"
done

framework_bundles=(
  "$ELECTRON_FRAMEWORK"
  "$FRAMEWORKS/Mantle.framework"
  "$FRAMEWORKS/ReactiveObjC.framework"
  "$FRAMEWORKS/Squirrel.framework"
)

for bundle in "${framework_bundles[@]}"; do
  [ -d "$bundle" ] || continue
  codesign "${SIGN_ARGS[@]}" "$bundle"
done

helper_apps=(
  "$FRAMEWORKS/$APP_BASENAME Helper.app"
  "$FRAMEWORKS/$APP_BASENAME Helper (GPU).app"
  "$FRAMEWORKS/$APP_BASENAME Helper (Plugin).app"
  "$FRAMEWORKS/$APP_BASENAME Helper (Renderer).app"
)

for helper in "${helper_apps[@]}"; do
  [ -d "$helper" ] || continue
  codesign "${SIGN_ARGS[@]}" \
    --entitlements "$DESKTOP_ROOT/electron/entitlements.mac.inherit.plist" \
    "$helper"
done

codesign "${SIGN_ARGS[@]}" \
  --entitlements "$DESKTOP_ROOT/electron/entitlements.mac.plist" \
  "$APP_PATH"
codesign --verify --deep --strict --verbose=2 "$APP_PATH"
printf 'Applied and verified local macOS integrity signature.\n'
