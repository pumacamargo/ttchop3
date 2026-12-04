import test from 'node:test'
import assert from 'node:assert/strict'
import { readFirebaseConfig } from '../src/lib/firebase-config.js'

const env = {
  VITE_FIREBASE_API_KEY: 'test-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'example.invalid',
  VITE_FIREBASE_PROJECT_ID: 'ttchop3',
  VITE_FIREBASE_STORAGE_BUCKET: 'test-bucket',
  VITE_FIREBASE_MESSAGING_SENDER_ID: 'test-sender',
  VITE_FIREBASE_APP_ID: 'test-app',
}

test('maps all six client configuration fields', () => {
  assert.deepEqual(readFirebaseConfig(env), {
    apiKey: 'test-key',
    authDomain: 'example.invalid',
    projectId: 'ttchop3',
    storageBucket: 'test-bucket',
    messagingSenderId: 'test-sender',
    appId: 'test-app',
  })
})
test('missing values report names, never values', () => {
  assert.throws(
    () => readFirebaseConfig({ ...env, VITE_FIREBASE_API_KEY: ' ' }),
    /Missing Firebase configuration: VITE_FIREBASE_API_KEY/,
  )
})
test('rejects a different Firebase project', () => {
  assert.throws(
    () => readFirebaseConfig({ ...env, VITE_FIREBASE_PROJECT_ID: 'other' }),
    /must use the ttchop3 Firebase project/,
  )
})
