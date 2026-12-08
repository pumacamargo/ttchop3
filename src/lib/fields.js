// key, English, Spanish, Japanese, editor type, example for structured metadata.
export const fields = {
  1: [
    ['tags', 'Search tags', 'Tags de búsqueda', '検索タグ'],
    ['platform', 'Platform', 'Plataforma', 'プラットフォーム'],
    [
      'candidates',
      'Candidates',
      'Candidatas',
      '候補',
      'json',
      [
        {
          url: '',
          account: '',
          platform: 'tiktok',
          description: '',
          views: 0,
          likes: 0,
          tags: [],
          foundAt: '',
          notes: '',
        },
      ],
    ],
  ],
  2: [
    [
      'files',
      'Media files',
      'Archivos de media',
      'メディアファイル',
      'json',
      [{ url: '', name: '', kind: 'image', width: 0, height: 0, bytes: 0, tag: '' }],
    ],
    ['url', 'Source URL', 'URL origen', '元URL'],
    ['path', 'NAS path / file URL', 'Ruta NAS / URL del archivo', 'NASパス・ファイルURL'],
    ['format', 'Format', 'Formato', '形式'],
    ['size', 'Size (bytes)', 'Tamaño (bytes)', 'サイズ（バイト）'],
    ['resolution', 'Resolution', 'Resolución', '解像度'],
    ['duration', 'Duration (seconds)', 'Duración (segundos)', '長さ（秒）'],
    ['audio', 'Has audio (yes/no)', 'Tiene audio (sí/no)', '音声あり'],
    ['method', 'Download method', 'Método de descarga', '取得方法'],
  ],
  3: [
    ['name', 'Name', 'Nombre', '名前'],
    ['type', 'Media type', 'Tipo de media', '種類', 'select', ['video', 'carousel', 'other']],
    ['resolution', 'Resolution', 'Resolución', '解像度'],
    [
      'language',
      'Content language',
      'Idioma del contenido',
      'コンテンツ言語',
      'select',
      ['es', 'ja', 'en'],
    ],
    ['aspectRatio', 'Aspect ratio', 'Relación de aspecto', 'アスペクト比'],
    ['targetDuration', 'Target duration', 'Duración objetivo', '目標の長さ'],
    // Un caso multiproducto graba TRES productos con el mismo video base (grabaciones
    // A/B/C): el interruptor lo distingue en la lista sin abrir la publicación.
    [
      'multiproduct',
      'Multiproduct video',
      'Video multiproducto',
      'マルチプロダクト動画',
      'boolean',
    ],
    ['reference', 'Reference URL / NAS path', 'URL / ruta NAS de referencia', '参照URL・NASパス'],
    ['script', 'Supplied script', 'Script aportado', '提供された台本', 'text'],
  ],
  4: [
    [
      'carousel',
      'Carousel breakdown',
      'Desmenuzado de carrusel',
      'カルーセル分析',
      'json',
      {
        format: {
          contentSlideCount: 0,
          width: 0,
          height: 0,
          backgroundRepetition: '',
          commonTextStyle: {
            typography: '',
            size: '',
            lineSpacing: '',
            color: '',
            box: '',
            shadow: '',
            alignment: '',
            blockPosition: '',
          },
          extras: '',
          ignoredSlides: '',
        },
        slides: [
          {
            number: 1,
            narrativeRole: '',
            background: { description: '', repetition: '' },
            text: { original: '', translation: '' },
            style: {
              typography: '',
              size: '',
              lineSpacing: '',
              color: '',
              box: '',
              shadow: '',
              alignment: '',
              blockPosition: '',
            },
            details: '',
          },
        ],
        narrativeArc: { sequence: '', hook: '', closing: '' },
      },
    ],
    [
      'shots',
      'Shots',
      'Tomas',
      'ショット',
      'json',
      [
        {
          number: 1,
          timeRange: '',
          framing: '',
          angle: '',
          movement: '',
          depthOfField: '',
          description: '',
          frames: [],
        },
      ],
    ],
    ['lines', 'Script lines', 'Guion por línea', '台詞', 'json', [{ text: '', time: '' }]],
    ['transcription', 'Transcription', 'Transcripción', '文字起こし', 'text'],
    [
      'editPlan',
      'Edit intervals',
      'Plan de edición por intervalo',
      '編集区間',
      'json',
      [
        {
          duration: '',
          order: 1,
          speed: 1,
          subtitles: '',
          headlines: '',
          position: '',
          graphics: '',
          transitions: '',
        },
      ],
    ],
    ['limits', 'Measurement limits', 'Límites de medición', '測定の限界', 'text'],
  ],
  5: [
    [
      'recordings',
      'Recordings',
      'Grabaciones',
      '撮影素材',
      'json',
      [{ path: '', shot: 1, variant: 'A', date: '', size: 0, resolution: '', duration: 0 }],
    ],
  ],
  6: [
    ['url', 'Product URL', 'URL del producto', '商品URL'],
    ['productId', 'Product ID', 'ID del producto', '商品ID'],
    ['name', 'Product name', 'Nombre del producto', '商品名'],
    ['sku', 'SKU', 'SKU', 'SKU'],
    ['store', 'Store', 'Tienda', '店舗'],
    ['price', 'Price / currency', 'Precio / moneda', '価格・通貨'],
    ['affiliateUrl', 'Affiliate URL', 'Enlace de afiliado', 'アフィリエイトURL'],
    ['image', 'Image URL', 'URL de imagen', '画像URL'],
    [
      'extensionData',
      'Extension metadata',
      'Metadatos de extensión',
      '拡張機能メタデータ',
      'json',
      {},
    ],
  ],
  7: [
    [
      'mapping',
      'Shot → file map',
      'Mapa toma → archivo',
      'ショット→ファイル',
      'json',
      [{ shot: 1, path: '', finalName: '', approvedBy: '', corrections: [] }],
    ],
  ],
  8: [
    ['theme', 'Theme / concept', 'Tema / concepto', 'テーマ・コンセプト', 'text'],
    [
      'versions',
      'Script versions',
      'Versiones del guion',
      '台本のバージョン',
      'json',
      [{ id: 'v1', script: '', createdAt: '' }],
    ],
    ['approvedVersion', 'Approved version ID', 'ID de versión aprobada', '承認バージョンID'],
  ],
  9: [['path', 'Audio path', 'Ruta de audio', '音声パス']],
  10: [
    ['tone', 'Tone', 'Tono', 'トーン'],
    ['duration', 'Duration', 'Duración', '長さ'],
    ['path', 'Track path', 'Ruta de pista', '音楽パス'],
  ],
  11: [['path', 'Graphics path', 'Ruta de gráficos', 'グラフィックパス']],
  12: [['path', 'Images path', 'Ruta de imágenes', '画像パス']],
  13: [
    ['inputs', 'Supplied input paths / notes', 'Rutas de inputs / notas', '入力パス・備考', 'text'],
    ['path', 'Final media path', 'Ruta del media final', '完成メディアパス'],
    // The exact ffmpeg command used to render the video, stored verbatim: `$`, `{`,
    // `;`, `'` and `|` are kept as pasted, never escaped or interpreted.
    ['command', 'ffmpeg command', 'Comando ffmpeg', 'ffmpeg コマンド', 'text'],
  ],
  14: [['path', 'Publishable media path', 'Ruta de versión publicable', '投稿用メディアパス']],
  15: [
    ['title', 'Post title', 'Título del post', '投稿タイトル'],
    ['description', 'Post description', 'Descripción del post', '投稿の説明', 'text'],
  ],
  16: [
    ['url', 'Published URL', 'URL publicada', '公開URL'],
    ['postId', 'Post ID', 'ID del post', '投稿ID'],
    ['date', 'Publication date', 'Fecha de publicación', '公開日'],
  ],
  17: [],
}
// Other/legacy media retain the existing video form until a separate format is defined.
// Module 15 follows the content type: video posts keep only the title (with hashtags);
// carousels also get the long description with hashtags.
export function fieldsForModule(module, mediaType) {
  if (module === 4)
    return fields[4].filter(([key]) =>
      mediaType === 'carousel' ? ['carousel', 'limits'].includes(key) : key !== 'carousel',
    )
  // Modules 5 and 7 own their shape through dedicated widgets (upload + relate), so the
  // raw JSON textarea is dropped: the producer never types a media path by hand.
  if (module === 5) return fields[5].filter(([key]) => key !== 'recordings')
  if (module === 7) return fields[7].filter(([key]) => key !== 'mapping')
  if (module === 15 && mediaType === 'video') return fields[15].filter(([key]) => key === 'title')
  return fields[module]
}
export const carouselNarrativeRoles = [
  'hook',
  'definicion',
  'mecanismo',
  'tesis',
  'juicio',
  'consecuencia',
  'consejo',
  'mandato',
  'reencuadre',
  'cierre-CTA',
]
export const defaults = {
  name: '',
  type: 'video',
  multiproduct: false,
  resolution: '1080x1920',
  language: 'es',
  aspectRatio: '9:16',
  targetDuration: '',
}
