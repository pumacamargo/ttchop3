import { useState } from 'react'
import { firebaseApp } from '../lib/firebase.js'

const messages = {
  en: { title: 'Hello, ttchop3', status: 'The technical foundation is ready.', project: 'Firebase project', note: 'Login and the content dashboard will arrive in the next phases.' },
  es: { title: 'Hola, ttchop3', status: 'La base técnica está lista.', project: 'Proyecto Firebase', note: 'El login y el dashboard de contenido llegarán en las siguientes fases.' },
  ja: { title: 'こんにちは、ttchop3', status: '技術基盤の準備ができました。', project: 'Firebase プロジェクト', note: 'ログインとコンテンツダッシュボードは今後のフェーズで追加されます。' },
}

export default function WelcomePage() {
  const [language, setLanguage] = useState('en')
  const text = messages[language]

  function changeLanguage(event) {
    const next = event.target.value
    setLanguage(next)
    document.documentElement.lang = next
  }

  return (
    <main>
      <label htmlFor="language">Language / Idioma / 言語</label>
      <select id="language" value={language} onChange={changeLanguage}>
        <option value="en">English</option>
        <option value="es">Español</option>
        <option value="ja">日本語</option>
      </select>
      <h1>{text.title}</h1>
      <p>{text.status}</p>
      <p>{text.project}: <strong data-testid="project-id">{firebaseApp.options.projectId}</strong></p>
      <p>{text.note}</p>
    </main>
  )
}
