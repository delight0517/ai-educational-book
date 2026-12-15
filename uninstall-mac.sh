#!/usr/bin/env bash
set -euo pipefail

APP_NAME="AI Educational Book"
APP_BUNDLE_NAME="AI Educational Book.app"
BINARY_NAME="AiEducationalBook"
EXPECTED_BUNDLE_ID="com.delight0517.ai-educational-book"

INSTALL_DIR="/Applications"
CLOSE_RUNNING=0
DELETE_PERMANENTLY=0
ASSUME_YES=0

APP_SUPPORT_DIR="$HOME/Library/Application Support/$EXPECTED_BUNDLE_ID"
RECEIPT_PATH="$APP_SUPPORT_DIR/install-receipt.txt"

usage() {
  cat <<'EOF'
Usage: ./uninstall-mac.sh [options]

Safely remove AI Educational Book.app while preserving books, settings, and user data.

Options:
  --install-dir <dir>  Applications directory to check (default: /Applications).
  --close-running      Quit a running AiEducationalBook process before uninstalling.
  --delete             Delete the app bundle permanently instead of moving it to Trash.
  -y, --yes            Skip interactive confirmation prompt.
  -h, --help           Show this help message.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --install-dir)
      [[ $# -ge 2 ]] || { echo "Missing value for --install-dir" >&2; exit 2; }
      INSTALL_DIR="$2"
      shift 2
      ;;
    --close-running)
      CLOSE_RUNNING=1
      shift
      ;;
    --delete)
      DELETE_PERMANENTLY=1
      shift
      ;;
    -y|--yes)
      ASSUME_YES=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

TARGET_APP="$INSTALL_DIR/$APP_BUNDLE_NAME"

if pgrep -x "$BINARY_NAME" >/dev/null 2>&1; then
  if (( CLOSE_RUNNING == 1 )); then
    echo "Quitting running $APP_NAME..."
    osascript -e "tell application id \"$EXPECTED_BUNDLE_ID\" to quit" >/dev/null 2>&1 || true
    for _ in {1..20}; do
      if ! pgrep -x "$BINARY_NAME" >/dev/null 2>&1; then
        break
      fi
      sleep 0.25
    done
    if pgrep -x "$BINARY_NAME" >/dev/null 2>&1; then
      pkill -x "$BINARY_NAME" || true
      sleep 0.5
    fi
    if pgrep -x "$BINARY_NAME" >/dev/null 2>&1; then
      echo "Unable to stop running $BINARY_NAME process. Quit it manually and retry." >&2
      exit 1
    fi
  else
    echo "Quit $APP_NAME (Cmd+Q) or pass --close-running before uninstalling." >&2
    exit 1
  fi
fi

if [[ ! -e "$TARGET_APP" && ! -L "$TARGET_APP" ]]; then
  echo "$APP_NAME is not installed at $TARGET_APP."
  if [[ -f "$RECEIPT_PATH" ]]; then
    rm -f "$RECEIPT_PATH"
    echo "Removed stale receipt: $RECEIPT_PATH"
  fi
  exit 0
fi

if [[ ! -d "$TARGET_APP" || -L "$TARGET_APP" ]]; then
  echo "Unexpected item at $TARGET_APP (not a regular .app bundle). No changes made." >&2
  exit 1
fi

BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$TARGET_APP/Contents/Info.plist" 2>/dev/null || true)"
if [[ "$BUNDLE_ID" != "$EXPECTED_BUNDLE_ID" ]]; then
  echo "Unexpected bundle identifier '$BUNDLE_ID' at $TARGET_APP. No changes made." >&2
  exit 1
fi

if (( ASSUME_YES == 0 )); then
  if (( DELETE_PERMANENTLY == 1 )); then
    printf 'Permanently delete %s? Books and settings will be preserved. [y/N] ' "$TARGET_APP"
  else
    printf 'Move %s to Trash? Books and settings will be preserved. [y/N] ' "$TARGET_APP"
  fi
  IFS= read -r answer
  case "$answer" in
    y|Y|yes|YES) ;;
    *)
      echo "Uninstall cancelled."
      exit 0
      ;;
  esac
fi

if (( DELETE_PERMANENTLY == 1 )); then
  rm -rf "$TARGET_APP"
  echo "Removed $TARGET_APP permanently."
else
  mkdir -p "$HOME/.Trash"
  TRASH_DIR="$(mktemp -d "$HOME/.Trash/AIEB-uninstall.XXXXXXXX")"
  if ! mv "$TARGET_APP" "$TRASH_DIR/"; then
    rmdir "$TRASH_DIR" 2>/dev/null || true
    echo "Unable to move $TARGET_APP to Trash." >&2
    exit 1
  fi
  echo "Moved $TARGET_APP to Trash: $TRASH_DIR/$APP_BUNDLE_NAME"
fi

if [[ "$INSTALL_DIR" == "/Applications" && -f "$RECEIPT_PATH" ]]; then
  rm -f "$RECEIPT_PATH"
  echo "Removed receipt: $RECEIPT_PATH"
fi

echo "Preserved user data:"
echo "  - $APP_SUPPORT_DIR (books, settings, rollback backups)"
echo "  - $HOME/Library/Preferences/$EXPECTED_BUNDLE_ID.plist"
echo "  - $HOME/Documents/서재"
