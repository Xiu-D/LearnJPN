#!/bin/bash
# Opens the app in an iPhone simulator, touches it (tools/touch) and runs src/selftest.tsx there. Needs a Mac with Xcode,
# and node_modules.
#   tools/ios_simulator.sh <folder for screenshots and selftest.json>
set -euo pipefail
mkdir -p "$1"; out=$(cd "$1" && pwd)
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

start() {
  xcrun simctl terminate "$phone" $id 2>/dev/null || true
  xcrun simctl install "$phone" "$app"
  # A simulator that has just started can refuse the first tries.
  for _ in 1 2 3 4 5; do
    xcrun simctl launch --stdout="$out/$1.log" --stderr="$out/$1.log" "$phone" $id && return
    sleep 10
  done
  return 1
}

npx vite build --logLevel error
npx cap copy ios >/dev/null
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination "id=$phone" -derivedDataPath build/sim CODE_SIGNING_ALLOWED=NO -quiet build
app=build/sim/Build/Products/Debug-iphonesimulator/App.app
start app
for t in 15 30 45; do
  sleep 15
  xcrun simctl io "$phone" screenshot "$out/app-$t.png"
done
echo "--- app.log"; cut -c1-400 "$out/app.log" | tail -60

gem list -i xcodeproj >/dev/null || gem install xcodeproj --no-document
ruby tools/touch/project.rb build/touch
# A phone out of the box. Taking the app off is not enough: iOS may remember what it was told about notifications.
fresh() {
  xcrun simctl shutdown "$phone"
  xcrun simctl erase "$phone"
  xcrun simctl boot "$phone"
  xcrun simctl bootstatus "$phone" -b >/dev/null
  # The first start is slow, and a test would not wait for it.
  start warm
  sleep 30
  xcrun simctl terminate "$phone" $id || true
}
# touch_test <class> [what to do right before it]. A busy machine can take too long to open the app; then once more.
touch_test() {
  for try in 1 2; do
    if [ $# = 2 ]; then fresh; $2; fi
    ok=
    TEST_RUNNER_OUT="$out" xcodebuild test -project build/touch/Touch.xcodeproj -scheme Touch -destination "id=$phone" -derivedDataPath build/touch/build "-only-testing:Touch/$1" > "$out/$1.log" 2>&1 && ok=1
    grep -E "TOUCH|error:|passed|\*\* TEST" "$out/$1.log" || true
    if [ $try = 1 ] && grep -q "Failed to launch" "$out/$1.log"; then
      echo "the app did not open in time, once more"
      if [ $# = 1 ]; then fresh; fi
      continue
    fi
    [ -n "$ok" ]
    return
  done
}
# Two cards due and the reminder a few minutes from now, brought back from the copy that keep.ts makes.
two_due() {
  xcrun simctl uninstall "$phone" $id
  xcrun simctl install "$phone" "$app"
  prefs="$(xcrun simctl get_app_container "$phone" $id data)/Library/Preferences"
  mkdir -p "$prefs"
  AT=$(date -v+6M +%H:%M) python3 - "$prefs/$id.plist" <<'PY'
import json, os, plistlib, sys
state = {"v": 1, "hideInstall": True, "done": {"h-a": 0}, "cards": {c + ":read": {"box": 1, "due": 1} for c in "あい"}, "remind": os.environ["AT"]}
plistlib.dump({"CapacitorStorage.learnjpn": json.dumps(state)}, open(sys.argv[1], "wb"))
PY
}
# Whatever fails here, the rest still runs and tells more.
failed=
touch_test TouchTest || failed=1
touch_test RemindTest two_due || failed=1

# The same app with the self-test page in it.
VITE_SELFTEST=1 npx vite build --logLevel error
cp ios/App/App/public/native-bridge.js ios/App/App/public/cordova*.js dist/ 2>/dev/null || true
rm -r "$app/public"; cp -R dist "$app/public"
# Nobody is there to press Allow. simctl has no switch for speech recognition, so write the answer where iOS keeps it.
xcrun simctl privacy "$phone" grant microphone $id
sqlite3 "$HOME/Library/Developer/CoreSimulator/Devices/$phone/data/Library/TCC/TCC.db" \
  "INSERT OR REPLACE INTO access (service, client, client_type, auth_value, auth_reason, auth_version, flags) VALUES ('kTCCServiceSpeechRecognition', '$id', 0, 2, 2, 1, 0)" || echo "could not allow speech recognition"
start selftest
shown=
for _ in $(seq 200); do
  sleep 4
  plist="$(xcrun simctl get_app_container "$phone" $id data)/Library/Preferences/$id.plist"
  plutil -extract 'CapacitorStorage\.selftest' raw -o "$out/selftest.json" "$plist" 2>/dev/null || true
  # The test waits at each step for its picture.
  step=$(sed -n 's/.*"step":"\([a-z]*\)".*/\1/p' "$out/selftest.json" 2>/dev/null || true)
  if [ -n "$step" ] && [ "$step" != "$shown" ]; then
    xcrun simctl io "$phone" screenshot "$out/lesson-$step.png"
    shown=$step
  fi
  grep -q '"done":true' "$out/selftest.json" 2>/dev/null && break
done
cat "$out/selftest.json"
node -e '
  const r = JSON.parse(require("fs").readFileSync(process.argv[1]))
  if (r.platform !== "ios" || !r.canHear || !r.clips || r.clips.bad.length || !r.lines || r.lines.bad.length || r.notFound || !r.wrote || !r.done) { console.error("self-test failed"); process.exit(1) }' "$out/selftest.json"
[ -z "$failed" ]
