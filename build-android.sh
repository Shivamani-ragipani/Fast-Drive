#!/usr/bin/env bash
# One-command debug APK build (needs Node 20+, JDK 17, Android SDK).
set -euo pipefail
cd "$(dirname "$0")"
npm install
npm test
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
echo "APK: android/app/build/outputs/apk/debug/app-debug.apk"
