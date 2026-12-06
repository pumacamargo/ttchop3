import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { currentChannelId } from './session.mjs'

const directory = process.env.QA_PRODUCTS_DIR || '/root/.cache/ttchop3-products'

// Live check of the channel's `Products` screen: add two products, mark both as
// top, reorder and rotate them, reload to prove the order persisted, then write,
// edit and delete a video idea. It runs in its own 375x667 page (same context, so
// the session is shared) to keep the main QA flow's viewport untouched; that page
// also yields the 375x667 screenshot.
//
// Every save is awaited twice: on this page's own "Saved" notice (never on the
// main QA page) and on the DOM effect the Firestore snapshot produces, which is
// what proves the write really landed.
export async function verifyProducts(page) {
  await mkdir(directory, { recursive: true })
  const channel = currentChannelId(page)
  const origin = new URL(page.url()).origin
  const view = await page.context().newPage()
  const names = ['QA product alpha', 'QA product beta']
  async function saved() {
    await view.waitForFunction(
      () =>
        document.querySelector('[role="status"]')?.textContent === 'Saved' ||
        Boolean(document.querySelector('main > [role="alert"]')),
      null,
      { timeout: 20000 },
    )
    const alerts = await view.locator('main > [role="alert"]').allTextContents()
    if (alerts.length) throw new Error(`Products save failed: ${alerts.join('; ')}`)
  }
  try {
    await view.setViewportSize({ width: 375, height: 667 })
    await view.goto(`${origin}/channel/${channel}/products`)
    await view.getByRole('heading', { name: 'Products', exact: true }).waitFor()
    const section = view
      .locator('section')
      .filter({ has: view.getByRole('heading', { name: 'Products', exact: true }) })
    await section.waitFor()

    // The section starts empty: the products come from the extension or this form.
    assert.equal(await section.locator('.product-card').count(), 0, 'products start empty')
    await section.getByRole('button', { name: 'Add product', exact: true }).click()
    const form = section.locator('.product-form')
    await form.waitFor()
    for (const [index, name] of names.entries()) {
      await form
        .getByLabel('Product URL', { exact: true })
        .fill(`https://www.tiktok.com/shop/pdp/172900000000000000${index + 1}`)
      await form.getByLabel('Product name', { exact: true }).fill(name)
      await form.getByLabel('Price', { exact: true }).fill(`¥${2980 + index}`)
      await form.getByRole('button', { name: 'Save product', exact: true }).click()
      await saved()
      await view.waitForFunction(
        (count) => document.querySelectorAll('.product-card').length === count,
        index + 1,
      )
    }
    const alpha = section.locator('.product-card', { hasText: names[0] })
    const beta = section.locator('.product-card', { hasText: names[1] })
    assert.equal(await alpha.locator('.product-price').innerText(), '¥2980')

    // Mark both as top; the top list follows the order they were marked in.
    for (const [index, card] of [alpha, beta].entries()) {
      await card.getByRole('button', { name: 'Mark as top', exact: true }).click()
      await saved()
      await view.waitForFunction(
        (count) => document.querySelectorAll('.top-entry').length === count,
        index + 1,
      )
    }
    const order = () => section.locator('.top-entry .top-name').allInnerTexts()
    assert.deepEqual(await order(), names, 'top list keeps the mark order')

    // Rotate the focus: the first one goes to the end, nothing is deleted.
    await section.getByRole('button', { name: 'Rotate focus', exact: true }).click()
    await saved()
    await view.waitForFunction(
      (first) => document.querySelector('.top-entry .top-name')?.textContent !== first,
      names[0],
    )
    assert.deepEqual(await order(), [names[1], names[0]], 'rotate moves the focus on')
    assert.equal(await section.locator('.product-card').count(), 2, 'rotate deletes nothing')

    // Move it back up with the explicit order control.
    await section
      .locator('.top-entry')
      .nth(1)
      .getByRole('button', { name: `Move up: ${names[0]}` })
      .click()
    await saved()
    await view.waitForFunction(
      (first) => document.querySelector('.top-entry .top-name')?.textContent === first,
      names[0],
    )
    assert.deepEqual(await order(), names, 'move up restores the order')

    // The order is stored: it survives a reload.
    await view.reload()
    await view.getByRole('heading', { name: 'Products', exact: true }).waitFor()
    await view.waitForFunction(() => document.querySelectorAll('.top-entry').length === 2)
    assert.deepEqual(await order(), names, 'top order persisted')

    // A video idea: write it, read it back with its date, edit it, delete it.
    const ideas = alpha.locator('.ideas')
    await ideas.getByRole('button', { name: 'Video ideas', exact: false }).click()
    const panel = ideas.locator('.ideas-panel')
    await panel.waitFor()
    assert.equal(await panel.locator('.idea-entry').count(), 0)
    const addForm = panel.locator(':scope > form.idea-form')
    await addForm.getByLabel('New idea', { exact: true }).fill('Tres tomas, hook con el precio')
    await addForm.getByRole('button', { name: 'Save idea', exact: true }).click()
    await saved()
    await panel.locator('.idea-entry').waitFor()
    assert.equal(await panel.locator('.idea-text').innerText(), 'Tres tomas, hook con el precio')
    assert.ok((await panel.locator('.idea-at').innerText()).length > 0, 'idea keeps its date')

    // 375x667 evidence with the top list and the open idea, no horizontal overflow.
    assert.equal(
      await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
      'products must not overflow at 375px',
    )
    await section.evaluate((element) => {
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 12)
    })
    await view.waitForTimeout(200)
    await view.screenshot({ path: `${directory}/products-375x667.png` })

    const entry = panel.locator('.idea-entry').first()
    await entry.getByRole('button', { name: /^Edit:/ }).click()
    const editForm = entry.locator('form.idea-form')
    await editForm.getByLabel('New idea', { exact: true }).fill('Cinco tomas, hook con el precio')
    await editForm.getByRole('button', { name: 'Save change', exact: true }).click()
    await saved()
    await view.waitForFunction(
      () => document.querySelector('.idea-text')?.textContent === 'Cinco tomas, hook con el precio',
    )
    assert.equal(await panel.locator('.idea-entry').count(), 1, 'editing keeps one idea')

    await entry.getByRole('button', { name: /^Delete:/ }).click()
    await saved()
    await view.waitForFunction(() => document.querySelectorAll('.idea-entry').length === 0)
    assert.equal(await panel.locator('.idea-entry').count(), 0, 'the idea is gone')
    // Editing and deleting an idea never touched the product itself.
    assert.equal(await alpha.locator('h3').innerText(), names[0])
    assert.equal(await alpha.locator('.product-price').innerText(), '¥2980')

    // And the product can be removed from the top list without being deleted.
    await beta.getByRole('button', { name: 'Remove from top', exact: true }).click()
    await saved()
    await view.waitForFunction(() => document.querySelectorAll('.top-entry').length === 1)
    assert.equal(await section.locator('.product-card').count(), 2, 'unmarking deletes nothing')
    assert.deepEqual(await order(), [names[0]], 'the remaining top product is the focused one')
  } finally {
    await view.close()
  }
  console.log(
    'PASS live products: two products, top marks, reorder, rotate, persisted order after reload, idea write/edit/delete, 375x667 no overflow',
  )
}
