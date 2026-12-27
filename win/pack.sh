#!/bin/bash
# Puts the engine, Node, the instruments and the licences beside a published Musique.exe. Runs in Git Bash on Windows:
#   dotnet publish win/Musique.csproj -c Release -r win-x64 --self-contained -o out/Musique && win/pack.sh out/Musique
# Add an empty file called "personal" to the folder to write through the Claude Code you already use.
set -euo pipefail
cd "$(dirname "$0")/.."; APP="$1"; [ -f "$APP/Musique.exe" ] || { echo "Publish the app into $APP first"; exit 1; }
[ -f data/sounds/manifest.json ] || { echo "The instruments are missing. Unzip sounds.zip from the latest release into data/"; exit 1; }
rm -rf "$APP/engine"; mkdir -p "$APP/engine/data"; cp -r server "$APP/engine/server"; cp -r data/sounds "$APP/engine/data/sounds"; cp LICENSE "$APP/LICENSE.txt"
NODE="$(cygpath "$(node -p process.execPath)")"; cp "$NODE" "$APP/node.exe"
N="$APP/THIRD_PARTY_NOTICES.txt"; echo "Musique includes the software below. The instrument recordings are CC0 (public domain)." > "$N"
notice() { [ -f "$2" ] || { echo "No licence found for $1"; exit 1; }; printf '\n\n===== %s =====\n\n' "$1" >> "$N"; cat "$2" >> "$N"; }
curl -fsSL --retry 4 --retry-all-errors "https://raw.githubusercontent.com/nodejs/node/$(node --version)/LICENSE" -o out/node-licence.txt; notice "Node.js" out/node-licence.txt; rm out/node-licence.txt; NET="$(dirname "$(cygpath "$(command -v dotnet)")")"; notice ".NET" "$NET/LICENSE.txt"; notice ".NET (its own notices)" "$NET/ThirdPartyNotices.txt"; notice "Jost, as Musique Show and Musique Text" win/Fonts/OFL.txt
# Every package that ends up in the app, with the licence it names.
P="$(cygpath "${NUGET_PACKAGES:-$USERPROFILE/.nuget/packages}")"
node -e 'const a = require(process.argv[1]); for (const [k, v] of Object.entries(a.libraries)) if (v.type === "package") console.log(k.toLowerCase())' "$(cygpath -m "$PWD")/win/obj/project.assets.json" | sort | while read -r k; do
  case "$k" in microsoft.netcore.app.*|microsoft.windowsdesktop.app.*|microsoft.aspnetcore.app.*|*nativeassets.macos*|*nativeassets.linux*) continue;; esac
  d="$P/$k"; [ -d "$d" ] || continue; spec="$(ls "$d"/*.nuspec | head -1)"; field() { tr -d '\r\n' < "$spec" | sed -nE "s|.*<$1[^>]*>([^<]*)</$1>.*|\1|p"; }
  l="$(ls "$d" | grep -iE '^licen[sc]e' | head -1 || true)"; [ -n "$l" ] || l="$(field license)"; [ -n "$l" ] || [ -n "$(field licenseUrl)" ] || { echo "No licence found for $k"; exit 1; }
  printf '\n\n===== %s =====\n\n%s\n%s\n' "$k" "$(field copyright)" "$(field projectUrl)" >> "$N"; if [ -f "$d/$l" ]; then cat "$d/$l" >> "$N"; else echo "Licence: ${l:-$(field licenseUrl)}" >> "$N"; [ "$l" != MIT ] || cat win/MIT.txt >> "$N"; fi
  for t in "$d"/THIRD-PARTY-NOTICES.txt "$d"/ThirdPartyNotices.txt; do [ -f "$t" ] && { echo; cat "$t"; } >> "$N" || true; done; echo "licence: $k"
done
du -sh "$APP"; ls "$APP"
