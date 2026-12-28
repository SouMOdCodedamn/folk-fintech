# Folk Fintech

Keeps a community's spending straight: members report what they spent, finance collects the bill, pays them back, tracks the paper voucher and the claim, and records money collected. One codebase gives a website and an Android app.

| | Members | Finance |
|---|---|---|
| Spending | Report amount, reason, type and trip | Match each bill to a report, approve, pay |
| Status | See each report until it is paid back | Five steps: collect, pay, voucher, claim, receive |
| Money in | | Matchless Gifts, trip donations, event donations |
| Reports | | Any week, month or financial year, by type and person |

## How it is built

- `web/` is plain HTML, CSS and JavaScript with no build step. `figures.js` works out every total from dated entries, so nothing is stored twice.
- Firebase holds the data: Google sign-in and Firestore, on the free Spark plan. Bill photos are shrunk and kept in Firestore too, because Firebase's file storage needs the paid plan.
- `android/` is a small Android project that opens the website full screen, so the app is always the same version as the site: install the APK once, and every later change arrives inside the app (`update.js` offers it if the app is open). It also adds "Share to Folk Fintech" for bill photos in WhatsApp. GitHub builds it and opens it on a virtual phone; with the two signing secrets set, it also signs the file, adds a release and offers it inside the app.
- `.github/workflows/` runs the checks, publishes the site, builds the APK and tries it on a virtual phone.

## Security

- Google sign-in only. A new member sees nothing until finance approves them.
- `firebase/firestore.rules` decides who reads and writes what, on Google's side. A member can read their own profile, entries and bill photos. Vouchers, notes, history and collections are finance only.
- The rules also hold the steps in order: a bill can't be approved before it is collected, approved for more than was reported, or put on two vouchers. Steps that touch several records run as one transaction.
- The page runs under a content security policy with no inline scripts. The only outside script allowed is Google's own sign-in helper. Everything people type is escaped before display.
- `web/config.js` is public by design. Finance email addresses are only in the rules pasted into the Firebase console, not in this repo.

Known limits: the finance team is trusted, so the rules stop mistakes and outsiders, not a dishonest finance login. GitHub Pages sites of one account share a browser origin, so a script flaw in another site of this account could reach a signed-in session here; a custom domain removes that. The free plan allows 50,000 reads a day, and opening the finance side reads every entry once.

## Checks

```
npx firebase emulators:exec --project demo-folk --only firestore "node --test tests/rules.test.mjs"
npx firebase emulators:exec --project demo-folk --only auth,firestore "EMULATOR=1 python3 tests/live.py"
python3 tests/live.py                                # the same journey, quickly, without the emulators
python3 preview/build.py && python3 tests/walk.py    # sample data: reports added up a second way
```

`preview/build.py` makes a single page with sample data for trying both sides without an account.

## Set up

1. Create a Firebase project. Turn on Google sign-in (and nothing else), and add the site's address to the authorized domains.
2. Create a Firestore database in production mode. Paste `firebase/firestore.rules` into its Rules tab with the finance team's Gmail addresses in `financeEmails()`.
3. Put the web app settings in `web/config.js`.
4. In the repo settings, set Pages to deploy from GitHub Actions.
