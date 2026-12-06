import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const css = read('../src/ttchop2-style.css')
const workspace = read('../src/pages/Workspace.jsx')

test('ttchop2 style foundation preserves the source design tokens', () => {
  for (const [name, value] of Object.entries({
    'bg-space': '#0e0e0e',
    'bg-base': '#131313',
    'bg-card': 'rgba(32, 31, 31, 0.4)',
    primary: '#6d3bd7',
    'primary-hover': '#5c2fc4',
    'primary-glow': 'rgba(109, 59, 215, 0.25)',
    accent: '#a855f7',
    'accent-glow': 'rgba(168, 85, 247, 0.2)',
    'text-primary': '#e5e2e1',
  })) {
    assert.ok(css.includes(`--${name}: ${value};`), `Preserve ${name}`)
  }
  for (const selector of [
    '.glass-card',
    '.side-panel-item',
    '.side-panel-badge',
    '.form-input',
    '.btn-primary',
  ]) {
    assert.ok(css.includes(selector), `Reuse component ${selector}`)
  }
  assert.ok(!css.includes('firebase'))
})

test('ttchop3 consumes shared component classes and keeps accessible active selection', () => {
  assert.ok(
    read('../src/main.jsx').indexOf("import './ttchop2-style.css'") <
      read('../src/main.jsx').indexOf("import './styles.css'"),
  )
  for (const className of [
    'glass-card',
    'side-panel-item',
    'side-panel-item-icon',
    'side-panel-badge',
    'side-panel-footer',
  ]) {
    assert.ok(workspace.includes(className))
  }
  assert.ok(workspace.includes('type="checkbox"'))
  assert.ok(workspace.includes('module-toggle'))
  assert.ok(workspace.includes('ModuleSection'))
  assert.ok(workspace.includes('aria-pressed={selected === item.id}'))
  assert.ok(read('../src/components/Brand.jsx').includes('/logo-mark.png'))
})
