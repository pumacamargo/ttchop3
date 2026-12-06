// Free-text editorial conditions the agent must respect when writing the script
// or proposing ideas for a channel (e.g. "always add a CTA", "prefer a black and
// white elderly-Japanese cover"). Multiline, human-authored instructions — never
// parsed or scored automatically. Blank input never persists as junk.
export const conceptMaxLength = 2000

export function channelConcept(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed || null
}

export const conceptMessages = {
  en: {
    label: 'Channel concept',
    help: 'Conditions to respect when writing the script or proposing ideas for this channel.',
  },
  es: {
    label: 'Concepto del canal',
    help: 'Condiciones que se deben respetar al escribir el guion o proponer ideas para este canal.',
  },
  ja: {
    label: 'チャンネルのコンセプト',
    help: 'このチャンネルの台本作成やアイデア提案の際に守るべき条件。',
  },
}
