import { useMemo, useState } from 'react'
import { productMessages, randomTopProducts } from '../lib/products.js'
import './top-products.css'

// The channel page's top-of-page strip. It is intentionally minimal: a title and
// the thumbnails of the products marked as top, in a single horizontal row that
// scrolls when they overflow. No product name and no price — the full list with
// every control lives in the channel's `Products` screen.
//
// The order is random on every visit (so a channel with several top products
// rotates what the user sees first) and the whole strip disappears when nothing
// is marked as top, so the page stays exactly as before for channels that do not
// use the focus list.
export function TopProductsStrip({ products, lang }) {
  const text = productMessages[lang]
  // A new snapshot (or a new visit) reshuffles; a plain re-render keeps the order.
  const top = useMemo(() => randomTopProducts(products), [products])
  if (!top.length) return null
  return (
    <section className="top-strip" aria-label={text.topTitle}>
      <h2 className="eyebrow top-strip-title">{text.topTitle}</h2>
      <ul className="top-strip-row">
        {top.map((product) => (
          <li key={product.id}>
            <Thumbnail product={product} />
          </li>
        ))}
      </ul>
    </section>
  )
}

// The thumbnail is the product's `image`. When it is missing or fails to load, a
// discreet placeholder takes its place so the row keeps its shape. A product with
// a link stays clickable to open it, without adding any visible text.
function Thumbnail({ product }) {
  const label = product.name || ''
  const body = <Thumb image={product.image} />
  if (product.url)
    return (
      <a
        className="top-strip-item"
        href={product.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label || undefined}
        title={label || undefined}
      >
        {body}
      </a>
    )
  return (
    <span className="top-strip-item" aria-label={label || undefined} title={label || undefined}>
      {body}
    </span>
  )
}

function Thumb({ image }) {
  const [failed, setFailed] = useState(false)
  if (!image || failed) return <span className="top-strip-thumb top-strip-thumb-empty" />
  return (
    <img
      className="top-strip-thumb"
      src={image}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
