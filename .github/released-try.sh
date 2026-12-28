#!/bin/bash
set -x
APP=io.github.soumodcodedamn.folkfintech; MAIN=$APP/com.google.androidbrowserhelper.trusted.LauncherActivity
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb install -r web/folk-fintech.apk | tee out/install.txt
sleep 15; adb shell pm verify-app-links --re-verify $APP; sleep 10; adb shell pm get-app-links $APP | tee out/links.txt
adb shell am start -W -n $MAIN; sleep 30; adb exec-out screencap -p > out/1-open.png
adb shell am force-stop com.android.chrome; adb shell am start -W -n $MAIN; sleep 15; adb exec-out screencap -p > out/2-again.png
adb push web/assets/icons/icon-512.png /sdcard/Pictures/bill.png
adb shell content call --method scan_volume --uri content://media --arg external_primary; sleep 5
ID=$(adb shell content query --uri content://media/external/images/media --projection _id:_display_name | grep bill.png | sed -E 's/.*_id=([0-9]+).*/\1/' | head -1); echo "photo $ID" | tee out/photo.txt
adb logcat -c
adb shell am start -W -a android.intent.action.SEND -t image/png --eu android.intent.extra.STREAM content://media/external/images/media/$ID --grant-read-uri-permission -n $MAIN | tee out/share.txt
sleep 20; adb exec-out screencap -p > out/3-shared.png
adb logcat -d | grep -iE "TWA|TrustedWeb|OriginVerif|digital asset|share|Permission Denial|FATAL" | tail -40 > out/log.txt || true
