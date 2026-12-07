# Switching on accounts, sync and the admin panel

Until these steps are done the site stays local-only, exactly as before.

1. **Own domain first.** Do not invite real users while the app lives on `dvir4477.github.io`: other sites on that address share browser storage with FINORA.
2. **Create a Firebase project** (console.firebase.google.com) → name `finora` → Google Analytics off.
3. **Authentication → Sign-in method:** enable Email/Password (with "Email link"), Google. Apple later (needs an Apple Developer account, then set repository variable `AUTH_APPLE=1`).
4. **Authentication → Settings → Authorized domains:** add the site's domain.
5. **Firestore Database → Create** (production mode, region `eur3` or `europe-west1`).
6. **Deploy rules and indexes:** `npx firebase deploy --only firestore --project <project-id>` from the repo root (the rules are in `firestore.rules`, tested in CI).
7. **Project settings → Your apps → Web app:** copy `apiKey`, `authDomain`, `projectId`, `appId` into GitHub → repo Settings → Secrets and variables → Actions → **Variables**: `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`. (These are public identifiers, not secrets; the rules protect the data.)
8. Re-run the deploy workflow. "My account" appears in the menu.
9. **Make yourself admin:** sign up in the app, copy your User UID from Authentication → Users, then in Firestore create collection `admins`, document id = that UID, any field (e.g. `since: 2026`). Only the console can do this; the rules block it from the app.

Later: App Check (reCAPTCHA Enterprise) against bots; Cloud Functions (Blaze plan) for payments webhooks and for fully deleting blocked accounts.
