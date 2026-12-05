const fields = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
}

export function readFirebaseConfig(env) {
  const missing = Object.values(fields).filter(
    (key) => key !== fields.storageBucket && !env[key]?.trim(),
  )
  if (missing.length) {
    throw new Error(`Missing Firebase configuration: ${missing.join(', ')}`)
  }
  const config = Object.fromEntries(
    Object.entries(fields).map(([field, key]) => [field, env[key]?.trim() || '']),
  )
  if (config.projectId !== 'ttchop3') {
    throw new Error('This app must use the ttchop3 Firebase project.')
  }
  return config
}
