import { useEffect, useState } from 'react'
import { workspaceMessages } from '../lib/workspace-i18n.js'
import { identitySlots, validateImage } from '../lib/identity.js'
import { conceptMessages, conceptMaxLength } from '../lib/concept.js'
import { isValidAccountUrl } from '../lib/account-url.js'
import { identityStorageEnabled } from '../lib/identity-storage.js'
import './identity.css'
import { ReferenceClosenessField } from './ReferenceClosenessField.jsx'
import { ReferenceAccountsCard } from './ReferenceAccountsCard.jsx'
import { ImageTextModeField } from './ImageGenerationInputs.jsx'
import { ImageModelField, VideoModelField } from './ModelPreferenceFields.jsx'
import { normalizeReferenceAccounts } from '../lib/reference-accounts.js'

export const identityMessages = {
  en: {
    slots: [
      'Logo image',
      'Color reference image',
      'Style reference image',
      'Typography reference image',
    ],
    unavailable:
      'Storage is not configured. You can preview images and save their references, but files are NOT uploaded.',
    help: 'PNG, JPEG or WebP · up to 5 MB per image.',
    local: 'Local preview only. If not uploaded, select the file again after leaving this form.',
    missing: 'File not stored. Select it again once storage is configured.',
    error:
      'Upload failed. Check storage configuration and permissions, then select the file again.',
    type: 'Choose a PNG, JPEG or WebP image.',
    size: 'Choose a non-empty image up to 5 MB.',
    decode: 'This file could not be opened as an image.',
    remove: 'Remove image',
    loading: 'Saving / uploading…',
    ready: 'Uploaded',
    accountUrl: 'Account URL',
    accountUrlHelp: 'Public profile of this account. Example: https://www.tiktok.com/@account',
    accountUrlInvalid: 'Enter a valid URL starting with http:// or https://, or leave it empty.',
  },
  es: {
    slots: [
      'Imagen del logo',
      'Imagen de referencia de colores',
      'Imagen de referencia de estilo',
      'Imagen de referencia de tipografías',
    ],
    unavailable:
      'Falta configurar el almacenamiento. Puedes previsualizar imágenes y guardar sus referencias, pero los archivos NO se suben.',
    help: 'PNG, JPEG o WebP · hasta 5 MB por imagen.',
    local:
      'Solo vista previa local. Si no se sube, tendrás que seleccionar el archivo de nuevo al salir de este formulario.',
    missing: 'Archivo no almacenado. Selecciónalo de nuevo cuando se configure el almacenamiento.',
    error:
      'No se pudo subir. Revisa la configuración y los permisos de almacenamiento y selecciona el archivo de nuevo.',
    type: 'Elige una imagen PNG, JPEG o WebP.',
    size: 'Elige una imagen no vacía de hasta 5 MB.',
    decode: 'No se pudo abrir este archivo como imagen.',
    remove: 'Quitar imagen',
    loading: 'Guardando / subiendo…',
    ready: 'Subida',
    accountUrl: 'URL de la cuenta',
    accountUrlHelp: 'Perfil público de esta cuenta. Ejemplo: https://www.tiktok.com/@cuenta',
    accountUrlInvalid: 'Escribe una URL válida que empiece por http:// o https://, o déjala vacía.',
  },
  ja: {
    slots: ['ロゴ画像', '色の参考画像', 'スタイルの参考画像', 'フォントの参考画像'],
    unavailable:
      'ストレージの設定が必要です。プレビューと参照情報の保存はできますが、ファイルはアップロードされません。',
    help: 'PNG・JPEG・WebP、画像ごとに5 MBまで。',
    local: 'ローカルプレビューのみ。未アップロードの場合、画面を離れた後に再選択が必要です。',
    missing: 'ファイルは保存されていません。ストレージ設定後に再選択してください。',
    error: 'アップロード失敗。設定と権限を確認し、ファイルを再選択してください。',
    type: 'PNG・JPEG・WebPを選択してください。',
    size: '空でない5 MB以下の画像を選択してください。',
    decode: '画像を開けませんでした。',
    remove: '画像を削除',
    loading: '保存・アップロード中…',
    ready: 'アップロード済み',
    accountUrl: 'アカウントURL',
    accountUrlHelp: 'このアカウントの公開プロフィール。例：https://www.tiktok.com/@account',
    accountUrlInvalid:
      'http:// または https:// で始まる有効なURLを入力するか、空のままにしてください。',
  },
}

function ImageField({ slot, title, asset, file, onChange, disabled, text }) {
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!file) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const source = preview || (asset?.status === 'ready' ? asset.downloadUrl : '')
  return (
    <fieldset className="identity-upload" disabled={disabled} data-slot={slot}>
      <legend>{title}</legend>
      <label>
        <span className="muted">{text.help}</span>
        <input
          aria-label={title}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const selected = e.target.files?.[0]
            e.target.value = ''
            if (!selected) return
            const invalid = validateImage(selected)
            setError(invalid ? text[invalid] : '')
            if (!invalid) onChange(selected)
          }}
        />
      </label>
      {source && (
        <img
          className="identity-preview"
          src={source}
          alt={title}
          onError={() => {
            setError(text.decode)
            if (file) onChange(null)
          }}
        />
      )}
      {(file || asset) && (
        <>
          <p className="identity-filename">{file?.name || asset.name}</p>
          <p>
            {file
              ? text.local
              : asset.status === 'ready'
                ? text.ready
                : asset.status === 'error'
                  ? text.error
                  : text.missing}
          </p>
          <button
            type="button"
            onClick={() => {
              onChange(null)
              setError('')
            }}
          >
            {text.remove}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  )
}

export function ChannelIdentityForm({ channel, lang, busy, onSave }) {
  const t = workspaceMessages[lang],
    text = identityMessages[lang],
    conceptText = conceptMessages[lang]
  const [assets, setAssets] = useState(channel.identity?.assets || {})
  const [files, setFiles] = useState({})
  const [closeness, setCloseness] = useState(channel.referenceClosenessPercent ?? null)
  const [accountLink, setAccountLink] = useState(channel.accountUrl || '')
  const [linkError, setLinkError] = useState('')
  const [refAccounts, setRefAccounts] = useState(() =>
    normalizeReferenceAccounts(channel.referenceAccounts),
  )
  function validateLink(value) {
    const error = value.trim() && !isValidAccountUrl(value) ? text.accountUrlInvalid : ''
    setLinkError(error)
    return !error
  }
  function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const rawLink = String(form.get('accountUrl') || '').trim()
    if (!validateLink(rawLink)) return
    onSave(
      {
        name: form.get('name').trim(),
        platform: form.get('platform'),
        referenceClosenessPercent: closeness,
        imageTextMode: form.get('imageTextMode') || null,
        imageModel: form.get('imageModel') || null,
        videoModel: form.get('videoModel') || null,
        accountUrl: rawLink || null,
        concept: form.get('concept') || null,
        identity: {
          assets,
        },
        referenceAccounts: refAccounts,
      },
      files,
    )
  }
  return (
    <form className="card glass-card identity-form" onSubmit={submit} aria-busy={busy}>
      <h2>
        {t.channel} · {t.identity}
      </h2>
      {!identityStorageEnabled && (
        <p role="note" className="identity-warning">
          {text.unavailable}
        </p>
      )}
      <fieldset disabled={busy} className="identity-text-fields">
        <label>
          {t.name}
          <input name="name" defaultValue={channel.name || ''} required maxLength={200} />
        </label>
        <label>
          {t.platform}
          <select
            aria-label={t.platform}
            name="platform"
            defaultValue={channel.platform || 'tiktok'}
          >
            <option value="tiktok">TikTok</option>
            <option value="youtube">YouTube</option>
            <option value="instagram">Instagram</option>
          </select>
        </label>
        <label className="account-url-field">
          {text.accountUrl}
          <input
            name="accountUrl"
            aria-label={text.accountUrl}
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            maxLength={500}
            placeholder="https://"
            value={accountLink}
            disabled={busy}
            onChange={(e) => {
              setAccountLink(e.target.value)
              validateLink(e.target.value)
            }}
          />
          <small>{text.accountUrlHelp}</small>
          {linkError && <p role="alert">{text.accountUrlInvalid}</p>}
        </label>
        <label className="channel-concept-field">
          {conceptText.label}
          <textarea
            name="concept"
            aria-label={conceptText.label}
            rows={4}
            maxLength={conceptMaxLength}
            defaultValue={channel.concept || ''}
            disabled={busy}
          />
          <small>{conceptText.help}</small>
        </label>
        <ReferenceClosenessField
          value={closeness}
          onChange={setCloseness}
          lang={lang}
          scope="channel"
        />
        <ImageTextModeField
          value={channel.imageTextMode}
          lang={lang}
          scope="channel"
          disabled={busy}
        />
        <ImageModelField value={channel.imageModel} lang={lang} scope="channel" disabled={busy} />
        <VideoModelField value={channel.videoModel} lang={lang} scope="channel" disabled={busy} />
      </fieldset>
      <div className="identity-upload-grid">
        {identitySlots.map((slot, index) => (
          <ImageField
            key={slot}
            slot={slot}
            title={text.slots[index]}
            asset={assets[slot]}
            file={files[slot]}
            text={text}
            disabled={busy}
            onChange={(file) => {
              setFiles((previous) => ({ ...previous, [slot]: file }))
              setAssets((previous) => {
                const next = { ...previous }
                delete next[slot]
                return next
              })
            }}
          />
        ))}
      </div>
      <ReferenceAccountsCard
        value={refAccounts}
        onChange={setRefAccounts}
        lang={lang}
        disabled={busy}
      />
      {busy && <p role="status">{text.loading}</p>}
      <button disabled={busy}>{t.save}</button>
    </form>
  )
}
