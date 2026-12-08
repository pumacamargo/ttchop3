import { useState } from 'react'
import { productThumbnailSource } from '../lib/thumbnail.js'
import './module-view.css'

// Module 6 (Definir producto): the thumbnail of the product the producer defined,
// the first thing seen when arriving at the module — above its fields, in both the
// standard view and the editor. It paints the stored `image` small (the app's light
// path, never the full-resolution view) with the product `name` underneath in small
// type. When the module stores no usable image it renders nothing at all: no empty
// frame, no gap, no placeholder.
export function ProductThumbnail({ image, name }) {
  const source = productThumbnailSource(image)
  const [failed, setFailed] = useState(false)
  const label = typeof name === 'string' ? name.trim() : ''
  if (!source || failed) return null
  return (
    <figure className="module-product">
      <img
        className="module-product-thumb"
        src={source}
        alt={label}
        loading="lazy"
        onError={() => setFailed(true)}
      />
      {label && <figcaption className="module-product-name">{label}</figcaption>}
    </figure>
  )
}
