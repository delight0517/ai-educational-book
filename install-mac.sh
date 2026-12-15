#!/usr/bin/env bash
set -euo pipefail

APP_NAME="AI Educational Book"
APP_BUNDLE_NAME="AI Educational Book.app"
BINARY_NAME="AiEducationalBook"
EXPECTED_BUNDLE_ID="com.delight0517.ai-educational-book"
MIN_BINARY_BYTES=52428800 # 50 MiB minimum for embedded Next.js static frontend

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="/Applications"
CANDIDATE_PATH=""
CLOSE_RUNNING=0
LAUNCH_AFTER=0
APP_SUPPORT_DIR="$HOME/Library/Application Support/$EXPECTED_BUNDLE_ID"
ROLLBACK_ROOT="$APP_SUPPORT_DIR/recovery/install-rollback"
RECEIPT_PATH="$APP_SUPPORT_DIR/install-receipt.txt"

usage() {
  cat <<'EOF'
Usage: ./install-mac.sh [options]

Install AI Educational Book.app onto macOS safely with verification, receipt, and rollback.

Options:
  --candidate <path>   Path to "AI Educational Book.app" or a ".dmg" containing it.
                       If omitted, auto-detects the local release bundle.
  --install-dir <dir>  Target Applications directory (default: /Applications).
  --close-running      Quit a running AiEducationalBook process before installing.
  --launch             Launch the installed app after verification succeeds.
  -h, --help           Show this help message.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --candidate)
      [[ $# -ge 2 ]] || { echo "Missing value for --candidate" >&2; exit 2; }
      CANDIDATE_PATH="$2"
      shift 2
      ;;
    --install-dir)
      [[ $# -ge 2 ]] || { echo "Missing value for --install-dir" >&2; exit 2; }
      INSTALL_DIR="$2"
      shift 2
      ;;
    --close-running)
      CLOSE_RUNNING=1
      shift
      ;;
    --launch)
      LAUNCH_AFTER=1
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

resolve_candidate_app() {
  if [[ -n "$CANDIDATE_PATH" ]]; then
    printf '%s\n' "$CANDIDATE_PATH"
    return 0
  fi

  local candidates=(
    "$SCRIPT_DIR/$APP_BUNDLE_NAME"
    "$SCRIPT_DIR/apps/ai-educational-book-unified/target/release/bundle/macos/$APP_BUNDLE_NAME"
    "$SCRIPT_DIR/apps/ai-educational-book-unified/target/universal-apple-darwin/release/bundle/macos/$APP_BUNDLE_NAME"
    "$SCRIPT_DIR/apps/ai-educational-book-unified/target/aarch64-apple-darwin/release/bundle/macos/$APP_BUNDLE_NAME"
    "$SCRIPT_DIR/apps/ai-educational-book-unified/target/x86_64-apple-darwin/release/bundle/macos/$APP_BUNDLE_NAME"
  )
  for c in "${candidates[@]}"; do
    if [[ -d "$c" ]]; then
      printf '%s\n' "$c"
      return 0
    fi
  done
  return 1
}

MOUNT_POINT=""
cleanup_mount() {
  if [[ -n "$MOUNT_POINT" && -d "$MOUNT_POINT" ]]; then
    hdiutil detach "$MOUNT_POINT" -quiet 2>/dev/null || true
  fi
}

SOURCE_INPUT="$(resolve_candidate_app || true)"
if [[ -z "$SOURCE_INPUT" ]]; then
  cat >&2 <<EOF
Candidate bundle not found.
Build the macOS app first from apps/ai-educational-book-unified/apps/readest-app:
  pnpm build
  APPLE_SIGNING_IDENTITY='-' node scripts/tauri.mjs build --bundles app --config '{"build":{"beforeBuildCommand":""}}'
Or pass --candidate <path-to-AI Educational Book.app|.dmg>.
EOF
  exit 1
fi

SOURCE_APP="$SOURCE_INPUT"
if [[ -f "$SOURCE_INPUT" && "${SOURCE_INPUT##*.}" == [dD][mM][gG] ]]; then
  MOUNT_POINT="$(mktemp -d "${TMPDIR:-/tmp}/aieb-dmg.XXXXXXXX")"
  hdiutil attach "$SOURCE_INPUT" -nobrowse -readonly -mountpoint "$MOUNT_POINT" >/dev/null
  SOURCE_APP="$MOUNT_POINT/$APP_BUNDLE_NAME"
  if [[ ! -d "$SOURCE_APP" ]]; then
    cleanup_mount
    echo "DMG does not contain $APP_BUNDLE_NAME: $SOURCE_INPUT" >&2
    exit 1
  fi
fi

# Validate candidate bundle structure, bundle ID, binary size, and code signature
if [[ ! -d "$SOURCE_APP" || -L "$SOURCE_APP" ]]; then
  cleanup_mount
  echo "Candidate is not a valid .app directory: $SOURCE_APP" >&2
  exit 1
fi
INFO_PLIST="$SOURCE_APP/Contents/Info.plist"
CANDIDATE_BIN="$SOURCE_APP/Contents/MacOS/$BINARY_NAME"
if [[ ! -f "$INFO_PLIST" || ! -x "$CANDIDATE_BIN" ]]; then
  cleanup_mount
  echo "Incomplete macOS bundle (missing Info.plist or $BINARY_NAME): $SOURCE_APP" >&2
  exit 1
fi

BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$INFO_PLIST" 2>/dev/null || true)"
APP_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$INFO_PLIST" 2>/dev/null || true)"
if [[ "$BUNDLE_ID" != "$EXPECTED_BUNDLE_ID" ]]; then
  cleanup_mount
  echo "Unexpected CFBundleIdentifier '$BUNDLE_ID' (expected '$EXPECTED_BUNDLE_ID')." >&2
  exit 1
fi

BIN_BYTES="$(stat -f '%z' "$CANDIDATE_BIN")"
if (( BIN_BYTES < MIN_BINARY_BYTES )); then
  cleanup_mount
  echo "ABORTED: $BINARY_NAME is only $BIN_BYTES bytes (< $MIN_BINARY_BYTES bytes); embedded frontend may be missing." >&2
  exit 1
fi

if ! codesign --verify --deep --strict "$SOURCE_APP" >/dev/null 2>&1; then
  cleanup_mount
  echo "ABORTED: Code signature verification failed on $SOURCE_APP" >&2
  exit 1
fi

# Check running processes before touching target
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
      cleanup_mount
      echo "Unable to stop running $BINARY_NAME process. Quit it manually and retry." >&2
      exit 1
    fi
  else
    cleanup_mount
    echo "$APP_NAME is currently running. Quit it (Cmd+Q) or pass --close-running, then run install-mac.sh again." >&2
    exit 1
  fi
fi

if [[ "$INSTALL_DIR" == "/Applications" ]]; then
  mkdir -p "$INSTALL_DIR" "$APP_SUPPORT_DIR" "$ROLLBACK_ROOT"
else
  ROLLBACK_ROOT="$INSTALL_DIR/.aieb-rollback"
  mkdir -p "$INSTALL_DIR" "$ROLLBACK_ROOT"
fi
TARGET_APP="$INSTALL_DIR/$APP_BUNDLE_NAME"
STAGE_DIR="$(mktemp -d "$INSTALL_DIR/.aieb-stage.XXXXXXXX")"
STAGE_APP="$STAGE_DIR/$APP_BUNDLE_NAME"
BACKUP_APP=""

rollback_on_error() {
  local exit_code=$?
  if (( exit_code != 0 )); then
    if [[ -n "$BACKUP_APP" && -d "$BACKUP_APP" && ! -e "$TARGET_APP" ]]; then
      echo "Install failed; restoring previous app from rollback backup..." >&2
      ditto "$BACKUP_APP" "$TARGET_APP" 2>/dev/null || true
    fi
  fi
  rm -rf "$STAGE_DIR" 2>/dev/null || true
  cleanup_mount
}
trap rollback_on_error EXIT

echo "Staging $APP_BUNDLE_NAME ($APP_VERSION)..."
ditto "$SOURCE_APP" "$STAGE_APP"
cleanup_mount
MOUNT_POINT=""

# Clear quarantine xattr on staged bundle for local/ad-hoc builds
xattr -dr com.apple.quarantine "$STAGE_APP" 2>/dev/null || true

EXPECTED_SHA256="$(shasum -a 256 "$STAGE_APP/Contents/MacOS/$BINARY_NAME" | awk '{print $1}')"
if ! codesign --verify --deep --strict "$STAGE_APP" >/dev/null 2>&1; then
  echo "ABORTED: Staged bundle failed codesign verification." >&2
  exit 1
fi

if [[ -e "$TARGET_APP" || -L "$TARGET_APP" ]]; then
  if [[ ! -d "$TARGET_APP" || -L "$TARGET_APP" ]]; then
    echo "Unexpected file or symlink at $TARGET_APP; left untouched." >&2
    exit 1
  fi
  EXISTING_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$TARGET_APP/Contents/Info.plist" 2>/dev/null || true)"
  if [[ "$EXISTING_ID" != "$EXPECTED_BUNDLE_ID" ]]; then
    echo "Refusing to overwrite unrelated app at $TARGET_APP (bundle id: $EXISTING_ID)." >&2
    exit 1
  fi

  STAMP="$(date -u '+%Y%m%d-%H%M%S')"
  BACKUP_APP="$ROLLBACK_ROOT/AI Educational Book-$STAMP.app"
  while [[ -e "$BACKUP_APP" ]]; do
    STAMP="$(date -u '+%Y%m%d-%H%M%S')-$$"
    BACKUP_APP="$ROLLBACK_ROOT/AI Educational Book-$STAMP.app"
  done
  EXISTING_SHA256="$(shasum -a 256 "$TARGET_APP/Contents/MacOS/$BINARY_NAME" | awk '{print $1}')"
  mv "$TARGET_APP" "$BACKUP_APP"
  printf '%s\n' "$EXISTING_SHA256" > "$BACKUP_APP.sha256"
  echo "Backed up previous install to $BACKUP_APP"
fi

mv "$STAGE_APP" "$TARGET_APP"
rmdir "$STAGE_DIR" 2>/dev/null || true

INSTALLED_SHA256="$(shasum -a 256 "$TARGET_APP/Contents/MacOS/$BINARY_NAME" | awk '{print $1}')"
if [[ "$INSTALLED_SHA256" != "$EXPECTED_SHA256" ]]; then
  rm -rf "$TARGET_APP"
  echo "ABORTED: Installed binary SHA-256 mismatch." >&2
  exit 1
fi
if ! codesign --verify --deep --strict "$TARGET_APP" >/dev/null 2>&1; then
  rm -rf "$TARGET_APP"
  echo "ABORTED: Installed bundle codesign verification failed." >&2
  exit 1
fi

# Keep only the 2 newest rollback backups
if [[ -d "$ROLLBACK_ROOT" ]]; then
  old_backups=()
  while IFS= read -r line; do
    [[ -n "$line" ]] && old_backups+=("$line")
  done < <(ls -1dt "$ROLLBACK_ROOT"/AI\ Educational\ Book-*.app 2>/dev/null | tail -n +3 || true)
  if (( ${#old_backups[@]} > 0 )); then
    for old in "${old_backups[@]}"; do
      rm -rf "$old" "$old.sha256"
    done
  fi
fi

if [[ "$INSTALL_DIR" == "/Applications" ]]; then
  SIGN_AUTHORITY="$(codesign -dv --verbose=2 "$TARGET_APP" 2>&1 | grep -E '^Authority=|^Signature=' | tr '\n' '; ' || true)"
  cat > "$RECEIPT_PATH" <<EOF
App: $APP_NAME
Version: $APP_VERSION
BundleId: $EXPECTED_BUNDLE_ID
Installed: $(date -u '+%Y-%m-%dT%H:%M:%SZ')
Target: $TARGET_APP
Source: $SOURCE_INPUT
BinarySHA256: $INSTALLED_SHA256
BinaryBytes: $BIN_BYTES
Signature: ${SIGN_AUTHORITY:-ad-hoc}
EOF
  echo "Receipt: $RECEIPT_PATH"
fi

LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
if [[ -x "$LSREGISTER" && "$INSTALL_DIR" == "/Applications" ]]; then
  "$LSREGISTER" -f "$TARGET_APP" >/dev/null 2>&1 || true
fi

echo "Installed: $TARGET_APP (version $APP_VERSION)"
echo "Binary SHA-256: $INSTALLED_SHA256"

if (( LAUNCH_AFTER == 1 )); then
  open "$TARGET_APP"
fi
