# Guess-the-Coworker Score Tracker

A live "guess the co-worker" icebreaker scoreboard. Static site (GitHub Pages)
+ Firebase Firestore for live state. No build step.

## Firebase setup (one time)

1. Go to https://console.firebase.google.com and create a project (free).
2. In the project, open **Build -> Firestore Database -> Create database**.
   Start in **production mode**; pick a region close to you.
3. Open **Project settings (gear) -> General -> Your apps -> Web (</>)**.
   Register an app (no hosting needed). Copy the `firebaseConfig` values.
4. Paste those values into `src/firebase-config.js`, and set `ADMIN_PASSCODE`.
5. Apply the security rules: **Firestore Database -> Rules**, paste the contents
   of `firestore.rules`, and **Publish**.

## Run locally

```bash
python3 -m http.server 8000
```
Then open http://localhost:8000 (admin: http://localhost:8000/#admin).
