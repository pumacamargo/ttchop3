// Public web configuration of the ttchop3 Firebase project.
//
// It is the same config the webapp ships in its bundle: a Firebase web apiKey is
// public by design and grants nothing on its own. Access control lives in
// firestore.rules, which only lets the signed-in owner touch `users/{uid}`.
// Never add any other credential (service account, admin token, password) here.
//
// The apiKey is substituted from the app's `.env` by scripts/extension-config.mjs,
// so it is never typed by hand and never copied into a chat.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCi5hItLQNGFhtEpdXK9TXzb-UJBLsxfpc',
  projectId: 'ttchop3',
}
