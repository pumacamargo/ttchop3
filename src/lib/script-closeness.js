// Ordered reference-word retention, not semantic or symmetric similarity.
export function words(text) {
  const normalized = String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
  return [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(normalized)]
    .filter((part) => part.isWordLike)
    .map((part) => part.segment)
}

export function measureCloseness(reference, script) {
  const source = words(reference)
  const target = words(script)
  if (!source.length) return null
  // LCS with a single row: insertions (including the CTA) cannot lower retention.
  const row = new Uint32Array(target.length + 1)
  for (const word of source) {
    let diagonal = 0
    for (let j = 1; j <= target.length; j++) {
      const previous = row[j]
      row[j] = word === target[j - 1] ? diagonal + 1 : Math.max(row[j], row[j - 1])
      diagonal = previous
    }
  }
  const retained = row[target.length]
  return { retained, total: source.length, percent: (100 * retained) / source.length }
}

export function referenceText(project) {
  const data = project.modules?.['4']?.data ?? {}
  const text = (value) => (typeof value === 'string' ? value : '')
  if (project.modules?.['3']?.data?.type === 'carousel') {
    return (Array.isArray(data.carousel?.slides) ? data.carousel.slides : [])
      .map((slide) => text(slide?.text?.original))
      .filter((line) => line.trim())
      .join('\n\n')
  }
  const lines = (Array.isArray(data.lines) ? data.lines : [])
    .map((line) => text(typeof line === 'string' ? line : line?.text))
    .filter((line) => line.trim())
    .join('\n')
  return lines || text(data.transcription)
}

export function closenessTarget(project, channel) {
  return (
    project.modules?.['3']?.data?.referenceClosenessPercent ??
    channel?.referenceClosenessPercent ??
    null
  )
}

export const scriptClosenessMessages = {
  en: {
    reference: 'Reference text · module 4',
    missing: 'No reference text yet. Add the breakdown in module 4 to measure closeness.',
    version: 'Viewed script version',
    script: 'Script being measured',
    empty: 'No script version to measure yet.',
    invalid: 'Invalid script versions JSON. Measurement unavailable until corrected.',
    measured: 'Measured',
    target: 'target',
    unset: 'not set',
    below: 'Below target',
    meets: 'Meets target',
    help: 'Indicative word retention, not meaning: longest ordered sequence of intact reference words / reference words. Case and punctuation ignored; added text (CTA) does not penalize. Approval remains Arturo’s decision.',
    count: 'reference words retained',
  },
  es: {
    reference: 'Texto de referencia · módulo 4',
    missing:
      'Todavía no hay texto de referencia. Añade el desmenuzado en el módulo 4 para medir la cercanía.',
    version: 'Versión del guion que se está viendo',
    script: 'Guion que se mide',
    empty: 'Todavía no hay una versión del guion para medir.',
    invalid: 'JSON de versiones inválido. Medición no disponible hasta corregirlo.',
    measured: 'Medido',
    target: 'objetivo',
    unset: 'sin definir',
    below: 'NO cumple el objetivo',
    meets: 'Cumple el objetivo',
    help: 'Retención orientativa de palabras, no de significado: secuencia ordenada más larga de palabras intactas de la referencia / palabras de la referencia. Ignora mayúsculas y signos; añadir texto (CTA) no penaliza. La aprobación sigue siendo de Arturo.',
    count: 'palabras de la referencia conservadas',
  },
  ja: {
    reference: '参考原文 · モジュール4',
    missing: '参考原文がまだありません。近さを測定するにはモジュール4に分析を追加してください。',
    version: '表示中の台本バージョン',
    script: '測定対象の台本',
    empty: '測定できる台本バージョンがまだありません。',
    invalid: 'バージョンのJSONが無効です。修正するまで測定できません。',
    measured: '実測',
    target: '目標',
    unset: '未設定',
    below: '目標未達',
    meets: '目標達成',
    help: '意味ではなく単語保持率の目安です。参考原文の単語を順序どおり保持する最長部分列 ÷ 原文の単語数。大文字・小文字と句読点を無視し、追加文（CTA）は減点しません。承認は引き続きArturoが判断します。',
    count: '保持された参考原文の単語',
  },
}
