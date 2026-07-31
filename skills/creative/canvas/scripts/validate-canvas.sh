#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROFILE_HOME=${HERMES_HOME:-"$HOME/.hermes"}
REPOSITORY_ROOT=''

for candidate in \
  "${HERMES_SOURCE_ROOT:-}" \
  "$PROFILE_HOME/hermes-agent" \
  "$SCRIPT_DIR/../../../.."
do
  if [ -n "$candidate" ] &&
    [ -f "$candidate/apps/desktop/electron/canvas-compiler.ts" ] &&
    [ -d "$candidate/node_modules/tsx" ]
  then
    REPOSITORY_ROOT=$(CDPATH= cd -- "$candidate" && pwd)
    break
  fi
done

if [ -z "$REPOSITORY_ROOT" ]; then
  printf 'Canvas validator could not locate a Hermes source runtime with Desktop compiler dependencies.\n' >&2
  printf 'Set HERMES_SOURCE_ROOT to the Hermes Agent source directory and retry.\n' >&2
  exit 2
fi

export HERMES_CANVAS_REPOSITORY_ROOT="$REPOSITORY_ROOT"
cd "$REPOSITORY_ROOT"
exec node --import tsx "$SCRIPT_DIR/validate-canvas.ts" "$@"
