export const identitySlots = ['logo', 'colors', 'style', 'typography']

export function imageTextMode(value) {
  if (value === undefined || value === null || value === '') return null
  if (!['complete', 'background-only'].includes(value)) throw new Error('Invalid image text mode')
  return value
}

export function channelImageReferences(channel) {
  return identitySlots.flatMap((slot) => {
    const asset = channel?.identity?.assets?.[slot]
    if (!asset?.downloadUrl) return []
    try {
      if (!['https:', 'http:'].includes(new URL(asset.downloadUrl).protocol)) return []
    } catch {
      return []
    }
    return [{ slot, url: asset.downloadUrl }]
  })
}

// Metadata input for EVERY image request, not generated output. No provider calls.
// Read channel references afresh; never snapshot stale asset URLs into new content.
export function imageGenerationInput(channel, data = {}) {
  return {
    referenceImages: channelImageReferences(channel),
    imageTextMode: imageTextMode(data.imageTextMode ?? channel?.imageTextMode),
  }
}

export const imageGenerationMessages = {
  en: {
    label: 'Who adds the slide text?',
    empty: 'Not set',
    complete: 'AI creates the complete image (including text)',
    background: 'AI creates only the background',
    help: 'Complete image: AI includes the slide text. Background only: text is added later in the post.',
    channel: 'Starting point for new content only.',
    content: 'This content’s value takes precedence. Not set uses the channel value, if defined.',
    references: 'Channel reference images · generation input',
    input:
      'Attach these images to every generation, not just their descriptions. This module records inputs; it does not call an AI service.',
    missing:
      'No channel reference images uploaded. Add them in the channel’s visual identity before generating.',
    url: 'Reference URL (select to copy)',
    failed: 'Image preview unavailable. The reference URL is still available below.',
  },
  es: {
    label: '¿Quién pone el texto del slide?',
    empty: 'Sin definir',
    complete: 'IA crea la imagen completa (incluye texto)',
    background: 'IA crea solo el fondo',
    help: 'Imagen completa: la IA incluye el texto del slide. Solo fondo: el texto se agrega después, en el post.',
    channel: 'Solo es el punto de partida para contenido nuevo.',
    content: 'El valor del contenido manda. Sin definir usa el del canal, si existe.',
    references: 'Imágenes de referencia del canal · entrada de generación',
    input:
      'Adjunta estas imágenes a cada generación, no solo su descripción. Este módulo registra inputs; no llama a un servicio de IA.',
    missing:
      'El canal no tiene imágenes de referencia subidas. Agrégalas en la identidad visual del canal antes de generar.',
    url: 'URL de referencia (selecciona para copiar)',
    failed: 'Vista previa no disponible. La URL de referencia sigue disponible abajo.',
  },
  ja: {
    label: 'スライドの文字は誰が入れますか？',
    empty: '未設定',
    complete: 'AIが文字を含む画像全体を作成',
    background: 'AIが背景のみを作成',
    help: '画像全体：AIがスライドの文字も入れます。背景のみ：文字は後で投稿作成時に追加します。',
    channel: '新規コンテンツの初期値としてのみ使われます。',
    content:
      'このコンテンツの値が優先されます。未設定ならチャンネルの設定を使います（設定がある場合）。',
    references: 'チャンネルの参考画像・生成への入力',
    input:
      '説明だけでなく、毎回の生成にこれらの画像を添付してください。このモジュールは入力を記録し、AIサービスは呼び出しません。',
    missing:
      'チャンネルの参考画像は未アップロードです。生成前にチャンネルのビジュアル設定で追加してください。',
    url: '参考画像URL（選択してコピー）',
    failed: 'プレビューを表示できません。下の参考画像URLは利用できます。',
  },
}
