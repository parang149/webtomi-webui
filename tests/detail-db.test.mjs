import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const source = await readFile(new URL('../src/detail-db.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
const m = { exports: {} }
new Function('module', 'exports', code)(m, m.exports)
const { needsDetailDb: needs } = m.exports
test('상세 DB 자동 수집 조건과 하루 제한', () => {
  const now = Date.now()
  assert.ok(needs({ fc2: { title: 'T', thumb: 'x' }, meta: { cover: 'x' } }))
  assert.ok(!needs({ fc2: { seller: { name: 'S' } } }))
  assert.ok(!needs({ meta: { genres: ['A'] } }))
  assert.ok(!needs({ fc2: { hold: true, checkedAt: now } }))
  assert.ok(!needs(undefined, now))
  assert.ok(needs({ meta: { missing: true, checkedAt: now - 86400000 } }, 0, now))
})
