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
- `supabase/schema.sql` is the database: tables, access rules, and one function for each step.
- `android/` is a small Android project that opens the website full screen, so the app is always the same version as the site: install the APK once, and every later change arrives inside the app (`update.js` offers it if the app is open). It also adds "Share to Folk Fintech" for bill photos in WhatsApp.
- `.github/workflows/` runs the checks, publishes the site and builds the APK.

## Security

- Google sign-in only. A new member sees nothing until finance approves them.
- Row level security decides who reads what. A member can read their own profile and entries. Vouchers, claims, notes, history and collections are readable by finance only.
- No table can be written to directly. Every change goes through a database function that checks who is asking and whether that step is allowed now: a bill can't be approved before it is collected, paid twice, or put on two vouchers.
- Bill photos are in a private bucket and open through links that expire after an hour.
- The page runs under a content security policy that allows no inline or third-party scripts, and everything people type is escaped before display.
- `web/config.js` holds only Supabase's publishable key. Finance emails are in the database, not in this repo.

Known limit: GitHub Pages sites of one account share a browser origin, so a script flaw in another site of this account could reach a signed-in session here. A custom domain removes that.

## Checks

```
psql -f tests/rules_test.sql      # acts as a stranger, two members and finance, on an empty Postgres
python3 preview/build.py && python3 tests/walk.py   # the full journey in Chrome, with sample data
python3 tests/live.py             # sign-in routing, sharing and offline opening of the real pages
```

`preview/build.py` makes a single page with sample data for trying both sides without an account.

## Set up

1. Create a Supabase project and run `supabase/schema.sql`.
2. Add finance people: `insert into public.staff (email, name) values ('name@example.com', 'Name');`
3. Turn on Google sign-in in Supabase and add the site address to its redirect list. Turn email sign-up off.
4. Put the project address and publishable key in `web/config.js`.
5. In the repo settings, set Pages to deploy from GitHub Actions.
