// PUBLIC Firebase client config — safe to commit. Fill these in from your
// Firebase project (Project settings -> General -> "Your apps" -> Web app).
// See README.md "Firebase setup".
export const firebaseConfig = {
  apiKey: "REPLACE_ME",
  authDomain: "REPLACE_ME.firebaseapp.com",
  projectId: "REPLACE_ME",
  storageBucket: "REPLACE_ME.appspot.com",
  messagingSenderId: "REPLACE_ME",
  appId: "REPLACE_ME",
};

// Soft gate for the admin screen. Not a security boundary (client-side only).
// Change this to whatever you'll type to open the admin panel.
export const ADMIN_PASSCODE = "changeme";
