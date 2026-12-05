import { useId } from 'react'
import { referenceClosenessMessages } from '../lib/reference-closeness.js'

export function ReferenceClosenessField({ value, onChange, lang, scope }) {
  const id = useId()
  const t = referenceClosenessMessages[lang]
  return (
    <label className="reference-closeness-field">
      {t.label}
      <input
        name="referenceClosenessPercent"
        aria-label={t.label}
        aria-describedby={id}
        type="number"
        inputMode="decimal"
        min="0"
        max="100"
        step="any"
        placeholder={t.empty}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.valueAsNumber)}
      />
      <small id={id}>
        {t.help} {t[scope]}
      </small>
    </label>
  )
}
