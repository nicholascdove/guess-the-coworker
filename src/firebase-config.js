// PUBLIC Firebase client config — safe to commit. Fill these in from your
// Firebase project (Project settings -> General -> "Your apps" -> Web app).
// See README.md "Firebase setup".
export const firebaseConfig = {
  apiKey: "AIzaSyDyKeAa2YgfpQwclgKHiBCBkDXEDQlEtng",
  authDomain: "guess-the-coworker.firebaseapp.com",
  projectId: "guess-the-coworker",
  storageBucket: "guess-the-coworker.firebasestorage.app",
  messagingSenderId: "216528119394",
  appId: "1:216528119394:web:ab99e89ab8d1a2e859933b",
};

// Soft gate for the admin screen. Not a security boundary (client-side only).
// Change this to whatever you'll type to open the admin panel.
export const ADMIN_PASSCODE = "mayo2026";
