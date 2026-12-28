#!/bin/bash
# Installs the app on a virtual phone, opens it, and keeps pictures of what appears.
set -x
APP=io.github.soumodcodedamn.folkfintech
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep versionName | head -1 | tee out/chrome.txt
adb install -r out/folk-fintech-unsigned.apk | tee out/install.txt
adb shell am start -W -n $APP/com.google.androidbrowserhelper.trusted.LauncherActivity | tee out/start.txt
sleep 4;  adb exec-out screencap -p > out/1-start.png
sleep 25; adb exec-out screencap -p > out/2-open.png
adb shell dumpsys activity activities | grep -E "topResumedActivity|ResumedActivity" | head -3 | tee out/top.txt
adb shell cmd package query-activities -a android.intent.action.SEND -t image/jpeg | grep -c $APP | tee out/share.txt
adb logcat -d | grep -E "FATAL EXCEPTION|AndroidRuntime: .*$APP|TWA|TrustedWeb" | tail -20 > out/log.txt || true
