import { useEffect, useState } from 'react'
import { getAuth, onAuthStateChanged, setPersistence, browserLocalPersistence, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth'
import { firebaseApp } from './lib/firebase.js'
import { messages } from './lib/i18n.js'
import { moduleNames, requiredModules } from './lib/modules.js'

const auth = getAuth(firebaseApp)
export default function App() {
 const [language, setLanguage] = useState(() => localStorage.getItem('language') || 'en')
 const lang = messages[language] ? language : 'en'
 const t = messages[lang]
 const [user, setUser] = useState(undefined)
 const [register, setRegister] = useState(false)
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState('')
 const [module, setModule] = useState(3)
 useEffect(() => onAuthStateChanged(auth, setUser), [])
 useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('language', lang) }, [lang])
 async function submit(event) {
  event.preventDefault(); setBusy(true); setError('')
  const data = new FormData(event.currentTarget)
  try {
   await setPersistence(auth, browserLocalPersistence)
   await (register ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(auth, data.get('email'), data.get('password'))
  } catch { setError(t.authError) } finally { setBusy(false) }
 }
 return <><header><strong>ttchop3</strong><label>Language / Idioma / 言語 <select aria-label="Language" value={lang} onChange={e => setLanguage(e.target.value)}><option value="en">English</option><option value="es">Español</option><option value="ja">日本語</option></select></label>{user && <><span>{user.email}</span><button onClick={() => signOut(auth).catch(() => setError(t.error))}>{t.logout}</button></>}</header>
 {error && <p role="alert">{error}</p>}
 {user === undefined ? <main>{t.loading}</main> : !user ? <main className="auth"><h1>{register ? t.register : t.login}</h1><form onSubmit={submit}><label>{t.email}<input name="email" type="email" autoComplete="email" required /></label><label>{t.password}<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={6} required /></label><button disabled={busy}>{busy ? t.loading : register ? t.register : t.login}</button></form><button onClick={() => {setRegister(!register); setError('')}}>{register ? t.login : t.register}</button></main> : <div className="shell"><aside><nav aria-label="Modules">{moduleNames[lang].map((name, i) => <button key={i} aria-current={module === i+1 ? 'page' : undefined} onClick={() => setModule(i+1)}>{i+1}. {name}<small>{requiredModules.includes(i+1) ? t.required : t.optional}</small></button>)}</nav></aside><main><h1>{t.welcome}</h1><p>{user.email}</p><h2>{module}. {moduleNames[lang][module-1]}</h2><p>{t.empty}</p></main></div>}</>
}
