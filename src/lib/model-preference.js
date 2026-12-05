// Preferred AI models, per channel and overridable per content.
// Image models are the kie.ai ones we know today, with their current price.
// Prices are the ones known today and can change.
export const imageModels = [
  { value: 'seedream-v4', label: 'Seedream v4', credits: 5, note: 'general' },
  { value: 'gpt-image-2', label: 'GPT-image-2', credits: 6, note: 'textQuality' },
  { value: 'nano-banana-2', label: 'nano-banana-2', credits: 8, note: 'references' },
]

export function imageModel(value) {
  if (value === undefined || value === null || value === '') return null
  if (!imageModels.some((model) => model.value === value)) throw new Error('Invalid image model')
  return value
}

// NO confirmed video model ids or prices. The value stays free-form and is
// marked "to be defined" until a real model is used (then record its id/price).
export function videoModel(value) {
  if (value === undefined || value === null) return null
  const text = String(value).trim().slice(0, 120)
  return text || null
}

// The content value wins; otherwise fall back to the channel's preference.
export function imageModelPreference(channel, data = {}) {
  return imageModel(data.imageModel ?? channel?.imageModel)
}

export function videoModelPreference(channel, data = {}) {
  return videoModel(data.videoModel ?? channel?.videoModel)
}

export const modelPreferenceMessages = {
  en: {
    imageLabel: 'Preferred image model',
    videoLabel: 'Preferred video model',
    empty: 'Not set',
    pending: 'To be defined',
    creditsUnit: 'credits/image',
    imageHelp:
      'Model for the carousel images (module 12). A generation instruction, not an automatic call.',
    priceNotice: 'Price known today (kie.ai). It may change.',
    imageNotes: {
      'seedream-v4': 'general purpose',
      'gpt-image-2': 'the one that writes text well',
      'nano-banana-2':
        'accepts reference images — the only one that can generate with the channel identity',
    },
    videoPlaceholder: 'Type a model id (to be defined)',
    videoHelp:
      'No confirmed video model ids or prices yet (module 13). The list is configurable: type the value when a real model is used.',
    channel: 'Starting point for new content only.',
    content: 'This content’s value takes precedence. Not set uses the channel value, if defined.',
  },
  es: {
    imageLabel: 'Modelo de imagen preferido',
    videoLabel: 'Modelo de video preferido',
    empty: 'Sin definir',
    pending: 'Por definir',
    creditsUnit: 'créditos/imagen',
    imageHelp:
      'Modelo para las imágenes del carrusel (módulo 12). Es una instrucción para la generación, no una llamada automática.',
    priceNotice: 'Precio que conocemos hoy (kie.ai). Puede cambiar.',
    imageNotes: {
      'seedream-v4': 'uso general',
      'gpt-image-2': 'es el que escribe texto bien',
      'nano-banana-2':
        'acepta imágenes de referencia — el único que sirve para generar con la identidad del canal',
    },
    videoPlaceholder: 'Escribe un id de modelo (por definir)',
    videoHelp:
      'Todavía no tenemos ids ni precios confirmados de modelos de video (módulo 13). La lista es configurable: escribe el valor cuando se use uno de verdad.',
    channel: 'Solo es el punto de partida para contenido nuevo.',
    content: 'El valor del contenido manda. Sin definir usa el del canal, si existe.',
  },
  ja: {
    imageLabel: '優先する画像モデル',
    videoLabel: '優先する動画モデル',
    empty: '未設定',
    pending: '未定',
    creditsUnit: 'クレジット/画像',
    imageHelp:
      'カルーセル画像（モジュール12）に使うモデル。生成への指示であり、自動呼び出しではありません。',
    priceNotice: '本日時点の価格（kie.ai）。変更される場合があります。',
    imageNotes: {
      'seedream-v4': '汎用',
      'gpt-image-2': '文字をきれいに書けるモデル',
      'nano-banana-2': '参考画像を受け付ける。チャンネルのアイデンティティで生成できる唯一のモデル',
    },
    videoPlaceholder: 'モデルIDを入力（未定）',
    videoHelp:
      '動画モデル（モジュール13）のIDと価格はまだ確定していません。リストは設定可能です。実際に使うときに値を入力してください。',
    channel: '新規コンテンツの初期値としてのみ使われます。',
    content:
      'このコンテンツの値が優先されます。未設定ならチャンネルの設定を使います（設定がある場合）。',
  },
}
