#!/bin/zsh
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$root/assets" "$root/dist/swift-module-cache" "$root/dist/AudioNorm.iconset"
rm -f "$root/dist/AudioNorm.iconset"/*.png
/usr/bin/swiftc -module-cache-path "$root/dist/swift-module-cache" "$root/scripts/make-icon.swift" -o "$root/dist/make-icon"
"$root/dist/make-icon" "$root/assets/AudioNorm.png"
for pixels in 16 32 128 256 512; do
  /usr/bin/sips -z "$pixels" "$pixels" "$root/assets/AudioNorm.png" --out "$root/dist/AudioNorm.iconset/icon_${pixels}x${pixels}.png" >/dev/null
done
/usr/bin/sips -z 64 64 "$root/assets/AudioNorm.png" --out "$root/dist/icon_64x64.png" >/dev/null
/usr/bin/sips -z 1024 1024 "$root/assets/AudioNorm.png" --out "$root/dist/AudioNorm.iconset/icon_512x512@2x.png" >/dev/null
cp "$root/dist/AudioNorm.iconset/icon_32x32.png" "$root/dist/AudioNorm.iconset/icon_16x16@2x.png"
/usr/bin/sips -z 64 64 "$root/assets/AudioNorm.png" --out "$root/dist/AudioNorm.iconset/icon_32x32@2x.png" >/dev/null
cp "$root/dist/AudioNorm.iconset/icon_256x256.png" "$root/dist/AudioNorm.iconset/icon_128x128@2x.png"
cp "$root/dist/AudioNorm.iconset/icon_512x512.png" "$root/dist/AudioNorm.iconset/icon_256x256@2x.png"
python3 - "$root" <<'PY'
from pathlib import Path
import struct
import sys

root = Path(sys.argv[1])
sizes = [16, 32, 64, 128, 256]
images = [(size, (root / 'dist' / ('icon_64x64.png' if size == 64 else f'AudioNorm.iconset/icon_{size}x{size}.png')).read_bytes()) for size in sizes]
icns_sizes = [(16, b'icp4'), (32, b'icp5'), (64, b'icp6'), (128, b'ic07'), (256, b'ic08'), (512, b'ic09'), (1024, b'ic10')]
chunks = []
for size, code in icns_sizes:
    if size == 64:
        data = (root / 'dist' / 'icon_64x64.png').read_bytes()
    elif size == 1024:
        data = (root / 'dist' / 'AudioNorm.iconset' / 'icon_512x512@2x.png').read_bytes()
    else:
        data = (root / 'dist' / 'AudioNorm.iconset' / f'icon_{size}x{size}.png').read_bytes()
    chunks.append(code + struct.pack('>I', len(data) + 8) + data)
icns_body = b''.join(chunks)
(root / 'assets' / 'AudioNorm.icns').write_bytes(b'icns' + struct.pack('>I', len(icns_body) + 8) + icns_body)
header = struct.pack('<HHH', 0, 1, len(images))
offset = len(header) + 16 * len(images)
entries = []
for size, data in images:
    entries.append(struct.pack('<BBBBHHII', size if size < 256 else 0, size if size < 256 else 0, 0, 0, 1, 32, len(data), offset))
    offset += len(data)
(root / 'assets' / 'AudioNorm.ico').write_bytes(header + b''.join(entries) + b''.join(data for _, data in images))
PY
