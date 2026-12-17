#!/bin/bash
# Publish the extension: bump "version" in manifest.json, commit and push, then run ./release.sh
set -euo pipefail
cd "$(dirname "$0")"
V=$(node -p "require('./manifest.json').version")
rm -rf build && mkdir -p build/condense50
cp manifest.json background.js content.js core.js build/condense50/ && mkdir build/condense50/icons && cp icons/*.png build/condense50/icons/
(cd build && zip -qr condense50-extension.zip condense50)
gh release create "v$V" build/condense50-extension.zip --title "condense50 v$V" --notes "**Install:** download condense50-extension.zip below, then follow the steps at https://github.com/Jenks-omj/condense50#install-the-chrome-extension

**Updating from an older version:** replace your condense50 folder with the new one, then click the reload arrow on condense50 in chrome://extensions."
