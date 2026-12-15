#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ -x "$SCRIPT_DIR/uninstall-mac.sh" ]]; then
  exec "$SCRIPT_DIR/uninstall-mac.sh" "$@"
fi

if [[ -x "$SCRIPT_DIR/../uninstall-mac.sh" ]]; then
  exec "$SCRIPT_DIR/../uninstall-mac.sh" "$@"
fi

echo "uninstall-mac.sh not found next to Uninstall-macOS.command." >&2
exit 1
