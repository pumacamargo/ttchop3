import { useEffect, useState } from 'react'
import { copyText } from '../lib/clipboard.js'
import { clipboardText, productMessages, shortTitle, topProducts } from '../lib/products.js'
import './products.css'

// The channel's `Products` screen. It is mobile first: one column, wrapping
// rows, full-width fields and 44px touch targets. Everything is persisted
// through the parent, which owns the Firestore write.
export function ProductsSection({
  products,
  lang,
  busy,
  onAdd,
  onToggleTop,
  onMoveTop,
  onRotate,
  onRemove,
  onAddIdea,
  onUpdateIdea,
  onRemoveIdea,
}) {
  const text = productMessages[lang]
  const [addOpen, setAddOpen] = useState(false)
  const top = topProducts(products)
  const rest = products.filter((product) => product.top !== true)
  return (
    <div className="workspace-overview">
      <section id="products" className="card glass-card product-section">
        <div className="card-head">
          <h2>
            {text.title} <span className="badge">{products.length}</span>
          </h2>
          <button
            className="channel-new"
            aria-expanded={addOpen}
            aria-label={text.newProduct}
            disabled={busy}
            onClick={() => setAddOpen((value) => !value)}
          >
            {addOpen ? text.cancel : text.newProduct}
          </button>
        </div>
        <p className="muted">{text.help}</p>
        {addOpen && (
          <form
            className="product-form"
            onSubmit={(event) => {
              event.preventDefault()
              const form = event.currentTarget
              const data = new FormData(form)
              onAdd({
                url: data.get('url'),
                name: data.get('name'),
                price: data.get('price'),
                image: data.get('image'),
              })
              form.reset()
            }}
          >
            <label>
              {text.productUrl}
              <input
                name="url"
                type="url"
                required
                maxLength={1000}
                placeholder="https://www.tiktok.com/shop/pdp/…"
              />
            </label>
            <label>
              {text.productName}
              <input name="name" required maxLength={300} />
            </label>
            <label>
              {text.productPrice}
              <input name="price" maxLength={100} placeholder="¥2,980" />
            </label>
            <label>
              {text.productImage}
              <input name="image" maxLength={2000} placeholder="https://…" />
            </label>
            <button disabled={busy}>{text.addProduct}</button>
          </form>
        )}
        <h3 className="eyebrow product-heading">{text.topTitle}</h3>
        <p className="muted">{text.topHelp}</p>
        {!top.length ? (
          <p className="empty-inline">{text.noTop}</p>
        ) : (
          <ol className="top-list">
            {top.map((product, index) => (
              <li className="top-entry" key={product.id}>
                <span className="top-position">{index + 1}</span>
                <ProductTitle
                  name={product.name}
                  text={text}
                  Tag="span"
                  className="top-name"
                  id={clipboardText(product)}
                />
                <span className="top-actions">
                  <button
                    type="button"
                    disabled={busy || index === 0}
                    aria-label={`${text.moveUp}: ${product.name}`}
                    onClick={() => onMoveTop(product, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={busy || index === top.length - 1}
                    aria-label={`${text.moveDown}: ${product.name}`}
                    onClick={() => onMoveTop(product, 1)}
                  >
                    ↓
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}
        {top.length > 1 && (
          <button type="button" className="product-rotate" disabled={busy} onClick={onRotate}>
            {text.rotate}
          </button>
        )}
        <h3 className="eyebrow product-heading">{text.allTitle}</h3>
        {!products.length ? (
          <p className="empty-inline">{text.empty}</p>
        ) : (
          <div className="product-grid">
            {[...top, ...rest].map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                lang={lang}
                busy={busy}
                text={text}
                onToggleTop={onToggleTop}
                onRemove={onRemove}
                onAddIdea={onAddIdea}
                onUpdateIdea={onUpdateIdea}
                onRemoveIdea={onRemoveIdea}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function ProductCard({
  product,
  lang,
  busy,
  text,
  onToggleTop,
  onRemove,
  onAddIdea,
  onUpdateIdea,
  onRemoveIdea,
}) {
  const ideas = Array.isArray(product.ideas) ? product.ideas : []
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(-1)
  const [draft, setDraft] = useState('')
  return (
    <article className={`card glass-card product-card ${product.top ? 'is-top' : ''}`}>
      <div className="product-body">
        {product.image ? (
          <img
            className="product-image"
            src={product.image}
            alt=""
            loading="lazy"
            onError={(event) => {
              event.currentTarget.hidden = true
            }}
          />
        ) : (
          <span className="product-image product-image-empty" aria-hidden="true" />
        )}
        <div className="product-info">
          <ProductTitle name={product.name} text={text} id={clipboardText(product)} />
          {product.price && <p className="product-price">{product.price}</p>}
          {/* Lo que la extensión leyó de la ficha (2026-12-09): tal como lo muestra la
              página. Sólo aparece lo que se encontró; si un dato no está, no se dibuja. */}
          {(product.sold || product.rating || product.reviews || product.seller) && (
            <p className="product-stats">
              {product.sold && (
                <span>
                  {text.productSold}: {product.sold}
                </span>
              )}
              {product.rating && <span>★ {product.rating}</span>}
              {product.reviews && (
                <span>
                  {text.productReviews}: {product.reviews}
                </span>
              )}
              {product.seller && (
                <span>
                  {text.productSeller}: {product.seller}
                </span>
              )}
            </p>
          )}
          <small>
            {text.savedAt}: {formatDate(product.savedAt, lang)}
            {product.savedBy ? ` · ${text.savedBy}: ${product.savedBy}` : ''}
          </small>
          {product.productId && (
            <small>
              {text.id}: {product.productId}
            </small>
          )}
          <div className="product-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleTop(product, !product.top)}
            >
              {product.top ? text.unmarkTop : text.markTop}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(text.delete + '?')) onRemove(product)
              }}
            >
              {text.delete}
            </button>
          </div>
        </div>
      </div>
      {/* The two product actions share one row and one style: `Idea` toggles the
          ideas panel, `Browser` opens the product page. They are siblings and the
          idea button comes first, which is what the card has to show at 375px. */}
      <div className="ideas">
        <div className="ideas-row">
          <button
            type="button"
            className="ideas-toggle"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {text.ideas}
            {ideas.length > 0 && <span className="badge">{ideas.length}</span>}
          </button>
          {product.url && (
            <a
              className="product-link"
              href={product.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {text.open}
            </a>
          )}
        </div>
        {open && (
          <div className="ideas-panel">
            <p className="muted">{text.ideasHelp}</p>
            {!ideas.length ? (
              <p className="empty-inline">{text.noIdeas}</p>
            ) : (
              <ul className="ideas-list">
                {ideas.map((idea, index) => (
                  <li className="idea-entry" key={`${idea.at || ''}-${index}`}>
                    {editing === index ? (
                      <form
                        className="idea-form"
                        onSubmit={(event) => {
                          event.preventDefault()
                          onUpdateIdea(product, index, draft)
                          setEditing(-1)
                          setDraft('')
                        }}
                      >
                        <label>
                          {text.ideaText}
                          <textarea
                            aria-label={text.ideaText}
                            value={draft}
                            maxLength={2000}
                            onChange={(event) => setDraft(event.target.value)}
                          />
                        </label>
                        <button disabled={busy}>{text.saveIdea}</button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditing(-1)
                            setDraft('')
                          }}
                        >
                          {text.cancelIdea}
                        </button>
                      </form>
                    ) : (
                      <>
                        <p className="idea-text">{idea.text}</p>
                        {idea.at && <small className="idea-at">{formatDate(idea.at, lang)}</small>}
                        <span className="idea-actions">
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`${text.editIdea}: ${idea.text.slice(0, 40)}`}
                            onClick={() => {
                              setEditing(index)
                              setDraft(idea.text)
                            }}
                          >
                            {text.editIdea}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`${text.removeIdea}: ${idea.text.slice(0, 40)}`}
                            onClick={() => onRemoveIdea(product, index)}
                          >
                            {text.removeIdea}
                          </button>
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <form
              className="idea-form"
              onSubmit={(event) => {
                event.preventDefault()
                const form = event.currentTarget
                onAddIdea(product, new FormData(form).get('text'))
                form.reset()
              }}
            >
              <label>
                {text.ideaText}
                <textarea
                  name="text"
                  required
                  maxLength={2000}
                  placeholder={text.ideaPlaceholder}
                />
              </label>
              <button disabled={busy}>{text.addIdea}</button>
            </form>
          </div>
        )}
      </div>
    </article>
  )
}

// TikTok Shop product names are search text: the real ones run past 150
// characters. The headline (the top list and the card) shows `shortTitle` and CSS
// clamps it to two lines on top of that, so a long name can neither widen the
// card nor push the buttons off a 375px screen.
//
// Tapping the name copies the product id (Arturo, 2026-12-16: «cuando le de click al
// nombre de cualquier producto quiero que copie al portapapeles el product ID») and
// says so in place for a moment. The copy owns the tap: the name used to unfold with
// that same tap, and two actions on one tap can only fight (the unfold pushed the
// card around on every copy).
function ProductTitle({ name, text, className, Tag = 'h3', id }) {
  const short = shortTitle(name)
  const [copied, setCopied] = useState(false)
  const long = short !== name
  useEffect(() => {
    if (!copied) return undefined
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])
  const titleClass = copied
    ? 'product-title is-copied'
    : long
      ? 'product-title is-folded'
      : 'product-title'
  return (
    <Tag className={className} title={name}>
      <button
        type="button"
        className={titleClass}
        aria-label={`${text.copyId}: ${name}`}
        aria-live="polite"
        onClick={async () => {
          if (await copyText(id)) setCopied(true)
        }}
      >
        {copied ? `✓ ${text.copied}` : short}
      </button>
    </Tag>
  )
}

function formatDate(value, lang) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(lang)
}
