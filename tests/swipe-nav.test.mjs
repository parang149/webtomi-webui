import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const source = await readFile(new URL('../src/swipe-nav.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
const m = { exports: {} }
new Function('module', 'exports', code)(m, m.exports)
const { swipeStep, keyStep } = m.exports
test('스와이프 판정', () => {
  assert.equal(swipeStep(-80, 10), 1)
  assert.equal(swipeStep(80, 10), -1)
  assert.equal(swipeStep(-40, 0), 0)
  assert.equal(swipeStep(-80, 70), 0)
})
test('키 판정', () => {
  assert.equal(keyStep({ key: 'ArrowRight' }), 1)
  assert.equal(keyStep({ key: 'ArrowLeft' }), -1)
  assert.equal(keyStep({ key: 'ArrowLeft', ctrlKey: true }), 0)
  assert.equal(keyStep({ key: 'ArrowRight', target: { closest: s => s.includes('slider') ? {} : null } }), 0)
  assert.equal(keyStep({ key: 'a' }), 0)
})
