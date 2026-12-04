import { initializeApp } from 'firebase/app'
import { readFirebaseConfig } from './firebase-config.js'

export const firebaseApp = initializeApp(readFirebaseConfig(import.meta.env))
