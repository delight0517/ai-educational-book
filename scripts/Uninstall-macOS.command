#!/bin/bash
set -euo pipefail

app='/Applications/AI Educational Book.app'
trash="$HOME/.Trash"
if [[ ! -e "$app" && ! -L "$app" ]]; then
  printf 'AI Educational Book is not installed in /Applications.\n'
  exit 0
fi
if [[ ! -d "$app" || -L "$app" ]] ||
   [[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Contents/Info.plist")" != 'com.delight0517.ai-educational-book' ]]; then
  printf 'Unexpected application at %s. No changes made.\n' "$app" >&2
  exit 1
fi
if pgrep -x AiEducationalBook >/dev/null; then
  printf 'Quit AI Educational Book with Command-Q and run this again.\n' >&2
  exit 1
fi

printf 'Move AI Educational Book to Trash? Books and settings will be retained. [y/N] '
IFS= read -r answer
case "$answer" in
  y|Y|yes|YES) ;;
  *) exit 0 ;;
esac

destination=$(mktemp -d "$trash/AIEB-uninstall.XXXXXXXX")
if ! mv "$app" "$destination/"; then
  rmdir "$destination"
  printf 'Unable to move the app. You can move it to Trash in Finder.\n' >&2
  exit 1
fi
printf 'Moved the app to Trash. Restore it to /Applications to undo the uninstall.\n'
