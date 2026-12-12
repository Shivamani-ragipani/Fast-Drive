@echo off
rem One-command debug APK build on Windows (needs Node 20+, JDK 17, Android SDK).
cd /d %~dp0
call npm install || exit /b 1
call npm test || exit /b 1
call npm run build || exit /b 1
call npx cap sync android || exit /b 1
cd android
call gradlew.bat assembleDebug || exit /b 1
echo APK: android\app\build\outputs\apk\debug\app-debug.apk
