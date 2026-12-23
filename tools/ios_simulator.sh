#!/bin/bash
# Opens the app in an iPhone simulator and runs src/selftest.ts there. Needs a Mac with Xcode, and node_modules.
#   tools/ios_simulator.sh <folder for screenshots and selftest.json>
set -euo pipefail
out=$1; mkdir -p "$out"
id=io.github.xiud.learnjpn
phone=$(xcrun simctl list devices available -j | node -e '
  const d = JSON.parse(require("fs").readFileSync(0)).devices
  const v = (k) => k.match(/iOS-(\d+)-(\d+)/)?.slice(1).map(Number) ?? [0, 0]
  const best = Object.keys(d).filter((k) => /iOS/.test(k) && d[k].some((x) => /^iPhone/.test(x.name))).sort((a, b) => v(b)[0] - v(a)[0] || v(b)[1] - v(a)[1])[0]
  const p = d[best].find((x) => /^iPhone/.test(x.name))
  console.error(best, p.name)
  console.log(p.udid)')
xcrun simctl boot "$phone" || true
xcrun simctl bootstatus "$phone" -b >/dev/null

build() {
  npx vite build --logLevel error
  npx cap copy ios >/dev/null
  xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination "id=$phone" -derivedDataPath build/sim CODE_SIGNING_ALLOWED=NO -quiet build
  xcrun simctl terminate "$phone" $id 2>/dev/null || true
  xcrun simctl install "$phone" build/sim/Build/Products/Debug-iphonesimulator/App.app
}

build
# Nobody is there to press Allow. simctl has no switch for speech recognition, so write the answer where iOS keeps it.
xcrun simctl privacy "$phone" grant microphone $id
sqlite3 "$HOME/Library/Developer/CoreSimulator/Devices/$phone/data/Library/TCC/TCC.db" \
  "INSERT OR REPLACE INTO access (service, client, client_type, auth_value, auth_reason, auth_version, flags) VALUES ('kTCCServiceSpeechRecognition', '$id', 0, 2, 2, 1, 0)" || echo "could not allow speech recognition"
xcrun simctl launch --stdout="$out/app.log" --stderr="$out/app.log" "$phone" $id
for t in 10 25 45; do
  sleep 15
  xcrun simctl io "$phone" screenshot "$out/app-$t.png"
done
grep -vi "^$" "$out/app.log" | cut -c1-400 | tail -60 || true

VITE_SELFTEST=1 build
xcrun simctl launch "$phone" $id
for _ in $(seq 150); do
  sleep 4
  plist="$(xcrun simctl get_app_container "$phone" $id data)/Library/Preferences/$id.plist"
  plutil -extract 'CapacitorStorage\.selftest' raw -o "$out/selftest.json" "$plist" 2>/dev/null || true
  grep -q '"done":true' "$out/selftest.json" 2>/dev/null && break
done
xcrun simctl io "$phone" screenshot "$out/selftest.png"
cat "$out/selftest.json"
node -e '
  const r = JSON.parse(require("fs").readFileSync(process.argv[1]))
  if (r.platform !== "ios" || !r.canHear || !r.clips || r.clips.bad.length) { console.error("self-test failed"); process.exit(1) }' "$out/selftest.json"
