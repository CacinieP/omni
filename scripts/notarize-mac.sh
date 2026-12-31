#!/usr/bin/env bash
# Build, Developer ID sign, smoke-test, notarize, and staple macOS release
# artifacts (Omni.app inside ZIP + DMG, plus DMG itself) and generate SHA256SUMS.
#
# Auth (in priority order):
#   1. App Store Connect API Key: ASC_KEY_ID + ASC_ISSUER_ID + ASC_KEY_PATH
#      (ASC_KEY_PATH defaults to ~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8)
#   2. Keychain profile: NOTARY_PROFILE
#   3. Env vars: APPLE_ID + APPLE_PASSWORD + APPLE_TEAM_ID
#
# Optional flags:
#   NOTARIZE=0   Build, sign, verify and package without submitting to Apple.
#   SKIP_BUILD=1 Reuse existing dist/mac-*/Omni.app instead of rebuilding/re-signing.
#   SKIP_SMOKE=1 Skip packaged smoke test.
#   TEAM_ID=...  Optional expected TeamIdentifier (defaults to APPLE_TEAM_ID if set).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

VERSION="$(node -p "require('./package.json').version")"
ARCH="$(uname -m)"
if [ "$ARCH" = "arm64" ]; then
  MAC_DIR="dist/mac-arm64"
  ZIP_ARCH="arm64"
else
  MAC_DIR="dist/mac"
  ZIP_ARCH="x64"
fi

APP="$REPO_ROOT/$MAC_DIR/Omni.app"
ZIP_OUT="$REPO_ROOT/dist/Omni-${VERSION}-${ZIP_ARCH}-mac.zip"
DMG_OUT="$REPO_ROOT/dist/omni-${VERSION}.dmg"
CHECKSUMS="$REPO_ROOT/dist/SHA256SUMS.txt"
PROFILE="${NOTARY_PROFILE:-}"
TEAM_ID="${TEAM_ID:-${APPLE_TEAM_ID:-}}"
NOTARIZE="${NOTARIZE:-1}"
SKIP_BUILD="${SKIP_BUILD:-0}"
SKIP_SMOKE="${SKIP_SMOKE:-0}"

IDENTITY="$(security find-identity -v -p codesigning | grep 'Developer ID Application:' | head -n 1 | sed -E 's/.*"([^"]+)".*/\1/' || true)"
if [ -z "$IDENTITY" ]; then
  echo "FATAL: No 'Developer ID Application' certificate found in Keychain." >&2
  exit 1
fi
echo "==> Signing identity: $IDENTITY"

notary_args=()
if [ "$NOTARIZE" = "1" ]; then
  ASC_KEY_FILE="${ASC_KEY_PATH:-}"
  if [ -z "$ASC_KEY_FILE" ] && [ -n "${ASC_KEY_ID:-}" ]; then
    ASC_KEY_FILE="$HOME/.appstoreconnect/private_keys/AuthKey_${ASC_KEY_ID}.p8"
  fi
  if [ -n "${ASC_KEY_ID:-}" ] && [ -n "${ASC_ISSUER_ID:-}" ] && [ -n "$ASC_KEY_FILE" ] && [ -f "$ASC_KEY_FILE" ]; then
    echo "==> Using App Store Connect API Key ($ASC_KEY_ID)"
    notary_args=(--key "$ASC_KEY_FILE" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID")
  elif [ -n "$PROFILE" ] && xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1; then
    echo "==> Using notarytool keychain profile: $PROFILE"
    notary_args=(--keychain-profile "$PROFILE")
  elif [ -n "${APPLE_ID:-}" ] && [ -n "${APPLE_PASSWORD:-}" ] && [ -n "${APPLE_TEAM_ID:-}" ]; then
    echo "==> Using APPLE_ID / APPLE_PASSWORD / APPLE_TEAM_ID credentials"
    notary_args=(--apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID")
  else
    echo "FATAL: Set ASC_KEY_ID/ASC_ISSUER_ID (+ ASC_KEY_PATH), NOTARY_PROFILE, or APPLE_ID/APPLE_PASSWORD/APPLE_TEAM_ID." >&2
    exit 1
  fi
fi

if [ "$SKIP_BUILD" != "1" ]; then
  echo "==> Building and signing Omni.app ($VERSION, $ZIP_ARCH)"
  rm -rf "$REPO_ROOT/dist/$MAC_DIR" "$ZIP_OUT" "$DMG_OUT"
  npm run build
  npx electron-builder --mac dir --publish never
else
  echo "==> Reusing existing signed app bundle: $APP"
  rm -f "$ZIP_OUT" "$DMG_OUT"
fi

[ -d "$APP" ] || { echo "FATAL: Expected app bundle missing: $APP" >&2; exit 1; }

echo "==> Verifying code signature and Hardened Runtime"
codesign --verify --deep --strict "$APP"
CODESIGN_INFO="$(codesign -dv --verbose=4 "$APP" 2>&1)"
if [ -n "$TEAM_ID" ]; then
  grep -q "TeamIdentifier=$TEAM_ID" <<< "$CODESIGN_INFO"
fi
grep -q 'flags=0x10000(runtime)' <<< "$CODESIGN_INFO"

if [ "$SKIP_SMOKE" != "1" ]; then
  echo "==> Running packaged smoke test"
  OMNI_SMOKE_APP="$APP/Contents/MacOS/Omni" npm run smoke
fi

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

if [ "$NOTARIZE" = "1" ]; then
  echo "==> Notarizing Omni.app"
  APP_SUBMISSION="$STAGE/Omni-${VERSION}-app.zip"
  ditto -c -k --keepParent "$APP" "$APP_SUBMISSION"
  xcrun notarytool submit "$APP_SUBMISSION" "${notary_args[@]}" --wait
  xcrun stapler staple "$APP"
  xcrun stapler validate "$APP"
  spctl --assess --type execute --verbose "$APP"
fi

echo "==> Packaging ZIP from signed/stapled Omni.app"
ditto -c -k --keepParent "$APP" "$ZIP_OUT"

echo "==> Creating DMG from signed/stapled Omni.app"
mkdir -p "$STAGE/dmg"
ditto "$APP" "$STAGE/dmg/Omni.app"
ln -s /Applications "$STAGE/dmg/Applications"
hdiutil create -volname "Omni ${VERSION}" -srcfolder "$STAGE/dmg" -ov -format UDZO "$DMG_OUT" >/dev/null
codesign --force --sign "$IDENTITY" --timestamp "$DMG_OUT"

if [ "$NOTARIZE" = "1" ]; then
  echo "==> Notarizing and stapling DMG"
  xcrun notarytool submit "$DMG_OUT" "${notary_args[@]}" --wait
  xcrun stapler staple "$DMG_OUT"
  xcrun stapler validate "$DMG_OUT"
fi

echo "==> Generating SHA256SUMS.txt"
(cd "$REPO_ROOT/dist" && shasum -a 256 "$(basename "$DMG_OUT")" "$(basename "$ZIP_OUT")" > "$CHECKSUMS")
cat "$CHECKSUMS"
echo "==> Done: $DMG_OUT and $ZIP_OUT"
