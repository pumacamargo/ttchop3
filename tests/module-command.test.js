import test from 'node:test'
import assert from 'node:assert/strict'
import { fields, fieldsForModule } from '../src/lib/fields.js'
import { moduleSummary } from '../src/lib/module-content.js'
import { newPublication, moduleAction } from '../src/lib/project.js'

// A real-ish ffmpeg command, deliberately carrying every character a naive
// "cleanup" pass would mangle: `$` (variables), `{`/`}` (drawtext), `;`
// (filter separators), `'` (quotes), `|` (pipes), `:` and `=`.
const COMMAND =
  String.raw`ffmpeg -i 'shot1.mov' -vf "scale=1080:1920,drawtext=text='${9}:16'\;size=64" ` +
  `-c:v libx264 -crf 18 -c:a aac -y out.mp4 | tee log.txt`

// A command that spans several lines with backslash continuations, as ffmpeg
// help and shell history actually hand it over.
const MULTILINE = [
  'ffmpeg -loop 1 -i cover.png \\',
  "  -i track.m4a -filter_complex '[0:v][1:a]concat=n=1:v=1:a=1[v]' \\",
  '  -map "[v]" -shortest -y final.mp4',
].join('\n')

test('module 13 owns the ffmpeg command field after path, with the three labels', () => {
  assert.deepEqual(
    fieldsForModule(13).map(([key]) => key),
    ['inputs', 'path', 'command'],
  )
  const command = fields[13].find(([key]) => key === 'command')
  assert.ok(command, 'the command field exists')
  // Multiline text, the same editor type `inputs` already uses.
  assert.equal(command[4], 'text')
  assert.deepEqual(command.slice(1, 4), ['ffmpeg command', 'Comando ffmpeg', 'ffmpeg コマンド'])
  // The two fields that were already there are untouched, and the command is last.
  assert.equal(fields[13].length, 3)
  assert.equal(fields[13][0][0], 'inputs')
  assert.equal(fields[13][1][0], 'path')
})

test('module 13 stores a command with $, { and ; byte-for-byte identical', () => {
  const next = moduleAction(newPublication('QA'), 13, { command: COMMAND }, 'pending')
  assert.equal(next.modules['13'].data.command, COMMAND)
  // And the standard view reads it back unchanged (nothing escaped or trimmed inside).
  assert.deepEqual(moduleSummary(13, next).text, [COMMAND])
})

test('a multiline ffmpeg command survives the save/read round trip untouched', () => {
  const next = moduleAction(newPublication('QA'), 13, { command: MULTILINE }, 'pending')
  assert.equal(next.modules['13'].data.command, MULTILINE)
  assert.deepEqual(moduleSummary(13, next).text, [MULTILINE])
})

test('module 13 shows the command only when one is stored (no empty hole)', () => {
  assert.deepEqual(moduleSummary(13, newPublication('QA')).text, [])
  const withCommand = moduleAction(
    newPublication('QA'),
    13,
    { command: 'ffmpeg -i a.mp4 b.mp4' },
    'pending',
  )
  assert.deepEqual(moduleSummary(13, withCommand).text, ['ffmpeg -i a.mp4 b.mp4'])
})

test('the command field never leaks into module 14', () => {
  const project = newPublication('QA')
  project.modules['13'] = { status: 'complete', data: { command: 'ffmpeg -i a b' } }
  assert.equal(moduleSummary(14, project).text, undefined)
  assert.equal(
    fieldsForModule(14).some(([key]) => key === 'command'),
    false,
  )
})
