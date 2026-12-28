#!/bin/bash
# Installs the file members download, opens it, and shares a bill photo to it from another app. Keeps pictures and what the page received.
set -x
APP=io.github.soumodcodedamn.folkfintech; MAIN=$APP/com.google.androidbrowserhelper.trusted.LauncherActivity
shot() { adb exec-out screencap -p > "out/$1.png"; adb shell dumpsys activity activities | grep -m1 topResumedActivity >> out/top.txt; }
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb install -r web/folk-fintech.apk | tee out/install.txt
adb install -r tests/sender/app/build/outputs/apk/debug/app-debug.apk | tee -a out/install.txt
adb shell am start -W -n $MAIN; sleep 30; shot 1-open
adb shell input keyevent HOME; sleep 2; adb shell am start -W -n $MAIN; sleep 5; shot 2-back-from-home
adb logcat -c
adb shell input keyevent HOME; sleep 2; adb shell am start -W -n test.sender/.Send; sleep 15; shot 3-shared-while-open
python3 .github/page-check.py > out/page-open.txt 2>&1
# Same again with everything closed first, as on most days
adb shell am force-stop $APP; adb shell am force-stop com.android.chrome; sleep 2
adb shell am start -W -n test.sender/.Send; sleep 20; shot 4-shared-when-closed
python3 .github/page-check.py > out/page-closed.txt 2>&1
adb logcat -d -b crash > out/crash.txt; adb logcat -d | grep -E "AndroidRuntime|TWA|SecurityException" | tail -60 > out/log.txt || true
