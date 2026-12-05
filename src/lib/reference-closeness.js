// An editorial instruction, never an automatically measured similarity score.
export function referenceCloseness(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100)
    throw new Error('Invalid reference closeness percentage')
  return value
}

export const referenceClosenessMessages = {
  en: {
    label: 'Closeness to reference (%)',
    help: '100% = almost identical; 0% = completely different. An instruction for the script and design, not an automatic measurement.',
    empty: 'Not set',
    channel: 'Starting point for new content only.',
    content: 'This content’s value takes precedence over the channel’s starting point.',
  },
  es: {
    label: 'Qué tan cerca de la referencia (%)',
    help: '100% = casi idéntico; 0% = totalmente distinto. Es una instrucción para el guion y el diseño, no una medición automática.',
    empty: 'Sin definir',
    channel: 'Solo es el punto de partida para contenido nuevo.',
    content: 'El valor de este contenido manda sobre el punto de partida del canal.',
  },
  ja: {
    label: '参考への近さ（%）',
    help: '100% = ほぼ同じ、0% = まったく異なる。台本とデザインへの指示であり、自動測定値ではありません。',
    empty: '未設定',
    channel: '新規コンテンツの初期値としてのみ使われます。',
    content: 'このコンテンツの値がチャンネルの初期値より優先されます。',
  },
}
