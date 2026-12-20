import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const languages = ['en', 'es', 'ja']
const locale = (language) => JSON.parse(read(`extension/_locales/${language}/messages.json`))

// Every key the extension asks Chrome for: `chrome.i18n.getMessage('key')`, the
// local `t('key')` wrapper of the three scripts, and `data-i18n="key"` in the
// popup markup. Keys built dynamically at runtime are not captured, so the
// scripts pass their literals straight to `t(...)`.
function usedKeys() {
  const sources = [
    'extension/popup.js',
    'extension/content.js',
    'extension/background.js',
    'extension/studio-button.js',
    'extension/popup.html',
  ].map(read)
  const keys = new Set()
  for (const source of sources) {
    for (const match of source.matchAll(
      /(?:chrome\.i18n\.getMessage|(?<![A-Za-z0-9_$.])t)\(\s*'([A-Za-z][A-Za-z0-9]*)'/g,
    )) {
      keys.add(match[1])
    }
    for (const match of source.matchAll(/data-i18n="([A-Za-z][A-Za-z0-9]*)"/g)) {
      keys.add(match[1])
    }
  }
  return keys
}

const manifestPlaceholders = () => {
  const manifest = JSON.parse(read('extension/manifest.json'))
  return [...`${manifest.name} ${manifest.description}`.matchAll(/__MSG_(\w+)__/g)].map(
    (match) => match[1],
  )
}

test('the extension ships the three locales and Chrome can pick a default', () => {
  for (const language of languages) {
    assert.ok(
      existsSync(new URL(`../extension/_locales/${language}/messages.json`, import.meta.url)),
      `extension/_locales/${language}/messages.json exists`,
    )
  }
  const manifest = JSON.parse(read('extension/manifest.json'))
  assert.equal(manifest.default_locale, 'en')
  assert.ok(languages.includes(manifest.default_locale), 'the default locale ships')
})

test('every locale defines the same keys, each with a non-empty message', () => {
  const reference = Object.keys(locale('en')).sort()
  for (const language of languages) {
    const messages = locale(language)
    assert.deepEqual(Object.keys(messages).sort(), reference, `${language} has the same keys`)
    for (const [key, entry] of Object.entries(messages)) {
      assert.equal(typeof entry.message, 'string', `${language}.${key} has a message string`)
      assert.ok(entry.message.trim(), `${language}.${key} is not empty`)
    }
  }
})

test('the manifest name and description resolve through __MSG_ placeholders', () => {
  const placeholders = manifestPlaceholders()
  assert.deepEqual(placeholders.sort(), ['extDescription', 'extName'])
  for (const language of languages) {
    const messages = locale(language)
    for (const key of placeholders) assert.ok(messages[key]?.message, `${language} defines ${key}`)
  }
})

test('every key the extension asks for exists in the three locales', () => {
  const keys = usedKeys()
  assert.ok(keys.size > 20, `found the extension's keys (${keys.size})`)
  for (const language of languages) {
    const messages = locale(language)
    for (const key of keys) assert.ok(messages[key], `${language} defines the used key "${key}"`)
  }
})

test('no locale key is orphaned and none is missing', () => {
  const defined = Object.keys(locale('en')).sort()
  const used = [...new Set([...usedKeys(), ...manifestPlaceholders()])].sort()
  assert.deepEqual(used, defined)
})

test('the Spanish and Japanese copy is actually translated', () => {
  const en = locale('en')
  const es = locale('es')
  const ja = locale('ja')
  assert.equal(es.loginButton.message, 'Iniciar sesión')
  assert.equal(ja.loginButton.message, 'ログイン')
  assert.equal(es.saveButton.message, 'Guardar producto')
  assert.equal(ja.saveButton.message, '商品を保存')
  assert.equal(es.cancelButton.message, 'Cancelar')
  assert.equal(ja.cancelButton.message, 'キャンセル')
  assert.notEqual(en.loginButton.message, es.loginButton.message)
  assert.notEqual(en.loginButton.message, ja.loginButton.message)
  assert.notEqual(en.importButton.message, ja.importButton.message)
})
