#!/bin/bash
# Builds an UNSIGNED iPhone .ipa of Capri Mobile on a Mac, the same way codemagic.yaml does, and puts it
# on the Desktop. Sign and install it with Sideloadly (or AltStore) and your Apple ID.
#
#   bash capri-mobile/scripts/build-ipa.sh
#
# Needs Xcode 27 (Expo SDK 58 doesn't build with older ones). Installs Node 22 and CocoaPods with
# Homebrew when they're missing.
set -euo pipefail

cd "$(dirname "$0")/.."
MOBILE_DIR="$(pwd)"
step() { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31mxx %s\033[0m\n' "$1" >&2; exit 1; }

step "Checking Xcode"
xcodebuild -version >/dev/null 2>&1 || fail "Xcode isn't set up. Run: sudo xcode-select -s /Applications/Xcode.app"
xcodebuild -version
XCODE_MAJOR=$(xcodebuild -version | awk 'NR==1{split($2,v,"."); print v[1]}')
[ "$XCODE_MAJOR" -ge 27 ] || fail "Xcode $XCODE_MAJOR is selected; Capri Mobile needs Xcode 27. Run: sudo xcode-select -s /Applications/Xcode.app"

step "Checking Node and CocoaPods"
if [ -x /opt/homebrew/bin/brew ]; then eval "$(/opt/homebrew/bin/brew shellenv)"; elif [ -x /usr/local/bin/brew ]; then eval "$(/usr/local/bin/brew shellenv)"; fi
need_brew() { command -v brew >/dev/null 2>&1 || fail "Homebrew is missing: install it from https://brew.sh, then run this again."; }
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$NODE_MAJOR" -lt 20 ]; then
  need_brew
  brew install node@22
  export PATH="$(brew --prefix node@22)/bin:$PATH"
fi
if ! command -v pod >/dev/null 2>&1; then
  need_brew
  brew install cocoapods
fi
echo "node $(node -v), CocoaPods $(pod --version)"

step "Installing dependencies (also patches llama.rn for iOS)"
npm ci --no-audit --no-fund

step "Downloading React Native's prebuilt iOS parts (big, shows progress, resumes if cut off)"
# pod install fetches these with a silent curl that can't resume, so a slow or dropped
# connection looks like a hang. Fetch them here into the cache pod install reads from.
RN_VERSION=$(node -p "require('$MOBILE_DIR/node_modules/react-native/package.json').version")
RN_CACHE="$HOME/Library/Caches/ReactNative"
mkdir -p "$RN_CACHE"
for part in core dependencies; do
  for conf in debug release; do
    name="reactnative-$part-$RN_VERSION-$conf.tar.gz"
    url="https://repo.reactnative.dev/maven2/com/facebook/react/react-native-artifacts/$RN_VERSION/react-native-artifacts-$RN_VERSION-reactnative-$part-$conf.tar.gz"
    want=$(curl -fsSL --retry 5 "$url.sha1" | tr -d '[:space:]' || true)
    if [ -f "$RN_CACHE/$name" ] && [ -n "$want" ] && [ "$(shasum -a 1 "$RN_CACHE/$name" | cut -d' ' -f1)" = "$want" ]; then
      echo "$name: already downloaded"
      continue
    fi
    echo "$name:"
    ok=0
    for try in 1 2 3 4 5 6; do
      if curl -fL -C - --retry 10 --retry-delay 3 --connect-timeout 20 --speed-limit 1024 --speed-time 60 \
           --progress-bar -o "$RN_CACHE/$name.part" "$url"; then ok=1; break; fi
      echo "  connection dropped, resuming (try $try of 6)..."
      sleep 3
    done
    [ "$ok" = 1 ] || fail "Couldn't download $name. Check the internet connection and run this again: it picks up where it stopped."
    got=$(shasum -a 1 "$RN_CACHE/$name.part" | cut -d' ' -f1)
    if [ -n "$want" ] && [ "$got" != "$want" ]; then
      rm -f "$RN_CACHE/$name.part"
      fail "$name came down damaged. Run this again to re-download it."
    fi
    mv "$RN_CACHE/$name.part" "$RN_CACHE/$name"
  done
done

step "Generating the iOS project"
CI=1 npx expo prebuild --platform ios --clean --no-install

step "Installing iOS libraries (CocoaPods)"
(cd "$MOBILE_DIR/ios" && pod install)

step "Building (no code signing). Takes 10-25 minutes the first time"
cd "$MOBILE_DIR/ios"
WORKSPACE=$(ls -d *.xcworkspace | head -1)
SCHEME=$(basename "$WORKSPACE" .xcworkspace)
LOG="$MOBILE_DIR/xcodebuild.log"
if ! xcodebuild \
  -workspace "$WORKSPACE" \
  -scheme "$SCHEME" \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  build > "$LOG" 2>&1; then
  grep -n -B3 -A12 -E "error:|failed with|Command .* failed|fatal" "$LOG" | head -150 || true
  tail -30 "$LOG"
  fail "The build failed. The full log is $LOG: send it to whoever is helping you."
fi

step "Packaging the .ipa"
APP=$(ls -d "$MOBILE_DIR"/ios/build/Build/Products/Release-iphoneos/*.app | head -1)
VERSION=$(node -p "require('$MOBILE_DIR/app.json').expo.version")
OUT="$HOME/Desktop/CapriMobile-${VERSION}-ios-unsigned.ipa"
TMP=$(mktemp -d)
mkdir -p "$TMP/Payload"
cp -R "$APP" "$TMP/Payload/"
rm -f "$OUT"
(cd "$TMP" && zip -qry "$OUT" Payload)
rm -rf "$TMP"

printf '\n\033[1;32mDone: %s\033[0m\n' "$OUT"
echo "Install it with Sideloadly: plug in the iPhone, drag the .ipa in, enter your Apple ID, Start."
