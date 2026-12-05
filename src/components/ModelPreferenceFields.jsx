import { imageModels, modelPreferenceMessages } from '../lib/model-preference.js'
import './model-preference.css'

export function ImageModelField({ value, onChange, lang, scope, disabled }) {
  const t = modelPreferenceMessages[lang]
  return (
    <label className="model-preference-field image-model-field">
      {t.imageLabel}
      <select
        name="imageModel"
        aria-label={t.imageLabel}
        disabled={disabled}
        {...(onChange
          ? { value: value ?? '', onChange: (e) => onChange(e.target.value || null) }
          : { defaultValue: value ?? '' })}
      >
        <option value="">{t.empty}</option>
        {imageModels.map((model) => (
          <option key={model.value} value={model.value}>
            {model.label} — {model.credits} {t.creditsUnit}
          </option>
        ))}
      </select>
      <small>
        {t.imageHelp} {t[scope]}
      </small>
      <ul className="model-price-list">
        {imageModels.map((model) => (
          <li key={model.value}>
            <strong>{model.label}</strong> · {model.credits} {t.creditsUnit} ·{' '}
            {t.imageNotes[model.value]}
          </li>
        ))}
      </ul>
      <small className="muted">{t.priceNotice}</small>
    </label>
  )
}

export function VideoModelField({ value, onChange, lang, scope, disabled }) {
  const t = modelPreferenceMessages[lang]
  return (
    <label className="model-preference-field video-model-field">
      <span className="model-preference-label">
        {t.videoLabel} <span className="badge model-pending-badge">{t.pending}</span>
      </span>
      <input
        name="videoModel"
        aria-label={t.videoLabel}
        maxLength={120}
        placeholder={t.videoPlaceholder}
        disabled={disabled}
        {...(onChange
          ? { value: value ?? '', onChange: (e) => onChange(e.target.value || null) }
          : { defaultValue: value ?? '' })}
      />
      <small>
        {t.videoHelp} {t[scope]}
      </small>
    </label>
  )
}
