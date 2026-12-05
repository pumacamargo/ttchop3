import { useState } from 'react'
import { imageGenerationInput, imageGenerationMessages } from '../lib/image-generation.js'
import { ImageModelField } from './ModelPreferenceFields.jsx'
import './image-generation.css'

export function ImageTextModeField({ value, onChange, lang, scope, disabled }) {
  const t = imageGenerationMessages[lang]
  return (
    <label className="image-text-mode-field">
      {t.label}
      <select
        name="imageTextMode"
        aria-label={t.label}
        disabled={disabled}
        {...(onChange ? { value: value ?? '' } : { defaultValue: value ?? '' })}
        onChange={onChange ? (e) => onChange(e.target.value || null) : undefined}
      >
        <option value="">{t.empty}</option>
        <option value="complete">{t.complete}</option>
        <option value="background-only">{t.background}</option>
      </select>
      <small>
        {t.help} {t[scope]}
      </small>
    </label>
  )
}

function ReferenceImage({ reference, label, text }) {
  const [failed, setFailed] = useState(false)
  return (
    <figure className="generation-reference">
      <figcaption>{label}</figcaption>
      {!failed && (
        <a href={reference.url} target="_blank" rel="noreferrer">
          <img src={reference.url} alt={label} onError={() => setFailed(true)} />
        </a>
      )}
      {failed && <p role="status">{text.failed}</p>}
      <label>
        <small>{text.url}</small>
        <input
          readOnly
          aria-label={`${label} · URL`}
          value={reference.url}
          onFocus={(e) => e.target.select()}
        />
      </label>
    </figure>
  )
}

export function ImageGenerationInputs({ channel, data, onChange, lang }) {
  const t = imageGenerationMessages[lang]
  const input = imageGenerationInput(channel, data)
  const labels = {
    en: { logo: 'Logo', colors: 'Colors', style: 'Style', typography: 'Typography' },
    es: { logo: 'Logo', colors: 'Colores', style: 'Estilo', typography: 'Tipografías' },
    ja: { logo: 'ロゴ', colors: '色', style: 'スタイル', typography: 'フォント' },
  }[lang]
  return (
    <section className="image-generation-inputs">
      <ImageTextModeField
        value={input.imageTextMode}
        onChange={(value) => onChange('imageTextMode', value)}
        lang={lang}
        scope="content"
      />
      <ImageModelField
        value={data.imageModel}
        onChange={(value) => onChange('imageModel', value)}
        lang={lang}
        scope="content"
      />
      <h3>{t.references}</h3>
      <p className="muted">{t.input}</p>
      {input.referenceImages.length ? (
        <div className="generation-references">
          {input.referenceImages.map((reference) => (
            <ReferenceImage
              key={`${reference.slot}-${reference.url}`}
              reference={reference}
              label={labels[reference.slot]}
              text={t}
            />
          ))}
        </div>
      ) : (
        <p className="identity-warning">{t.missing}</p>
      )}
    </section>
  )
}
