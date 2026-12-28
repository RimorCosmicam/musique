#!/bin/bash
# Builds a self-contained Musique.app: the app, its engine, Node and the instruments.
#   mac/build.sh             Musique.app, signing in with a Claude Console account, apart from your own Claude Code
#   mac/build.sh --release   the same as dist/Musique-mac.zip, plus dist/sounds.zip for people who build from source
#   mac/build.sh --personal  Musique.app for your own use, writing through the Claude Code you already use
# To support older Macs, put Node's official macOS binary and its LICENSE in mac/vendor before building.
set -euo pipefail
cd "$(dirname "$0")/.."; ROOT="$PWD"; SHARED=true; RELEASE=false
case "${1:-}" in "") ;; --release) RELEASE=true;; --personal) SHARED=false;; *) echo "Unknown option $1"; exit 1;; esac
B="$ROOT/mac/build"; NEW="$B/Musique.app"; C="$NEW/Contents"; rm -rf "$NEW" "$B/origins"; mkdir -p "$C/MacOS" "$C/Frameworks" "$C/Resources/engine/data"
if [ ! -f data/sounds/manifest.json ]; then
  [ -f data/instruments/manifest.json ] || { echo "The instruments are missing. Unzip sounds.zip from the latest release into data/, or run: npm run prepare-instruments"; exit 1; }
  node scripts/pack.mjs
fi
swiftc -O -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macosx15.0" mac/Sources/*.swift -o "$C/MacOS/Musique" 2>&1 | { grep "error:" || true; }
[ -x "$C/MacOS/Musique" ]
cp -R server "$C/Resources/engine/server"; cp -R data/sounds "$C/Resources/engine/data/sounds"; cp mac/icon.icns "$C/Resources/icon.icns"

# Node, with any libraries that aren't part of macOS copied in beside it.
NOTICES="$C/Resources/THIRD_PARTY_NOTICES.txt"; cp LICENSE "$C/Resources/LICENSE"; echo "Musique includes the software below. The instrument recordings are CC0 (public domain)." > "$NOTICES"
notice() { printf '\n\n===== %s =====\n\n' "$1" >> "$NOTICES"; cat "$2" >> "$NOTICES"; }
MIN=15.0; if [ -f mac/vendor/node ]; then cp mac/vendor/node "$C/MacOS/node"; notice "Node.js" mac/vendor/LICENSE; else
  cp "$(readlink -f "$(command -v node)")" "$C/MacOS/node"; chmod u+w "$C/MacOS/node"
  outside() { otool -L "$1" | awk 'NR>1{print $1}' | grep -E '^(/opt|/usr/local|@loader_path|@rpath)' || true; }
  bring() { local f="$1" from="$2" d real name; for d in $(outside "$f"); do name="$(basename "$d")"; [ "$name" = "$(basename "$f")" ] && continue
      real="$d"; case "$d" in @*) real="$from/$name";; esac
      if [ ! -f "$C/Frameworks/$name" ]; then cp "$(readlink -f "$real")" "$C/Frameworks/$name"; readlink -f "$real" >> "$B/origins"; chmod u+w "$C/Frameworks/$name"; install_name_tool -id "@rpath/$name" "$C/Frameworks/$name" 2>/dev/null; bring "$C/Frameworks/$name" "$(dirname "$(readlink -f "$real")")"; fi
      install_name_tool -change "$d" "@executable_path/../Frameworks/$name" "$f" 2>/dev/null; done; }
  bring "$C/MacOS/node" "$(dirname "$(readlink -f "$(command -v node)")")"
  for d in $(printf '%s\n' "$(readlink -f "$(command -v node)")" $(cat "$B/origins") | sed -E 's#(.*/Cellar/[^/]+/[^/]+)/.*#\1#' | sort -u); do
    l=""; for n in LICENSE LICENSE.txt LICENSE.md COPYING; do if [ -z "$l" ] && [ -f "$d/$n" ]; then l="$d/$n"; fi; done; [ -n "$l" ] || { echo "No licence found for $d"; exit 1; }
    notice "$(echo "$d" | awk -F/ '{print $(NF-1), $NF}')" "$l"; if [ -f "$d/LICENSE-extra" ]; then notice "$(basename "$(dirname "$d")") (extra)" "$d/LICENSE-extra"; fi; done
  for f in "$C/Frameworks"/*; do v="$(otool -l "$f" | awk '/minos/{print $2; exit}')"; [ "$(printf '%s\n%s\n' "$MIN" "$v" | sort -V | tail -1)" = "$v" ] && MIN="$v"; done
fi
cat > "$C/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleName</key><string>Musique</string><key>CFBundleExecutable</key><string>Musique</string><key>CFBundleIdentifier</key><string>local.musique.player</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>$(node -p "require('./package.json').version")</string><key>CFBundleVersion</key><string>3</string><key>CFBundleIconFile</key><string>icon</string><key>NSHighResolutionCapable</key><true/><key>LSApplicationCategoryType</key><string>public.app-category.music</string><key>LSMinimumSystemVersion</key><string>$MIN</string><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict><key>MusiqueShared</key><$SHARED/></dict></plist>
P
for f in "$C/Frameworks"/* "$C/MacOS/node"; do [ -f "$f" ] && codesign --force --sign - "$f" 2>/dev/null; done; codesign --force --sign - "$NEW" 2>/dev/null; codesign --verify --deep --strict "$NEW"
if $RELEASE; then mkdir -p dist; rm -f dist/Musique-mac.zip dist/sounds.zip; ditto -c -k --norsrc --noextattr --keepParent data/sounds dist/sounds.zip; ditto -c -k --norsrc --noextattr --keepParent "$NEW" dist/Musique-mac.zip; echo "Built dist/Musique-mac.zip ($(du -h dist/Musique-mac.zip | cut -f1 | tr -d ' ')), needs macOS $MIN on $(uname -m)"
elif pgrep -qf "$ROOT/Musique.app/Contents/MacOS/Musique"; then echo "Musique is open, so it wasn't replaced. The new one is at mac/build/Musique.app; quit Musique and run this again"; exit 2
else rm -rf "$B/old.app"; [ -d Musique.app ] && mv Musique.app "$B/old.app"; mv "$NEW" Musique.app; rm -rf "$B/old.app"; echo "Built Musique.app ($(du -sh Musique.app | cut -f1 | tr -d ' ')), needs macOS $MIN on $(uname -m)"; fi
