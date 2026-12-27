#!/bin/bash
# Draws the icon again, into mac/icon.icns and win/icon.ico. Needs a Mac.
set -euo pipefail
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; mkdir "$T/icon.iconset"
python3 scripts/icon/strings.py "$T"; swiftc -O scripts/icon/bloom.swift -o "$T/bloom"
one() { local n=10 g=.85; [ "$2" -le 40 ] && n=7 g=.45; [ "$2" -le 24 ] && n=5 g=.2; "$T/bloom" "$T" "$1" $n "$2" $g "$3"; }
for z in 16 32 128 256 512; do one mac $z "$T/icon.iconset/icon_${z}x$z.png"; one mac $((z * 2)) "$T/icon.iconset/icon_${z}x$z@2x.png"; done; iconutil -c icns "$T/icon.iconset" -o mac/icon.icns
for z in 16 20 24 32 40 48 64 128 256; do one win $z "$T/$z.png"; done
python3 - "$T" <<'P'
import struct, sys
z = [16, 20, 24, 32, 40, 48, 64, 128, 256]; d = [open(f'{sys.argv[1]}/{p}.png', 'rb').read() for p in z]; at = 6 + 16 * len(z); h = struct.pack('<HHH', 0, 1, len(z)); b = b''
for p, x in zip(z, d): h += struct.pack('<BBBBHHII', p % 256, p % 256, 0, 0, 1, 32, len(x), at + len(b)); b += x
open('win/icon.ico', 'wb').write(h + b)
P
if [ -n "${1:-}" ]; then mkdir -p "$1"; cp "$T/icon.iconset/icon_512x512@2x.png" "$1/large.png"; cp "$T"/16.png "$T"/24.png "$T"/32.png "$T"/48.png "$T"/64.png "$1"; fi
