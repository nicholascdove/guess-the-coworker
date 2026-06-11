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

## Firestore security rules

This app uses **no login**, so the rules below allow open read/write only within
`games/current` (and its `players`). This is acceptable because nothing secret is
stored in Firestore — answers and unrevealed hints live only in the admin's
browser. Paste `firestore.rules` into **Firestore Database -> Rules -> Publish**.

> Trade-off: anyone with your Firebase config could write to the game doc. For an
> internal icebreaker this is fine. To lock it down later, add Firebase Auth and
> gate writes on an authenticated admin uid.

## Deploy to GitHub Pages

1. Create a GitHub repo and push this project to the default branch.
   ```bash
   git remote add origin https://github.com/<you>/gtc_score_tracker.git
   git push -u origin main
   ```
2. In the repo: **Settings -> Pages -> Build and deployment**. Source:
   **Deploy from a branch**. Branch: `main`, folder: `/ (root)`. Save.
3. Wait for the Pages build, then visit the published URL.
   - Players: the base URL.
   - Admin: append `#admin` to the URL.
4. Make sure `src/firebase-config.js` has your real config and the Firestore
   rules are published, or live sync won't work.

## How to run a game

1. Open the admin URL (`.../#admin`), enter the passcode.
2. Add the roster, set each round's answer and 5 hints, **Open lobby**.
   (Use **Export JSON** to save/reuse a game.)
3. Players open the base URL on their phones/laptops and enter a name.
4. Start the round, reveal hints one at a time, then **Reveal answer & score**.
5. Repeat for 3 rounds; show final results. **Reset** to play again.
