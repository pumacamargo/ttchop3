import { lazy, Suspense, useEffect, useState } from 'react'
import {
  getAuth,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { firebaseApp } from './lib/firebase.js'
import { messages } from './lib/i18n.js'
const Workspace = lazy(() => import('./pages/Workspace.jsx'))

const auth = getAuth(firebaseApp)
export default function App() {
  const [language, setLanguage] = useState(() => localStorage.getItem('language') || 'en')
  const lang = messages[language] ? language : 'en'
  const t = messages[lang]
  const [user, setUser] = useState(undefined)
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(
    () =>
      onAuthStateChanged(auth, (next) => {
        setUser(next)
        setRegister(false)
      }),
    [],
  )
  useEffect(() => {
    document.documentElement.lang = lang
    localStorage.setItem('language', lang)
  }, [lang])
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const data = new FormData(event.currentTarget)
    try {
      await setPersistence(auth, browserLocalPersistence)
      await (register ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(
        auth,
        data.get('email'),
        data.get('password'),
      )
    } catch {
      setError(t.authError)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <header>
        <strong>ttchop3</strong>
        <label>
          Language / Idioma / 言語{' '}
          <select aria-label="Language" value={lang} onChange={(e) => setLanguage(e.target.value)}>
            <option value="en">English</option>
            <option value="es">Español</option>
            <option value="ja">日本語</option>
          </select>
        </label>
        {user && (
          <>
            <span>{user.email}</span>
            <button onClick={() => signOut(auth).catch(() => setError(t.error))}>{t.logout}</button>
          </>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {user === undefined ? (
        <main>{t.loading}</main>
      ) : !user ? (
        <main className="auth">
          <h1>{register ? t.register : t.login}</h1>
          <form onSubmit={submit}>
            <label>
              {t.email}
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              {t.password}
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                minLength={6}
                required
              />
            </label>
            <button disabled={busy}>{busy ? t.loading : register ? t.register : t.login}</button>
          </form>
          <button
            onClick={() => {
              setRegister(!register)
              setError('')
            }}
          >
            {register ? t.login : t.register}
          </button>
        </main>
      ) : (
        <Suspense fallback={<main>{t.loading}</main>}>
          <Workspace key={user.uid} user={user} lang={lang} />
        </Suspense>
      )}
    </>
  )
}
