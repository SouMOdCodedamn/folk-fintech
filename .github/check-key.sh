#!/bin/bash
# Checks the two signing secrets before anything is built, and says in plain words what is wrong.
# Leaves the key and its password in $RUNNER_TEMP for the signing step. Never prints either.
bad() { echo "::error title=Nothing was released::$1"; exit 1; }
[ -n "$KEYSTORE_BASE64" ] || bad "The secret KEYSTORE_BASE64 is missing."
[ -n "$KEYSTORE_PASSWORD" ] || bad "The secret KEYSTORE_PASSWORD is missing."
printf %s "$KEYSTORE_BASE64" | tr -d ' \r\n' | base64 -d > "$RUNNER_TEMP/key.jks" 2>/dev/null ||
  bad "KEYSTORE_BASE64 is not complete. Open KEYSTORE_BASE64.txt, press Ctrl+A and Ctrl+C, and paste all of it into the secret again."
KEYSTORE_PASSWORD="${KEYSTORE_PASSWORD//[$'\r\n']/}"; export KEYSTORE_PASSWORD
if printf %s "$KEYSTORE_PASSWORD" | LC_ALL=C grep -q '[^ -~]'; then
  bad "KEYSTORE_PASSWORD has a character that is not on a normal keyboard, such as the dots of a hidden password or an invisible space. Update the secret and type the password by hand."
fi
if ! OUT=$(LC_ALL=C keytool -J-Duser.language=en -list -keystore "$RUNNER_TEMP/key.jks" -storepass:env KEYSTORE_PASSWORD 2>&1); then
  case "$OUT" in
    *"password was incorrect"*) bad "KEYSTORE_PASSWORD is not the password of the key in KEYSTORE_BASE64. Update the secret with the password typed when the key was made." ;;
    *) bad "KEYSTORE_BASE64 is not a key file. Make KEYSTORE_BASE64.txt again from folk-fintech.jks and paste all of it." ;;
  esac
fi
[ "$(grep -c PrivateKeyEntry <<< "$OUT")" = 1 ] || bad "The key file must hold exactly one key."
(umask 077; printf %s "$KEYSTORE_PASSWORD" > "$RUNNER_TEMP/key.pass"); echo "Both signing secrets work together."
