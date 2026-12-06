// Fills extension/firebase-config.js with the project's public web apiKey, read
// from the local `.env` (which is git-ignored).
//
// The value is never printed and never passed as a CLI argument: it goes from the
// `.env` file straight into the extension file. A Firebase web apiKey is public by
// design — it ships inside the webapp bundle too — and grants nothing on its own;
// access control lives in firestore.rules.
import { readFile, writeFile } from 'node:fs/promises'

const root = new URL('..', import.meta.url)
const env = await readFile(new URL('.env', root), 'utf8')
const read = (key) => env.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim() || ''
if (read('VITE_FIREBASE_PROJECT_ID') !== 'ttchop3') {
  throw new Error('The .env file does not point at the ttchop3 Firebase project')
}
const apiKey = read('VITE_FIREBASE_API_KEY')
if (!apiKey) throw new Error('VITE_FIREBASE_API_KEY is missing from .env')

const path = new URL('extension/firebase-config.js', root)
const source = await readFile(path, 'utf8')
if (!/apiKey: '[^']*'/.test(source))
  throw new Error('extension/firebase-config.js has no apiKey line')
await writeFile(path, source.replace(/apiKey: '[^']*'/, `apiKey: '${apiKey}'`))
console.log('extension/firebase-config.js: apiKey updated from .env (value not printed)')
