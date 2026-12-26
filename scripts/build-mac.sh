#!/bin/zsh
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
destination="${1:-$root/dist/AudioNorm.app}"
node_binary="$(command -v node)"
if [[ -z "$node_binary" ]]; then
  print -u2 "Node.js est nécessaire pour construire AudioNorm."
  exit 1
fi

contents="$destination/Contents"
resources="$contents/Resources"
picker="$resources/AudioNormPicker.app"
module_cache="$root/dist/swift-module-cache"
rm -rf "$destination"
mkdir -p "$contents/MacOS" "$resources/bin" "$resources/web/src" "$picker/Contents/MacOS" "$module_cache"

cp "$node_binary" "$resources/bin/node"
cp "$root/assets/AudioNorm.icns" "$resources/AudioNorm.icns"
cp "$root/server.mjs" "$root/index.html" "$root/download.html" "$root/styles.css" "$root/app.js" "$resources/web/"
cp "$root/src/renaming.mjs" "$root/src/local-files.mjs" "$root/src/windows-files.mjs" "$resources/web/src/"

cat > "$contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.audionorm.app</string>
<key>CFBundleShortVersionString</key><string>1.1.2</string>
<key>CFBundleVersion</key><string>110</string>
<key>CFBundleName</key><string>AudioNorm</string>
<key>CFBundleDisplayName</key><string>AudioNorm</string>
<key>CFBundleExecutable</key><string>AudioNorm</string>
<key>CFBundleIconFile</key><string>AudioNorm.icns</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>12.0</string>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST

cat > "$picker/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.audionorm.folderpicker</string>
<key>CFBundleShortVersionString</key><string>1.1.2</string>
<key>CFBundleVersion</key><string>110</string>
<key>CFBundleName</key><string>AudioNorm</string>
<key>CFBundleExecutable</key><string>audio-files</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
PLIST

/usr/bin/swiftc -parse-as-library -module-cache-path "$module_cache" "$root/src/AudioNormApp.swift" -o "$contents/MacOS/AudioNorm" -framework AppKit -framework WebKit
/usr/bin/swiftc -module-cache-path "$module_cache" "$root/src/mac-files.swift" -o "$picker/Contents/MacOS/audio-files" -framework AppKit
/usr/bin/codesign --force --sign - "$picker"
/usr/bin/codesign --force --sign - "$destination"
print "Application construite : $destination"
